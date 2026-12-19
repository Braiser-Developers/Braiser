import type { Mode } from "./config.js";
import { toolAllowed } from "./policy.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { stat } from "node:fs/promises";
import { basename, isAbsolute } from "node:path";
import type { ExtensionBridge } from "./websocket.js";
import type {
  BrowserActInput,
  BrowserActResult,
  BrowserActivatePageResult,
  BrowserPressKeyInput,
  BrowserPressKeyResult,
  BrowserCloseTabInput,
  BrowserCreateTabInput,
  BrowserDownloadInput,
  BrowserDownloadResult,
  BrowserOpenTabInput,
  BrowserShowTabInput,
  BrowserTabInfo,
  BrowserTabList,
  BrowserUploadFile,
  BrowserUploadInput,
  BrowserUploadResult,
  CleanPage,
  DebugCdpCommandInput,
  DebugCdpCommandResult,
  DebugInjectJsInput,
  DebugInjectJsResult,
  PageSnapshot,
  ReadablePage,
  TabTarget
} from "./protocol.js";
import { readablePageToMarkdown } from "./markdown.js";
import { savePage } from "./storage.js";
import { latestBuilds, RUNNING_BUILD, versionWarnings } from "./build-info.js";

export const tools: Tool[] = [
  {
    name: "braiser.status",
    description: "Check whether the Braiser MCP process, daemon and Chrome extension are connected, and which versions are running. A warnings field lists parts that run an older build than the code on disk (for example an extension that was rebuilt but not reloaded) and what to do about it.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: "browser.list_tabs",
    description: "List tabs in the Braised tab group. Reads and debug tools take one of these tabIds; act and upload work on the tab their snapshot came from, so several tabs can be used side by side. active: the tab is the one Chrome shows in its window. pendingUrl: where the tab is navigating to before the new document commits; when present, the page shown is still the previous one and loading is true. loading: still loading its document. live: Braiser keeps the tab rendering as if it were in front (requestAnimationFrame runs, the page counts as visible and focused) while it stays in the background; Chrome then shows a bar saying Braiser is debugging the browser. livePaused: true means the author dismissed that bar, so tabs are no longer live until the extension reloads, and pages that wait for visibility may not render.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: "browser.create_tab",
    description: "Create a new tab in the Braised tab group and return its tabId. With a url, returns after the page has loaded and settled for a moment, following a redirect that starts right after loading, so the title and URL are final (waits up to 15 s; loading: true in the result means it was still loading), so the next read sees the new page. Close the tab with browser.close_tab once the task no longer needs it (see there).",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Optional URL to open in the new tab. Bare domains are normalized to https://."
        },
        active: {
          type: "boolean",
          description: "Whether to also show the tab in Chrome. Defaults to false: the tab opens in the background and the author's view does not change. Only pass true when the author must see or act on the page (login, 2FA, captcha); true also brings the Chrome window to the front. Background Braised tabs render as if in front (live: true), so pages that load only when visible work without it."
        }
      },
      additionalProperties: false
    }
  },
  {
    name: "browser.open_tab",
    description: "Open a URL in the Braised tab tabId, or in a new Braised tab when tabId is omitted (then the same as browser.create_tab). Returns after the page has loaded and settled for a moment, following a redirect that starts right after loading, so the title and URL are final (waits up to 15 s; loading: true in the result means it was still loading), so the next read sees the new page.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab id from browser.list_tabs or browser.create_tab. Omit to open a new tab."
        },
        url: {
          type: "string",
          description: "URL to open. Bare domains are normalized to https://."
        },
        active: {
          type: "boolean",
          description: "Whether to also show the tab in Chrome. Defaults to false: whether the tab is in front does not change. Only pass true when the author must see or act on the page (login, 2FA, captcha); true also brings the Chrome window to the front. Background Braised tabs render as if in front (live: true), so pages that load only when visible work without it."
        }
      },
      required: ["url"],
      additionalProperties: false
    }
  },
  {
    name: "browser.close_tab",
    description: "Close a Braised tab. Returns the remaining Braised tabs. When a task is done, close the tabs you opened for it: every Braised tab keeps rendering in the background, and Chrome shows its debugging bar while any is open. Leave a tab open only if the author still needs it (a page left for them to check or finish) or a later step will use it.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab id from browser.list_tabs or browser.create_tab."
        }
      },
      required: ["tabId"],
      additionalProperties: false
    }
  },
  {
    name: "browser.show_tab",
    description: "Show a Braised tab to the author: bring it and its Chrome window to the front. Only for when the author must see or act on the page (login, 2FA, captcha). Reading and acting never need it.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab id from browser.list_tabs or browser.create_tab."
        }
      },
      required: ["tabId"],
      additionalProperties: false
    }
  },
  {
    name: "browser.download",
    description: "Download a URL with Chrome's native download manager into the browser's default downloads directory. Relative URLs resolve against the page of tabId.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab id whose page a relative url resolves against. Not needed for absolute URLs."
        },
        url: {
          type: "string",
          description: "URL to download. Absolute, or relative to the page of tabId."
        },
        filename: {
          type: "string",
          description: "Optional file name to use inside the default downloads directory. Path separators and parent directory segments are rejected."
        },
        conflictAction: {
          type: "string",
          enum: ["uniquify", "overwrite", "prompt"],
          description: "How Chrome should handle an existing file name. Defaults to uniquify."
        },
        saveAs: {
          type: "boolean",
          description: "Whether to show Chrome's Save As dialog. Defaults to false."
        }
      },
      required: ["url"],
      additionalProperties: false
    }
  },
  {
    name: "browser.observe",
    description: "Observe a tab in the Braised tab group. Returns the whole page as an indented accessibility outline in the text field: roles, accessible names, all text, current form values and states such as [checked] or [expanded], including shadow DOM and iframes. Password boxes show [MASKED] instead of their value. Actionable elements carry ids such as [E12] (F1E3 inside an iframe); prose is written inline as [link text](E12 /url) and simple table rows as cells separated by |. URL shorthand: same-site URLs show only the path, ~ stands for the path given in the 'url alias' line, and =E12 means the same URL as element E12 (as a URL suffix it stands for that element's URL). A URL longer than 200 characters shows only its domain, path and the start of its query, ending in …(+N) for the N characters left out; clicking the element reports the full URL (in newTabs, or as url after navigating). An actionable element with no name and no text may carry hint=\"...\": readable words from its id and class names (for example hint=\"addCart\"), a guess at its purpose, not page text. Use these ids with browser.act. Each tab keeps its own latest snapshot, so snapshots of different tabs can be used side by side. If the tab is still loading, waits for it first (up to 15 s).",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab id from browser.list_tabs or browser.create_tab."
        }
      },
      required: ["tabId"],
      additionalProperties: false
    }
  },
  {
    name: "browser.act",
    description: "Act on an element from a tab's latest browser.observe snapshot by snapshotId and elementId; the snapshot names the tab. If a click opens a new tab (a target=_blank link, or window.open from the click handler; like a real click, at most one popup per click), Braiser opens it in a background tab of the Braised group and reports it in newTabs. That tab has no window.opener, so login popups that report back to the opener do not work; ask the author to log in. Returns ok plus coarse changes only: whether the page navigated, new URL or title, new tabs, downloads, and actionable elements that appeared or disappeared (role and name, capped). It never returns page text; call browser.observe when details are needed. snapshotValid tells whether ids from this snapshot can still be used.",
    inputSchema: {
      type: "object",
      properties: {
        snapshotId: {
          type: "string",
          description: "Snapshot id returned by browser.observe, such as S1."
        },
        elementId: {
          type: "string",
          description: "Element id from the snapshot, such as E2 or F1E3."
        },
        action: {
          type: "string",
          enum: [
            "click",
            "input-text",
            "select-option",
            "toggle",
            "focus",
            "scroll-into-view"
          ]
        },
        text: {
          type: "string",
          description: "Text for input-text."
        },
        clearFirst: {
          type: "boolean",
          description: "Whether input-text should clear existing content first."
        },
        value: {
          type: "string",
          description: "Option value or visible label for select-option."
        },
        checked: {
          type: "boolean",
          description: "Target checked state for toggle."
        }
      },
      required: ["snapshotId", "elementId", "action"],
      additionalProperties: false
    }
  },
  {
    name: "browser.activate_page",
    description: "Give a Braised tab real user activation without touching the page's controls: sends a trusted F13 key press (F13 has no default action), then waits until Chrome's transient user activation expires (about 5 s) before returning. Use it once on a page that needs autofilled passwords or other user-activation-gated values, for example before a normal browser.act click submits a form with a Chrome-autofilled password. Ordinary clicks stay synthetic (D-0026). It does not move focus or scroll; the page can observe one F13 keydown. Returns tabId and waitedMs.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab id from browser.list_tabs or browser.create_tab."
        }
      },
      required: ["tabId"],
      additionalProperties: false
    }
  },
  {
    name: "browser.press_key",
    description: "Press a key once in a Braised tab, for page shortcuts such as Control+`. Sends a trusted keydown and keyup to the page's currently focused element; it does not target an element, change focus or scroll. key is the KeyboardEvent.key value; code is the optional KeyboardEvent.code (inferred for single letters, digits and space); modifiers is a subset of Alt, Control, Meta and Shift. Use browser.act input-text to type text into a field. Waits briefly for the page to settle. Returns ok. Local mode only for now.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab id from browser.list_tabs or browser.create_tab."
        },
        key: {
          type: "string",
          description: "KeyboardEvent.key value, such as \"`\" or \"Enter\"."
        },
        code: {
          type: "string",
          description: "Optional KeyboardEvent.code, such as \"Backquote\". Inferred for single letters, digits and space when omitted."
        },
        modifiers: {
          type: "array",
          items: { type: "string", enum: ["Alt", "Control", "Meta", "Shift"] },
          description: "Modifier keys held during the press."
        }
      },
      required: ["tabId", "key"],
      additionalProperties: false
    }
  },
  {
    name: "browser.upload",
    description: "Set one or more local files on an input[type=file] from a tab's latest browser.observe snapshot; the snapshot names the tab. Returns as soon as the files are selected; it does not wait for the website to finish uploading or processing them. Call browser.observe again to determine progress or completion.",
    inputSchema: {
      type: "object",
      properties: {
        snapshotId: {
          type: "string",
          description: "Snapshot id returned by browser.observe, such as S1."
        },
        elementId: {
          type: "string",
          description: "Element id of a file input in the snapshot (a button or an entry under hidden file inputs), such as E7."
        },
        files: {
          type: "array",
          minItems: 1,
          items: {
            type: "string"
          },
          description: "Absolute paths of existing local files. Directories and glob patterns are not supported."
        }
      },
      required: ["snapshotId", "elementId", "files"],
      additionalProperties: false
    }
  },
  {
    name: "debug.inject_js",
    description: "For debug purpose only: directly inject JavaScript into a Braised page and return a JSON-serializable result. Returns an error when the page blocks script injection.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab id from browser.list_tabs or browser.create_tab."
        },
        script: {
          type: "string",
          description: "JavaScript function body to run in the page MAIN world. Use return to send back a JSON-serializable value."
        }
      },
      required: ["tabId", "script"],
      additionalProperties: false
    }
  },
  {
    name: "debug.cdp_command",
    description: "For debug purpose only: send a Chrome DevTools Protocol command to a Braised tab and return a JSON-serializable result. A live tab keeps one session, so settings a command changes (for example Emulation) stay until the tab closes; on a tab that is not live they reset right after the command.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab id from browser.list_tabs or browser.create_tab."
        },
        method: {
          type: "string",
          description: "CDP method name, such as DOMSnapshot.captureSnapshot."
        },
        params: {
          type: "object",
          description: "Optional CDP command parameters."
        }
      },
      required: ["tabId", "method"],
      additionalProperties: false
    }
  },
  {
    name: "page.extract_readable_text",
    description: "Extract a tab in the Braised tab group and return Markdown in the text field. If the tab is still loading, waits for it first (up to 15 s).",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab id from browser.list_tabs or browser.create_tab."
        }
      },
      required: ["tabId"],
      additionalProperties: false
    }
  },
  {
    name: "page.save_page",
    description: "Extract a tab in the Braised tab group and save it locally as Markdown.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: {
          type: "number",
          description: "Tab id from browser.list_tabs or browser.create_tab."
        }
      },
      required: ["tabId"],
      additionalProperties: false
    }
  }
];

