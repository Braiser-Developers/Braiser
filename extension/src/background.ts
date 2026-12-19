import {
  BRAISER_WS_URL,
  type BrowserActChanges,
  type BrowserActInput,
  type BrowserActResult,
  type BrowserActivatePageResult,
  type BrowserCloseTabInput,
  type BrowserCreateTabInput,
  type BrowserDownloadInput,
  type BrowserDownloadResult,
  type BrowserOpenTabInput,
  type BrowserPressKeyInput,
  type BrowserPressKeyResult,
  type BrowserShowTabInput,
  type BrowserTabInfo,
  type BrowserTabList,
  type BrowserUploadInput,
  type BrowserUploadResult,
  type CanvasLargest,
  type CanvasSummary,
  type ContentActResult,
  type ContentInventory,
  type ContentOpenNewTabRequest,
  type ContentRequest,
  type DebugCdpCommandInput,
  type DebugCdpCommandResult,
  type DebugInjectJsInput,
  type DebugInjectJsResult,
  type ExtensionRequest,
  type ExtensionResponse,
  type FrameSnapshotResult,
  type PageSnapshot,
  type PopupRequest,
  type PressKeyModifier,
  type PopupStatus,
  type PopupTabInfo,
  type ReadablePage,
  type TabTarget
} from "./protocol.js";
import { diffInventories, FRAME_TOKEN_PATTERN } from "./observe/render.js";
import { installWindowOpenShim, WINDOW_OPEN_EVENT } from "./new-tab.js";

type ActiveChromeTab = chrome.tabs.Tab & { id: number };
const TARGET_TAB_GROUP_TITLE = "Braised";
const CDP_BRIDGE_GLOBAL = "__braiserCdpBridge";
// D-0033: one snapshot per tab, each under its own key, so reads of different tabs do not race.
const SNAPSHOT_KEY_PREFIX = "braiserSnapshot:";
// D-0033: set when the author cancels Chrome's debugging bar; cleared when the extension reloads.
const LIVE_PAUSED_KEY = "braiserLivePaused";
// D-0033: marks a tab Braiser muted itself, so only those are unmuted again.
const MUTED_KEY_PREFIX = "braiserMuted:";
const MAX_SNAPSHOT_LENGTH = 300000;
const ELEMENT_ID_PATTERN = /^(?:(F\d+))?E\d+$/;
// D-0022: how long open/create tab and page reads wait for a loading document.
const NAVIGATION_TIMEOUT_MS = 15000;
// D-0022: a navigation that never reports "loading" (same-document, instant) is treated as done after this.
const NAVIGATION_START_GRACE_MS = 1000;
// D-0030: pages often set their title, or redirect, right after the load completes.
const AFTER_LOAD_SETTLE_MS = 300;
// D-0033: a tab that just became live gets a moment to paint what it held back while hidden.
const FIRST_LIVE_PAINT_MS = 150;
// D-0035: keep the background WebSocket alive and let chrome.alarms wake the worker to reconnect.
const KEEPALIVE_INTERVAL_MS = 20000;
const KEEPALIVE_ACK_TIMEOUT_MS = 3000;
const RECONNECT_ALARM_NAME = "braiser-reconnect";
const RECONNECT_ALARM_PERIOD_MINUTES = 0.5;
// D-0033: every Braised tab keeps a debugger session with focus emulation, so Chrome renders it
// (requestAnimationFrame, visibilityState "visible", focus) as if it were in front, while it stays
// in the background. The session must stay attached: detaching ends the emulation. Chrome 118+ keeps
// the service worker alive while a session is attached, so this set lives as long as the sessions.
const liveTabs = new Set<number>();

// Kept in session storage because the MV3 service worker can restart between requests.
interface StoredSnapshot {
  snapshotId: string;
  tabId: number;
  frames: Record<string, number>;
}

interface CdpExecutionContextDescription {
  id: number;
  name?: string;
  origin?: string;
  auxData?: {
    frameId?: string;
    isDefault?: boolean;
    type?: string;
  };
}

interface CdpEvaluateResult {
  result?: {
    type?: string;
    value?: unknown;
    objectId?: string;
  };
}

interface CdpCallFunctionResult {
  result?: {
    value?: unknown;
  };
}

async function handleExtensionRequest(request: ExtensionRequest): Promise<unknown> {
  // D-0033: every request first makes sure all Braised tabs are live (cheap once they are).
  await keepBraisedTabsLive().catch(() => undefined);
  switch (request.type) {
    case "browser.list_tabs":
      return listTabs();
    case "browser.create_tab":
      return createTab(request.payload as BrowserCreateTabInput);
    case "browser.open_tab":
      return openTab(request.payload as BrowserOpenTabInput);
    case "browser.close_tab":
      return closeTab(request.payload as BrowserCloseTabInput);
    case "browser.show_tab":
      return showTab(request.payload as BrowserShowTabInput);
    case "browser.download":
      return downloadUrl(request.payload as BrowserDownloadInput);
    case "browser.upload":
      return uploadFiles(request.payload as BrowserUploadInput);
    case "page.extract_readable_text":
      return extractReadablePage(request.payload as TabTarget);
    case "browser.observe":
      return observePage(request.payload as TabTarget);
    case "browser.act":
      return actOnPage(request.payload as BrowserActInput);
    case "browser.activate_page":
      return activatePage(request.payload as TabTarget);
    case "browser.press_key":
      return pressKey(request.payload as BrowserPressKeyInput);
    case "debug.inject_js":
      return injectDebugJs(request.payload as DebugInjectJsInput);
    case "debug.cdp_command":
      return sendDebugCdpCommand(request.payload as DebugCdpCommandInput);
    case "extension.info":
      // D-0021: compiled in, so a rebuilt but not yet reloaded extension still reports its old build.
      return { version: __BRAISER_VERSION__, build: __BRAISER_BUILD__ };
    default:
      throw new Error(`Unsupported request type: ${(request as ExtensionRequest).type}`);
  }
}

async function getBraisedTabs(): Promise<ActiveChromeTab[]> {
  const groups = await chrome.tabGroups.query({});
  const targetGroups = groups.filter((group) => group.title === TARGET_TAB_GROUP_TITLE);
  if (!targetGroups.length) {
    throw new Error(`No Chrome tab group named "${TARGET_TAB_GROUP_TITLE}" is available`);
  }

  const tabs = (
    await Promise.all(
      targetGroups.map((group) => chrome.tabs.query({ groupId: group.id }))
    )
  )
    .flat()
    .filter((tab): tab is ActiveChromeTab => typeof tab.id === "number")
    .sort((a, b) => {
      if ((a.windowId ?? 0) !== (b.windowId ?? 0)) {
        return (a.windowId ?? 0) - (b.windowId ?? 0);
      }

      return (a.index ?? 0) - (b.index ?? 0);
    });

  return tabs;
}

