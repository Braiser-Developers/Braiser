// Braiser's output layer on top of Playwright's aria tree (D-0013, D-0016).
// Pure functions: no DOM access, so the format can be unit tested in Node.
import type { AriaNode } from "../vendor/playwright/isomorphic/ariaSnapshot";

const ACTIONABLE_ROLES = new Set([
  "button", "checkbox", "combobox", "link", "listbox", "menuitem", "menuitemcheckbox",
  "menuitemradio", "option", "radio", "searchbox", "slider", "spinbutton", "switch", "tab",
  "textbox", "treeitem"
]);

export interface RenderHooks {
  /** Registers an actionable node and returns its Braiser element id. */
  elementId(node: AriaNode): string;
  /** Name of an iframe and the placeholder line that the background replaces with its snapshot. */
  frame(node: AriaNode): { name?: string; token?: string };
  /** D-0027: for an actionable node without name or text, the words of its id and class names. */
  hint?(node: AriaNode): string;
  /**
   * D-0028: the pieces' texts joined as they appear on one line of the page ("" or " " between
   * neighbours by the gap between them), or undefined when they are not laid out in one row.
   */
  joinRow?(pieces: AriaNode[], texts: string[]): string | undefined;
}

export interface RenderOptions {
  /** Same-origin link URLs are shortened to path, query and hash. */
  pageUrl?: string;
  /** Write links under the page's own path as "~/..." (top frame only, D-0017). */
  aliasPagePath?: boolean;
  /** Turn individual compactions off, for measurements and tests. */
  disable?: Partial<Record<Compaction, boolean>>;
}

/** D-0017: ways of saving tokens without dropping what a person sees on the page. */
export type Compaction = "metadata" | "alias" | "dedupe" | "rows" | "wrappers" | "pieces" | "longUrls";

export function frameTokenFor(frameId: number): string {
  return `{{braiser-frame:${frameId}}}`;
}

export const FRAME_TOKEN_PATTERN = /^(\s*)\{\{braiser-frame:(\d+)\}\}$/gm;

// D-0027: a segment is a word when it is letters, optionally followed by digits (step1, top10).
// Pure numbers (23) and letters mixed with digits (9y3st, udassspx0469wulwmq) are hashes and indexes.
const HINT_WORD = /^[A-Za-z]{2,}\d*$/;
const MAX_HINT_WORDS = 5;

/** The readable words of id and class names, e.g. "_addCart_9y3st_23" gives "addCart". */
export function hintWords(names: string[]): string {
  const words: string[] = [];
  for (const name of names.flatMap(value => value.split(/\s+/))) {
    const word = name.split(/[_-]+/).filter(segment => HINT_WORD.test(segment)).join("-");
    if (word.length >= 3 && !words.includes(word)) words.push(word);
    if (words.length === MAX_HINT_WORDS) break;
  }
  return words.join(" ");
}

function hintFor(node: AriaNode, id: string | undefined, ctx: Context): string {
  if (!id || !ctx.hooks.hint || nodeText(node)) return "";
  const hint = ctx.hooks.hint(node);
  return hint ? ` hint=${quote(hint)}` : "";
}

const PIECE_ROLES = new Set(["generic", "strong", "emphasis", "code", "mark", "superscript", "subscript", "deletion", "insertion", "time"]);

// D-0028: text split into separately laid-out boxes, such as a price ¥ | 13 | . | 55 in a flex row,
// is written as one line when the boxes sit on one line of the page.
function joinTextPieces(children: (AriaNode | string)[], childrenInsidePointerTarget: boolean, ctx: Context): string | undefined {
  if (ctx.disable.pieces || !ctx.hooks.joinRow || children.length < 2) return undefined;
  const pieces: AriaNode[] = [];
  const texts: string[] = [];
  for (const child of children) {
    if (typeof child === "string" || !PIECE_ROLES.has(child.role) || !isLeaf(child) || hasStates(child) ||
      isActionable(child, childrenInsidePointerTarget)) return undefined;
    const text = (child.name || leafText(child)).replace(/\s+/g, " ").trim();
    if (!text) return undefined;
    pieces.push(child);
    texts.push(text);
  }
  return ctx.hooks.joinRow(pieces, texts);
}

function hasPointerCursor(node: AriaNode): boolean {
  return node.box?.cursor === "pointer";
}

/** Actionable nodes get an element id: interactive roles, plus the outermost pointer-cursor target. */
export function isActionable(node: AriaNode, insidePointerTarget: boolean): boolean {
  if (!node.ref) return false;
  if (ACTIONABLE_ROLES.has(node.role)) return true;
  return hasPointerCursor(node) && !insidePointerTarget && node.role !== "iframe";
}

