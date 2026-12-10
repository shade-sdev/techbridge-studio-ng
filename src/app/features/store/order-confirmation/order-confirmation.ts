import { taxLines } from '../../../shared/models/tax';
import { Component, computed, inject, input } from '@angular/core';
import { DatePipe, NgOptimizedImage } from '@angular/common';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { CustomerOrder, PAYMENT_METHOD_LABELS } from '../../../shared/models/checkout.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { CustomerAuthService } from '../../../core/services/customer-auth.service';

/** /orders/:id — the order's unguessable UUID is the access key (like a receipt link). */
@Component({
  selector: 'app-order-confirmation',
  imports: [RouterLink, DatePipe, MoneyPipe, NgOptimizedImage],
  templateUrl: './order-confirmation.html',
  host: { class: 'flex flex-col' },
})
export class OrderConfirmation {
  readonly id = input.required<string>();
  protected readonly customer = inject(CustomerAuthService);

  protected readonly orderResource = httpResource<CustomerOrder>(
    () => `/api/store/orders/${encodeURIComponent(this.id())}`,
  );
  protected readonly order = computed(() => (this.orderResource.hasValue() ? this.orderResource.value() : null));
  protected readonly notFound = computed(() => {
    const err = this.orderResource.error();
    return err instanceof HttpErrorResponse && err.status === 404;
  });

  protected readonly paymentLabels = PAYMENT_METHOD_LABELS;
  /** GST / PST / QST / HST rows with their rates (shared/models/tax.ts). */
  protected readonly taxLines = taxLines;

  protected optionsText(options: { value: string }[]): string {
    return options.map((o) => o.value).join(' • ');
  }
}
