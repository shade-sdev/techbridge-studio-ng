// A deliberately small Markdown subset for information pages (privacy policy, terms…), parsed
// into plain data the template renders with normal bindings — no innerHTML, so page text can't
// inject markup or scripts.
//
//   ## Heading          ### Subheading
//   - list item         1. numbered item
//   **bold** *italic*   [link text](https://… | mailto:… | /path)
//   Blank lines separate paragraphs. Bare email addresses become mailto links.
//   :::center / :::right / :::left wrap aligned blocks (close with :::).

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'break' }
  | { kind: 'link'; text: string; href: string; internal: boolean };

export type TextAlignment = 'left' | 'center' | 'right';

export type Block =
  | { kind: 'h2' | 'h3' | 'p'; inlines: Inline[]; align?: TextAlignment }
  | { kind: 'ul' | 'ol'; items: Inline[][]; align?: TextAlignment };

const HEADING = /^(#{2,3})\s+(.*)$/;
const BULLET = /^[-*]\s+(.*)$/;
const NUMBERED = /^\d+[.)]\s+(.*)$/;
const ALIGNMENT = /^:::(left|center|right)$/;

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: { text: string; hardBreak: boolean }[] = [];
  let list: { kind: 'ul' | 'ol'; items: Inline[][] } | null = null;
  let alignment: TextAlignment | undefined;

  const flushParagraph = () => {
    if (paragraph.length) {
      const inlines: Inline[] = [];
      const append = (inline: Inline) => {
        const last = inlines[inlines.length - 1];
        if (inline.kind === 'text' && last?.kind === 'text') last.text += inline.text;
        else inlines.push(inline);
      };
      paragraph.forEach((segment, index) => {
        if (index && !paragraph[index - 1].hardBreak) append({ kind: 'text', text: ' ' });
        parseInline(segment.text).forEach(append);
        if (segment.hardBreak) append({ kind: 'break' });
      });
      blocks.push({ kind: 'p', inlines, ...(alignment ? { align: alignment } : {}) });
    }
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push({ ...list, ...(alignment ? { align: alignment } : {}) });
    list = null;
  };

  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const hardBreak = / {2,}$/.test(raw);
    const line = raw.trim();
    const align = ALIGNMENT.exec(line);
    if (align) {
      flushParagraph();
      flushList();
      alignment = align[1] as TextAlignment;
      continue;
    }
    if (line === ':::') {
      flushParagraph();
      flushList();
      alignment = undefined;
      continue;
    }
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({
        kind: heading[1].length === 2 ? 'h2' : 'h3',
        inlines: parseInline(heading[2]),
        ...(alignment ? { align: alignment } : {}),
      });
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
    paragraph.push({ text: line, hardBreak });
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

export function markdownFromEditable(root: HTMLElement): string {
  const serializeInline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
    if (!(node instanceof HTMLElement)) return '';
    const content = Array.from(node.childNodes, serializeInline).join('');
    switch (node.tagName) {
      case 'BR':
        return '  \n';
      case 'STRONG':
      case 'B':
        return `**${content}**`;
      case 'EM':
      case 'I':
        return `*${content}*`;
      case 'A': {
        const link = safeHref(node.getAttribute('href') ?? '');
        return link ? `[${content}](${link.href})` : content;
      }
      default:
        return content;
    }
  };

  const serializeList = (list: HTMLElement): string => {
    const ordered = list.tagName === 'OL';
    return Array.from(list.children)
      .filter((child) => child.tagName === 'LI')
      .map((item, index) => {
        const text = Array.from(item.childNodes)
          .filter((child) => !(child instanceof HTMLElement && ['OL', 'UL'].includes(child.tagName)))
          .map(serializeInline)
          .join('')
          .trim();
        const nestedLists = Array.from(item.children)
          .filter((child): child is HTMLElement => child instanceof HTMLElement && (child.tagName === 'OL' || child.tagName === 'UL'))
          .map(serializeList);
        const marker = ordered ? `${index + 1}.` : '-';
        return [`${marker} ${text}`, ...nestedLists].filter(Boolean).join('\n');
      })
      .join('\n');
  };

  const applyAlignment = (element: HTMLElement, text: string): string => {
    const align = element.style.textAlign;
    if (align === 'left' || align === 'center' || align === 'right') return `:::${align}\n${text}\n:::`;
    return text;
  };

  const serializeBlock = (node: Node): string[] => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim();
      return text ? [text] : [];
    }
    if (!(node instanceof HTMLElement)) return [];
    if (node.tagName === 'APP-RICH-TEXT') return Array.from(node.childNodes).flatMap(serializeBlock);
    if (node.tagName === 'UL' || node.tagName === 'OL') {
      const text = serializeList(node);
      return text ? [applyAlignment(node, text)] : [];
    }
    if (['H2', 'H3', 'P', 'DIV'].includes(node.tagName)) {
      const content = Array.from(node.childNodes, serializeInline).join('').trim();
      if (!content) return [];
      const prefix = node.tagName === 'H2' ? '## ' : node.tagName === 'H3' ? '### ' : '';
      return [applyAlignment(node, `${prefix}${content}`)];
    }
    return Array.from(node.childNodes).flatMap(serializeBlock);
  };

  return Array.from(root.childNodes).flatMap(serializeBlock).join('\n\n');
}

const INLINE =
  /\*\*(.+?)\*\*|\*([^*\n]+)\*|\[([^\]]+)\]\(([^)\s]+)\)|([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;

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
      out.push({ kind: 'italic', text: m[2] });
    } else if (m[3] !== undefined) {
      const link = safeHref(m[4]);
      if (link) out.push({ kind: 'link', text: m[3], ...link });
      else pushText(m[3]); // unsafe or malformed target: keep just the words
    } else {
      out.push({ kind: 'link', text: m[5]!, href: `mailto:${m[5]}`, internal: false });
    }
  }
  pushText(text.slice(at));
  return out;
}
