import { Component, computed, inject, signal } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminStats } from '../../../shared/models/admin.models';
import { formatMoney } from '../../../shared/pipes/money.pipe';
import { OrderTable } from '../order-table/order-table';

interface Kpi {
  label: string;
  icon: string;
  value: string;
  detail: string;
  link: string;
  queryParams?: Record<string, string>;
}

const RESTOCK_UNITS = 10;

/** Operations overview: this month's numbers, recent orders and stock that needs attention. */
@Component({
  selector: 'app-overview',
  imports: [RouterLink, OrderTable],
  templateUrl: './overview.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class Overview {
  private readonly api = inject(AdminApi);
  private readonly toast = inject(ToastService);
  protected readonly auth = inject(AuthService);

  protected readonly stats = httpResource<AdminStats>(() => '/api/admin/stats');
  protected readonly restockUnits = RESTOCK_UNITS;
  protected readonly restocking = signal<string | null>(null);

  protected readonly kpis = computed<Kpi[]>(() => {
    if (!this.stats.hasValue()) return [];
    const s = this.stats.value();
    const avg = s.ordersThisMonth ? Math.round(s.revenueThisMonthCents / s.ordersThisMonth) : 0;
    return [
      {
        label: 'Revenue this month',
        icon: 'payments',
        value: formatMoney(s.revenueThisMonthCents),
        detail: trend(s.revenueThisMonthCents, s.revenueLastMonthCents),
        link: '/admin/orders',
      },
      {
        label: 'To fulfil',
        icon: 'local_shipping',
        value: String(s.pendingFulfillment),
        detail: `${s.awaitingPayment} awaiting payment`,
        link: '/admin/orders',
        queryParams: { status: 'pending' },
      },
      {
        label: 'Active products',
        icon: 'inventory_2',
        value: String(s.activeSkus),
        detail: `${s.lowStockSkus} low or out of stock`,
        link: '/admin/inventory',
        queryParams: { status: 'active' },
      },
      {
        label: 'Average order',
        icon: 'trending_up',
        value: formatMoney(avg),
        detail: `${s.ordersThisMonth} ${s.ordersThisMonth === 1 ? 'order' : 'orders'} this month`,
        link: '/admin/orders',
      },
    ];
  });

  protected async restock(p: { id: string; sku: string }): Promise<void> {
    this.restocking.set(p.id);
    try {
      const stock = await this.api.adjustStock(p.id, RESTOCK_UNITS);
      this.toast.show(`Added ${RESTOCK_UNITS} units to ${p.sku}. Stock is now ${stock}.`, 'success');
      this.stats.reload();
    } catch (err) {
      this.toast.show(adminErrorMessage(err, `Couldn't restock ${p.sku}.`), 'error');
    } finally {
      this.restocking.set(null);
    }
  }
}

function trend(current: number, previous: number): string {
  if (!previous) return 'No sales last month to compare';
  const pct = Math.round(((current - previous) / previous) * 1000) / 10;
  return `${pct >= 0 ? '+' : ''}${pct}% vs last month`;
}
