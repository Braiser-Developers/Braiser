// DOM side of observe: Playwright builds the aria tree, Braiser assigns ids and renders (D-0013, D-0016).
import { generateAriaTree, type AriaSnapshot } from "../vendor/playwright/injected/ariaSnapshot";
import type { AriaNode } from "../vendor/playwright/isomorphic/ariaSnapshot";
import { resolveChildFrameIds } from "./frames";
import { collectActionable, frameTokenFor, hintWords, renderAriaTree } from "./render";
import { isSecretInput, maskSecrets, secretValues } from "./secrets";

export interface FrameSnapshot {
  text: string;
  elementCount: number;
  registry: Map<string, Element>;
}

function snapshotRoot(): Element {
  return document.body ?? document.documentElement;
}

// D-0032: Playwright puts every input's value into the tree, password boxes included.
function ariaTreeWithoutSecrets(): AriaSnapshot {
  const snapshot = generateAriaTree(snapshotRoot(), { mode: "ai" });
  maskSecrets(snapshot.root, node => {
    const element = node.ref ? snapshot.info.get(node.ref)?.element : undefined;
    return !!element && isSecretInput(element);
  }, secretValues(document));
  return snapshot;
}

export async function buildFrameSnapshot(idPrefix: string): Promise<FrameSnapshot> {
  const snapshot = ariaTreeWithoutSecrets();
  const registry = new Map<string, Element>();
  const elementOf = (node: AriaNode) => node.ref ? snapshot.info.get(node.ref)?.element : undefined;
  const nextId = () => `${idPrefix}E${registry.size + 1}`;

  // The page body is focused by default; marking it [active] only adds noise.
  for (const child of snapshot.root.children) {
    if (typeof child !== "string" && elementOf(child) === document.body) child.active = false;
  }

  const iframes = snapshot.iframeRefs
    .map(ref => snapshot.info.get(ref)?.element)
    .filter((element): element is Element => !!element);
  const frameIds = await resolveChildFrameIds(iframes);

  let text = renderAriaTree(snapshot.root, {
    elementId(node) {
      const element = elementOf(node);
      const id = nextId();
      if (element) registry.set(id, element);
      return id;
    },
    frame(node) {
      const element = elementOf(node);
      const frameId = element ? frameIds.get(element) : undefined;
      return {
        name: element?.getAttribute("title") || element?.getAttribute("aria-label") || undefined,
        token: frameId === undefined ? undefined : frameTokenFor(frameId)
      };
    },
    // D-0027: icon buttons often carry their meaning on an inner <i class="icon-close">, so look inside too.
    hint(node) {
      const element = elementOf(node);
      if (!element) return "";
      const elements = [element, ...Array.from(element.querySelectorAll("*")).slice(0, 20)];
      return hintWords(elements.flatMap(each => [each.id, each.getAttribute("class") ?? ""]));
    },
    joinRow(pieces, texts) {
      const elements = pieces.map(elementOf);
      if (elements.some(element => !element)) return undefined;
      return joinIfOneRow(elements as Element[], texts);
    }
  }, { pageUrl: location.href, aliasPagePath: window.top === window });

  // Upload targets are often hidden behind a styled button; keep them reachable.
  const known = new Set(registry.values());
  const hiddenFileInputs = Array.from(document.querySelectorAll("input[type='file']"))
    .filter(input => !known.has(input) && !(input as HTMLInputElement).disabled);
  if (hiddenFileInputs.length) {
    const lines = hiddenFileInputs.map(input => {
      const id = nextId();
      registry.set(id, input);
      const attributes = ["accept", "multiple", "webkitdirectory"]
        .filter(name => input.hasAttribute(name))
        .map(name => name === "accept" ? ` accept="${input.getAttribute(name)}"` : ` [${name}]`)
        .join("");
      return `  - file input [${id}]${attributes}`;
    });
    text += `${text ? "\n" : ""}- hidden file inputs:\n${lines.join("\n")}`;
  }

  return { text, elementCount: registry.size, registry };
}

// D-0028: the boxes go left to right and overlap vertically. Neighbours closer than a fifth of the
// font size (a space is about a quarter) are joined directly, others with a space.
function joinIfOneRow(elements: Element[], texts: string[]): string | undefined {
  const rects = elements.map(element => element.getBoundingClientRect());
  let text = texts[0];
  for (let i = 1; i < rects.length; i += 1) {
    const left = rects[i - 1];
    const right = rects[i];
    const overlap = Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top);
    if (overlap < Math.min(left.height, right.height) / 2 || right.left < left.right - 1) return undefined;
    const fontSize = parseFloat(getComputedStyle(elements[i - 1]).fontSize) || 16;
    text += (right.left - left.right < fontSize / 5 ? "" : " ") + texts[i];
  }
  return text;
}

export function buildFrameInventory(): string[] {
  return collectActionable(ariaTreeWithoutSecrets().root);
}
