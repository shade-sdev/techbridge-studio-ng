import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormField, FormRoot, form, maxLength } from '@angular/forms/signals';
import {
  AdminOrderSummary,
  ORDER_STATUS_LABELS,
  OrderStatus,
  PAYMENT_STATUS_LABELS,
  Page,
  PaymentStatus,
} from '../../../shared/models/admin.models';
import { AuthService } from '../../../core/services/auth.service';
import { Pager } from '../../../shared/components/pager/pager';
import { OrderTable } from '../order-table/order-table';

/** All orders, newest first, with status tabs, payment filter and search. Filters live in the URL. */
@Component({
  selector: 'app-orders',
  imports: [RouterLink, FormRoot, FormField, Pager, OrderTable],
  templateUrl: './orders.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class Orders {
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);

  // Query params (withComponentInputBinding)
  readonly q = input<string>();
  readonly status = input<string>();
  readonly payment = input<string>();
  readonly page = input<string>();

  protected readonly statusTabs: { value: OrderStatus | null; label: string }[] = [
    { value: null, label: 'All' },
    ...(Object.entries(ORDER_STATUS_LABELS) as [OrderStatus, string][]).map(([value, label]) => ({ value, label })),
  ];
  protected readonly paymentOptions = Object.entries(PAYMENT_STATUS_LABELS) as [PaymentStatus, string][];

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
  protected readonly hasFilters = computed(() => !!(this.q() || this.status() || this.payment()));

  protected readonly list = httpResource<Page<AdminOrderSummary>>(() => ({
    url: '/api/admin/orders',
    params: Object.fromEntries(
      Object.entries({ q: this.q(), status: this.status(), payment: this.payment(), page: this.pageNumber() }).filter(
        ([, v]) => v !== undefined && v !== '',
      ),
    ) as Record<string, string | number>,
  }));
  protected readonly orders = computed(() => (this.list.hasValue() ? this.list.value().items : []));

  protected filterPayment(event: Event): void {
    this.navigate({ payment: (event.target as HTMLSelectElement).value || null, page: null });
  }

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