export function toolsForMode(mode: Mode): Tool[] {
  return tools.filter(tool => toolAllowed(tool.name, mode));
}

export async function callTool(
  name: string,
  bridge: ExtensionBridge,
  args: Record<string, unknown> = {},
  mode: Mode = "local"
): Promise<unknown> {
  if (!toolAllowed(name, mode)) throw new Error(`Tool unavailable in remote mode: ${name}`);
  switch (name) {
    case "braiser.status": {
      const version = `${RUNNING_BUILD.version}+${RUNNING_BUILD.build}`;
      try {
        const status = await bridge.status();
        const warnings = versionWarnings(status.versions, RUNNING_BUILD, latestBuilds().mcp, mode, status.extensionConnected);
        return { mcp: "ok", version, mode, endpoint: bridge.url, daemonConnected: true, ...status, ...(warnings.length ? { warnings } : {}) };
      } catch (error) {
        return { mcp: "ok", version, mode, endpoint: bridge.url, daemonConnected: false, extensionConnected: false,
          error: error instanceof Error ? error.message : String(error) };
      }
    }

    case "browser.list_tabs":
      return bridge.request<BrowserTabList>("browser.list_tabs");

    case "browser.create_tab":
      return bridge.request<BrowserTabInfo>("browser.create_tab", assertBrowserCreateTabInput(args));

    case "browser.open_tab":
      return bridge.request<BrowserTabInfo>("browser.open_tab", assertBrowserOpenTabInput(args));

    case "browser.close_tab":
      return bridge.request<BrowserTabList>("browser.close_tab", assertBrowserCloseTabInput(args));

    case "browser.show_tab":
      return bridge.request<BrowserTabInfo>("browser.show_tab", assertBrowserShowTabInput(args));

    case "browser.download":
      return bridge.request<BrowserDownloadResult>("browser.download", assertBrowserDownloadInput(args));

    case "browser.observe":
      return bridge.request<PageSnapshot>("browser.observe", assertTabTarget(args, name));

    case "browser.act":
      return bridge.request<BrowserActResult>("browser.act", assertBrowserActInput(args));

    case "browser.activate_page":
      return bridge.request<BrowserActivatePageResult>("browser.activate_page", assertTabTarget(args, name));

    case "browser.press_key":
      return bridge.request<BrowserPressKeyResult>("browser.press_key", assertBrowserPressKeyInput(args));

    case "browser.upload": {
      const input = assertBrowserUploadInput(args);
      const files = await validateUploadFiles(input.files);
      const result = await bridge.request<BrowserUploadResult>("browser.upload", input);
      return result.ok ? { ...result, files } : result;
    }

    case "debug.inject_js":
      return bridge.request<DebugInjectJsResult>("debug.inject_js", assertDebugInjectJsInput(args));

    case "debug.cdp_command":
      return bridge.request<DebugCdpCommandResult>("debug.cdp_command", assertDebugCdpCommandInput(args));

    case "page.extract_readable_text":
      return extractReadableText(bridge, assertTabTarget(args, name));

    case "page.save_page":
      return savePageLocally(bridge, assertTabTarget(args, name));

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function assertOptionalTabId(tabId: unknown, fieldName = "tabId"): number | undefined {
  if (tabId === undefined) {
    return undefined;
  }
  if (!Number.isInteger(tabId)) {
    throw new Error(`${fieldName} must be an integer when provided`);
  }
  return tabId as number;
}

function assertOptionalBoolean(value: unknown, fieldName: string): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "boolean") {
    throw new Error(`${fieldName} must be a boolean when provided`);
  }
  return value;
}

