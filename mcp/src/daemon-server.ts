import { randomUUID } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import { tokenMatches } from "./auth.js";
import type { Mode } from "./config.js";
import { toolAllowed } from "./policy.js";
import type { DaemonRequest, DaemonResponse, ExtensionRequest, ExtensionResponse } from "./protocol.js";
import type { TunnelStatus } from "./tunnel-supervisor.js";
import { latestBuilds, RUNNING_BUILD, type BuildInfo } from "./build-info.js";

const requestTypes = new Set([
  "browser.list_tabs", "browser.create_tab", "browser.open_tab",
  "browser.close_tab", "browser.show_tab", "browser.download", "browser.upload", "browser.observe",
  "browser.act", "browser.activate_page", "browser.press_key", "page.extract_readable_text", "debug.inject_js", "debug.cdp_command"
]);
const extensionOrigin = /^chrome-extension:\/\/[a-p]{32}$/;
interface Pending {
  client: WebSocket;
  clientId: string;
  timer: NodeJS.Timeout;
}
export interface TunnelControl {
  status(): TunnelStatus;
  reload(): Promise<TunnelStatus>;
}

export interface DaemonOptions {
  extensionPort: number;
  clientPort: number;
  localToken: string;
  remoteToken: string;
  /** D-0018: the reverse SSH tunnel the daemon maintains; only local clients may see or switch it. */
  tunnel?: TunnelControl;
}

export class BraiserDaemon {
  private readonly extensionServer: WebSocketServer;
  private readonly clientServer: WebSocketServer;
  private extension: WebSocket | null = null;
  private readonly pending = new Map<string, Pending>();
  readonly ready: Promise<void>;
  private readonly tunnel?: TunnelControl;
  // D-0021: what the loaded extension reports about itself; null when it is too old to answer.
  private extensionInfo: BuildInfo | null | undefined;
  private readonly infoRequests = new Map<string, NodeJS.Timeout>();

