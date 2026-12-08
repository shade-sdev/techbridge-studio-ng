import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormField, FormRoot, form, maxLength } from '@angular/forms/signals';
import { AdminCustomer, Page } from '../../../shared/models/admin.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { Pager } from '../../../shared/components/pager/pager';
import { StatusPill } from '../../../shared/components/status-pill/status-pill';

type AccountFilter = 'active' | 'blocked';

/** /admin/customers — store shopper accounts, newest first. Filters live in the URL. */
@Component({
  selector: 'app-customers',
  imports: [RouterLink, DatePipe, FormRoot, FormField, MoneyPipe, Pager, StatusPill],
  templateUrl: './customers.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class Customers {
  private readonly router = inject(Router);

  // Query params (withComponentInputBinding)
  readonly q = input<string>();
  readonly status = input<string>();
  readonly page = input<string>();

  protected readonly tabs: { value: AccountFilter | null; label: string }[] = [
    { value: null, label: 'All' },
    { value: 'active', label: 'Active' },
    { value: 'blocked', label: 'Blocked' },
  ];

  private readonly searchModel = linkedSignal(() => ({ q: this.q() ?? '' }));
  protected readonly searchForm = form(
    this.searchModel,
    (p) => maxLength(p.q, 80, { message: 'Keep searches under 80 characters' }),
    {
      submission: {
        action: async (f) => {
          this.navigate({ q: f.q().value().trim() || null, page: null });
          return undefined;
        },
      },
    },
  );

  protected readonly pageNumber = computed(() => Math.max(1, Number(this.page()) || 1));
  protected readonly hasFilters = computed(() => !!(this.q() || this.status()));

  protected readonly list = httpResource<Page<AdminCustomer>>(() => ({
    url: '/api/admin/customers',
    params: Object.fromEntries(
      Object.entries({ q: this.q(), status: this.status(), page: this.pageNumber() }).filter(([, v]) => v !== undefined && v !== ''),
    ) as Record<string, string | number>,
  }));
  protected readonly customers = computed(() => (this.list.hasValue() ? this.list.value().items : []));

  protected clearFilters(): void {
    this.router.navigate([], { queryParams: {} });
  }

  protected goToPage(page: number): void {
    this.navigate({ page: page > 1 ? page : null });
  }

  private navigate(queryParams: Record<string, string | number | null>): void {
    this.router.navigate([], { queryParams, queryParamsHandling: 'merge' });
  }
}