async function listTabs(): Promise<BrowserTabList> {
  const tabs = await getBraisedTabs().catch(() => [] as ActiveChromeTab[]);
  return { tabs: tabs.map(tabToInfo), ...(await livePaused() ? { livePaused: true as const } : {}) };
}

async function createTab(input: BrowserCreateTabInput = {}): Promise<BrowserTabInfo> {
  // D-0020: tabs open in the background unless the caller explicitly asks for the front.
  const group = await getOrCreateBraisedGroup(input.url, input.active === true);
  const url = normalizeOptionalUrl(input.url);
  let tab: ActiveChromeTab;

  if (group.createdTab) {
    tab = group.createdTab;
    if (url && tab.url !== url) {
      tab = assertTabId(await chrome.tabs.update(tab.id, { url }));
    }
  } else {
    tab = assertTabId(await chrome.tabs.create({
      windowId: group.group.windowId,
      url,
      active: input.active === true
    }));
    await chrome.tabs.group({ groupId: group.group.id, tabIds: [tab.id] });
  }

  await keepTabLive(tab.id);
  if (input.active === true) {
    await activateTab(tab.id, tab.windowId);
  }

  // D-0022: a tab created with a URL starts loading at once, so any load seen from here on is ours.
  if (url) {
    const start = Date.now();
    await watchNavigation(tab.id, true).finish();
    // D-0033: a new tab starts on a page Chrome does not let extensions debug; retry on the real one.
    await keepTabLive(tab.id);
    await settleAfterLoad(tab.id, start);
  }

  const refreshed = assertTabId(await chrome.tabs.get(tab.id));
  return tabToInfo(refreshed);
}

async function openTab(input: BrowserOpenTabInput): Promise<BrowserTabInfo> {
  if (!input || typeof input.url !== "string" || !input.url.trim()) {
    throw new Error("browser.open_tab requires a non-empty url string");
  }

  // D-0033 (keeps D-0025's intent): without a tab to reuse, the URL opens in a new Braised tab.
  if (input.tabId === undefined) {
    return createTab({ url: input.url, active: input.active });
  }
  const tab = await getBraisedTabById(input.tabId);
  // D-0022: start watching before navigating, so a fast load is not missed.
  const start = Date.now();
  const navigation = watchNavigation(tab.id);
  const updated = assertTabId(await chrome.tabs.update(tab.id, {
    url: normalizeRequiredUrl(input.url),
    active: input.active ?? tab.active
  }));

  if (input.active === true) {
    await activateTab(updated.id, updated.windowId);
  }

  await navigation.finish();
  await keepTabLive(updated.id);
  await settleAfterLoad(updated.id, start);
  const refreshed = assertTabId(await chrome.tabs.get(updated.id));
  return tabToInfo(refreshed);
}

// D-0030: gives the page a moment after the load, and follows a redirect that starts meanwhile,
// so the returned title and URL are the ones the page settles on. Shares D-0022's overall timeout.
async function settleAfterLoad(tabId: number, start: number): Promise<void> {
  const deadline = start + NAVIGATION_TIMEOUT_MS;
  if (Date.now() >= deadline) return;
  await delay(AFTER_LOAD_SETTLE_MS);
  let tab = await chrome.tabs.get(tabId).catch(() => undefined);
  while (tab && (tab.status === "loading" || tab.pendingUrl) && Date.now() < deadline) {
    await delay(150);
    tab = await chrome.tabs.get(tabId).catch(() => undefined);
  }
}

// D-0022: resolves once the navigation started after this call has loaded, or after the timeout
// (the returned tab info then says loading: true). Chrome may still report the old document as
// "complete" right after tabs.update, so "complete" only counts after "loading" has been seen.
function watchNavigation(tabId: number, alreadyLoading = false): { finish(): Promise<void> } {
  let sawLoading = alreadyLoading;
  let completed = false;
  const onUpdated = (updatedTabId: number, info: chrome.tabs.TabChangeInfo) => {
    if (updatedTabId !== tabId) return;
    if (info.status === "loading") sawLoading = true;
    else if (info.status === "complete" && sawLoading) completed = true;
  };
  chrome.tabs.onUpdated.addListener(onUpdated);

  return {
    async finish() {
      const start = Date.now();
      try {
        while (!completed && Date.now() - start < NAVIGATION_TIMEOUT_MS) {
          const tab = await chrome.tabs.get(tabId).catch(() => undefined);
          if (!tab) return;
          if (tab.status === "loading" || tab.pendingUrl) sawLoading = true;
          else if (sawLoading || Date.now() - start >= NAVIGATION_START_GRACE_MS) return;
          await delay(100);
        }
      } finally {
        chrome.tabs.onUpdated.removeListener(onUpdated);
      }
    }
  };
}

// D-0022: reading a tab that is still loading would return the previous document.
async function getSettledTab(input: TabTarget | undefined, toolName: string): Promise<ActiveChromeTab> {
  const tab = await getBraisedTabById(requireTabId(input, toolName));
  if (tab.status !== "loading" && !tab.pendingUrl) return tab;

  const deadline = Date.now() + NAVIGATION_TIMEOUT_MS;
  let current: chrome.tabs.Tab | undefined = tab;
  while (current && (current.status === "loading" || current.pendingUrl) && Date.now() < deadline) {
    await delay(150);
    current = await chrome.tabs.get(tab.id).catch(() => undefined);
  }
  return current ? assertTabId(current) : tab;
}

function requireTabId(input: { tabId?: unknown } | undefined, toolName: string): number {
  if (!input || !Number.isInteger(input.tabId)) {
    throw new Error(`${toolName} requires an integer tabId (from browser.list_tabs or browser.create_tab)`);
  }
  return input.tabId as number;
}

async function closeTab(input: BrowserCloseTabInput): Promise<BrowserTabList> {
  const tab = await getBraisedTabById(requireTabId(input, "browser.close_tab"));
  await chrome.tabs.remove(tab.id);
  await forgetTab(tab.id);
  return listTabs();
}

// D-0033: with no agent focus left, switching a tab means showing it to the author.
async function showTab(input: BrowserShowTabInput): Promise<BrowserTabInfo> {
  const tab = await getBraisedTabById(requireTabId(input, "browser.show_tab"));
  await activateTab(tab.id, tab.windowId);
  const refreshed = assertTabId(await chrome.tabs.get(tab.id));
  return tabToInfo(refreshed);
}

async function downloadUrl(input: BrowserDownloadInput): Promise<BrowserDownloadResult> {
  if (!input || typeof input.url !== "string" || !input.url.trim()) {
    throw new Error("browser.download requires a non-empty url string");
  }

  const tab = input.tabId === undefined ? undefined : await getBraisedTabById(input.tabId);
  const url = resolveDownloadUrl(input.url, tab?.url);
  const options: chrome.downloads.DownloadOptions = {
    url,
    conflictAction: input.conflictAction ?? "uniquify",
    saveAs: input.saveAs ?? false
  };

  if (input.filename !== undefined) {
    options.filename = normalizeDownloadFilename(input.filename);
  }

  const downloadId = await chrome.downloads.download(options);
  const [item] = await chrome.downloads.search({ id: downloadId });

  return {
    downloadId,
    url,
    filename: item?.filename,
    state: item?.state,
    danger: item?.danger,
    mime: item?.mime,
    totalBytes: item?.totalBytes
  };
}