  constructor(options: DaemonOptions) {
    this.tunnel = options.tunnel;
    if (!options.localToken || !options.remoteToken || options.localToken === options.remoteToken) {
      throw new Error("Daemon requires distinct local and remote tokens");
    }
    this.extensionServer = new WebSocketServer({
      host: "127.0.0.1", port: options.extensionPort,
      // D-0011: web pages can open loopback WebSockets but cannot forge a chrome-extension:// Origin.
      verifyClient: (info, done) => {
        const authorized = extensionOrigin.test(info.origin ?? "");
        done(authorized, authorized ? undefined : 403, authorized ? undefined : "Forbidden");
      }
    });
    this.clientServer = new WebSocketServer({
      host: "127.0.0.1", port: options.clientPort,
      verifyClient: (info, done) => {
        const header = info.req.headers.authorization;
        const authorized = !info.origin && (tokenMatches(header, options.localToken) || tokenMatches(header, options.remoteToken));
        done(authorized, authorized ? undefined : 401, authorized ? undefined : "Unauthorized");
      }
    });
    this.ready = Promise.all([this.extensionServer, this.clientServer].map(server => new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.on("error", reject);
    }))).then(() => undefined);
    this.extensionServer.on("connection", socket => this.connectExtension(socket));
    this.clientServer.on("connection", (socket, request) => {
      const mode: Mode = tokenMatches(request.headers.authorization, options.localToken) ? "local" : "remote";
      socket.on("error", () => socket.terminate());
      socket.on("message", data => this.handleClient(socket, mode, data.toString()));
      socket.on("close", () => {
        for (const [id, pending] of this.pending) {
          if (pending.client === socket) { clearTimeout(pending.timer); this.pending.delete(id); }
        }
      });
    });
  }

  get ports(): { extension: number; client: number } {
    const extension = this.extensionServer.address();
    const client = this.clientServer.address();
    if (!extension || typeof extension === "string" || !client || typeof client === "string") throw new Error("Daemon is not listening");
    return { extension: extension.port, client: client.port };
  }

  async close(): Promise<void> {
    for (const timer of this.infoRequests.values()) clearTimeout(timer);
    this.infoRequests.clear();
    this.rejectPending("Daemon stopped; operation outcome is unknown. Observe again before retrying.");
    for (const server of [this.extensionServer, this.clientServer]) {
      for (const socket of server.clients) socket.terminate();
    }
    await Promise.all([this.extensionServer, this.clientServer].map(server => new Promise<void>(resolve => server.close(() => resolve()))));
  }

  private connectExtension(socket: WebSocket): void {
    // events/2026-11-12-stale-extension-connection: the old socket must not cancel requests sent to its replacement.
    this.rejectPending("Chrome extension replaced; operation outcome is unknown. Observe again before retrying.");
    this.extension?.terminate();
    this.extension = socket;
    this.extensionInfo = undefined;
    socket.on("error", () => socket.terminate());
    socket.on("message", data => {
      if (this.extension !== socket) return;
      let message: unknown;
      try {
        message = JSON.parse(data.toString());
      } catch {
        socket.close(1003, "Invalid extension response");
        return;
      }
      // D-0035: the background extension sends this every 20 s; it keeps the worker alive.
      // Echo it so the extension can tell a live socket from one that died during sleep.
      if (message && typeof message === "object" && (message as { type?: unknown }).type === "keepalive") {
        socket.send(JSON.stringify({ type: "keepalive" }));
        return;
      }
      const response = message as ExtensionResponse;
      if (!response || typeof response.id !== "string" || typeof response.ok !== "boolean") {
        socket.close(1003, "Invalid extension response");
        return;
      }
      const infoTimer = this.infoRequests.get(response.id);
      if (infoTimer) {
        clearTimeout(infoTimer);
        this.infoRequests.delete(response.id);
        const info = response.result as Partial<BuildInfo> | undefined;
        this.extensionInfo = response.ok && typeof info?.version === "string" && typeof info?.build === "string"
          ? { version: info.version, build: info.build } : null;
        return;
      }
      const pending = this.pending.get(response.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(response.id);
      this.respond(pending.client, { id: pending.clientId, ok: response.ok, result: response.result, error: response.error });
    });
    socket.on("close", () => {
      if (this.extension !== socket) return;
      this.extension = null;
      this.extensionInfo = undefined;
      this.rejectPending("Chrome extension disconnected; operation outcome is unknown. Observe again before retrying.");
    });
    this.queryExtensionInfo(socket);
  }

  private queryExtensionInfo(socket: WebSocket): void {
    const id = `info-${randomUUID()}`;
    this.infoRequests.set(id, setTimeout(() => {
      this.infoRequests.delete(id);
      if (this.extension === socket && this.extensionInfo === undefined) this.extensionInfo = null;
    }, 5000));
    const request: ExtensionRequest = { id, type: "extension.info" };
    socket.send(JSON.stringify(request), () => undefined);
  }

  private handleClient(socket: WebSocket, mode: Mode, raw: string): void {
    let request: DaemonRequest;
    try {
      request = JSON.parse(raw) as DaemonRequest;
      if (!request || typeof request.id !== "string" || !request.id || request.id.length > 256) throw new Error();
    } catch {
      this.respond(socket, { id: "", ok: false, error: "Invalid daemon request" });
      return;
    }
    const fail = (error: string) => this.respond(socket, { id: request.id, ok: false, error });
    if (request.type === "daemon.status") {
      this.respond(socket, { id: request.id, ok: true, result: {
        daemon: "ok", protocolVersion: 2, clientMode: mode,
        extensionConnected: this.extension?.readyState === WebSocket.OPEN,
        versions: {
          daemon: RUNNING_BUILD,
          extension: this.extension?.readyState === WebSocket.OPEN ? this.extensionInfo : undefined,
          latest: latestBuilds()
        },
        ...(mode === "local" && this.tunnel ? { tunnel: this.tunnel.status() } : {})
      } });
      return;
    }
    if (request.type === "daemon.tunnel_reload") {
      if (mode !== "local") { fail("Remote access settings can only be changed on the browser host"); return; }
      if (!this.tunnel) { fail("This daemon does not manage a remote tunnel"); return; }
      this.tunnel.reload().then(
        status => this.respond(socket, { id: request.id, ok: true, result: status }),
        error => fail(error instanceof Error ? error.message : String(error))
      );
      return;
    }
    if (request.type !== "extension.request" || !request.request || !requestTypes.has(request.request.type)) {
      fail("Unknown daemon request"); return;
    }
    if (!toolAllowed(request.request.type, mode)) {
      fail(`Tool unavailable in remote mode: ${request.request.type}`); return;
    }
    const timeoutMs = request.timeoutMs ?? 30000;
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) {
      fail("Invalid request timeout"); return;
    }
    if (!this.extension || this.extension.readyState !== WebSocket.OPEN) {
      fail("Chrome extension is not connected to the browser host daemon; reload the extension in chrome://extensions"); return;
    }
    const id = randomUUID();
    const extensionRequest: ExtensionRequest = { id, type: request.request.type, payload: request.request.payload };
    const timer = setTimeout(() => {
      this.pending.delete(id);
      fail(`Extension request timed out: ${request.request.type}; operation outcome is unknown. Observe again before retrying.`);
    }, timeoutMs);
    this.pending.set(id, { client: socket, clientId: request.id, timer });
    this.extension.send(JSON.stringify(extensionRequest), error => {
      if (!error || !this.pending.has(id)) return;
      clearTimeout(timer);
      this.pending.delete(id);
      fail("Extension send failed; operation outcome is unknown. Observe again before retrying.");
    });
  }

  private respond(socket: WebSocket, response: DaemonResponse): void {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(response));
  }

  private rejectPending(error: string): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      this.respond(pending.client, { id: pending.clientId, ok: false, error });
    }
    this.pending.clear();
  }
}
