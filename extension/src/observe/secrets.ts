// D-0032: what the author types into a password box must never reach the Agent.
import type { AriaNode } from "../vendor/playwright/isomorphic/ariaSnapshot";

export const SECRET_MASK = "[MASKED]";

const SECRET_AUTOCOMPLETE = /\b(?:current-password|new-password|one-time-code)\b/i;
const SECRET_NAME = /password|passwd|passcode|pwd/i;

/** Password boxes, including ones that a "show password" toggle has switched to type=text. */
export function isSecretInput(element: Element): boolean {
  if (element.tagName !== "INPUT") return false;
  if ((element.getAttribute("type") ?? "").toLowerCase() === "password") return true;
  if (SECRET_AUTOCOMPLETE.test(element.getAttribute("autocomplete") ?? "")) return true;
  return SECRET_NAME.test(`${element.getAttribute("name") ?? ""} ${element.id ?? ""}`);
}

/** Current non-empty values of the secret inputs in a document. */
export function secretValues(root: ParentNode): Set<string> {
  const values = new Set<string>();
  for (const input of Array.from(root.querySelectorAll("input"))) {
    if (isSecretInput(input) && input.value) values.add(input.value);
  }
  return values;
}

/**
 * Replaces the text of secret inputs in an aria tree: by element when the node can be traced back
 * to one, and by value everywhere else, so a node without a ref still cannot carry the secret.
 */
export function maskSecrets(root: AriaNode, isSecretNode: (node: AriaNode) => boolean, values: Set<string>): void {
  const visit = (node: AriaNode) => {
    const secret = isSecretNode(node);
    node.children = node.children.map(child => {
      if (typeof child !== "string") {
        visit(child);
        return child;
      }
      if ((secret && child.trim() !== "") || values.has(child.trim())) return SECRET_MASK;
      return child;
    });
  };
  visit(root);
}