function tabToInfo(tab: ActiveChromeTab): BrowserTabInfo {
  return {
    tabId: tab.id,
    title: tab.title ?? "",
    url: tab.url ?? "",
    windowId: tab.windowId,
    index: tab.index,
    active: tab.active,
    pendingUrl: tab.pendingUrl,
    loading: tab.status === "loading" || Boolean(tab.pendingUrl),
    live: liveTabs.has(tab.id)
  };
}

async function getBraisedTabById(tabId: number): Promise<ActiveChromeTab> {
  if (!Number.isInteger(tabId)) {
    throw new Error("tabId must be an integer");
  }

  const tabs = await getBraisedTabs();
  const tab = tabs.find((candidate) => candidate.id === tabId);
  if (!tab) {
    throw new Error(`Tab ${tabId} is not in the "${TARGET_TAB_GROUP_TITLE}" tab group; call browser.list_tabs, or browser.create_tab for a new one`);
  }

  return tab;
}

async function activateTab(tabId: number, windowId: number): Promise<void> {
  await chrome.windows.update(windowId, { focused: true });
  await chrome.tabs.update(tabId, { active: true });
}

async function getOrCreateBraisedGroup(
  initialUrl?: string,
  active = false
): Promise<{ group: chrome.tabGroups.TabGroup; createdTab?: ActiveChromeTab }> {
  const groups = await chrome.tabGroups.query({});
  const group = groups
    .filter((candidate) => candidate.title === TARGET_TAB_GROUP_TITLE)
    .sort((a, b) => {
      if (a.windowId !== b.windowId) {
        return a.windowId - b.windowId;
      }
      return a.id - b.id;
    })
    .at(-1);
  if (group) {
    return { group };
  }

  // events/2026-11-14-background-tab-first-group: creating the group must not bring a background tab to the front.
  const createdTab = assertTabId(await chrome.tabs.create({
    url: normalizeOptionalUrl(initialUrl),
    active
  }));
  const groupId = await chrome.tabs.group({ tabIds: [createdTab.id] });
  const createdGroup = await chrome.tabGroups.update(groupId, { title: TARGET_TAB_GROUP_TITLE });
  if (!createdGroup) {
    throw new Error(`Failed to create Chrome tab group "${TARGET_TAB_GROUP_TITLE}"`);
  }

  return {
    group: createdGroup,
    createdTab
  };
}

function assertTabId(tab: chrome.tabs.Tab | undefined): ActiveChromeTab {
  if (!tab || typeof tab.id !== "number") {
    throw new Error("Chrome returned a tab without an id");
  }
  return tab as ActiveChromeTab;
}

function normalizeOptionalUrl(url: unknown): string | undefined {
  if (url === undefined || url === null || url === "") {
    return undefined;
  }
  if (typeof url !== "string") {
    throw new Error("url must be a string when provided");
  }
  return normalizeRequiredUrl(url);
}

function normalizeRequiredUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) {
    throw new Error("url must not be empty");
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function resolveDownloadUrl(url: string, baseUrl?: string): string {
  const trimmed = url.trim();
  if (!trimmed) {
    throw new Error("url must not be empty");
  }

  try {
    return new URL(trimmed, baseUrl || undefined).toString();
  } catch {
    throw new Error("browser.download url must be absolute, or relative to the page of the given tabId");
  }
}

function normalizeDownloadFilename(filename: string): string {
  const trimmed = filename.trim();
  if (!trimmed) {
    throw new Error("browser.download filename must not be empty");
  }
  if (/[\\/]/.test(trimmed) || trimmed.includes("..")) {
    throw new Error("browser.download filename must be a file name, not a path");
  }
  return trimmed;
}

async function extractReadablePage(input: TabTarget): Promise<ReadablePage> {
  const tab = await getSettledTab(input, "page.extract_readable_text");
  const frameIds = await ensureContentScript(tab.id);
  const results = await Promise.all(frameIds.map(async frameId => {
    try {
      const page = await sendContentRequestToFrame<ReadablePage>(tab.id, frameId, { type: "page.extract_readable_text" });
      return { frameId, page };
    } catch {
      return { frameId, page: undefined };
    }
  }));
  const main = results.find(result => result.frameId === 0)?.page;
  if (!main) throw new Error("Could not read the main frame");
  const frames = results.filter(result => result.frameId !== 0).sort((a, b) => a.frameId - b.frameId);
  if (!frames.length) return main;

  const parts: string[] = [];
  const texts: string[] = [main.text];
  for (const frame of frames) {
    if (!frame.page) {
      parts.push(`<section data-braizer-frame="${frame.frameId}"><p>[Braiser could not read iframe content]</p></section>`);
      texts.push("[Braiser could not read iframe content]");
      continue;
    }
    const title = frame.page.title || frame.page.url || `iframe ${frame.frameId}`;
    const body = frame.page.bodyHtml ?? `<pre>${escapeHtml(frame.page.text)}</pre>`;
    parts.push(`<section data-braizer-frame="${frame.frameId}"><h2>${escapeHtml(title)}</h2>${body}</section>`);
    texts.push(frame.page.text);
  }
  const block = parts.join("\n");
  const html = /<\/body>/i.test(main.html)
    ? main.html.replace(/<\/body>/i, `\n${block}\n</body>`)
    : `${main.html}\n${block}`;
  const canvas = mergeCanvasSummaries([
    { canvas: main.canvas },
    ...frames.map(frame => ({ frameTitle: frame.page ? frame.page.title || frame.page.url : undefined, canvas: frame.page?.canvas }))
  ]);
  return { ...main, html, text: texts.filter(Boolean).join("\n\n"), canvas };
}

function mergeCanvasSummaries(entries: Array<{ frameTitle?: string; canvas?: CanvasSummary }>): CanvasSummary | undefined {
  let count = 0;
  let domTextLength = 0;
  let largest: CanvasLargest | undefined;
  for (const entry of entries) {
    const summary = entry.canvas;
    if (!summary) continue;
    count += summary.count;
    domTextLength += summary.domTextLength;
    if (summary.largest && (!largest || summary.largest.width * summary.largest.height > largest.width * largest.height)) {
      largest = { ...summary.largest, ...(entry.frameTitle ? { frameTitle: entry.frameTitle } : {}) };
    }
  }
  return count > 0 ? { count, largest, domTextLength } : undefined;
}

function formatCanvasNote(summary: CanvasSummary, target: "result" | "snapshot"): string {
  const plural = summary.count === 1 ? "canvas" : "canvases";
  let text = `${summary.count} visible ${plural}`;
  const largest = summary.largest;
  if (largest) {
    const ratio = largest.viewportWidth > 0 && largest.viewportHeight > 0
      ? (largest.width * largest.height) / (largest.viewportWidth * largest.viewportHeight)
      : 0;
    const percent = ratio >= 1
      ? "larger than the viewport"
      : ratio < 0.01
        ? "less than 1% of the viewport"
        : `about ${Math.round(ratio * 100)}% of the viewport`;
    let detail = `${largest.width}×${largest.height} (${percent}`;
    if (largest.label) detail += `; ${largest.labelSource ?? "label"} ${JSON.stringify(largest.label)}`;
    if (largest.frameTitle) detail += `; in iframe ${JSON.stringify(largest.frameTitle.slice(0, 80))}`;
    detail += ")";
    text += `; largest ${detail}`;
  }
  return `${text}. Text drawn on a canvas is not included in this ${target}. Visible DOM text: about ${summary.domTextLength.toLocaleString("en-US")} characters.`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// D-0016: every frame renders its own snapshot; iframe placeholders are replaced here.
async function observePage(input: TabTarget): Promise<PageSnapshot> {
  const tab = await getSettledTab(input, "browser.observe");
  const frameIds = await ensureContentScript(tab.id);
  const snapshotId = await nextSnapshotId();
  const frames: Record<string, number> = { "": 0 };
  const prefixOf = new Map<number, string>([[0, ""]]);
  frameIds.filter(frameId => frameId !== 0).forEach((frameId, index) => {
    frames[`F${index + 1}`] = frameId;
    prefixOf.set(frameId, `F${index + 1}`);
  });

  // Children must know their own frame id before parents probe them.
  await Promise.all(frameIds.map(frameId =>
    sendContentRequestToFrame(tab.id, frameId, { type: "browser.frame_id", payload: { frameId } }).catch(() => undefined)));
  const results = new Map<number, FrameSnapshotResult>();
  await Promise.all(frameIds.map(async frameId => {
    try {
      results.set(frameId, await sendContentRequestToFrame<FrameSnapshotResult>(tab.id, frameId, {
        type: "browser.observe",
        payload: { snapshotId, idPrefix: prefixOf.get(frameId) ?? "" }
      }));
    } catch (error) {
      if (frameId === 0) throw error;
    }
  }));
  const main = results.get(0);
  if (!main) throw new Error("Could not observe the page");

  const canvas = mergeCanvasSummaries([
    { canvas: main.canvas },
    ...frameIds.filter(frameId => frameId !== 0).map(frameId => {
      const result = results.get(frameId);
      return { frameTitle: result?.title || result?.url, canvas: result?.canvas };
    })
  ]);
  const canvasNote = canvas ? formatCanvasNote(canvas, "snapshot") : undefined;

  const used = new Set<number>([0]);
  const expand = (text: string, depth: number): string => text.replace(FRAME_TOKEN_PATTERN, (_line, indent: string, id: string) => {
    const frameId = Number(id);
    const frame = results.get(frameId);
    if (!frame || used.has(frameId) || depth > 8) return `${indent}- text: (frame content unavailable)`;
    used.add(frameId);
    const body = expand(frame.text, depth + 1);
    return body ? body.split("\n").map(line => `${indent}${line}`).join("\n") : `${indent}- text: (empty frame)`;
  });
  let text = expand(main.text, 0);
  let elementCount = 0;
  for (const frameId of used) elementCount += results.get(frameId)?.elementCount ?? 0;

  await chrome.storage.session.set({ [`${SNAPSHOT_KEY_PREFIX}${tab.id}`]: { snapshotId, tabId: tab.id, frames } satisfies StoredSnapshot });

  const headerLines = [`- page ${JSON.stringify(main.title ?? tab.title ?? "")} → ${main.url ?? tab.url ?? ""}`];
  if (canvasNote) headerLines.push(`- note: ${canvasNote}`);
  const header = headerLines.join("\n");
  text = text ? `${header}\n${text}` : header;
  const truncated = text.length > MAX_SNAPSHOT_LENGTH;
  if (truncated) text = `${text.slice(0, MAX_SNAPSHOT_LENGTH)}\n- text: (snapshot truncated)`;
  return { snapshotId, format: "braiser-aria", text, meta: { elementCount, frameCount: used.size, truncated } };
}

// D-0033: observes of different tabs can run at the same time; one at a time here keeps ids unique.
let snapshotCounterChain: Promise<unknown> = Promise.resolve();
function nextSnapshotId(): Promise<string> {
  const next = snapshotCounterChain.then(async () => {
    const { braiserSnapshotCounter = 0 } = await chrome.storage.session.get("braiserSnapshotCounter") as { braiserSnapshotCounter?: number };
    await chrome.storage.session.set({ braiserSnapshotCounter: braiserSnapshotCounter + 1 });
    return `S${braiserSnapshotCounter + 1}`;
  });
  snapshotCounterChain = next.catch(() => undefined);
  return next;
}

async function resolveSnapshotFrame(snapshotId: string, elementId: string): Promise<{ tabId: number; frameId: number } | string> {
  const match = ELEMENT_ID_PATTERN.exec(elementId);
  if (!match) return `Element id ${elementId} is not valid. Use an id such as E3 or F1E3 from browser.observe.`;
  // D-0033: the latest snapshot of each tab stays usable; the snapshot says which tab it belongs to.
  const all = await chrome.storage.session.get(null) as Record<string, unknown>;
  const stored = Object.entries(all)
    .filter(([key]) => key.startsWith(SNAPSHOT_KEY_PREFIX))
    .map(([, value]) => value as StoredSnapshot)
    .find(candidate => candidate?.snapshotId === snapshotId);
  if (!stored) return `Snapshot ${snapshotId} is not active. Please call browser.observe again.`;
  const frameId = stored.frames[match[1] ?? ""];
  if (frameId === undefined) return `Element ${elementId} is not in snapshot ${snapshotId}.`;
  return { tabId: stored.tabId, frameId };
}

// D-0014: report success plus coarse changes; page text is never included.
async function actOnPage(input: BrowserActInput): Promise<BrowserActResult> {
  if (!input || typeof input.snapshotId !== "string" || typeof input.elementId !== "string") {
    return { ok: false, error: "invalid_input", message: "browser.act requires snapshotId and elementId.", snapshotValid: false };
  }
  const target = await resolveSnapshotFrame(input.snapshotId, input.elementId);
  if (typeof target === "string") return { ok: false, error: "invalid_snapshot", message: target, snapshotValid: false };
  const tab = await getBraisedTabById(target.tabId).catch(() => undefined);
  if (!tab) return { ok: false, error: "invalid_snapshot", message: "The tab of this snapshot was closed or left the Braised group. Call browser.list_tabs.", snapshotValid: false };

  const before = await collectInventory(tab.id, input.snapshotId);
  const newTabs: Array<{ tabId: number; url: string }> = [];
  const downloads: string[] = [];
  const createdTabs: chrome.tabs.Tab[] = [];
  const onTab = (created: chrome.tabs.Tab) => { if (created.id !== undefined) createdTabs.push(created); };
  const onDownload = (item: chrome.downloads.DownloadItem) => { downloads.push(item.finalUrl || item.url); };
  if (input.action === "click" || input.action === "toggle") {
    // D-0026: lets the content script take over what the click opens; without it, it is just blocked.
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [target.frameId] },
      world: "MAIN",
      func: installWindowOpenShim,
      args: [WINDOW_OPEN_EVENT]
    }).catch(() => undefined);
  }
  chrome.tabs.onCreated.addListener(onTab);
  chrome.downloads.onCreated.addListener(onDownload);
  try {
    const result = await sendContentRequestToFrame<ContentActResult>(tab.id, target.frameId, { type: "browser.act", payload: input });
    if (!result.ok) return { ...result, snapshotValid: result.error !== "invalid_snapshot" && result.error !== "stale_element" };
    await waitForPageToSettle(tab.id);
  } finally {
    chrome.tabs.onCreated.removeListener(onTab);
    chrome.downloads.onCreated.removeListener(onDownload);
  }

  const afterTab = await chrome.tabs.get(tab.id);
  const after = await collectInventory(tab.id, input.snapshotId);
  const changes: BrowserActChanges = {};
  const navigated = !after.hasSnapshot || afterTab.url !== tab.url;
  if (navigated) changes.navigated = true;
  if (afterTab.url !== tab.url) changes.url = afterTab.url ?? "";
  if (afterTab.title !== tab.title) changes.title = afterTab.title ?? "";
  // D-0026 opens new tabs with openerTabId. D-0024: a tab Chrome itself opens from a target=_blank link
  // has no openerTabId but lands in the source tab's group, which tells it apart from the author's tabs.
  for (const created of createdTabs) {
    const current = await chrome.tabs.get(created.id!).catch(() => undefined);
    // D-0033: acts can run in several tabs at once; a tab opened from another tab is not ours.
    const fromThisTab = created.openerTabId === tab.id
      || (created.openerTabId === undefined && tab.groupId !== -1 && current?.groupId === tab.groupId);
    if (fromThisTab) newTabs.push({ tabId: created.id!, url: current?.pendingUrl || current?.url || created.pendingUrl || created.url || "" });
  }
  if (newTabs.length) changes.newTabs = newTabs;
  if (downloads.length) changes.downloads = downloads;
  // After a new document loads, listing every old element as removed is noise; navigation is the change.
  if (after.hasSnapshot) {
    const diff = diffInventories(before.items, after.items);
    if (diff.addedCount) { changes.added = diff.added; changes.addedCount = diff.addedCount; }
    if (diff.removedCount) { changes.removed = diff.removed; changes.removedCount = diff.removedCount; }
  }
  return { ok: true, snapshotValid: after.hasSnapshot, changes };
}