function assertBrowserCreateTabInput(args: Record<string, unknown>): BrowserCreateTabInput {
  if (args.url !== undefined && typeof args.url !== "string") {
    throw new Error("browser.create_tab url must be a string when provided");
  }

  return {
    url: args.url as string | undefined,
    active: assertOptionalBoolean(args.active, "active")
  };
}

function assertBrowserOpenTabInput(args: Record<string, unknown>): BrowserOpenTabInput {
  if (typeof args.url !== "string" || !args.url.trim()) {
    throw new Error("browser.open_tab requires a non-empty url string");
  }

  return {
    tabId: assertOptionalTabId(args.tabId),
    url: args.url,
    active: assertOptionalBoolean(args.active, "active")
  };
}

// D-0033: there is no agent focus; every tool that works on one tab names it.
function assertTabTarget(args: Record<string, unknown>, toolName: string): TabTarget {
  if (!Number.isInteger(args.tabId)) {
    throw new Error(`${toolName} requires an integer tabId (from browser.list_tabs or browser.create_tab)`);
  }
  return { tabId: args.tabId as number };
}

function assertBrowserCloseTabInput(args: Record<string, unknown>): BrowserCloseTabInput {
  return assertTabTarget(args, "browser.close_tab");
}

function assertBrowserShowTabInput(args: Record<string, unknown>): BrowserShowTabInput {
  return assertTabTarget(args, "browser.show_tab");
}

