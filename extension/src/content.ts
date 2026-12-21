// Content script entry, bundled into a classic script by scripts/build-extension.mjs (D-0015).
// It runs in every frame; the background stitches frame snapshots together (D-0016).
import { isElementVisible } from "./vendor/playwright/injected/domUtils";
import { setOwnFrameId } from "./observe/frames";
import { buildFrameInventory, buildFrameSnapshot } from "./observe/snapshot";
import { SECRET_MASK, isSecretInput } from "./observe/secrets";
import { CLICK_ACTIVATION_MS, WINDOW_OPEN_EVENT } from "./new-tab";
import type {
  BrowserActInput,
  ContentActResult,
  ContentInventory,
  ContentObserveInput,
  ContentRequest,
  CanvasLargest,
  CanvasSummary,
  FrameSnapshotResult,
  ReadablePage
} from "./protocol";

const GLOBAL_KEY = "__braiserContentState";
const CDP_BRIDGE_KEY = "__braiserCdpBridge";

interface ContentState {
  listenerInstalled: boolean;
  snapshotId: string | null;
  registry: Map<string, Element>;
  /** D-0026: until this time, the first window.open counts as opened by the last Agent click. */
  newTabUntil?: number;
}

const globalState = globalThis as typeof globalThis & {
  [GLOBAL_KEY]?: ContentState;
  [CDP_BRIDGE_KEY]?: { version: 2; getSnapshotElement(snapshotId: string, elementId: string): Element | null };
};

const state: ContentState = globalState[GLOBAL_KEY] ??= { listenerInstalled: false, snapshotId: null, registry: new Map() };

// browser.upload resolves the target element through CDP in this isolated world.
globalState[CDP_BRIDGE_KEY] = {
  version: 2,
  getSnapshotElement(snapshotId, elementId) {
    if (state.snapshotId !== snapshotId) return null;
    const element = state.registry.get(elementId);
    return element?.isConnected ? element : null;
  }
};

