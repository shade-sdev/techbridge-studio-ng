import { SkipLink } from '../../../shared/components/skip-link/skip-link';
import { Component, Injector, afterNextRender, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormField, FormRoot, email, form, maxLength, pattern, required } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { CartService } from '../../../core/services/cart.service';
import { CustomerAuthService } from '../../../core/services/customer-auth.service';
import {
  CheckoutItem,
  CheckoutResult,
  CheckoutPaymentMethod,
  PlaceOrderRequest,
} from '../../../shared/models/checkout.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { BrandMark } from '../../../shared/components/brand-mark/brand-mark';
import { GlassBackdrop } from '../../../shared/components/glass-backdrop/glass-backdrop';
import { ProductVisual } from '../../../shared/components/product-visual/product-visual';
import { TextField } from '../../../shared/components/text-field/text-field';
import { ProvinceField } from '../../../shared/components/province-field/province-field';
import { taxLines } from '../../../shared/models/tax';
import { POSTAL_CODE_RE, SHIP_COUNTRY, formatPostalCode } from '../../../shared/models/canada';
import { CartDrawer } from '../cart-drawer/cart-drawer';

interface CheckoutModel {
  name: string;
  company: string;
  email: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  paymentMethod: CheckoutPaymentMethod;
  notes: string;
}

/** Server error body from /api/store/quote and /api/store/checkout. */
function apiMessage(err: unknown, fallback: string): string {
  const msg = err instanceof HttpErrorResponse ? err.error?.error : null;
  return typeof msg === 'string' ? msg : fallback;
}

@Component({
  selector: 'app-checkout',
  imports: [
    SkipLink,
    RouterLink,
    FormField,
    FormRoot,
    MoneyPipe,
    BrandMark,
    GlassBackdrop,
    ProductVisual,
    TextField,
    ProvinceField,
    CartDrawer,
  ],
  templateUrl: './checkout.html',
})
export class Checkout {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  protected readonly cart = inject(CartService);
  protected readonly customer = inject(CustomerAuthService);

  /** One key per visit: a retried submit returns the order already placed instead of a duplicate. */
  private readonly idempotencyKey = crypto.randomUUID();

  /** What the server prices. Compared by value so a price-only cart update doesn't re-quote. */
  private readonly items = computed<CheckoutItem[]>(
    () => this.cart.lines().map((l) => ({ productId: l.productId, quantity: l.quantity, options: l.options })),
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );

  /** Province chosen for delivery — sales tax depends on it. */
  private readonly region = computed(() => this.model().region);

  /** Live server quote — the totals shown here are the ones the order will be charged. */
  protected readonly quote = httpResource<CheckoutResult>(() =>
    this.items().length
      ? {
          url: '/api/store/quote',
          method: 'POST',
          body: { items: this.items(), region: this.region() || null, paymentMethod: this.paymentMethod() },
        }
      : undefined,
  );
  /** Keeps the last totals on screen while a new quote (e.g. another province) loads. */
  protected readonly totals = linkedSignal<CheckoutResult | undefined, CheckoutResult | null>({
    source: () => (this.quote.hasValue() ? this.quote.value() : undefined),
    computation: (next, previous) => next ?? (this.items().length ? (previous?.value ?? null) : null),
  });
  protected readonly taxLines = computed(() => {
    const t = this.totals();
    return t ? taxLines(t.taxes, t.taxRates, t.taxCents) : [];
  });
  protected readonly quoteError = computed(() =>
    this.quote.error() ? apiMessage(this.quote.error(), "We couldn't price your cart. Try again.") : null,
  );

  protected readonly placeError = signal('');
  protected readonly paymentMethod = computed(() => this.model().paymentMethod);
  protected readonly paymentMethods = [
    {
      value: 'stripe',
      label: 'Stripe secure checkout',
      detail: 'Pay by card and supported payment methods in Stripe’s embedded secure form.',
      icon: 'credit_card',
    },
    {
      value: 'interac_etransfer',
      label: 'Interac e-Transfer',
      detail: 'Send payment to sales@techbridgestudio.ca after placing your order.',
      icon: 'account_balance',
    },
  ] as const;

  private readonly model = signal<CheckoutModel>({
    name: '',
    company: '',
    email: '',
    phone: '',
    line1: '',
    line2: '',
    city: '',
    region: '',
    postalCode: '',
    country: SHIP_COUNTRY,
    paymentMethod: 'stripe',
    notes: '',
  });

  protected readonly checkoutForm = form(
    this.model,
    (p) => {
      required(p.name, { message: 'Enter your full name' });
      maxLength(p.name, 120);
      maxLength(p.company, 120);
      required(p.email, { message: 'Enter your email address' });
      email(p.email, { message: 'Enter a valid email address' });
      required(p.phone, { message: 'Enter a phone number for the courier' });
      maxLength(p.phone, 40);
      required(p.line1, { message: 'Enter your street address' });
      maxLength(p.line1, 200);
      maxLength(p.line2, 200);
      required(p.city, { message: 'Enter your city' });
      maxLength(p.city, 100);
      required(p.region, { message: 'Choose your province or territory' });
      required(p.postalCode, { message: 'Enter your postal code' });
      pattern(p.postalCode, POSTAL_CODE_RE, { message: 'Enter a Canadian postal code, like K1A 0B1' });
      maxLength(p.notes, 1000, { message: 'Keep notes under 1,000 characters' });
    },
    { submission: { action: async (f) => this.placeOrder(f().value()) } },
  );

  constructor() {
    // Signed in: start from the account's contact details (still editable for this order).
    const me = this.customer.customer();
    if (me) {
      this.model.update((m) => ({ ...m, name: me.name, email: me.email, phone: me.phone, company: me.company }));
    }

    // Keep the cart drawer's prices in step with what the server quoted.
    effect(() => {
      const t = this.totals();
      if (t) this.cart.applyServerPrices(t.lines.map((l) => l.unitPriceCents));
    });
  }

  /** On a blocked submit, move focus to the first field with an error (WCAG 3.3.1). */
  protected focusFirstInvalid(formEl: HTMLFormElement): void {
    if (!this.checkoutForm().invalid()) return;
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), {
      injector: this.injector,
    });
  }

  protected optionsText(options: { value: string }[]): string {
    return options.map((o) => o.value).join(' • ');
  }

  private async placeOrder(v: CheckoutModel): Promise<undefined> {
    this.placeError.set('');
    const body: PlaceOrderRequest = {
      idempotencyKey: this.idempotencyKey,
      paymentMethod: v.paymentMethod,
      notes: v.notes,
      customer: { name: v.name, email: v.email, phone: v.phone, company: v.company },
      shippingAddress: {
        line1: v.line1,
        line2: v.line2,
        city: v.city,
        region: v.region,
        postalCode: formatPostalCode(v.postalCode),
        country: SHIP_COUNTRY,
      },
      items: this.items(),
    };
    try {
      const result = await firstValueFrom(this.http.post<CheckoutResult>('/api/store/checkout', body));
      this.cart.clear();
      if (!result.orderId) throw new Error('The order confirmation could not be opened.');
      await this.router.navigate(['/orders', result.orderId], { replaceUrl: true });
    } catch (err) {
      const errorOrderId = err instanceof HttpErrorResponse ? err.error?.orderId : null;
      if (typeof errorOrderId === 'string') {
        this.cart.clear();
        await this.router.navigate(['/orders', errorOrderId], { replaceUrl: true });
      } else {
        this.placeError.set(apiMessage(err, 'Something went wrong placing your order. Please try again.'));
      }
      this.quote.reload(); // stock or prices may have changed
    }
    return undefined;
  }
}