function assertBrowserPressKeyInput(args: Record<string, unknown>): BrowserPressKeyInput {
  if (typeof args.key !== "string" || !args.key) throw new Error("browser.press_key requires a non-empty key string");
  if (args.code !== undefined && typeof args.code !== "string") throw new Error("browser.press_key code must be a string when provided");
  const allowed = new Set(["Alt", "Control", "Meta", "Shift"]);
  if (args.modifiers !== undefined) {
    if (!Array.isArray(args.modifiers) || args.modifiers.some(modifier => typeof modifier !== "string" || !allowed.has(modifier))) {
      throw new Error("browser.press_key modifiers must be an array of Alt, Control, Meta, Shift");
    }
  }
  return {
    tabId: assertTabTarget(args, "browser.press_key").tabId,
    key: args.key,
    code: args.code as string | undefined,
    modifiers: args.modifiers as BrowserPressKeyInput["modifiers"]
  };
}

function assertBrowserDownloadInput(args: Record<string, unknown>): BrowserDownloadInput {
  if (typeof args.url !== "string" || !args.url.trim()) {
    throw new Error("browser.download requires a non-empty url string");
  }

  if (args.filename !== undefined) {
    if (typeof args.filename !== "string" || !args.filename.trim()) {
      throw new Error("browser.download filename must be a non-empty string when provided");
    }
    if (/[\\/]/.test(args.filename) || args.filename.includes("..")) {
      throw new Error("browser.download filename must be a file name, not a path");
    }
  }

  if (
    args.conflictAction !== undefined &&
    args.conflictAction !== "uniquify" &&
    args.conflictAction !== "overwrite" &&
    args.conflictAction !== "prompt"
  ) {
    throw new Error("browser.download conflictAction must be uniquify, overwrite, or prompt");
  }

  return {
    tabId: assertOptionalTabId(args.tabId),
    url: args.url,
    filename: args.filename as string | undefined,
    conflictAction: args.conflictAction as BrowserDownloadInput["conflictAction"],
    saveAs: assertOptionalBoolean(args.saveAs, "saveAs")
  };
}

