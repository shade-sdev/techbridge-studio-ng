// A deliberately small Markdown subset for information pages (privacy policy, terms…), parsed
// into plain data the template renders with normal bindings — no innerHTML, so page text can't
// inject markup or scripts.
//
//   ## Heading          ### Subheading
//   - list item         1. numbered item
//   **bold**            [link text](https://… | mailto:… | /path)
//   Blank lines separate paragraphs. Bare email addresses become mailto links.

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'link'; text: string; href: string; internal: boolean };

export type Block =
  | { kind: 'h2' | 'h3' | 'p'; inlines: Inline[] }
  | { kind: 'ul' | 'ol'; items: Inline[][] };

const HEADING = /^(#{2,3})\s+(.*)$/;
const BULLET = /^[-*]\s+(.*)$/;
const NUMBERED = /^\d+[.)]\s+(.*)$/;

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { kind: 'ul' | 'ol'; items: Inline[][] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ kind: 'p', inlines: parseInline(paragraph.join(' ')) });
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };

  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ kind: heading[1].length === 2 ? 'h2' : 'h3', inlines: parseInline(heading[2]) });
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    const item = bullet ?? numbered;
    if (item) {
      flushParagraph();
      const kind = bullet ? 'ul' : 'ol';
      if (list && list.kind !== kind) flushList();
      list ??= { kind, items: [] };
      list.items.push(parseInline(item[1]));
      continue;
    }
    // A plain line right after a list item continues that item; otherwise it's paragraph text.
    if (list) {
      const items: Inline[][] = list.items;
      items[items.length - 1] = [...items[items.length - 1], { kind: 'text', text: ' ' }, ...parseInline(line)];
      continue;
    }
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return blocks;
}

/** http(s), mailto and site-relative links only (no javascript:, data:, protocol-relative…). */
export function safeHref(href: string): { href: string; internal: boolean } | null {
  const h = href.trim();
  if (/^\/(?!\/)/.test(h)) return { href: h, internal: true };
  if (/^https?:\/\/[^\s]+$/i.test(h) || /^mailto:[^\s@]+@[^\s@]+$/i.test(h)) return { href: h, internal: false };
  return null;
}

const INLINE = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const pushText = (t: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last?.kind === 'text') last.text += t;
    else out.push({ kind: 'text', text: t });
  };

  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    pushText(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1] !== undefined) {
      out.push({ kind: 'strong', text: m[1] });
    } else if (m[2] !== undefined) {
      const link = safeHref(m[3]);
      if (link) out.push({ kind: 'link', text: m[2], ...link });
      else pushText(m[2]); // unsafe or malformed target: keep just the words
    } else {
      out.push({ kind: 'link', text: m[4], href: `mailto:${m[4]}`, internal: false });
    }
  }
  pushText(text.slice(at));
  return out;
}
