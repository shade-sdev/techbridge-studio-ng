import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormField, FormRoot, form, maxLength } from '@angular/forms/signals';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  AdminCategory,
  AdminProductRow,
  PRODUCT_STATUS_LABELS,
  PRODUCT_STATUS_TONES,
  Page,
  ProductStatus,
} from '../../../shared/models/admin.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { Pager } from '../../../shared/components/pager/pager';
import { ProductVisual } from '../../../shared/components/product-visual/product-visual';
import { StatusPill } from '../../../shared/components/status-pill/status-pill';
import { StockBadge } from '../../../shared/components/stock-badge/stock-badge';

const RESTOCK_UNITS = 10;

/** Product list with search, status / stock filters and quick restock. Filters live in the URL. */
@Component({
  selector: 'app-inventory',
  imports: [RouterLink, FormRoot, FormField, MoneyPipe, Pager, ProductVisual, StatusPill, StockBadge],
  templateUrl: './inventory.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class Inventory {
  private readonly router = inject(Router);
  private readonly api = inject(AdminApi);
  private readonly toast = inject(ToastService);
  protected readonly auth = inject(AuthService);

  // Query params (withComponentInputBinding)
  readonly q = input<string>();
  readonly status = input<string>();
  readonly stock = input<string>();
  /** Category id, or 'none' for uncategorised. */
  readonly category = input<string>();
  readonly page = input<string>();

  protected readonly restockUnits = RESTOCK_UNITS;
  protected readonly statusLabels = PRODUCT_STATUS_LABELS;
  protected readonly statusTones = PRODUCT_STATUS_TONES;
  protected readonly statusOptions = Object.entries(PRODUCT_STATUS_LABELS) as [ProductStatus, string][];
  protected readonly stockOptions = [
    ['low', 'Low stock'],
    ['out', 'Out of stock'],
    ['in', 'In stock'],
  ] as const;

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
  protected readonly hasFilters = computed(() => !!(this.q() || this.status() || this.stock() || this.category()));

  protected readonly categories = httpResource<AdminCategory[]>(() => '/api/admin/categories');
  protected readonly categoryOptions = computed(() => (this.categories.hasValue() ? this.categories.value() : []));

  protected readonly list = httpResource<Page<AdminProductRow>>(() => ({
    url: '/api/admin/products',
    params: clean({
      q: this.q(),
      status: this.status(),
      stock: this.stock(),
      category: this.category(),
      page: this.pageNumber(),
    }),
  }));
  protected readonly rows = computed(() => (this.list.hasValue() ? this.list.value().items : []));

  /** Product id currently being restocked (disables its button). */
  protected readonly restocking = signal<string | null>(null);

  protected filter(key: 'status' | 'stock' | 'category', event: Event): void {
    this.navigate({ [key]: (event.target as HTMLSelectElement).value || null, page: null });
  }

  protected clearFilters(): void {
    this.router.navigate([], { queryParams: {} });
  }

  protected goToPage(page: number): void {
    this.navigate({ page: page > 1 ? page : null });
  }

  protected async restock(p: AdminProductRow): Promise<void> {
    this.restocking.set(p.id);
    try {
      const stock = await this.api.adjustStock(p.id, RESTOCK_UNITS);
      this.toast.show(`Added ${RESTOCK_UNITS} units to ${p.sku}. Stock is now ${stock}.`, 'success');
      this.list.reload();
    } catch (err) {
      this.toast.show(adminErrorMessage(err, `Couldn't restock ${p.sku}.`), 'error');
    } finally {
      this.restocking.set(null);
    }
  }

  private navigate(queryParams: Record<string, string | number | null>): void {
    this.router.navigate([], { queryParams, queryParamsHandling: 'merge' });
  }
}

/** Drops empty values so they don't end up in the request URL. */
function clean(params: Record<string, string | number | undefined>): Record<string, string | number> {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '')) as Record<
    string,
    string | number
  >;
}