// D-0039: send one trusted key press to the page's focused element, for site shortcuts.
const PRESS_KEY_MODIFIER_BITS: Record<PressKeyModifier, number> = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

function defaultCodeForKey(key: string): string {
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  if (key === " ") return "Space";
  return key;
}

async function pressKey(input: BrowserPressKeyInput): Promise<BrowserPressKeyResult> {
  const tab = await getBraisedTabById(requireTabId(input, "browser.press_key"));
  if (typeof input.key !== "string" || !input.key) throw new Error("browser.press_key requires a non-empty key string");
  if (input.code !== undefined && typeof input.code !== "string") throw new Error("browser.press_key code must be a string when provided");
  const modifiers = input.modifiers ?? [];
  if (!Array.isArray(modifiers)) throw new Error("browser.press_key modifiers must be an array");
  let modifierBits = 0;
  for (const modifier of modifiers) {
    const bit = PRESS_KEY_MODIFIER_BITS[modifier];
    if (!bit) throw new Error(`Unsupported modifier: ${String(modifier)}`);
    modifierBits |= bit;
  }
  const code = input.code || defaultCodeForKey(input.key);
  await withDebuggerSession(tab.id, async (target) => {
    const event = { key: input.key, code, modifiers: modifierBits };
    await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", { type: "rawKeyDown", ...event });
    await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", { type: "keyUp", ...event });
  });
  await waitForPageToSettle(tab.id);
  return { ok: true };
}

// D-0037: Chrome exposes an autofilled password only after a trusted user input. F13 has no default
// action, so a real key press grants activation without touching the page; wait for that transient
// activation to expire so the following synthetic click still cannot open popups or new windows.
async function activatePage(input: TabTarget): Promise<BrowserActivatePageResult> {
  const tab = await getBraisedTabById(requireTabId(input, "browser.activate_page"));
  const start = Date.now();
  await withDebuggerSession(tab.id, async (target) => {
    const key = { key: "F13", code: "F13", windowsVirtualKeyCode: 124, nativeVirtualKeyCode: 124 };
    await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", { type: "rawKeyDown", ...key });
    await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", { type: "keyUp", ...key });

    let sawActive = false;
    let unsupported = false;
    const deadline = start + 10000;
    while (Date.now() < deadline) {
      const result = await chrome.debugger.sendCommand(target, "Runtime.evaluate", {
        expression: "navigator.userActivation ? navigator.userActivation.isActive : null",
        returnByValue: true
      }) as CdpEvaluateResult;
      const active = result.result?.value;
      if (active === null || active === undefined) { unsupported = true; break; }
      if (active === true) sawActive = true;
      if (active === false && sawActive) break;
      if (active === false && !sawActive && Date.now() - start > 1500) {
        throw new Error("The page did not report user activation after the key press.");
      }
      await delay(100);
    }
    if (unsupported) {
      const remaining = 5300 - (Date.now() - start);
      if (remaining > 0) await delay(remaining);
    } else if (!sawActive) {
      throw new Error("The page did not report user activation after the key press.");
    }
  });
  return { ok: true, waitedMs: Date.now() - start };
}

// D-0026: in the background, next to the source tab and in its group, so Chrome neither brings it
// to the front nor activates the window. Only for an Agent click in a Braised tab.
async function openTabFromClick(source: chrome.tabs.Tab | undefined, url: unknown): Promise<void> {
  if (source?.id === undefined || source.groupId === undefined || source.groupId === -1) throw new Error("Not a Braised tab");
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) throw new Error("Only web pages are opened");
  const group = await chrome.tabGroups.get(source.groupId);
  if (group.title !== TARGET_TAB_GROUP_TITLE) throw new Error("Not a Braised tab");
  const tab = assertTabId(await chrome.tabs.create({
    windowId: source.windowId,
    index: source.index + 1,
    url,
    active: false,
    openerTabId: source.id
  }));
  if (tab.groupId !== source.groupId) await chrome.tabs.group({ groupId: source.groupId, tabIds: [tab.id] });
}