function startsPointerTarget(node: AriaNode, insidePointerTarget: boolean): boolean {
  return insidePointerTarget || (!!node.ref && hasPointerCursor(node));
}

function quote(text: string): string {
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function states(node: AriaNode): string {
  const parts: string[] = [];
  if (node.checked === true) parts.push("checked");
  if (node.checked === "mixed") parts.push("checked=mixed");
  if (node.disabled) parts.push("disabled");
  if (node.expanded) parts.push("expanded");
  if (node.active) parts.push("active");
  if (node.invalid) parts.push(node.invalid === true ? "invalid" : `invalid=${node.invalid}`);
  if (node.level) parts.push(`level=${node.level}`);
  if (node.pressed === true) parts.push("pressed");
  if (node.pressed === "mixed") parts.push("pressed=mixed");
  if (node.selected) parts.push("selected");
  return parts.map(part => ` [${part}]`).join("");
}

// Characters that change a URL's meaning or would break the outline format stay percent-encoded.
const KEEP_ENCODED = new Set(" ;/?:@&=+$,#%()[]\"<>");
const encoder = new TextEncoder();

/** Shows %E4%B8%AD-style escapes as the characters they stand for, like browsers do (lossless). */
export function decodeForDisplay(url: string): string {
  return url.replace(/(?:%[0-9A-Fa-f]{2})+/g, run => {
    const bytes = run.match(/%[0-9A-Fa-f]{2}/g)!;
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bytes, byte => parseInt(byte.slice(1), 16)));
    } catch {
      return run;
    }
    let offset = 0;
    let result = "";
    for (const char of text) {
      const length = encoder.encode(char).length;
      result += KEEP_ENCODED.has(char) || /[\s\p{C}]/u.test(char) ? bytes.slice(offset, offset + length).join("") : char;
      offset += length;
    }
    return result;
  });
}

/** Same-origin links show only path, query and hash; links within the page show only the hash. */
export function shortUrl(url: string, pageUrl?: string): string {
  if (!pageUrl) return decodeForDisplay(url);
  try {
    const target = new URL(url, pageUrl);
    const page = new URL(pageUrl);
    if (target.origin !== page.origin) return decodeForDisplay(target.href);
    if (target.hash && target.pathname === page.pathname && target.search === page.search) return decodeForDisplay(target.hash);
    return decodeForDisplay(`${target.pathname}${target.search}${target.hash}`);
  } catch {
    return decodeForDisplay(url);
  }
}

function isLeaf(node: AriaNode): boolean {
  return node.children.every(child => typeof child === "string");
}

function leafText(node: AriaNode): string {
  return node.children.filter((child): child is string => typeof child === "string").join(" ").trim();
}

function hasStates(node: AriaNode): boolean {
  return states(node) !== "" || !!node.props.placeholder;
}

const VALUE_ROLES = new Set(["textbox", "searchbox", "combobox", "spinbutton", "slider"]);
const PHRASING_ROLES = new Set(["generic", "strong", "emphasis", "code", "mark", "superscript", "subscript", "deletion", "insertion", "time", "img"]);

// A child that can be written inside a line of prose: text-only nodes and phrasing wrappers such as
// <sup><a>[9]</a></sup>. An actionable child may contain phrasing content but no other actionable node.
function isInlineChild(child: AriaNode, insidePointerTarget: boolean): boolean {
  if (hasStates(child) || child.role === "iframe" || VALUE_ROLES.has(child.role)) return false;
  if (isLeaf(child)) return true;
  const actionable = isActionable(child, insidePointerTarget);
  if (!actionable && !PHRASING_ROLES.has(child.role)) return false;
  const inner = startsPointerTarget(child, insidePointerTarget);
  return child.children.every(grandchild => typeof grandchild === "string" ||
    (isInlineChild(grandchild, inner) && (!actionable || !containsActionable(grandchild, inner))));
}

function containsActionable(node: AriaNode, insidePointerTarget: boolean): boolean {
  if (isActionable(node, insidePointerTarget)) return true;
  const inner = startsPointerTarget(node, insidePointerTarget);
  return node.children.some(child => typeof child !== "string" && containsActionable(child, inner));
}

