import { Service, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { BRAND, SeoService } from './seo.service';

/** Route `data` keys read here. */
export interface SeoRouteData {
  description?: string;
  /** Keep out of search results. */
  noindex?: boolean;
  /** The page sets its own tags once its data loads (e.g. product detail). */
  managesSeo?: boolean;
}

/** Never indexed: the cart flow, order receipts and the backoffice. */
const PRIVATE_PATHS = [/^\/admin(\/|$)/, /^\/checkout(\/|$)/, /^\/orders\//, /^\/account(\/|$)/];

/** Query params that identify a distinct page; the rest (search, sort, page) are views of one. */
const CANONICAL_PARAMS = ['category'];

/**
 * Tab titles: "<route title> · TechBridge Studio" on the store, "<route title> · Backoffice" in admin.
 * Also resets description, canonical URL and robots for every navigation.
 */
@Service()
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly seo = inject(SeoService);
  private readonly fallback = this.title.getTitle();

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const page = this.buildTitle(snapshot);
    const data = deepestData(snapshot.root);
    const url = new URL(snapshot.url, 'http://x');

    if (url.pathname.startsWith('/admin')) {
      this.seo.set({ title: page ? `${page} · Backoffice` : `Backoffice · ${BRAND}`, path: url.pathname, noindex: true });
      return;
    }
    if (data.managesSeo) return;

    const query = new URLSearchParams();
    for (const key of CANONICAL_PARAMS) {
      const value = url.searchParams.get(key);
      if (value) query.set(key, value);
    }
    const qs = query.toString();

    this.seo.set({
      title: page ? `${page} · ${BRAND}` : this.fallback,
      description: data.description,
      path: url.pathname + (qs ? `?${qs}` : ''),
      noindex: data.noindex || PRIVATE_PATHS.some((re) => re.test(url.pathname)),
    });
  }
}

function deepestData(route: ActivatedRouteSnapshot): SeoRouteData {
  let data: SeoRouteData = {};
  for (let r: ActivatedRouteSnapshot | null = route; r; r = r.firstChild) data = { ...data, ...r.data };
  return data;
}