async function collectInventory(tabId: number, snapshotId: string): Promise<{ items: string[]; hasSnapshot: boolean }> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const frameIds = await ensureContentScript(tabId);
      const results = await Promise.all(frameIds.map(frameId =>
        sendContentRequestToFrame<ContentInventory>(tabId, frameId, { type: "browser.inventory", payload: { snapshotId } })
          .then(result => ({ frameId, result }))
          .catch(() => undefined)));
      const main = results.find(entry => entry?.frameId === 0);
      if (!main) throw new Error("main frame unavailable");
      return { items: results.flatMap(entry => entry?.result.items ?? []), hasSnapshot: main.result.hasSnapshot };
    } catch {
      await delay(300);
    }
  }
  return { items: [], hasSnapshot: false };
}

// Gives the page a moment to react; waits for a started navigation to finish (bounded).
async function waitForPageToSettle(tabId: number): Promise<void> {
  await delay(400);
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    if (!tab || (tab.status !== "loading" && !tab.pendingUrl)) break;
    await delay(200);
  }
  await delay(100);
}

async function uploadFiles(input: BrowserUploadInput): Promise<BrowserUploadResult> {
  if (
    !input ||
    typeof input.snapshotId !== "string" ||
    typeof input.elementId !== "string" ||
    !Array.isArray(input.files) ||
    input.files.length === 0 ||
    input.files.some((file) => typeof file !== "string" || !file)
  ) {
    return uploadFailure("invalid_input", "browser.upload requires snapshotId, elementId, and one or more file paths.");
  }

  const located = await resolveSnapshotFrame(input.snapshotId, input.elementId);
  if (typeof located === "string") return uploadFailure("invalid_snapshot", located);
  const tab = await getBraisedTabById(located.tabId).catch(() => undefined);
  if (!tab) return uploadFailure("invalid_snapshot", "The tab of this snapshot was closed or left the Braised group. Call browser.list_tabs.");
  await ensureContentScript(tab.id);

  try {
    return await withDebuggerSession(tab.id, async (target) => {
      const objectId = await findSnapshotElementObject(target, input.snapshotId, input.elementId);
      if (!objectId) {
        return uploadFailure(
          "stale_element",
          `Element ${input.elementId} is not available in snapshot ${input.snapshotId}. Please call browser.observe again.`
        );
      }

      try {
        const validation = await chrome.debugger.sendCommand(target, "Runtime.callFunctionOn", {
          objectId,
          functionDeclaration: `function(fileCount) {
            if (!(this instanceof HTMLInputElement) || this.type !== "file") {
              return { ok: false, error: "element_not_file_input", message: "Target element is not an input[type=file]." };
            }
            if (!this.isConnected) {
              return { ok: false, error: "stale_element", message: "Target file input is no longer connected." };
            }
            if (this.matches(":disabled") || this.getAttribute("aria-disabled") === "true") {
              return { ok: false, error: "element_disabled", message: "Target file input is disabled." };
            }
            if (fileCount > 1 && !this.multiple) {
              return { ok: false, error: "multiple_files_not_allowed", message: "Target file input does not allow multiple files." };
            }
            return { ok: true };
          }`,
          arguments: [{ value: input.files.length }],
          returnByValue: true,
          silent: true
        }) as CdpCallFunctionResult;
        const result = validation.result?.value as {
          ok?: boolean;
          error?: string;
          message?: string;
        } | undefined;
        if (!result?.ok) {
          return uploadFailure(
            result?.error ?? "invalid_upload_target",
            result?.message ?? "Target element cannot accept these files."
          );
        }

        await chrome.debugger.sendCommand(target, "DOM.setFileInputFiles", {
          objectId,
          files: input.files
        });

        return {
          ok: true,
          status: "files_selected",
          fileCount: input.files.length,
          targetUrl: tab.url ?? "",
          shouldObserveAgain: true
        };
      } finally {
        await chrome.debugger.sendCommand(target, "Runtime.releaseObject", { objectId })
          .catch(() => undefined);
      }
    });
  } catch (error) {
    return uploadFailure(
      "execution_failed",
      error instanceof Error ? error.message : String(error)
    );
  }
}

function uploadFailure(error: string, message: string): BrowserUploadResult {
  return {
    ok: false,
    error,
    message,
    shouldObserveAgain: true
  };
}

async function injectDebugJs(input: DebugInjectJsInput): Promise<DebugInjectJsResult> {
  if (!input || typeof input.script !== "string" || !input.script.trim()) {
    throw new Error("debug.inject_js requires a non-empty script string");
  }

  const tab = await getBraisedTabById(requireTabId(input, "debug.inject_js"));
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    world: "MAIN",
    func: async (script: string) => {
      try {
        const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as {
          new (source: string): () => Promise<unknown>;
        };
        const value = await new AsyncFunction(script)();
        return { ok: true as const, value: JSON.parse(JSON.stringify(value ?? null)) as unknown };
      } catch (error) {
        return { ok: false as const, error: error instanceof Error ? error.message : String(error) };
      }
    },
    args: [input.script]
  });

  const outcome = injection?.result as { ok?: boolean; value?: unknown; error?: string } | undefined;
  if (!outcome) {
    return {
      ok: false,
      error: "debug.inject_js could not run in this page; the page may block script injection. Use debug.cdp_command with Runtime.evaluate."
    };
  }
  if (outcome.ok !== true) {
    return {
      ok: false,
      error: outcome.error ?? "debug.inject_js failed in this page; the page may block script injection. Use debug.cdp_command with Runtime.evaluate."
    };
  }
  return {
    ok: true,
    result: outcome.value
  };
}

async function sendDebugCdpCommand(input: DebugCdpCommandInput): Promise<DebugCdpCommandResult> {
  if (!input || typeof input.method !== "string" || !input.method.trim()) {
    throw new Error("debug.cdp_command requires a non-empty method string");
  }

  if (
    input.params !== undefined &&
    (!input.params || typeof input.params !== "object" || Array.isArray(input.params))
  ) {
    throw new Error("debug.cdp_command params must be an object when provided");
  }

  const tab = await getBraisedTabById(requireTabId(input, "debug.cdp_command"));
  const result = await withDebuggerSession(tab.id, (target) =>
    chrome.debugger.sendCommand(
      target,
      input.method,
      input.params ?? {}
    )
  );

  return {
    ok: true,
    result: JSON.parse(JSON.stringify(result ?? null)) as unknown
  };
}