function assertBrowserActInput(args: Record<string, unknown>): BrowserActInput {
  const { snapshotId, elementId, action } = args;

  if (typeof snapshotId !== "string" || typeof elementId !== "string" || typeof action !== "string") {
    throw new Error("browser.act requires string snapshotId, elementId, and action");
  }

  return args as unknown as BrowserActInput;
}

function assertBrowserUploadInput(args: Record<string, unknown>): BrowserUploadInput {
  const { snapshotId, elementId, files } = args;
  if (typeof snapshotId !== "string" || !snapshotId.trim()) {
    throw new Error("browser.upload requires a non-empty snapshotId string");
  }
  if (typeof elementId !== "string" || !elementId.trim()) {
    throw new Error("browser.upload requires a non-empty elementId string");
  }
  if (!Array.isArray(files) || files.length === 0 || files.some((file) => typeof file !== "string" || !file.trim())) {
    throw new Error("browser.upload requires a non-empty array of file path strings");
  }

  return {
    snapshotId,
    elementId,
    files: files as string[]
  };
}

async function validateUploadFiles(paths: string[]): Promise<BrowserUploadFile[]> {
  return Promise.all(paths.map(async (filePath) => {
    if (!isAbsolute(filePath)) {
      throw new Error(`browser.upload file path must be absolute: ${filePath}`);
    }
    if (/[*?[\]{}]/.test(filePath)) {
      throw new Error(`browser.upload does not accept glob patterns: ${filePath}`);
    }

    let fileStat;
    try {
      fileStat = await stat(filePath);
    } catch {
      throw new Error(`browser.upload file does not exist or cannot be accessed: ${filePath}`);
    }
    if (!fileStat.isFile()) {
      throw new Error(`browser.upload path must refer to a regular file: ${filePath}`);
    }

    return {
      name: basename(filePath),
      size: fileStat.size
    };
  }));
}

function assertDebugCdpCommandInput(args: Record<string, unknown>): DebugCdpCommandInput {
  if (typeof args.method !== "string" || !args.method.trim()) {
    throw new Error("debug.cdp_command requires a non-empty method string");
  }

  if (
    args.params !== undefined &&
    (!args.params || typeof args.params !== "object" || Array.isArray(args.params))
  ) {
    throw new Error("debug.cdp_command params must be an object when provided");
  }

  return {
    ...assertTabTarget(args, "debug.cdp_command"),
    method: args.method,
    params: args.params as Record<string, unknown> | undefined
  };
}

function assertDebugInjectJsInput(args: Record<string, unknown>): DebugInjectJsInput {
  if (typeof args.script !== "string" || !args.script.trim()) {
    throw new Error("debug.inject_js requires a non-empty script string");
  }

  return {
    ...assertTabTarget(args, "debug.inject_js"),
    script: args.script
  };
}

async function extractReadableText(bridge: ExtensionBridge, target: TabTarget): Promise<CleanPage> {
  const page = await bridge.request<ReadablePage>("page.extract_readable_text", target);
  const markdown = await readablePageToMarkdown(page);
  return {
    title: normalizeWhitespace(page.title),
    url: page.url,
    text: markdown
  };
}

async function savePageLocally(bridge: ExtensionBridge, target: TabTarget): Promise<CleanPage & { filePath: string }> {
  const page = await extractReadableText(bridge, target);
  const filePath = await savePage(page);
  return {
    ...page,
    filePath
  };
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
