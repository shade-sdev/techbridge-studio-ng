import { TaxAmounts, TaxRates } from './tax';

/** Checkout + order shapes — mirror api/_checkout.ts. Money is integer cents. */

/** Legacy methods remain so older orders can still be displayed and edited. */
export type PaymentMethod = 'stripe' | 'interac_etransfer' | 'bank_transfer' | 'cash_on_delivery';
export type CheckoutPaymentMethod = 'stripe' | 'interac_etransfer';

export interface OrderOption {
  name: string;
  value: string;
}

export interface QuoteLine {
  productId: string;
  sku: string;
  name: string;
  options: OrderOption[];
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
}

/** Server-priced totals. `orderId`/`orderNumber` are null for a quote. */
export interface CheckoutResult {
  /** Province the tax was worked out for; null on a quote before one is chosen (tax is then 0). */
  taxRegion: string | null;
  orderId: string | null;
  orderNumber: string | null;
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  stripeFeeCents: number;
  taxCents: number;
  /** Each tax that applies (migration 008); zero amounts where it doesn't. */
  taxes: TaxAmounts;
  /** Rates applied; null on orders placed before tax by province. */
  taxRates: TaxRates | null;
  totalCents: number;
  lines: QuoteLine[];
}

export interface CheckoutItem {
  productId: string;
  quantity: number;
  options: OrderOption[];
}

export interface ShippingAddress {
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
}

export interface PlaceOrderRequest {
  idempotencyKey: string;
  paymentMethod: CheckoutPaymentMethod;
  notes: string;
  customer: { name: string; email: string; phone: string; company: string };
  shippingAddress: ShippingAddress;
  items: CheckoutItem[];
}

export type OrderStatus = 'pending' | 'paid' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'refunded';
export type PaymentStatus = 'unpaid' | 'paid' | 'failed' | 'refunded';

export interface CustomerOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  customerName: string;
  customerEmail: string;
  shippingAddress: ShippingAddress;
  subtotalCents: number;
  shippingCents: number;
  stripeFeeCents: number;
  taxCents: number;
  /** Each tax that applies (migration 008); zero amounts where it doesn't. */
  taxes: TaxAmounts;
  /** Rates applied; null on orders placed before tax by province. */
  taxRates: TaxRates | null;
  totalCents: number;
  currency: string;
  createdAt: string;
  paymentInstructions: string | null;
  supportEmail: string | null;
  items: (Omit<QuoteLine, 'productId'>)[];
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, { label: string; detail: string; icon: string }> = {
  stripe: {
    label: 'Stripe',
    detail: 'Pay securely by card and supported digital wallets through Stripe Checkout.',
    icon: 'credit_card',
  },
  interac_etransfer: {
    label: 'Interac e-Transfer',
    detail: 'Send your e-Transfer to sales@techbridgestudio.ca after placing your order.',
    icon: 'account_balance',
  },
  bank_transfer: {
    label: 'Bank transfer',
    detail: 'Bank details appear on your confirmation. Your order ships once payment clears.',
    icon: 'account_balance',
  },
  cash_on_delivery: {
    label: 'Cash on delivery',
    detail: 'Pay the courier when your order arrives.',
    icon: 'local_shipping',
  },
};
