import { Service, computed } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { PlaceholderValues, SiteInfo, placeholderValues } from '../../shared/models/site.models';

/** Company details and footer links for the storefront (Settings → Company / Pages in the backoffice). */
@Service()
export class SiteService {
  readonly resource = httpResource<SiteInfo>(() => '/api/store/site');

  /** Null while loading or if it failed: the footer then simply leaves these parts out. */
  readonly info = computed(() => (this.resource.hasValue() ? this.resource.value() : null));
  readonly company = computed(() => this.info()?.company ?? null);
  readonly footerPages = computed(() => this.info()?.footerPages ?? []);

  /** Values for {{company.*}} / {{privacy.*}} placeholders in page text. */
  readonly placeholders = computed<PlaceholderValues>(() => {
    const company = this.company();
    return company ? placeholderValues(company) : {};
  });
  /** Settled either way, so pages don't render placeholders as gaps and then fill them in. */
  readonly settled = computed(() => this.resource.hasValue() || !!this.resource.error());
}

/** "780-700-6745" → "tel:+17807006745" (North American numbers get +1). */
export function telHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return `tel:${digits}`;
  return `tel:${digits.length === 10 ? '+1' + digits : digits}`;
}