// browser.upload: each frame's content script lives in its own isolated world; try them all.
async function findSnapshotElementObject(
  target: chrome.debugger.Debuggee,
  snapshotId: string,
  elementId: string
): Promise<string | null> {
  const contexts: CdpExecutionContextDescription[] = [];
  const onEvent = (source: chrome.debugger.Debuggee, method: string, params?: unknown) => {
    if (source.tabId !== target.tabId || method !== "Runtime.executionContextCreated") return;
    const context = (params as { context?: CdpExecutionContextDescription } | undefined)?.context;
    if (typeof context?.id === "number") contexts.push(context);
  };

  chrome.debugger.onEvent.addListener(onEvent);
  try {
    await chrome.debugger.sendCommand(target, "Runtime.enable");
    await delay(50);
    const isolated = contexts.filter((context) => context.auxData?.isDefault === false);
    for (const context of isolated.length ? isolated : contexts) {
      try {
        const resolved = await chrome.debugger.sendCommand(target, "Runtime.evaluate", {
          expression: `globalThis.${CDP_BRIDGE_GLOBAL}?.getSnapshotElement(${JSON.stringify(snapshotId)}, ${JSON.stringify(elementId)}) ?? null`,
          contextId: context.id,
          returnByValue: false,
          silent: true
        }) as CdpEvaluateResult;
        if (resolved.result?.objectId) return resolved.result.objectId;
      } catch {
        // The context may belong to a frame that navigated away.
      }
    }
    return null;
  } finally {
    chrome.debugger.onEvent.removeListener(onEvent);
    // D-0033: a live tab keeps its session; Runtime.enable reports existing contexts only when it was off.
    await chrome.debugger.sendCommand(target, "Runtime.disable").catch(() => undefined);
  }
}

async function withDebuggerSession<T>(
  tabId: number,
  callback: (target: chrome.debugger.Debuggee) => Promise<T>
): Promise<T> {
  const target: chrome.debugger.Debuggee = { tabId };
  // D-0033: a live tab already has Braiser's session; Chrome allows only one per extension and tab.
  if (liveTabs.has(tabId)) return callback(target);
  let attached = false;

  try {
    await chrome.debugger.attach(target, "1.3");
    attached = true;
    return await callback(target);
  } finally {
    if (attached) {
      await chrome.debugger.detach(target).catch(() => undefined);
    }
  }
}

async function livePaused(): Promise<boolean> {
  return (await chrome.storage.session.get(LIVE_PAUSED_KEY))[LIVE_PAUSED_KEY] === true;
}

async function keepTabLive(tabId: number): Promise<boolean> {
  if (liveTabs.has(tabId)) return true;
  if (await livePaused()) return false;
  const target: chrome.debugger.Debuggee = { tabId };
  // Fails if a session is already attached, e.g. Braiser's own from before a worker restart;
  // the command below then tells whether the session is Braiser's.
  await chrome.debugger.attach(target, "1.3").catch(() => undefined);
  try {
    await chrome.debugger.sendCommand(target, "Emulation.setFocusEmulationEnabled", { enabled: true });
  } catch {
    return false;
  }
  liveTabs.add(tabId);
  await muteForBraiser(tabId);
  await delay(FIRST_LIVE_PAINT_MS);
  return true;
}

async function keepBraisedTabsLive(): Promise<void> {
  const tabs = await getBraisedTabs().catch(() => [] as ActiveChromeTab[]);
  const braised = new Set(tabs.map(tab => tab.id));
  await Promise.all(tabs.map(tab => keepTabLive(tab.id).catch(() => false)));
  // A tab the author dragged out of the group is theirs again.
  for (const tabId of [...liveTabs]) {
    if (braised.has(tabId)) continue;
    liveTabs.delete(tabId);
    await chrome.debugger.detach({ tabId }).catch(() => undefined);
    await unmuteIfBraiserMuted(tabId);
  }
}

// D-0033: a live tab thinks it is in front, so a video or sound would start playing; keep it quiet.
// A tab Chrome shows in its window is left alone: the author may be watching it.
async function muteForBraiser(tabId: number): Promise<void> {
  const tab = await chrome.tabs.get(tabId).catch(() => undefined);
  if (!tab || tab.active || tab.mutedInfo?.muted) return;
  await chrome.tabs.update(tabId, { muted: true }).catch(() => undefined);
  await chrome.storage.session.set({ [`${MUTED_KEY_PREFIX}${tabId}`]: true });
}

async function unmuteIfBraiserMuted(tabId: number): Promise<void> {
  const key = `${MUTED_KEY_PREFIX}${tabId}`;
  if ((await chrome.storage.session.get(key))[key] !== true) return;
  await chrome.storage.session.remove(key);
  await chrome.tabs.update(tabId, { muted: false }).catch(() => undefined);
}

async function forgetTab(tabId: number): Promise<void> {
  liveTabs.delete(tabId);
  await chrome.storage.session.remove([`${SNAPSHOT_KEY_PREFIX}${tabId}`, `${MUTED_KEY_PREFIX}${tabId}`]);
}

chrome.debugger.onDetach.addListener((source, reason) => {
  if (source.tabId === undefined) return;
  liveTabs.delete(source.tabId);
  // The author clicked Cancel on the debugging bar: stop keeping tabs live until the extension reloads.
  if (reason === "canceled_by_user") void chrome.storage.session.set({ [LIVE_PAUSED_KEY]: true });
});
chrome.tabs.onCreated.addListener(() => {
  void keepBraisedTabsLive().catch(() => undefined);
});
chrome.tabs.onUpdated.addListener((_tabId, info) => {
  if (info.groupId !== undefined) void keepBraisedTabsLive().catch(() => undefined);
});
// The author switched to the tab, so they should hear it.
chrome.tabs.onActivated.addListener(({ tabId }) => {
  void unmuteIfBraiserMuted(tabId).catch(() => undefined);
});
chrome.tabs.onRemoved.addListener((tabId) => {
  void forgetTab(tabId).catch(() => undefined);
});
chrome.tabGroups.onUpdated.addListener(() => {
  void keepBraisedTabsLive().catch(() => undefined);
});
void keepBraisedTabsLive().catch(() => undefined);

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

// Always address one frame: without frameId, Chrome delivers to every frame and takes the first reply.
async function sendContentRequestToFrame<T>(tabId: number, frameId: number, message: ContentRequest): Promise<T> {
  const response = await chrome.tabs.sendMessage(tabId, message, { frameId }) as {
    ok: boolean;
    result?: T;
    error?: string;
  } | undefined;

  if (!response?.ok) {
    throw new Error(response?.error ?? "Content script request failed");
  }

  return response.result as T;
}

// Injects the content script into frames that do not have it yet and returns the reachable frame ids.
async function ensureContentScript(tabId: number): Promise<number[]> {
  const probes = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => !!(globalThis as { __braiserContentState?: { listenerInstalled?: boolean } }).__braiserContentState?.listenerInstalled
  }).catch(() => [] as chrome.scripting.InjectionResult<boolean>[]);
  const frameIds = probes.map((probe) => probe.frameId);
  const missing = probes.filter((probe) => probe.result !== true).map((probe) => probe.frameId);
  if (!frameIds.includes(0)) {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["dist/content.js"] });
    return [0];
  }
  if (missing.length) {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: missing }, files: ["dist/content.js"] })
      .catch(() => undefined);
  }
  return frameIds;
}