if (!state.listenerInstalled) {
  chrome.runtime.onMessage.addListener((message: ContentRequest, _sender, sendResponse) => {
    Promise.resolve()
      .then(() => handleContentRequest(message))
      .then(result => sendResponse({ ok: true, result }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    return true;
  });
  document.addEventListener(WINDOW_OPEN_EVENT, event => {
    if (Date.now() >= (state.newTabUntil ?? 0)) return;
    const [url, target] = parseWindowOpenDetail((event as CustomEvent).detail);
    const newTab = newTabUrl(url, target || "_blank");
    if (!newTab) return;
    state.newTabUntil = 0;
    event.preventDefault();
    openInNewTab(newTab);
  });
  state.listenerInstalled = true;
}

function handleContentRequest(message: ContentRequest): unknown {
  switch (message.type) {
    case "browser.frame_id":
      setOwnFrameId(message.payload.frameId);
      return true;
    case "page.extract_readable_text":
      return extractReadablePage();
    case "browser.observe":
      return observeFrame(message.payload as ContentObserveInput);
    case "browser.inventory":
      return inventory(message.payload as { snapshotId?: string } | undefined);
    case "browser.act":
      return actOnElement(message.payload as BrowserActInput);
    default:
      throw new Error("Unsupported content request");
  }
}

function extractReadablePage(): ReadablePage {
  return {
    title: document.title,
    url: location.href,
    html: htmlWithoutSecrets(),
    bodyHtml: bodyWithoutSecrets(),
    text: document.body?.innerText ?? "",
    canvas: canvasSummary()
  };
}

// events/2026-12-20-tencent-docs-feedback: any visible canvas is enough to warn that canvas content was not read.
function visibleCanvases(): HTMLCanvasElement[] {
  const found: HTMLCanvasElement[] = [];
  const visit = (root: Document | ShadowRoot) => {
    for (const element of Array.from(root.querySelectorAll("*"))) {
      if (element instanceof HTMLCanvasElement) {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        if (rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0) {
          found.push(element);
        }
      }
      if (element.shadowRoot) visit(element.shadowRoot);
    }
  };
  visit(document);
  return found;
}

function canvasSummary(): CanvasSummary | undefined {
  const canvases = visibleCanvases();
  if (!canvases.length) return undefined;
  let largest: CanvasLargest | undefined;
  let largestArea = -1;
  for (const canvas of canvases) {
    const rect = canvas.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (area <= largestArea) continue;
    largestArea = area;
    const ariaLabel = canvas.getAttribute("aria-label")?.trim();
    const title = canvas.getAttribute("title")?.trim();
    const label = ariaLabel || title;
    largest = {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      ...(label ? { label: label.slice(0, 80), labelSource: ariaLabel ? "aria-label" as const : "title" as const } : {})
    };
  }
  return {
    count: canvases.length,
    largest,
    domTextLength: (document.body?.innerText ?? "").trim().length
  };
}

// D-0032: what is typed into a box is not in the HTML, but a value attribute written by the page is.
function carriesSecret(input: Element): boolean {
  return isSecretInput(input) && !!input.getAttribute("value");
}

function maskSecretsInClone(root: Element): Element {
  if (!Array.from(root.querySelectorAll("input[value]")).some(carriesSecret)) return root;
  const clone = root.cloneNode(true) as Element;
  for (const input of Array.from(clone.querySelectorAll("input[value]"))) {
    if (carriesSecret(input)) input.setAttribute("value", SECRET_MASK);
  }
  return clone;
}

function htmlWithoutSecrets(): string {
  return maskSecretsInClone(document.documentElement).outerHTML;
}

function bodyWithoutSecrets(): string {
  if (!document.body) return "";
  return maskSecretsInClone(document.body).innerHTML;
}

async function observeFrame(input: ContentObserveInput): Promise<FrameSnapshotResult> {
  if (!input || typeof input.snapshotId !== "string" || typeof input.idPrefix !== "string") {
    throw new Error("browser.observe requires snapshotId and idPrefix");
  }
  const snapshot = await buildFrameSnapshot(input.idPrefix);
  state.snapshotId = input.snapshotId;
  state.registry = snapshot.registry;
  return { text: snapshot.text, elementCount: snapshot.elementCount, title: document.title, url: location.href, canvas: canvasSummary() };
}

function inventory(input: { snapshotId?: string } | undefined): ContentInventory {
  return {
    items: buildFrameInventory(),
    hasSnapshot: !!input?.snapshotId && state.snapshotId === input.snapshotId
  };
}

// ---------------------------------------------------------------------------
// Controlled page actions
// ---------------------------------------------------------------------------

function actOnElement(input: BrowserActInput): ContentActResult {
  const checked = checkActTarget(input);
  if (!(checked instanceof Element)) return checked;
  try {
    executeAction(checked, input);
    return { ok: true };
  } catch (error) {
    return failure("execution_failed", error instanceof Error ? error.message : String(error));
  }
}

function checkActTarget(input: BrowserActInput): Element | ContentActResult {
  if (!input || !input.snapshotId || !input.elementId || !input.action) {
    throw new Error("browser.act requires snapshotId, elementId, and action");
  }
  if (state.snapshotId !== input.snapshotId) {
    return failure("invalid_snapshot", `Snapshot ${input.snapshotId} is not active. Please call browser.observe again.`);
  }
  const element = state.registry.get(input.elementId);
  if (!element || !element.isConnected) {
    return failure("stale_element", `Element ${input.elementId} no longer exists. Please call browser.observe again.`);
  }
  if (!isElementVisible(element)) {
    return failure("element_not_visible", `Element ${input.elementId} is not visible.`);
  }
  if (element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true") {
    return failure("element_disabled", `Element ${input.elementId} is disabled.`);
  }
  return element;
}

function executeAction(element: Element, input: BrowserActInput): void {
  switch (input.action) {
    case "click":
      clickElement(element as HTMLElement);
      return;
    case "input-text":
      inputText(element, input.text ?? "", input.clearFirst ?? true);
      return;
    case "select-option":
      selectOption(element, input.value ?? "");
      return;
    case "toggle":
      toggleElement(element, input.checked);
      return;
    case "focus":
      (element as HTMLElement).focus();
      return;
    case "scroll-into-view":
      element.scrollIntoView({ block: "center", inline: "center" });
      return;
    default:
      throw new Error(`Unsupported action: ${String(input.action)}`);
  }
}

function inputText(element: Element, text: string, clearFirst: boolean): void {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    element.focus();
    element.value = clearFirst ? text : `${element.value}${text}`;
    dispatchInputEvents(element);
    return;
  }
  if (element instanceof HTMLElement && element.isContentEditable) {
    element.focus();
    element.textContent = clearFirst ? text : `${element.textContent ?? ""}${text}`;
    dispatchInputEvents(element);
    return;
  }
  throw new Error("input-text is only supported for input, textarea, and contenteditable elements");
}

// The snapshot shows option labels, not values, so either is accepted.
function selectOption(element: Element, value: string): void {
  if (!(element instanceof HTMLSelectElement)) {
    throw new Error("select-option is only supported for select elements");
  }
  const options = Array.from(element.options);
  const option = options.find(candidate => candidate.value === value) ??
    options.find(candidate => candidate.label.trim() === value.trim() || candidate.text.trim() === value.trim());
  if (!option) throw new Error(`No option with value or label ${JSON.stringify(value)}`);
  element.value = option.value;
  dispatchInputEvents(element);
}

function toggleElement(element: Element, checked: boolean | undefined): void {
  if (element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type)) {
    const initial = element.checked;
    const desired = checked ?? !initial;
    if (initial === desired) return;
    // events/2026-12-21-toggle-checkboxes: act like a user click so page frameworks see the click
    // and change events they listen for; setting checked alone changes only the DOM property.
    if (element.type === "radio" && checked === false) {
      element.checked = false;
      dispatchInputEvents(element);
      return;
    }
    clickElement(element);
    if (element.checked !== desired) {
      throw new Error("The checkbox did not change state; the page may have prevented the click.");
    }
    return;
  }
  clickElement(element as HTMLElement);
}

