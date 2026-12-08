import { Component, computed } from '@angular/core';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { CUSTOMER_STATUS, CustomerOrderSummary } from '../../../shared/models/account.models';
import { ORDER_STATUS_TONES, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_TONES } from '../../../shared/models/admin.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { StatusPill } from '../../../shared/components/status-pill/status-pill';

/** /account — the shopper's orders, newest first. */
@Component({
  selector: 'app-account-orders',
  imports: [RouterLink, DatePipe, MoneyPipe, StatusPill],
  templateUrl: './account-orders.html',
  host: { class: 'flex flex-col gap-gutter-md' },
})
export class AccountOrders {
  protected readonly list = httpResource<CustomerOrderSummary[]>(() => '/api/account/orders');
  protected readonly orders = computed(() => (this.list.hasValue() ? this.list.value() : []));

  protected readonly statusText = CUSTOMER_STATUS;
  protected readonly statusTones = ORDER_STATUS_TONES;
  protected readonly paymentLabels = PAYMENT_STATUS_LABELS;
  protected readonly paymentTones = PAYMENT_STATUS_TONES;

  protected itemsText(o: CustomerOrderSummary): string {
    if (!o.firstItemName) return `${o.itemCount} ${o.itemCount === 1 ? 'item' : 'items'}`;
    return o.lineCount > 1 ? `${o.firstItemName} + ${o.lineCount - 1} more` : `${o.itemCount} × ${o.firstItemName}`;
  }
}
