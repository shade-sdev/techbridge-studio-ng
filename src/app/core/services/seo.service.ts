import { DOCUMENT } from '@angular/common';
import { Service, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';

export const BRAND = 'TechBridge Studio';
export const DEFAULT_DESCRIPTION =
  'Electronic parts and equipment, shipped across Canada. Compare specs, check live stock and order from TechBridge Studio.';

export interface PageSeo {
  /** Full document title, already branded. */
  title: string;
  description?: string;
  /** Path (and query, if it identifies the page) for the canonical URL, e.g. "/catalog?category=power". */
  path: string;
  /** Absolute or root-relative image for link previews. */
  image?: string | null;
  type?: 'website' | 'product';
  /** Keep the page out of search results (cart flow, receipts, backoffice, missing pages). */
  noindex?: boolean;
  /** schema.org structured data, rendered as one JSON-LD script. */
  jsonLd?: object | object[] | null;
}

/** Keeps the head tags search engines and link previews read in step with the current page. */
@Service()
export class SeoService {
  private readonly document = inject(DOCUMENT);
  private readonly meta = inject(Meta);
  private readonly titleService = inject(Title);

  get origin(): string {
    return this.document.location.origin;
  }

  absolute(pathOrUrl: string): string {
    return new URL(pathOrUrl, this.origin + '/').href;
  }

  set(page: PageSeo): void {
    const url = this.absolute(page.path);
    const description = page.description?.trim() || DEFAULT_DESCRIPTION;
    const image = this.absolute(page.image || '/logo-full.webp');

    this.titleService.setTitle(page.title);
    this.tag('name', 'description', description);
    this.tag('name', 'robots', page.noindex ? 'noindex, nofollow' : 'index, follow');
    this.tag('property', 'og:title', page.title);
    this.tag('property', 'og:description', description);
    this.tag('property', 'og:type', page.type ?? 'website');
    this.tag('property', 'og:url', url);
    this.tag('property', 'og:image', image);
    this.tag('name', 'twitter:card', page.image ? 'summary_large_image' : 'summary');
    this.canonical(page.noindex ? null : url);
    this.jsonLd(page.noindex ? null : (page.jsonLd ?? null));
  }

  private tag(attr: 'name' | 'property', key: string, content: string): void {
    this.meta.updateTag({ [attr]: key, content }, `${attr}="${key}"`);
  }

  private canonical(href: string | null): void {
    let link = this.document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!href) {
      link?.remove();
      return;
    }
    if (!link) {
      link = this.document.createElement('link');
      link.rel = 'canonical';
      this.document.head.append(link);
    }
    link.href = href;
  }

  private jsonLd(data: object | object[] | null): void {
    const id = 'seo-jsonld';
    let script = this.document.getElementById(id);
    if (!data) {
      script?.remove();
      return;
    }
    if (!script) {
      script = this.document.createElement('script');
      script.id = id;
      script.setAttribute('type', 'application/ld+json');
      this.document.head.append(script);
    }
    // "<" escaped so product text can never close the script element.
    script.textContent = JSON.stringify(data).replace(/</g, '\\u003c');
  }
}
