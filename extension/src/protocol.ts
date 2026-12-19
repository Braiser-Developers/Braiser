export const BRAISER_WS_URL = "ws://127.0.0.1:17832";

export type ExtensionRequestType =
  | "browser.list_tabs"
  | "browser.create_tab"
  | "browser.open_tab"
  | "browser.close_tab"
  | "browser.show_tab"
  | "browser.download"
  | "browser.upload"
  | "page.extract_readable_text"
  | "browser.observe"
  | "browser.act"
  | "browser.activate_page"
  | "browser.press_key"
  | "debug.inject_js"
  | "debug.cdp_command"
  | "extension.info";

export interface ExtensionRequest {
  id: string;
  type: ExtensionRequestType;
  payload?: unknown;
}

export interface ExtensionResponse<T = unknown> {
  id: string;
  ok: boolean;
  result?: T;
  error?: string;
}

export interface BrowserTabInfo {
  tabId: number;
  title: string;
  url: string;
  /** Where the tab is navigating to before the new document commits; absent when it is not navigating. */
  pendingUrl?: string;
  windowId: number;
  index: number;
  /** Whether Chrome shows this tab in its window (the author's view). */
  active: boolean;
  /** D-0022: the tab is still loading its document. */
  loading: boolean;
  /** D-0033: Braiser keeps the tab rendering as if it were in front, although it stays in the background. */
  live: boolean;
}

export interface BrowserTabList {
  tabs: BrowserTabInfo[];
  /** D-0033: the author cancelled Chrome's debugging bar, so Braiser stopped keeping tabs live. */
  livePaused?: true;
}

/** D-0033: reads and debug calls name the Braised tab they work on; there is no shared focus. */
export interface TabTarget {
  tabId: number;
}

/** What the toolbar popup shows: the tab the author is looking at, if it is a Braised tab. */
export interface PopupTabInfo {
  title: string;
  url: string;
  braised: boolean;
}

export interface BrowserCreateTabInput {
  url?: string;
  active?: boolean;
}

export interface BrowserOpenTabInput {
  tabId?: number;
  url: string;
  active?: boolean;
}

export interface BrowserCloseTabInput {
  tabId: number;
}

export interface BrowserShowTabInput {
  tabId: number;
}

export type PressKeyModifier = "Alt" | "Control" | "Meta" | "Shift";

export interface BrowserPressKeyInput extends TabTarget {
  /** KeyboardEvent.key, e.g. "`", "Enter", "F5". */
  key: string;
  /** KeyboardEvent.code; inferred for single letters, digits and space when omitted. */
  code?: string;
  modifiers?: PressKeyModifier[];
}

export interface BrowserPressKeyResult {
  ok: boolean;
}

export interface BrowserActivatePageResult {
  ok: boolean;
  /** How long the call waited for Chrome's transient user activation to expire. */
  waitedMs: number;
}

export interface BrowserDownloadInput {
  /** Needed only to resolve a relative url against that tab's page. */
  tabId?: number;
  url: string;
  filename?: string;
  conflictAction?: "uniquify" | "overwrite" | "prompt";
  saveAs?: boolean;
}

export interface BrowserDownloadResult {
  downloadId: number;
  url: string;
  filename?: string;
  state?: string;
  danger?: string;
  mime?: string;
  totalBytes?: number;
}

export interface BrowserUploadInput {
  snapshotId: string;
  elementId: string;
  files: string[];
}

export interface BrowserUploadResult {
  ok: boolean;
  status?: "files_selected";
  fileCount?: number;
  targetUrl?: string;
  error?: string;
  message?: string;
  shouldObserveAgain: boolean;
}

export interface CanvasLargest {
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  /** aria-label or title of the canvas, if it has one. */
  label?: string;
  labelSource?: "aria-label" | "title";
  /** Set when the canvas is in an iframe rather than the main document. */
  frameTitle?: string;
}

export interface CanvasSummary {
  count: number;
  largest?: CanvasLargest;
  domTextLength: number;
}

export interface ReadablePage {
  title: string;
  url: string;
  html: string;
  /** Masked body innerHTML, used when this document is an iframe merged into another page. */
  bodyHtml?: string;
  text: string;
  /** Visible canvases found in this page (and its reachable iframes, once merged). */
  canvas?: CanvasSummary;
}

export interface PageSnapshot {
  snapshotId: string;
  format: "braiser-aria";
  text: string;
  meta: {
    elementCount: number;
    frameCount: number;
    truncated: boolean;
  };
}

export interface ContentObserveInput {
  snapshotId: string;
  idPrefix: string;
}

export interface FrameSnapshotResult {
  text: string;
  elementCount: number;
  title: string;
  url: string;
  canvas?: CanvasSummary;
}

export interface ContentInventory {
  items: string[];
  hasSnapshot: boolean;
}

export interface ContentActResult {
  ok: boolean;
  error?: string;
  message?: string;
}

export type ContentRequest =
  | { type: "browser.frame_id"; payload: { frameId: number } }
  | { type: "page.extract_readable_text"; payload?: undefined }
  | { type: "browser.observe"; payload: ContentObserveInput }
  | { type: "browser.inventory"; payload: { snapshotId?: string } }
  | { type: "browser.act"; payload: BrowserActInput };

// D-0026: sent by the content script when an Agent click opens a new tab.
export interface ContentOpenNewTabRequest {
  type: "content.open_new_tab";
  url: string;
}

export type BrowserActAction =
  | "click"
  | "input-text"
  | "select-option"
  | "toggle"
  | "focus"
  | "scroll-into-view";

export interface BrowserActInput {
  snapshotId: string;
  elementId: string;
  action: BrowserActAction;
  text?: string;
  clearFirst?: boolean;
  value?: string;
  checked?: boolean;
}

// D-0014: only success and coarse changes, no page text.
export interface BrowserActChanges {
  navigated?: true;
  url?: string;
  title?: string;
  newTabs?: Array<{ tabId: number; url: string }>;
  downloads?: string[];
  added?: string[];
  removed?: string[];
  addedCount?: number;
  removedCount?: number;
}

export interface BrowserActResult {
  ok: boolean;
  error?: string;
  message?: string;
  /** Whether element ids from this snapshot can still be used. */
  snapshotValid: boolean;
  changes?: BrowserActChanges;
}

export interface DebugInjectJsInput extends TabTarget {
  script: string;
}

export interface DebugInjectJsResult {
  ok: boolean;
  result?: unknown;
  error?: string;
}

export interface DebugCdpCommandInput extends TabTarget {
  method: string;
  params?: Record<string, unknown>;
}

export interface DebugCdpCommandResult {
  ok: boolean;
  result?: unknown;
}

export type PopupRequest =
  | { type: "popup.get_status" }
  | { type: "popup.get_current_tab" }
  | { type: "popup.get_runtime_dom" }
  | { type: "popup.get_observed_output" };

export interface PopupStatus {
  extensionConnected: boolean;
  connectionState: "connected" | "connecting" | "offline";
  websocketUrl: string;
}
