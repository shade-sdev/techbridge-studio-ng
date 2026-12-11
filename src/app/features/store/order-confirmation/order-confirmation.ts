import { taxLines } from '../../../shared/models/tax';
import { afterNextRender, Component, computed, DestroyRef, effect, inject, input, Injector, signal } from '@angular/core';
import { DatePipe, NgOptimizedImage } from '@angular/common';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CustomerOrder, PAYMENT_METHOD_LABELS } from '../../../shared/models/checkout.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { CustomerAuthService } from '../../../core/services/customer-auth.service';

interface CheckoutFormAppearance {
  theme: 'stripe';
  labels: 'auto';
  inputs: 'spaced';
  variables: {
    borderRadius: string;
    colorBackground: string;
    colorDanger: string;
    colorPrimary: string;
    colorSuccess: string;
    colorText: string;
    fontFamily: string;
    fontSizeBase: string;
    spacingUnit: string;
  };
}

interface CheckoutFormInstance {
  mount(selector: string): void;
  on(event: 'confirm', listener: (event: unknown) => void): void;
  unmount(): void;
}

interface CheckoutFormActions {
  confirm(options: { formConfirmEvent: unknown }): Promise<unknown>;
}

interface CheckoutInstance {
  createForm(options: { layout: 'expanded' }): CheckoutFormInstance;
  loadActions(): Promise<
    | { type: 'success'; actions: CheckoutFormActions }
    | { type: 'error'; error?: { message?: string } }
  >;
}

interface StripeInstance {
  initCheckoutFormSdk(options: { clientSecret: Promise<string>; appearance: CheckoutFormAppearance }): CheckoutInstance;
}

interface StripeConstructor {
  (publishableKey: string): StripeInstance;
}

declare global {
  interface Window {
    Stripe?: StripeConstructor;
  }
}

/** /orders/:id — the order's unguessable UUID is the access key (like a receipt link). */
@Component({
  selector: 'app-order-confirmation',
  imports: [RouterLink, DatePipe, MoneyPipe, NgOptimizedImage],
  templateUrl: './order-confirmation.html',
  host: { class: 'flex flex-col' },
})
export class OrderConfirmation {
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  readonly id = input.required<string>();
  protected readonly customer = inject(CustomerAuthService);
  protected readonly startingPayment = signal(false);
  protected readonly paymentError = signal('');
  protected readonly embeddedFormReady = signal(false);
  private attemptedPaymentOrderId = '';
  private mountedForm: CheckoutFormInstance | null = null;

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

  constructor() {
    effect(() => {
      const current = this.order();
      if (
        !current ||
        current.paymentMethod !== 'stripe' ||
        current.paymentStatus !== 'unpaid' ||
        current.status === 'cancelled' ||
        this.attemptedPaymentOrderId === current.id
      ) {
        return;
      }

      this.attemptedPaymentOrderId = current.id;
      afterNextRender(() => void this.loadPaymentForm(current.id), { injector: this.injector });
    });
    this.destroyRef.onDestroy(() => this.mountedForm?.unmount());
  }

  protected optionsText(options: { value: string }[]): string {
    return options.map((o) => o.value).join(' • ');
  }

  protected async retryPaymentForm(): Promise<void> {
    await this.loadPaymentForm(this.id());
  }

  private async loadPaymentForm(orderId: string): Promise<void> {
    if (this.startingPayment()) return;
    this.startingPayment.set(true);
    this.paymentError.set('');
    this.embeddedFormReady.set(false);
    try {
      const paymentSession = await firstValueFrom(
        this.http.post<{ client_secret: string | null; publishable_key: string }>(
          '/api/store/payment-session',
          { orderId },
        ),
      );
      if (!paymentSession.client_secret) {
        this.orderResource.reload();
        throw new Error('This payment session is complete. Refresh the order to check its payment status.');
      }
      if (!window.Stripe) throw new Error('Stripe Checkout could not be loaded. Check your connection and try again.');

      const stripe = window.Stripe(paymentSession.publishable_key);
      const checkout = stripe.initCheckoutFormSdk({
        clientSecret: Promise.resolve(paymentSession.client_secret),
        appearance: {
          theme: 'stripe',
          labels: 'auto',
          inputs: 'spaced',
          variables: {
            borderRadius: '4px',
            colorBackground: '#ffffff',
            colorDanger: '#df1b41',
            colorPrimary: '#0570de',
            colorSuccess: '#00c853',
            colorText: '#30313d',
            fontFamily: 'default',
            fontSizeBase: '16px',
            spacingUnit: '4px',
          },
        },
      });
      const form = checkout.createForm({ layout: 'expanded' });
      form.mount('#stripe-checkout-form');
      this.mountedForm?.unmount();
      this.mountedForm = form;

      const result = await checkout.loadActions();
      if (result.type !== 'success') {
        throw new Error(result.error?.message ?? 'Stripe could not prepare the payment form.');
      }

      form.on('confirm', async (event) => {
        try {
          await result.actions.confirm({ formConfirmEvent: event });
          this.orderResource.reload();
        } catch (error) {
          console.error('Stripe payment confirmation failed:', error);
          this.paymentError.set('Payment could not be confirmed. Check your details and try again.');
        }
      });
      this.embeddedFormReady.set(true);
    } catch (err) {
      this.mountedForm?.unmount();
      this.mountedForm = null;
      this.paymentError.set(
        err instanceof HttpErrorResponse && typeof err.error?.error === 'string'
          ? err.error.error
          : err instanceof Error
            ? err.message
            : 'Secure payment could not be started. Please try again.',
      );
    } finally {
      this.startingPayment.set(false);
    }
  }
}
