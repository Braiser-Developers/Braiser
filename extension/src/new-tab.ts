// D-0026: what an Agent click opens in a new tab is opened by the extension, in the background.

// The page's window.open asks the content script through this DOM event; preventDefault means "taken".
export const WINDOW_OPEN_EVENT = "__braiser_window_open";

// Chrome lets a real click open one popup within its user activation, which lasts 5 s.
export const CLICK_ACTIVATION_MS = 5000;

// Runs in the page's main world through chrome.scripting.executeScript, which serializes it:
// it must not use anything from outside its own body.
export function installWindowOpenShim(eventName: string): void {
  const page = window as unknown as Record<string, unknown>;
  if (page.__braiserWindowOpenShim) return;
  page.__braiserWindowOpenShim = true;
  const nativeOpen = window.open;
  window.open = function (this: unknown, ...args: unknown[]) {
    const [url, target] = args;
    const detail = JSON.stringify([url == null ? "" : String(url), target == null ? "" : String(target)]);
    if (!document.dispatchEvent(new CustomEvent(eventName, { detail, cancelable: true }))) return null;
    return nativeOpen.apply(this, args as Parameters<typeof window.open>);
  } as typeof window.open;
}