// D-0035: the background service worker owns the daemon connection. A 20 s keepalive keeps the
// worker alive while connected; chrome.alarms wakes it again after sleep or a dropped socket.
let bridgeSocket: WebSocket | null = null;
let keepaliveTimer: ReturnType<typeof setInterval> | undefined;
let keepaliveProbeTimer: ReturnType<typeof setTimeout> | undefined;
let lastKeepaliveAck = 0;

function setConnectionState(state: PopupStatus["connectionState"]): void {
  void chrome.storage.local.set({ connectionState: state });
}

function connectBridge(): void {
  if (bridgeSocket?.readyState === WebSocket.CONNECTING || bridgeSocket?.readyState === WebSocket.OPEN) return;
  setConnectionState("connecting");
  const socket = new WebSocket(BRAISER_WS_URL);
  bridgeSocket = socket;

  socket.addEventListener("open", () => {
    if (bridgeSocket !== socket) return;
    lastKeepaliveAck = Date.now();
    setConnectionState("connected");
    startKeepalive(socket);
  });

  socket.addEventListener("close", () => {
    if (bridgeSocket === socket) bridgeSocket = null;
    stopKeepalive();
    stopProbe();
    setConnectionState("offline");
    scheduleReconnectSoon();
  });

  socket.addEventListener("error", () => {
    socket.close();
  });

  socket.addEventListener("message", (event) => {
    if (bridgeSocket !== socket) return;
    void handleBridgeMessage(socket, String(event.data));
  });
}

function startKeepalive(socket: WebSocket): void {
  stopKeepalive();
  keepaliveTimer = setInterval(() => {
    if (bridgeSocket === socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "keepalive" }));
    }
  }, KEEPALIVE_INTERVAL_MS);
}

function stopKeepalive(): void {
  if (keepaliveTimer !== undefined) {
    clearInterval(keepaliveTimer);
    keepaliveTimer = undefined;
  }
}

function stopProbe(): void {
  if (keepaliveProbeTimer !== undefined) {
    clearTimeout(keepaliveProbeTimer);
    keepaliveProbeTimer = undefined;
  }
}

// A sleeping computer can leave the socket OPEN but dead. The alarm probes it; if the daemon does
// not answer the keepalive within a few seconds, close it so the normal reconnect path runs.
function probeBridge(socket: WebSocket): void {
  if (socket.readyState !== WebSocket.OPEN) {
    connectBridge();
    return;
  }
  const started = Date.now();
  socket.send(JSON.stringify({ type: "keepalive" }));
  stopProbe();
  keepaliveProbeTimer = setTimeout(() => {
    keepaliveProbeTimer = undefined;
    if (bridgeSocket === socket && lastKeepaliveAck < started) socket.close();
  }, KEEPALIVE_ACK_TIMEOUT_MS);
}

async function handleBridgeMessage(socket: WebSocket, raw: string): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    socket.close(1003, "Invalid extension request");
    return;
  }
  if (parsed && typeof parsed === "object" && (parsed as { type?: unknown }).type === "keepalive") {
    lastKeepaliveAck = Date.now();
    stopProbe();
    return;
  }
  const request = parsed as ExtensionRequest;
  if (!request || typeof request.id !== "string") {
    socket.close(1003, "Invalid extension request");
    return;
  }

  try {
    const result = await handleExtensionRequest(request);
    sendBridgeResponse(socket, { id: request.id, ok: true, result });
  } catch (error) {
    sendBridgeResponse(socket, { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

function sendBridgeResponse(socket: WebSocket, response: ExtensionResponse): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(response));
}

function ensureReconnectAlarm(): void {
  chrome.alarms.get(RECONNECT_ALARM_NAME, (alarm) => {
    if (!alarm) chrome.alarms.create(RECONNECT_ALARM_NAME, { periodInMinutes: RECONNECT_ALARM_PERIOD_MINUTES });
  });
}

// D-0035: retry soon while the worker is alive; the periodic alarm is the backstop after sleep.
function scheduleReconnectSoon(): void {
  chrome.alarms.create(RECONNECT_ALARM_NAME, {
    when: Date.now() + 1500,
    periodInMinutes: RECONNECT_ALARM_PERIOD_MINUTES
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== RECONNECT_ALARM_NAME) return;
  ensureReconnectAlarm();
  if (bridgeSocket?.readyState === WebSocket.OPEN) probeBridge(bridgeSocket);
  else connectBridge();
});
chrome.runtime.onStartup.addListener(() => {
  ensureReconnectAlarm();
  connectBridge();
});
chrome.runtime.onInstalled.addListener(() => {
  ensureReconnectAlarm();
  connectBridge();
});
ensureReconnectAlarm();
connectBridge();

chrome.runtime.onMessage.addListener((message: PopupRequest | ContentOpenNewTabRequest, sender, sendResponse) => {
  void handleRuntimeRequest(message, sender)
    .then((result) => sendResponse({ ok: true, result }))
    .catch((error: unknown) => {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : String(error)
      });
    });
  return true;
});

async function handleRuntimeRequest(
  message: PopupRequest | ContentOpenNewTabRequest,
  sender: chrome.runtime.MessageSender
): Promise<PopupStatus | PopupTabInfo | ReadablePage | PageSnapshot | unknown> {
  if (message.type === "content.open_new_tab") {
    return openTabFromClick(sender.tab, message.url);
  }

  return handlePopupRequest(message);
}

// D-0033: the popup's download buttons work on the page the author is looking at.
async function getAuthorTab(): Promise<ActiveChromeTab> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || typeof tab.id !== "number") throw new Error("No current tab");
  return tab as ActiveChromeTab;
}

async function isBraised(tabId: number): Promise<boolean> {
  return (await getBraisedTabs().catch(() => [] as ActiveChromeTab[])).some(candidate => candidate.id === tabId);
}

async function readAuthorTab<T>(read: (tabId: number) => Promise<T>): Promise<T> {
  const tab = await getAuthorTab();
  if (await isBraised(tab.id)) return read(tab.id);
  throw new Error("当前页面不在 Braised 组里：把它拖进 Braised 组再下载");
}

async function handlePopupRequest(
  message: PopupRequest
): Promise<PopupStatus | PopupTabInfo | ReadablePage | PageSnapshot> {
  switch (message.type) {
    case "popup.get_status":
      const { connectionState = "offline" } = await chrome.storage.local.get("connectionState") as {
        connectionState?: PopupStatus["connectionState"];
      };
      return {
        extensionConnected: connectionState === "connected",
        connectionState,
        websocketUrl: BRAISER_WS_URL
      };
    case "popup.get_current_tab": {
      const tab = await getAuthorTab();
      return { title: tab.title ?? "", url: tab.url ?? "", braised: await isBraised(tab.id) };
    }
    case "popup.get_runtime_dom":
      return readAuthorTab((tabId) => extractReadablePage({ tabId }));
    case "popup.get_observed_output":
      return readAuthorTab((tabId) => observePage({ tabId }));
    default:
      throw new Error("Unsupported popup request");
  }
}
