/** Backoffice shapes — mirror api/_admin-products.ts and api/_admin-orders.ts. Money is integer cents. */
import { ProductImage, ProductOption, ProductSpec } from './catalog.models';
import { PaymentMethod } from './checkout.models';
import { StaffRole } from './auth.models';
import { TaxAmounts, TaxRates } from './tax';

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// ── products ─────────────────────────────────────────────────────────────────

export type ProductStatus = 'draft' | 'active' | 'archived';

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  active: 'Active',
  draft: 'Draft',
  archived: 'Archived',
};

export interface AdminProductRow {
  id: string;
  sku: string;
  slug: string;
  name: string;
  status: ProductStatus;
  priceCents: number | null;
  stock: number;
  lowStockThreshold: number;
  isFeatured: boolean;
  image: ProductImage | null;
  category: { name: string; icon: string } | null;
  updatedAt: string;
}

export interface AdminProductInput {
  sku: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  categoryId: string | null;
  priceCents: number | null;
  compareAtCents: number | null;
  stock: number;
  lowStockThreshold: number;
  status: ProductStatus;
  isFeatured: boolean;
  badge: string | null;
  specs: ProductSpec[];
  options: ProductOption[];
  images: ProductImage[];
}

export interface AdminProduct extends AdminProductInput {
  id: string;
  updatedAt: string;
}

// ── orders ───────────────────────────────────────────────────────────────────

export type OrderStatus = 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'paid' | 'failed' | 'refunded';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  processing: 'Processing',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'Unpaid',
  paid: 'Paid',
  failed: 'Failed',
  refunded: 'Refunded',
};

export interface AdminOrderSummary {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  customerName: string;
  company: string | null;
  totalCents: number;
  /** Number of order lines (distinct products/option combos), not units. */
  lineCount: number;
  firstItemQuantity: number;
  firstItemName: string | null;
  createdAt: string;
}

export interface AdminOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  company: string | null;
  /** Store account that placed it; null for guest orders. */
  customerId: string | null;
  shippingAddress: {
    line1: string;
    line2?: string;
    city: string;
    region?: string;
    postalCode?: string;
    country: string;
  };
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
  items: {
    productId: string | null;
    sku: string;
    name: string;
    options: { name: string; value: string }[];
    unitPriceCents: number;
    quantity: number;
    lineTotalCents: number;
  }[];
}

export interface OrderUpdate {
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
}

// ── dashboard ────────────────────────────────────────────────────────────────

export interface AdminStats {
  revenueThisMonthCents: number;
  revenueLastMonthCents: number;
  ordersThisMonth: number;
  pendingFulfillment: number;
  awaitingPayment: number;
  activeSkus: number;
  lowStockSkus: number;
  recentOrders: AdminOrderSummary[];
  lowStock: { id: string; sku: string; name: string; stock: number; lowStockThreshold: number }[];
}

/** Server error body from /api/admin/*. */
export interface AdminErrorBody {
  error: string;
  field?: string | null;
}

// ── status → pill tone ───────────────────────────────────────────────────────

export type StatusTone = 'success' | 'warning' | 'error' | 'info' | 'neutral';

export const ORDER_STATUS_TONES: Record<OrderStatus, StatusTone> = {
  pending: 'warning',
  processing: 'info',
  shipped: 'info',
  delivered: 'success',
  cancelled: 'neutral',
};

export const PAYMENT_STATUS_TONES: Record<PaymentStatus, StatusTone> = {
  unpaid: 'warning',
  paid: 'success',
  failed: 'error',
  refunded: 'neutral',
};

export const PRODUCT_STATUS_TONES: Record<ProductStatus, StatusTone> = {
  active: 'success',
  draft: 'info',
  archived: 'neutral',
};

// ── categories ───────────────────────────────────────────────────────────────

export interface CategoryInput {
  name: string;
  /** Empty → generated from the name. */
  slug: string;
  description: string;
  /** Material Symbols icon name. */
  icon: string;
}

export interface AdminCategory extends CategoryInput {
  id: string;
  sortOrder: number;
  productCount: number;
}

// ── order create / edit ──────────────────────────────────────────────────────

export interface OrderLineInput {
  productId: string;
  quantity: number;
  options: { name: string; value: string }[];
}

export interface OrderAddress {
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
}

/** POST /api/admin/orders — same shape as a storefront order. */
export interface NewOrderInput {
  idempotencyKey: string;
  paymentMethod: PaymentMethod;
  notes: string;
  customer: { name: string; email: string; phone: string; company: string };
  shippingAddress: OrderAddress;
  items: OrderLineInput[];
}

/** PUT /api/admin/orders/:id — everything except items and amounts. */
export interface OrderDetailsInput {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  company: string;
  paymentMethod: PaymentMethod;
  notes: string;
  shippingAddress: OrderAddress;
}

/** GET /api/admin/order-products — active products for the item picker. */
export interface OrderableProduct {
  id: string;
  sku: string;
  name: string;
  priceCents: number;
  stock: number;
  options: ProductOption[];
}

// ── staff accounts (/api/admin/staff) ──

export interface StaffMember {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  isBlocked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffInput {
  name: string;
  email: string;
  role: StaffRole;
  isBlocked: boolean;
  /** Required for a new account; blank when editing keeps the current password. */
  password: string;
}

export const STAFF_ROLE_LABELS: Record<StaffRole, { label: string; detail: string }> = {
  admin: { label: 'Admin', detail: 'Can change everything, including staff accounts.' },
  viewer: { label: 'Viewer', detail: 'Read-only: can see orders, inventory and categories but not change them.' },
};

/** Mirrors api/_admin-staff.ts. */
export const MIN_PASSWORD = 10;

// ── Customer accounts (store shoppers) ──

/** A store customer as staff see it: profile, account state and order totals. */
export interface AdminCustomer {
  id: string;
  email: string;
  name: string;
  phone: string;
  company: string;
  isBlocked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  orderCount: number;
  /** Excludes cancelled and refunded orders. */
  totalSpentCents: number;
}

/** PUT /api/admin/customers/:id. An empty password keeps the current one. */
export interface AdminCustomerInput {
  name: string;
  email: string;
  phone: string;
  company: string;
  isBlocked: boolean;
  password: string;
}