// Prose such as a paragraph with links is rendered on one line: text [link text](E3 /url).
// A wrapper around a single inline child, such as <li><a>, is written on one line as well.
function canInline(node: AriaNode, childrenInsidePointerTarget: boolean, ctx: Context): boolean {
  const hasText = node.children.some(child => typeof child === "string" && child.trim());
  const singleChild = !ctx.disable.wrappers && node.children.length === 1 && typeof node.children[0] !== "string";
  return (hasText || singleChild) && node.children.every(child => typeof child === "string" || isInlineChild(child, childrenInsidePointerTarget));
}

const CELL_ROLES = new Set(["cell", "gridcell", "columnheader", "rowheader"]);

// A table row whose cells are all short inline content is written as "a | b | c".
function canRenderRowInline(node: AriaNode, childrenInsidePointerTarget: boolean, ctx: Context): boolean {
  if (ctx.disable.rows || node.role !== "row" || !node.children.length) return false;
  return node.children.every(cell => typeof cell !== "string" && CELL_ROLES.has(cell.role) && !hasStates(cell) &&
    !isActionable(cell, childrenInsidePointerTarget) &&
    cell.children.every(child => typeof child === "string" || isInlineChild(child, startsPointerTarget(cell, childrenInsidePointerTarget))));
}

// D-0017: zero-size nodes that only carry a title, such as Wikipedia's COinS citation metadata.
// Nobody can see or hover them, and their content repeats the visible citation.
function isInvisibleMetadata(node: AriaNode): boolean {
  return node.role === "generic" && node.box?.visible === false && !node.ref &&
    node.children.every(child => typeof child === "string" && !child.trim());
}

function visibleChildren(node: AriaNode, ctx: Context): (AriaNode | string)[] {
  if (ctx.disable.metadata) return node.children;
  return node.children.filter(child => typeof child === "string" || !isInvisibleMetadata(child));
}

