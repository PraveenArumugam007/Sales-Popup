/**
 * Formatted text: bold, italic, underline, strike-through, superscript, subscript and links, nothing else.
 * Kept as a small markup string (`<b>Hi</b> <a href="/sale">there</a>`). The server cleans it with `cleanRich`,
 * and the popup draws it from `parseRich` as elements, never as HTML, so a stored string cannot run anything.
 * No imports: the admin, the storefront and the Worker all use it.
 */

export const RICH_TAGS = ['b', 'i', 'u', 's', 'sup', 'sub'] as const;
export type RichTag = (typeof RICH_TAGS)[number];
export type RichNode = string | { tag: RichTag; children: RichNode[] } | { tag: 'a'; href: string; children: RichNode[] };

/** `https:` or a path on the store: the only links a merchant can add. */
export function isSafeHref(url: string): boolean {
  if (/^\/(?![/\\])/.test(url)) return !/[\s<>"]/.test(url);
  try {
    return new URL(url).protocol === 'https:' && !/[\s<>"]/.test(url);
  } catch {
    return false;
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENTITIES[e]);
const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, '&quot;');

/** Reads the markup. Other tags are dropped and their text kept; tags left open are closed at the end. */
export function parseRich(markup: string): RichNode[] {
  const root: RichNode[] = [];
  const stack: { tag: string; children: RichNode[] }[] = [];
  const top = () => (stack.length ? stack[stack.length - 1].children : root);
  const pushText = (text: string) => {
    if (!text) return;
    const list = top();
    const last = list[list.length - 1];
    if (typeof last === 'string') list[list.length - 1] = last + text;
    else list.push(text);
  };
  const pattern = /<(\/?)([a-z0-9]+)((?:\s+[a-z-]+(?:\s*=\s*"[^"]*")?)*)\s*\/?>/gi;
  let at = 0;
  for (let m = pattern.exec(markup); m; m = pattern.exec(markup)) {
    pushText(decode(markup.slice(at, m.index)));
    at = pattern.lastIndex;
    const [, closing, rawTag, attrs] = m;
    const tag = rawTag.toLowerCase();
    if (tag === 'br' && !closing) {
      pushText('\n');
      continue;
    }
    if (!(RICH_TAGS as readonly string[]).includes(tag) && tag !== 'a') continue;
    if (closing) {
      // Close up to the matching open tag; a stray closing tag is ignored.
      const index = stack.map((s) => s.tag).lastIndexOf(tag);
      if (index >= 0) stack.length = index;
      continue;
    }
    let node: RichNode;
    if (tag === 'a') {
      const href = decode(/\bhref\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? '');
      if (!isSafeHref(href)) {
        // An unsafe link keeps its text, without the link.
        stack.push({ tag: 'a', children: top() });
        continue;
      }
      node = { tag: 'a', href, children: [] };
    } else {
      node = { tag: tag as RichTag, children: [] };
    }
    top().push(node);
    stack.push({ tag, children: node.children });
  }
  pushText(decode(markup.slice(at)));
  return prune(root);
}

/** Drops empty elements, and links inside links. */
function prune(nodes: RichNode[], inLink = false): RichNode[] {
  const out: RichNode[] = [];
  for (const node of nodes) {
    if (typeof node === 'string') {
      if (node) out.push(node);
      continue;
    }
    const children = prune(node.children, inLink || node.tag === 'a');
    if (!children.length) continue;
    if (node.tag === 'a' && inLink) out.push(...children);
    else out.push({ ...node, children });
  }
  return out;
}

export function serializeRich(nodes: readonly RichNode[]): string {
  return nodes
    .map((node) => {
      if (typeof node === 'string') return escapeText(node).replace(/\n/g, '<br>');
      const inner = serializeRich(node.children);
      return node.tag === 'a' ? `<a href="${escapeAttr(node.href)}">${inner}</a>` : `<${node.tag}>${inner}</${node.tag}>`;
    })
    .join('');
}

/** What the server keeps: only the allowed tags and safe links. */
export const cleanRich = (markup: string): string => serializeRich(parseRich(markup));

/** The words alone, for labels and screen readers. */
export function plainText(nodes: readonly RichNode[] | string): string {
  const list = typeof nodes === 'string' ? parseRich(nodes) : nodes;
  return list.map((n) => (typeof n === 'string' ? n : plainText(n.children))).join('');
}

/** Whether the markup has any formatting at all (plain text needs no `rich`). */
export const hasFormatting = (nodes: readonly RichNode[]): boolean => nodes.some((n) => typeof n !== 'string');
