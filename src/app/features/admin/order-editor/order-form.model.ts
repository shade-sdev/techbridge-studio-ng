import {
  AdminOrder,
  NewOrderInput,
  OrderDetailsInput,
  OrderLineInput,
  OrderableProduct,
} from '../../../shared/models/admin.models';
import { PaymentMethod } from '../../../shared/models/checkout.models';
import { SHIP_COUNTRY, formatPostalCode } from '../../../shared/models/canada';

export interface OrderFormLine {
  productId: string;
  /** Text so the field can hold what's typed; validated as 1–99. */
  quantity: string;
  /** Option name → chosen value. Resolved against the product's current options when saving. */
  options: Record<string, string>;
  /** "SKU — name" of a product that's no longer orderable (shown so staff know to replace it). */
  missing: string | null;
}

export interface OrderFormModel {
  name: string;
  email: string;
  phone: string;
  company: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  paymentMethod: PaymentMethod;
  notes: string;
  items: OrderFormLine[];
}

export const QUANTITY_RE = /^(?:[1-9]|[1-9]\d)$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_LINES = 50;

export function emptyLine(): OrderFormLine {
  return { productId: '', quantity: '1', options: {}, missing: null };
}

export function emptyOrderForm(): OrderFormModel {
  return {
    name: '',
    email: '',
    phone: '',
    company: '',
    line1: '',
    line2: '',
    city: '',
    region: '',
    postalCode: '',
    country: SHIP_COUNTRY,
    paymentMethod: 'interac_etransfer',
    notes: '',
    items: [emptyLine()],
  };
}

export function toOrderForm(o: AdminOrder): OrderFormModel {
  const a = o.shippingAddress;
  return {
    name: o.customerName,
    email: o.customerEmail,
    phone: o.customerPhone ?? '',
    company: o.company ?? '',
    line1: a.line1 ?? '',
    line2: a.line2 ?? '',
    city: a.city ?? '',
    region: a.region ?? '',
    postalCode: a.postalCode ?? '',
    country: a.country ?? '',
    paymentMethod: o.paymentMethod,
    notes: o.notes ?? '',
    items: o.items.map((i) => ({
      productId: i.productId ?? '',
      quantity: String(i.quantity),
      options: Object.fromEntries(i.options.map((opt) => [opt.name, opt.value])),
      missing: i.productId ? null : `${i.sku} — ${i.name}`,
    })),
  };
}

/** Items can only be changed while nothing has happened to the order yet (migration 005). */
export function itemsEditable(o: Pick<AdminOrder, 'status' | 'paymentStatus'>): boolean {
  return o.status === 'pending' && o.paymentStatus === 'unpaid';
}

/** The product's options with this line's choice, falling back to the first value (the default). */
export function resolvedOptions(line: OrderFormLine, product: OrderableProduct): { name: string; value: string }[] {
  return product.options.map((opt) => {
    const chosen = line.options[opt.name];
    const value = opt.values.some((v) => v.label === chosen) ? chosen! : (opt.values[0]?.label ?? '');
    return { name: opt.name, value };
  });
}

export function unitPriceCents(line: OrderFormLine, product: OrderableProduct): number {
  return resolvedOptions(line, product).reduce((sum, chosen) => {
    const opt = product.options.find((o) => o.name === chosen.name);
    return sum + (opt?.values.find((v) => v.label === chosen.value)?.priceDeltaCents ?? 0);
  }, product.priceCents);
}

/** Client-side subtotal for the summary; the server reprices everything on save. */
export function subtotalCents(lines: OrderFormLine[], products: Map<string, OrderableProduct>): number {
  return lines.reduce((sum, line) => {
    const p = products.get(line.productId);
    const qty = QUANTITY_RE.test(line.quantity) ? Number(line.quantity) : 0;
    return p ? sum + unitPriceCents(line, p) * qty : sum;
  }, 0);
}

export function toLineInputs(lines: OrderFormLine[], products: Map<string, OrderableProduct>): OrderLineInput[] {
  return lines.map((line) => {
    const p = products.get(line.productId);
    return {
      productId: line.productId,
      quantity: Number(line.quantity),
      options: p ? resolvedOptions(line, p) : [],
    };
  });
}

export function toDetailsInput(m: OrderFormModel): OrderDetailsInput {
  return {
    customerName: m.name.trim(),
    customerEmail: m.email.trim(),
    customerPhone: m.phone.trim(),
    company: m.company.trim(),
    paymentMethod: m.paymentMethod,
    notes: m.notes.trim(),
    shippingAddress: {
      line1: m.line1.trim(),
      line2: m.line2.trim(),
      city: m.city.trim(),
      region: m.region.trim(),
      postalCode: formatPostalCode(m.postalCode),
      country: SHIP_COUNTRY,
    },
  };
}

export function toNewOrderInput(
  m: OrderFormModel,
  products: Map<string, OrderableProduct>,
  idempotencyKey: string,
): NewOrderInput {
  const d = toDetailsInput(m);
  return {
    idempotencyKey,
    paymentMethod: d.paymentMethod,
    notes: d.notes,
    customer: { name: d.customerName, email: d.customerEmail, phone: d.customerPhone, company: d.company },
    shippingAddress: d.shippingAddress,
    items: toLineInputs(m.items, products),
  };
}
