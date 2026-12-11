import { markdownFromEditable, parseInline, parseMarkdown, safeHref } from './markdown';
import { fillPlaceholders, missingPlaceholders, placeholderValues } from './site.models';

describe('parseMarkdown', () => {
  it('splits headings, paragraphs and lists', () => {
    const blocks = parseMarkdown('Intro line one\nline two\n\n## Who\n\n- **Orders:** name\n- email\n\n1. first\n2. second\n### Sub');
    expect(blocks.map((b) => b.kind)).toEqual(['p', 'h2', 'ul', 'ol', 'h3']);
    expect(blocks[0]).toEqual({ kind: 'p', inlines: [{ kind: 'text', text: 'Intro line one line two' }] });
    expect(blocks[2]).toEqual({
      kind: 'ul',
      items: [[{ kind: 'strong', text: 'Orders:' }, { kind: 'text', text: ' name' }], [{ kind: 'text', text: 'email' }]],
    });
  });

  it('treats a single # as text, not a heading', () => {
    expect(parseMarkdown('# Title')).toEqual([{ kind: 'p', inlines: [{ kind: 'text', text: '# Title' }] }]);
  });

  it('renders explicit hard line breaks while keeping ordinary newlines as spaces', () => {
    expect(parseMarkdown('First  \nsecond\nthird  \nfourth')).toEqual([
      {
        kind: 'p',
        inlines: [
          { kind: 'text', text: 'First' },
          { kind: 'break' },
          { kind: 'text', text: 'second third' },
          { kind: 'break' },
          { kind: 'text', text: 'fourth' },
        ],
      },
    ]);
  });

  it('renders italic and bold inline formatting', () => {
    expect(parseInline('A *careful* and **important** detail')).toEqual([
      { kind: 'text', text: 'A ' },
      { kind: 'italic', text: 'careful' },
      { kind: 'text', text: ' and ' },
      { kind: 'strong', text: 'important' },
      { kind: 'text', text: ' detail' },
    ]);
  });

  it('applies alignment to headings, paragraphs and lists without emitting markers', () => {
    expect(parseMarkdown(':::center\n## Features\n\n- Fast\n- Reliable\n:::\n\n:::right\nContact us\n:::')).toEqual([
      { kind: 'h2', inlines: [{ kind: 'text', text: 'Features' }], align: 'center' },
      { kind: 'ul', items: [[{ kind: 'text', text: 'Fast' }], [{ kind: 'text', text: 'Reliable' }]], align: 'center' },
      { kind: 'p', inlines: [{ kind: 'text', text: 'Contact us' }], align: 'right' },
    ]);
  });
});

describe('parseInline', () => {
  it('keeps safe links and drops unsafe ones to text', () => {
    expect(parseInline('[a](https://x.ca) [b](/pages/terms) [c](javascript:alert(1)) [d](//evil.com)')).toEqual([
      { kind: 'link', text: 'a', href: 'https://x.ca', internal: false },
      { kind: 'text', text: ' ' },
      { kind: 'link', text: 'b', href: '/pages/terms', internal: true },
      { kind: 'text', text: ' c) d' },
    ]);
  });

  it('links bare email addresses', () => {
    expect(parseInline('Write to info@shop.ca.')).toEqual([
      { kind: 'text', text: 'Write to ' },
      { kind: 'link', text: 'info@shop.ca', href: 'mailto:info@shop.ca', internal: false },
      { kind: 'text', text: '.' },
    ]);
  });

  it('never produces markup from text', () => {
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([{ kind: 'text', text: '<img src=x onerror=alert(1)>' }]);
  });
});

describe('safeHref', () => {
  it('allows only http(s), mailto and site-relative targets', () => {
    expect(safeHref('mailto:a@b.ca')).toEqual({ href: 'mailto:a@b.ca', internal: false });
    expect(safeHref('data:text/html,x')).toBeNull();
    expect(safeHref('JAVASCRIPT:x')).toBeNull();
  });
});

describe('markdownFromEditable', () => {
  it('keeps visual formatting in the existing Markdown format', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<app-rich-text><h2>Features</h2><p>Bold <strong>text</strong>, <em>clear</em>, <a href="https://shop.ca">learn</a><br>next</p><ul><li>Fast</li><li>Reliable</li></ul><p style="text-align: center;">Centered</p></app-rich-text>';

    expect(markdownFromEditable(root)).toBe(
      '## Features\n\nBold **text**, *clear*, [learn](https://shop.ca)  \nnext\n\n- Fast\n- Reliable\n\n:::center\nCentered\n:::',
    );
  });

  it('does not preserve unsafe pasted link targets', () => {
    const root = document.createElement('div');
    root.innerHTML = '<app-rich-text><p><a href="javascript:alert(1)">text</a></p></app-rich-text>';

    expect(markdownFromEditable(root)).toBe('text');
  });
});

describe('placeholders', () => {
  const values = { 'company.name': 'TechBridge', 'company.phone': '' };
  it('fills known values and blanks the rest', () => {
    expect(fillPlaceholders('Hi {{company.name}} / {{ company.phone }} / {{x.y}}', values)).toBe('Hi TechBridge /  / ');
  });
  it('lists placeholders without a value', () => {
    expect(missingPlaceholders('{{company.name}} {{company.phone}} {{company.phone}}', values)).toEqual(['company.phone']);
  });
});

describe('placeholderValues', () => {
  const company = { name: 'TB', addressLines: ['1 St', 'City'], email: 'a@b.ca', phone: null, website: null, privacyOfficerName: null, privacyOfficerEmail: null };
  it('falls back for a missing privacy officer on the storefront only', () => {
    expect(placeholderValues(company)['privacy.name']).toBe('our privacy officer');
    expect(placeholderValues(company, false)['privacy.name']).toBe('');
    expect(placeholderValues(company)['privacy.email']).toBe('a@b.ca');
    expect(placeholderValues(company)['company.address']).toBe('1 St, City');
  });
});
