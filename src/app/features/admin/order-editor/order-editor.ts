import { Component, Injector, afterNextRender, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormField, FormRoot, applyEach, form, maxLength, pattern, required, validate } from '@angular/forms/signals';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { AdminOrder, OrderableProduct } from '../../../shared/models/admin.models';
import { PAYMENT_METHOD_LABELS, PaymentMethod } from '../../../shared/models/checkout.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { TextField } from '../../../shared/components/text-field/text-field';
import { ProvinceField } from '../../../shared/components/province-field/province-field';
import { POSTAL_CODE_RE } from '../../../shared/models/canada';
import {
  EMAIL_RE,
  MAX_LINES,
  OrderFormModel,
  QUANTITY_RE,
  emptyLine,
  emptyOrderForm,
  itemsEditable,
  resolvedOptions,
  subtotalCents,
  toDetailsInput,
  toLineInputs,
  toNewOrderInput,
  toOrderForm,
  unitPriceCents,
} from './order-form.model';

/**
 * Create an order for a customer (/admin/orders/new) or edit one (/admin/orders/:id/edit).
 * New orders go through the same server-side checkout as the store (pricing, options, stock).
 */
@Component({
  selector: 'app-order-editor',
  imports: [RouterLink, FormRoot, FormField, MoneyPipe, TextField, ProvinceField],
  templateUrl: './order-editor.html',
  host: {
    class: 'flex flex-col gap-gutter-lg',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class OrderEditor implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  protected readonly auth = inject(AuthService);

  /** Route param; absent on /admin/orders/new. */
  readonly id = input<string>();

  protected readonly isNew = computed(() => !this.id());
  protected readonly readOnly = computed(() => !this.auth.canEdit());

  protected readonly order = httpResource<AdminOrder>(() => (this.id() ? `/api/admin/orders/${this.id()}` : undefined));
  protected readonly products = httpResource<OrderableProduct[]>(() => '/api/admin/order-products');
  protected readonly productList = computed(() => (this.products.hasValue() ? this.products.value() : []));
  private readonly productMap = computed(() => new Map(this.productList().map((p) => [p.id, p])));

  /** Existing orders only accept item changes while pending and unpaid. */
  protected readonly stripePaymentLocked = computed(
    () =>
      this.order.hasValue() &&
      this.order.value().paymentMethod === 'stripe' &&
      this.order.value().paymentStatus === 'unpaid' &&
      this.order.value().status === 'pending',
  );
  protected readonly itemsLocked = computed(
    () => this.order.hasValue() && (this.order.value().paymentMethod === 'stripe' || !itemsEditable(this.order.value())),
  );

  private readonly model = linkedSignal<OrderFormModel>(() =>
    this.order.hasValue() ? toOrderForm(this.order.value()) : emptyOrderForm(),
  );

  protected readonly orderForm = form(
    this.model,
    (o) => {
      required(o.name, { message: 'Enter the customer’s name' });
      maxLength(o.name, 120, { message: 'Keep it under 120 characters' });
      required(o.email, { message: 'Enter an email address' });
      pattern(o.email, EMAIL_RE, { message: 'Enter a valid email address' });
      maxLength(o.email, 254, { message: 'Keep it under 254 characters' });
      required(o.phone, { message: 'Enter a phone number' });
      maxLength(o.phone, 40, { message: 'Keep it under 40 characters' });
      maxLength(o.company, 120, { message: 'Keep it under 120 characters' });
      required(o.line1, { message: 'Enter the street address' });
      maxLength(o.line1, 200, { message: 'Keep it under 200 characters' });
      maxLength(o.line2, 200, { message: 'Keep it under 200 characters' });
      required(o.city, { message: 'Enter the city' });
      maxLength(o.city, 100, { message: 'Keep it under 100 characters' });
      required(o.region, { message: 'Choose the province or territory' });
      required(o.postalCode, { message: 'Enter the postal code' });
      pattern(o.postalCode, POSTAL_CODE_RE, { message: 'Enter a Canadian postal code, like K1A 0B1' });
      maxLength(o.notes, 1000, { message: 'Keep notes under 1,000 characters' });

      applyEach(o.items, (item) => {
        validate(item.productId, (ctx) => {
          // Untouched lines on an existing order aren't re-sent, so a deleted product there doesn't block a details-only save.
          if (this.itemsLocked() || (!this.isNew() && !this.orderForm.items().dirty())) return undefined;
          const id = ctx.value();
          if (!id) return { kind: 'required', message: 'Choose a product' };
          return this.products.hasValue() && !this.productMap().has(id)
            ? { kind: 'unavailable', message: 'This product can’t be ordered any more. Choose another or remove the line.' }
            : undefined;
        });
        pattern(item.quantity, QUANTITY_RE, { message: 'Enter a quantity from 1 to 99' });
      });
    },
    { submission: { action: async (f) => this.save(f().value()) } },
  );

  protected readonly paymentOptions = computed(() => {
    const methods = Object.entries(PAYMENT_METHOD_LABELS) as [PaymentMethod, { label: string }][];
    return methods.filter(([method]) => method !== 'stripe' && (!this.isNew() || method === 'interac_etransfer'));
  });
  protected readonly maxLines = MAX_LINES;

  /** Per-line product, option choices and prices for the template. */
  protected readonly lineViews = computed(() =>
    this.model().items.map((line) => {
      const product = this.productMap().get(line.productId) ?? null;
      const qty = QUANTITY_RE.test(line.quantity) ? Number(line.quantity) : 0;
      const unit = product ? unitPriceCents(line, product) : 0;
      return {
        product,
        options: product
          ? resolvedOptions(line, product).map((chosen) => ({
              ...chosen,
              values: product.options.find((o) => o.name === chosen.name)?.values ?? [],
            }))
          : [],
        unitCents: unit,
        lineCents: unit * qty,
        missing: line.missing,
      };
    }),
  );
  protected readonly subtotal = computed(() => subtotalCents(this.model().items, this.productMap()));

  protected readonly serverError = signal('');
  /** One key per page visit, so a double submit or retry can't create two orders. */
  private readonly idempotencyKey = crypto.randomUUID();

  hasUnsavedChanges(): boolean {
    return !this.readOnly() && this.orderForm().dirty();
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected addLine(formEl: HTMLElement): void {
    if (this.model().items.length >= MAX_LINES) return;
    this.orderForm.items().value.update((list) => [...list, emptyLine()]);
    this.orderForm.items().markAsDirty();
    const index = this.model().items.length - 1;
    afterNextRender(() => formEl.querySelector<HTMLElement>(`#line-${index}-product`)?.focus(), { injector: this.injector });
  }

  protected removeLine(index: number, formEl: HTMLElement): void {
    this.orderForm.items().value.update((list) => list.filter((_, i) => i !== index));
    this.orderForm.items().markAsDirty();
    afterNextRender(() => formEl.querySelector<HTMLElement>('#add-line')?.focus(), { injector: this.injector });
  }

  protected setOption(index: number, name: string, event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.orderForm.items().value.update((list) =>
      list.map((line, i) => (i === index ? { ...line, options: { ...line.options, [name]: value } } : line)),
    );
    this.orderForm.items().markAsDirty();
  }

  /** On a blocked submit, move focus to the first field with an error (WCAG 3.3.1). */
  protected focusFirstInvalid(formEl: HTMLFormElement): void {
    if (!this.orderForm().invalid()) return;
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), {
      injector: this.injector,
    });
  }

  private async save(m: OrderFormModel): Promise<undefined> {
    if (this.readOnly() || !this.products.hasValue()) return undefined;
    this.serverError.set('');
    const id = this.id();

    if (!id) {
      try {
        const created = await this.api.createOrder(toNewOrderInput(m, this.productMap(), this.idempotencyKey));
        this.orderForm().reset();
        this.toast.show(`Created order ${created.orderNumber}.`, 'success');
        await this.router.navigate(['/admin/orders', created.id], { replaceUrl: true });
      } catch (err) {
        this.serverError.set(adminErrorMessage(err, "Couldn't create the order. Please try again."));
      }
      return undefined;
    }

    const itemsChanged = !this.itemsLocked() && this.orderForm.items().dirty();
    let detailsSaved = false;
    try {
      let saved = await this.api.updateOrderDetails(id, toDetailsInput(m));
      detailsSaved = true;
      if (itemsChanged) saved = await this.api.updateOrderItems(id, toLineInputs(m.items, this.productMap()));
      this.order.set(saved);
      this.orderForm().reset();
      this.toast.show(`Saved order ${saved.orderNumber}.`, 'success');
      await this.router.navigate(['/admin/orders', id]);
    } catch (err) {
      const msg = adminErrorMessage(err, 'Please try again.');
      this.serverError.set(
        detailsSaved ? `Customer details were saved, but the items weren't changed: ${msg}` : `Couldn't save the order. ${msg}`,
      );
    }
    return undefined;
  }
}
