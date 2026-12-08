import { Component, computed, effect, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { BRAND, SeoService } from '../../../core/services/seo.service';
import { SiteService } from '../../../core/services/site.service';
import { PublicPage, fillPlaceholders } from '../../../shared/models/site.models';
import { RichText } from '../../../shared/components/rich-text/rich-text';

/** /pages/:slug — privacy policy, terms of sale and other pages written in Settings → Pages. */
@Component({
  selector: 'app-info-page',
  imports: [DatePipe, RouterLink, RichText],
  templateUrl: './info-page.html',
  host: { class: 'flex flex-col' },
})
export class InfoPage {
  private readonly seo = inject(SeoService);
  protected readonly site = inject(SiteService);

  /** Route param (withComponentInputBinding). */
  readonly slug = input.required<string>();

  protected readonly pageResource = httpResource<PublicPage>(() => `/api/store/pages/${encodeURIComponent(this.slug())}`);

  protected readonly notFound = computed(() => {
    const err = this.pageResource.error();
    return err instanceof HttpErrorResponse && err.status === 404;
  });

  /** The page with its placeholders filled in, once the company details have arrived too. */
  protected readonly page = computed(() => {
    if (!this.pageResource.hasValue() || !this.site.settled()) return null;
    const p = this.pageResource.value();
    const values = this.site.placeholders();
    return { ...p, title: fillPlaceholders(p.title, values), summary: fillPlaceholders(p.summary, values), body: fillPlaceholders(p.body, values) };
  });

  constructor() {
    effect(() => {
      const p = this.page();
      if (p) this.seo.set({ title: `${p.title} · ${BRAND}`, description: p.summary, path: `/pages/${p.slug}` });
      else if (this.notFound()) this.seo.set({ title: `Page not found · ${BRAND}`, path: `/pages/${this.slug()}`, noindex: true });
    });
  }
}
