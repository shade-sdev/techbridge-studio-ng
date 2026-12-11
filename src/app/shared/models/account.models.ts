/** Customer accounts — mirror api/_customers.ts and api/account.ts. */
import { OrderStatus, PaymentStatus } from './admin.models';
import { OrderOption, PaymentMethod, ShippingAddress } from './checkout.models';
import { TaxAmounts, TaxRates } from './tax';

export interface CustomerProfile {
  id: string;
  email: string;
  name: string;
  phone: string;
  company: string;
  createdAt: string;
}

export interface CustomerAuthResponse {
  token: string;
  customer: CustomerProfile;
}

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
  phone: string;
  company: string;
}

export type ProfileUpdate = Pick<CustomerProfile, 'name' | 'email' | 'phone' | 'company'>;

export interface CustomerOrderSummary {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  totalCents: number;
  currency: string;
  createdAt: string;
  itemCount: number;
  lineCount: number;
  firstItemName: string | null;
}

export interface CustomerOrderDetail {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  company: string | null;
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
  notes: string | null;
  createdAt: string;
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  paymentInstructions: string | null;
  supportEmail: string | null;
  items: { sku: string; name: string; options: OrderOption[]; unitPriceCents: number; quantity: number; lineTotalCents: number }[];
}

/** Shopper-facing wording for where an order is. */
export const CUSTOMER_STATUS: Record<OrderStatus, { label: string; detail: string }> = {
  pending: { label: 'Order received', detail: 'We have your order and will start on it soon.' },
  processing: { label: 'Being prepared', detail: 'We’re picking and packing your items.' },
  shipped: { label: 'On its way', detail: 'Your order has left our warehouse.' },
  delivered: { label: 'Delivered', detail: 'Your order has been delivered.' },
  cancelled: { label: 'Cancelled', detail: 'This order was cancelled.' },
};

/** Mirrors api/_customers.ts. */
export const MIN_CUSTOMER_PASSWORD = 10;
