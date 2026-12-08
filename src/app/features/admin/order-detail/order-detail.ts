import { ReceiptButton } from '../../../shared/components/receipt-button/receipt-button';
import { taxLines } from '../../../shared/models/tax';
import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  AdminOrder,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  OrderUpdate,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_TONES,
} from '../../../shared/models/admin.models';
import { PAYMENT_METHOD_LABELS } from '../../../shared/models/checkout.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { StatusPill } from '../../../shared/components/status-pill/status-pill';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';

interface OrderAction {
  label: string;
  icon: string;
  change: OrderUpdate;
  done: string;
  style: 'primary' | 'secondary' | 'danger';
  /** Ask first (cancel / refund). */
  confirm?: { title: string; message: string; confirmLabel: string };
}

/** One order: items, customer, payment and fulfilment, with the next valid status changes (admins only). */
@Component({
  selector: 'app-order-detail',
  imports: [RouterLink, DatePipe, MoneyPipe, StatusPill, ConfirmDialog, ReceiptButton],
  templateUrl: './order-detail.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class OrderDetail {
  private readonly api = inject(AdminApi);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);

  readonly id = input.required<string>();

  protected readonly order = httpResource<AdminOrder>(() => `/api/admin/orders/${this.id()}`);

  protected readonly statusLabels = ORDER_STATUS_LABELS;
  protected readonly statusTones = ORDER_STATUS_TONES;
  protected readonly paymentLabels = PAYMENT_STATUS_LABELS;
  /** GST / PST / QST / HST rows with their rates (shared/models/tax.ts). */
  protected readonly taxLines = taxLines;
  protected readonly paymentTones = PAYMENT_STATUS_TONES;
  protected readonly methodLabels = PAYMENT_METHOD_LABELS;

  protected readonly busy = signal(false);
  protected readonly pendingConfirm = signal<OrderAction | null>(null);
  protected readonly confirmOpen = signal(false);
  protected readonly deleteOpen = signal(false);
  protected readonly deleting = signal(false);

  /** What happens to stock depends on where the order is (admin_delete_order, migration 005). */
  protected readonly deleteMessage = computed(() => {
    if (!this.order.hasValue()) return '';
    const o = this.order.value();
    const stock =
      o.status === 'pending' || o.status === 'processing'
        ? 'Its items go back into stock.'
        : o.status === 'cancelled'
          ? 'Its items were already returned to stock when it was cancelled.'
          : 'Stock isn’t changed, because the items have already shipped.';
    return `${o.orderNumber} and its line items will be removed permanently. ${stock} This can’t be undone.`;
  });

  /** Mirrors the transitions allowed by admin_update_order (migration 004). */
  protected readonly actions = computed<OrderAction[]>(() => {
    if (!this.order.hasValue()) return [];
    const o = this.order.value();
    const list: OrderAction[] = [];
    const open = o.status === 'pending' || o.status === 'processing';

    if (o.paymentStatus === 'unpaid' && o.status !== 'cancelled') {
      list.push({
        label: 'Mark as paid',
        icon: 'payments',
        change: o.status === 'pending' ? { paymentStatus: 'paid', status: 'processing' } : { paymentStatus: 'paid' },
        done: `${o.orderNumber} marked as paid.`,
        style: 'primary',
      });
    }
    if (o.status === 'pending') {
      list.push({ label: 'Start processing', icon: 'inventory', change: { status: 'processing' }, done: `${o.orderNumber} is being processed.`, style: 'secondary' });
    }
    if (open) {
      list.push({ label: 'Mark as shipped', icon: 'local_shipping', change: { status: 'shipped' }, done: `${o.orderNumber} marked as shipped.`, style: 'secondary' });
    }
    if (o.status === 'shipped') {
      list.push({ label: 'Mark as delivered', icon: 'task_alt', change: { status: 'delivered' }, done: `${o.orderNumber} marked as delivered.`, style: 'primary' });
    }
    if (o.paymentStatus === 'paid') {
      list.push({
        label: 'Mark as refunded',
        icon: 'currency_exchange',
        change: { paymentStatus: 'refunded' },
        done: `${o.orderNumber} marked as refunded.`,
        style: 'secondary',
        confirm: {
          title: `Mark ${o.orderNumber} as refunded?`,
          message: 'Only do this after the money has been returned to the customer. This can’t be undone here.',
          confirmLabel: 'Mark as refunded',
        },
      });
    }
    if (open) {
      list.push({
        label: 'Cancel order',
        icon: 'cancel',
        change: { status: 'cancelled' },
        done: `${o.orderNumber} cancelled and its items returned to stock.`,
        style: 'danger',
        confirm: {
          title: `Cancel ${o.orderNumber}?`,
          message: 'The ordered items go back into stock. This can’t be undone.',
          confirmLabel: 'Cancel order',
        },
      });
    }
    return list;
  });

  protected readonly timeline = computed(() => {
    if (!this.order.hasValue()) return [];
    const o = this.order.value();
    return [
      { label: 'Placed', at: o.createdAt },
      { label: 'Paid', at: o.paidAt },
      { label: 'Shipped', at: o.shippedAt },
      { label: 'Delivered', at: o.deliveredAt },
      { label: 'Cancelled', at: o.cancelledAt },
    ].filter((e): e is { label: string; at: string } => !!e.at);
  });

  protected async remove(): Promise<void> {
    if (!this.order.hasValue() || this.deleting()) return;
    const number = this.order.value().orderNumber;
    this.deleting.set(true);
    try {
      await this.api.deleteOrder(this.id());
      this.toast.show(`Deleted order ${number}.`, 'success');
      await this.router.navigate(['/admin/orders']);
    } catch (err) {
      this.toast.show(adminErrorMessage(err, "Couldn't delete the order."), 'error');
    } finally {
      this.deleting.set(false);
    }
  }

  protected optionsText(options: { value: string }[]): string {
    return options.map((o) => o.value).join(' • ');
  }

  protected run(action: OrderAction): void {
    if (action.confirm) {
      this.pendingConfirm.set(action);
      this.confirmOpen.set(true);
    } else {
      this.apply(action);
    }
  }

  protected async apply(action: OrderAction | null): Promise<void> {
    if (!action) return;
    this.busy.set(true);
    try {
      const updated = await this.api.updateOrder(this.id(), action.change);
      this.order.set(updated);
      this.toast.show(action.done, 'success');
    } catch (err) {
      this.toast.show(adminErrorMessage(err, "Couldn't update the order."), 'error');
      this.order.reload();
    } finally {
      this.busy.set(false);
      this.pendingConfirm.set(null);
    }
  }
}
