import { taxLines } from '../../../shared/models/tax';
import { Component, computed, input } from '@angular/core';
import { DatePipe, NgOptimizedImage } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { CUSTOMER_STATUS, CustomerOrderDetail } from '../../../shared/models/account.models';
import { OrderStatus, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_TONES } from '../../../shared/models/admin.models';
import { OrderOption, PAYMENT_METHOD_LABELS } from '../../../shared/models/checkout.models';
import { provinceName } from '../../../shared/models/canada';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { StatusPill } from '../../../shared/components/status-pill/status-pill';
import { ReceiptButton } from '../../../shared/components/receipt-button/receipt-button';

interface Step {
  label: string;
  at: string | null;
  state: 'done' | 'current' | 'upcoming';
}

const PROGRESS: OrderStatus[] = ['pending', 'processing', 'shipped', 'delivered'];

/** /account/orders/:id — one of the shopper's orders, with where it is now. */
@Component({
  selector: 'app-account-order',
  imports: [RouterLink, DatePipe, MoneyPipe, StatusPill, ReceiptButton, NgOptimizedImage],
  templateUrl: './account-order.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class AccountOrder {
  readonly id = input.required<string>();

  protected readonly order = httpResource<CustomerOrderDetail>(() => `/api/account/orders/${this.id()}`);

  protected readonly statusText = CUSTOMER_STATUS;
  protected readonly paymentLabels = PAYMENT_STATUS_LABELS;
  protected readonly paymentTones = PAYMENT_STATUS_TONES;
  protected readonly methodLabels = PAYMENT_METHOD_LABELS;
  protected readonly provinceName = provinceName;
  /** GST / PST / QST / HST rows with their rates (shared/models/tax.ts). */
  protected readonly taxLines = taxLines;

  /** Received → Being prepared → On its way → Delivered (not shown for cancelled orders). */
  protected readonly steps = computed<Step[]>(() => {
    if (!this.order.hasValue()) return [];
    const o = this.order.value();
    const reached = PROGRESS.indexOf(o.status);
    const dates: Record<OrderStatus, string | null> = {
      pending: o.createdAt,
      processing: null,
      shipped: o.shippedAt,
      delivered: o.deliveredAt,
      cancelled: o.cancelledAt,
    };
    return PROGRESS.map((s, i) => ({
      label: CUSTOMER_STATUS[s].label,
      at: i <= reached ? dates[s] : null,
      state: i < reached || o.status === 'delivered' ? 'done' : i === reached ? 'current' : 'upcoming',
    }));
  });

  protected optionsText(options: OrderOption[]): string {
    return options.map((o) => o.value).join(' • ');
  }
}