// D-0026: element.click() here carries no user activation, so Chrome would block a window.open
// from the click, and a tab Chrome itself opens comes to the front and activates the whole window.
// So the extension opens it in a background tab instead: the first window.open within the click's
// activation (one popup per click, as Chrome allows) and target=_blank links. The background has
// installed the window.open shim in this frame's main world before the click.
function clickElement(element: HTMLElement): void {
  state.newTabUntil = Date.now() + CLICK_ACTIVATION_MS;
  // Added last, so it runs after the page's own handlers and sees whether they cancelled the link.
  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented) return;
    const link = event.composedPath().find((node): node is HTMLAnchorElement | HTMLAreaElement =>
      (node instanceof HTMLAnchorElement || node instanceof HTMLAreaElement) && node.hasAttribute("href"));
    if (!link || link.hasAttribute("download")) return;
    const newTab = newTabUrl(link.href, link.target || document.querySelector("base[target]")?.getAttribute("target") || "");
    if (!newTab) return;
    event.preventDefault();
    openInNewTab(newTab);
  };
  window.addEventListener("click", onClick);
  try {
    // events/2026-12-14-colab-menu-click: Closure menus act on mousedown/mouseup; element.click()
    // alone only dispatches click, so send the two events a real click would send first.
    const view = element.ownerDocument.defaultView;
    if (view) {
      const init: MouseEventInit = { bubbles: true, cancelable: true, composed: true, view, button: 0 };
      element.dispatchEvent(new view.MouseEvent("mousedown", init));
      element.dispatchEvent(new view.MouseEvent("mouseup", init));
    }
    element.click();
  } finally {
    window.removeEventListener("click", onClick);
  }
}

// The URL to open in a new tab, or null when the target is this page or one of its frames, or the
// URL is not a web page (left to the browser).
function newTabUrl(rawUrl: string, rawTarget: string): string | null {
  const target = rawTarget.trim();
  const lower = target.toLowerCase();
  if (!target || lower === "_self" || lower === "_parent" || lower === "_top") return null;
  if (lower !== "_blank") {
    const name = CSS.escape(target);
    if (document.querySelector(`iframe[name="${name}"], frame[name="${name}"]`)) return null;
  }
  let url: URL;
  try {
    url = new URL(rawUrl, document.baseURI);
  } catch {
    return null;
  }
  return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
}

function parseWindowOpenDetail(detail: unknown): [string, string] {
  try {
    const parsed = JSON.parse(String(detail)) as unknown;
    if (Array.isArray(parsed)) return [String(parsed[0] ?? ""), String(parsed[1] ?? "")];
  } catch {
    // Not from the shim.
  }
  return ["", ""];
}

function openInNewTab(url: string): void {
  void chrome.runtime.sendMessage({ type: "content.open_new_tab", url }).catch(() => undefined);
}

function dispatchInputEvents(element: Element): void {
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

function failure(error: string, message: string): ContentActResult {
  return { ok: false, error, message };
}