// Inline parts lost their original spacing; avoid " ," and "( x" artifacts when joining them.
function joinInline(parts: string[]): string {
  let text = "";
  for (const part of parts.map(part => part.trim()).filter(Boolean)) {
    const glue = !text || /^[,.;:!?)\]}%、，。；：！？）】」』]/.test(part) || /[(\[{（【「『]$/.test(text) ? "" : " ";
    text += glue + part;
  }
  return text;
}

// Text-only wrappers that merely repeat the accessible name, such as <a>Issues <span>2</span></a>.
// Inside a pointer target, descendants inherit the cursor but are not separately actionable.
function repeatsName(node: AriaNode, childrenInsidePointerTarget: boolean): boolean {
  if (!node.name || ["textbox", "searchbox", "combobox", "spinbutton", "slider"].includes(node.role)) return false;
  const name = node.name.replace(/\s+/g, "");
  const visit = (child: AriaNode | string): boolean => {
    if (typeof child === "string") return name.includes(child.replace(/\s+/g, ""));
    if (child.role !== "generic" || isActionable(child, childrenInsidePointerTarget) || hasStates(child)) return false;
    return (!child.name || name.includes(child.name.replace(/\s+/g, ""))) && child.children.every(visit);
  };
  return node.children.length > 0 && node.children.every(visit);
}

interface Context {
  hooks: RenderHooks;
  options: RenderOptions;
  disable: Partial<Record<Compaction, boolean>>;
  lines: string[];
  pagePath?: string;
  aliasUsed: boolean;
  urlOwners: Map<string, string>;
}

// D-0029: URLs nobody sees on the page can still take half a snapshot (JD's chat links repeat the
// product and shop names, encoded twice). Beyond this length only the domain, path and the start of
// the query are shown; clicking the element gives the full URL in the action result.
const LONG_URL = 200;
const KEPT_QUERY = 100;

export function truncateUrl(url: string): string {
  if (url.length <= LONG_URL) return url;
  const query = url.indexOf("?");
  let cut = query >= 0 ? query + 1 + KEPT_QUERY : LONG_URL;
  if (cut >= url.length) return url;
  // Prefer ending after a whole parameter, and never inside a %XX escape.
  const lastParameter = query >= 0 ? url.lastIndexOf("&", cut) : -1;
  if (lastParameter > query + 1) cut = lastParameter;
  const escape = url.lastIndexOf("%", cut - 1);
  if (escape >= 0 && cut - escape < 3) cut = escape;
  // Nor between the bytes of one character: a continuation byte (%80-%BF) does not start one.
  while (cut >= 3 && /^%[89AB][0-9A-F]/i.test(url.slice(cut, cut + 3)) && url[cut - 3] === "%") cut -= 3;
  const omitted = url.length - cut;
  return `${url.slice(0, cut)}…(+${omitted >= 1000 ? `${(omitted / 1000).toFixed(1)}k` : omitted})`;
}

// D-0017: "~" stands for the page's own path; a long URL already shown is written as "=E12".
function formatUrl(raw: string, ownerId: string | undefined, ctx: Context): string {
  const shown = formatFullUrl(raw, ownerId, ctx);
  return ctx.disable.longUrls ? shown : truncateUrl(shown);
}

function formatFullUrl(raw: string, ownerId: string | undefined, ctx: Context): string {
  let url = shortUrl(raw, ctx.options.pageUrl);
  const base = ctx.pagePath;
  if (base && (url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`))) {
    url = `~${url.slice(base.length)}`;
    ctx.aliasUsed = true;
  }
  if (!ctx.disable.dedupe && url.length >= 16) {
    const owner = ctx.urlOwners.get(url);
    if (owner && owner !== ownerId) return `=${owner}`;
    // Wrappers such as web.archive.org/web/<time>/<original> end with a URL shown earlier.
    let shortened = url;
    for (const [earlier, earlierOwner] of ctx.urlOwners) {
      if (earlier.length >= 24 && url.length > earlier.length && url.endsWith(earlier)) {
        shortened = `${url.slice(0, url.length - earlier.length)}=${earlierOwner}`;
        break;
      }
    }
    if (ownerId && !owner) ctx.urlOwners.set(url, ownerId);
    return shortened;
  }
  return url;
}

function renderInlineChild(child: AriaNode, insidePointerTarget: boolean, ctx: Context): string {
  if (isActionable(child, insidePointerTarget)) {
    const id = ctx.hooks.elementId(child);
    const url = child.props.url !== undefined ? ` ${formatUrl(child.props.url, id, ctx)}` : "";
    const role = child.role === "link" ? "" : ` ${child.role}`;
    return `[${nodeText(child)}](${id}${role}${hintFor(child, id, ctx)}${url})`;
  }
  if (child.role === "img") return child.name ? `[img ${quote(child.name)}]` : "";
  if (isLeaf(child)) return child.name || leafText(child);
  const inner = startsPointerTarget(child, insidePointerTarget);
  return joinInline(visibleChildren(child, ctx).map(grandchild => typeof grandchild === "string" ? grandchild : renderInlineChild(grandchild, inner, ctx)));
}

function renderCell(cell: AriaNode, insidePointerTarget: boolean, ctx: Context): string {
  const inner = startsPointerTarget(cell, insidePointerTarget);
  const children = visibleChildren(cell, ctx).filter(child => typeof child !== "string" || child.trim());
  const text = children.length && !repeatsName(cell, inner)
    ? joinInline(children.map(child => typeof child === "string" ? child : renderInlineChild(child, inner, ctx)))
    : cell.name;
  return text.replace(/\s+/g, " ").replace(/\|/g, "\\|");
}

function renderNode(node: AriaNode, depth: number, insidePointerTarget: boolean, ctx: Context): void {
  const indent = "  ".repeat(depth);
  if (node.role === "iframe") {
    const { name, token } = ctx.hooks.frame(node);
    ctx.lines.push(`${indent}- iframe${name ? ` ${quote(name)}` : ""}${token ? ":" : ""}`);
    if (token) ctx.lines.push(`${"  ".repeat(depth + 1)}${token}`);
    return;
  }

  const actionable = isActionable(node, insidePointerTarget);
  const childPointer = startsPointerTarget(node, insidePointerTarget);
  // Row groups only separate header and body rows, which the rows themselves already show.
  if (node.role === "rowgroup" && !actionable && !node.name && !ctx.disable.rows) {
    for (const child of visibleChildren(node, ctx)) {
      if (typeof child === "string") { if (child.trim()) ctx.lines.push(`${indent}- text: ${child}`); }
      else renderNode(child, depth, childPointer, ctx);
    }
    return;
  }
  const id = actionable ? ctx.hooks.elementId(node) : undefined;
  if (canRenderRowInline(node, childPointer, ctx)) {
    const cells = node.children as AriaNode[];
    const header = cells.every(cell => cell.role === "columnheader") ? " [header]" : "";
    ctx.lines.push(`${indent}- row${header}${states(node)}${id ? ` [${id}]` : ""}: ${cells.map(cell => renderCell(cell, childPointer, ctx)).join(" | ")}`);
    return;
  }
  let header = `${indent}- ${node.role}`;
  if (node.name) header += ` ${quote(node.name)}`;
  header += states(node);
  if (id) header += ` [${id}]`;
  if (node.props.placeholder !== undefined) header += ` placeholder=${quote(node.props.placeholder)}`;
  header += hintFor(node, id, ctx);
  // The URL always ends the line so that a following ":" or text cannot be read as part of it.
  const url = node.props.url !== undefined ? ` → ${formatUrl(node.props.url, id, ctx)}` : "";

  let children = repeatsName(node, childPointer) ? [] : visibleChildren(node, ctx).filter(child => typeof child !== "string" || child.trim());
  const joined = joinTextPieces(children, childPointer, ctx);
  if (joined !== undefined) children = [joined];
  if (children.length === 0) {
    ctx.lines.push(`${header}${url}`);
    return;
  }
  if (children.length === 1 && typeof children[0] === "string") {
    ctx.lines.push(`${header}: ${children[0]}${url}`);
    return;
  }
  if (canInline({ ...node, children }, childPointer, ctx)) {
    const parts = children.map(child => typeof child === "string" ? child : renderInlineChild(child, childPointer, ctx));
    const inline = joinInline(parts).replace(/\s+/g, " ");
    // An image without a name renders as nothing; do not leave a dangling ": ".
    ctx.lines.push(inline ? `${header}: ${inline}${url}` : `${header}${url}`);
    return;
  }
  ctx.lines.push(`${header}:${url}`);
  for (const child of children) {
    if (typeof child === "string") ctx.lines.push(`${"  ".repeat(depth + 1)}- text: ${child}`);
    else renderNode(child, depth + 1, childPointer, ctx);
  }
}

/** Renders the children of the aria tree root (a "fragment"). */
export function renderAriaTree(root: AriaNode, hooks: RenderHooks, options: RenderOptions = {}): string {
  const disable = options.disable ?? {};
  let pagePath: string | undefined;
  if (options.aliasPagePath && !disable.alias && options.pageUrl) {
    try {
      const path = shortUrl(new URL(options.pageUrl).pathname, options.pageUrl).replace(/\/$/, "");
      if (path.length > 1) pagePath = path;
    } catch {
      // Unparseable page URLs simply get no alias.
    }
  }
  const ctx: Context = { hooks, options, disable, lines: [], pagePath, aliasUsed: false, urlOwners: new Map() };
  for (const child of visibleChildren(root, ctx)) {
    if (typeof child === "string") {
      if (child.trim()) ctx.lines.push(`- text: ${child}`);
    } else {
      renderNode(child, 0, false, ctx);
    }
  }
  if (ctx.aliasUsed) ctx.lines.unshift(`- url alias: ~ = ${pagePath}`);
  return ctx.lines.join("\n");
}

function nodeText(node: AriaNode): string {
  if (node.name) return node.name;
  return node.children.map(child => typeof child === "string" ? child : nodeText(child))
    .join(" ").replace(/\s+/g, " ").trim();
}

/** "role name" entries for actionable nodes, used to describe what an action changed (D-0014). */
export function collectActionable(root: AriaNode): string[] {
  const items: string[] = [];
  const visit = (node: AriaNode, insidePointerTarget: boolean) => {
    if (node.role !== "fragment" && isActionable(node, insidePointerTarget)) {
      const text = nodeText(node);
      const name = text.length > 80 ? `${text.slice(0, 80)}…` : text;
      items.push(name ? `${node.role} ${quote(name)}` : node.role);
    }
    const childPointer = node.role === "fragment" ? false : startsPointerTarget(node, insidePointerTarget);
    for (const child of node.children) {
      if (typeof child !== "string") visit(child, childPointer);
    }
  };
  visit(root, false);
  return items;
}

/** Multiset difference of two inventories, capped for a short action result. */
export function diffInventories(before: string[], after: string[], limit = 15): {
  added: string[]; removed: string[]; addedCount: number; removedCount: number;
} {
  const count = (items: string[]) => {
    const map = new Map<string, number>();
    for (const item of items) map.set(item, (map.get(item) ?? 0) + 1);
    return map;
  };
  const beforeCount = count(before);
  const afterCount = count(after);
  const added: string[] = [];
  const removed: string[] = [];
  for (const item of after) {
    const remaining = beforeCount.get(item) ?? 0;
    if (remaining > 0) beforeCount.set(item, remaining - 1);
    else added.push(item);
  }
  for (const item of before) {
    const remaining = afterCount.get(item) ?? 0;
    if (remaining > 0) afterCount.set(item, remaining - 1);
    else removed.push(item);
  }
  return { added: added.slice(0, limit), removed: removed.slice(0, limit), addedCount: added.length, removedCount: removed.length };
}
