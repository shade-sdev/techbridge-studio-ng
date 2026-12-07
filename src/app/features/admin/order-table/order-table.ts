import { Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  AdminOrderSummary,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_TONES,
} from '../../../shared/models/admin.models';
import { PAYMENT_METHOD_LABELS } from '../../../shared/models/checkout.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { StatusPill } from '../../../shared/components/status-pill/status-pill';

/** Orders as a table on desktop and cards on mobile. Used by the orders page and the overview. */
@Component({
  selector: 'app-order-table',
  imports: [RouterLink, DatePipe, MoneyPipe, StatusPill],
  templateUrl: './order-table.html',
  // Container query: the layout follows the space it's given (full page vs. overview column), not the viewport.
  host: { class: '@container block' },
})
export class OrderTable {
  readonly orders = input.required<AdminOrderSummary[]>();
  readonly caption = input('Orders');

  protected readonly statusLabels = ORDER_STATUS_LABELS;
  protected readonly statusTones = ORDER_STATUS_TONES;
  protected readonly paymentLabels = PAYMENT_STATUS_LABELS;
  protected readonly paymentTones = PAYMENT_STATUS_TONES;
  protected readonly methodLabels = PAYMENT_METHOD_LABELS;

  protected itemsText(o: AdminOrderSummary): string {
    if (!o.firstItemName) return '—';
    if (o.lineCount > 1) return `${o.firstItemName} + ${o.lineCount - 1} more`;
    return o.firstItemQuantity > 1 ? `${o.firstItemQuantity} × ${o.firstItemName}` : o.firstItemName;
  }
}
