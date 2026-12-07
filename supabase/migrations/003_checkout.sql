-- Checkout: payment method, option snapshots, idempotent order placement, and one atomic
-- `checkout()` function that both quotes (dry run) and places orders.
--
-- All pricing happens HERE, from the products table — the browser only says which products,
-- which options and how many. Stock is checked and decremented in the same transaction, with
-- the product rows locked, so two shoppers can't both buy the last unit.

alter table orders
  add column payment_method text not null default 'bank_transfer'
    check (payment_method in ('bank_transfer', 'cash_on_delivery')),
  add column company text,
  add column idempotency_key uuid unique;   -- client-generated; a retried submit returns the same order

alter table order_items
  add column options jsonb not null default '[]'::jsonb;   -- [{ "name": "Warranty", "value": "5 years" }]

alter table store_settings
  add column payment_instructions text;     -- bank details shown on the confirmation page

-- ── checkout(payload, place) ─────────────────────────────────────────────────
-- payload: {
--   "items": [{ "productId": uuid, "quantity": int, "options": [{ "name", "value" }] }],
--   -- only when place = true:
--   "idempotencyKey": uuid, "paymentMethod": text, "notes": text,
--   "customer": { "name", "email", "phone", "company" },
--   "shippingAddress": { "line1", "line2", "city", "region", "postalCode", "country" }
-- }
-- Returns: { orderId, orderNumber, currency, subtotalCents, shippingCents, taxCents, totalCents,
--            lines: [{ productId, sku, name, options, unitPriceCents, quantity, lineTotalCents }] }
-- Errors are raised as 'CODE' or 'CODE:SKU' (api/_checkout.ts turns them into messages):
--   EMPTY_CART, TOO_MANY_ITEMS, BAD_QUANTITY, UNAVAILABLE, BAD_OPTIONS:sku, OUT_OF_STOCK:sku
create or replace function checkout(p_payload jsonb, p_place boolean default false)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_items     jsonb := coalesce(p_payload->'items', '[]'::jsonb);
  v_item      jsonb;
  v_opt       jsonb;
  v_product   products%rowtype;
  v_qty       int;
  v_unit      int;
  v_delta     int;
  v_reserved  jsonb := '{}'::jsonb;   -- productId → quantity already taken by earlier lines
  v_taken     int;
  v_lines     jsonb := '[]'::jsonb;
  v_subtotal  int := 0;
  v_settings  store_settings%rowtype;
  v_shipping  int;
  v_tax       int;
  v_key       uuid := nullif(p_payload->>'idempotencyKey', '')::uuid;
  v_existing  orders%rowtype;
  v_order     orders%rowtype;
begin
  -- A retried submit (same idempotency key) returns the order that was already placed.
  if p_place and v_key is not null then
    select * into v_existing from orders where idempotency_key = v_key;
    if found then
      return jsonb_build_object(
        'orderId', v_existing.id, 'orderNumber', v_existing.order_number, 'currency', v_existing.currency,
        'subtotalCents', v_existing.subtotal_cents, 'shippingCents', v_existing.shipping_cents,
        'taxCents', v_existing.tax_cents, 'totalCents', v_existing.total_cents, 'lines', '[]'::jsonb);
    end if;
  end if;

  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'EMPTY_CART';
  end if;
  if jsonb_array_length(v_items) > 50 then
    raise exception 'TOO_MANY_ITEMS';
  end if;

  -- Lock every product involved, in a stable order (avoids deadlocks between concurrent checkouts).
  if p_place then
    perform 1 from products
    where id in (select (e->>'productId')::uuid from jsonb_array_elements(v_items) e)
    order by id
    for update;
  end if;

  for v_item in select * from jsonb_array_elements(v_items) loop
    v_qty := (v_item->>'quantity')::int;
    if v_qty is null or v_qty < 1 or v_qty > 99 then
      raise exception 'BAD_QUANTITY';
    end if;

    select * into v_product from products
    where id = (v_item->>'productId')::uuid and status = 'active';
    if not found then
      raise exception 'UNAVAILABLE';
    end if;

    -- Exactly one valid value for each option the product defines.
    if jsonb_typeof(coalesce(v_item->'options', '[]'::jsonb)) <> 'array'
       or jsonb_array_length(coalesce(v_item->'options', '[]'::jsonb)) <> jsonb_array_length(v_product.options)
       or (select count(distinct e->>'name') from jsonb_array_elements(coalesce(v_item->'options', '[]'::jsonb)) e)
          <> jsonb_array_length(v_product.options) then
      raise exception 'BAD_OPTIONS:%', v_product.sku;
    end if;

    v_unit := v_product.price_cents;
    for v_opt in select * from jsonb_array_elements(coalesce(v_item->'options', '[]'::jsonb)) loop
      select (val->>'priceDeltaCents')::int into v_delta
      from jsonb_array_elements(v_product.options) def,
           jsonb_array_elements(def->'values') val
      where def->>'name' = v_opt->>'name' and val->>'label' = v_opt->>'value'
      limit 1;
      if not found then
        raise exception 'BAD_OPTIONS:%', v_product.sku;
      end if;
      v_unit := v_unit + coalesce(v_delta, 0);
    end loop;

    -- Stock across all lines for this product (same product with different options counts together).
    v_taken := coalesce((v_reserved->>v_product.id::text)::int, 0);
    if v_product.stock < v_taken + v_qty then
      raise exception 'OUT_OF_STOCK:%', v_product.sku;
    end if;
    v_reserved := v_reserved || jsonb_build_object(v_product.id::text, v_taken + v_qty);

    v_lines := v_lines || jsonb_build_object(
      'productId', v_product.id, 'sku', v_product.sku, 'name', v_product.name,
      'options', coalesce(v_item->'options', '[]'::jsonb),
      'unitPriceCents', v_unit, 'quantity', v_qty, 'lineTotalCents', v_unit * v_qty);
    v_subtotal := v_subtotal + v_unit * v_qty;
  end loop;

  select * into v_settings from store_settings where id;
  v_shipping := case
    when v_settings.free_shipping_over_cents is not null and v_subtotal >= v_settings.free_shipping_over_cents then 0
    else v_settings.flat_shipping_cents
  end;
  v_tax := round(v_subtotal::numeric * v_settings.tax_rate_bps / 10000)::int;

  if not p_place then
    return jsonb_build_object(
      'orderId', null, 'orderNumber', null, 'currency', v_settings.currency,
      'subtotalCents', v_subtotal, 'shippingCents', v_shipping, 'taxCents', v_tax,
      'totalCents', v_subtotal + v_shipping + v_tax, 'lines', v_lines);
  end if;

  -- ── Place: decrement stock, write the order + line snapshots ──
  update products p set stock = p.stock - r.qty
  from (select key::uuid as id, value::int as qty from jsonb_each_text(v_reserved)) r
  where p.id = r.id;

  insert into orders (
    status, payment_status, payment_method, customer_name, customer_email, customer_phone, company,
    shipping_address, subtotal_cents, shipping_cents, tax_cents, total_cents, currency, notes, idempotency_key
  ) values (
    'pending', 'unpaid', p_payload->>'paymentMethod',
    p_payload->'customer'->>'name', p_payload->'customer'->>'email',
    nullif(p_payload->'customer'->>'phone', ''), nullif(p_payload->'customer'->>'company', ''),
    p_payload->'shippingAddress', v_subtotal, v_shipping, v_tax, v_subtotal + v_shipping + v_tax,
    v_settings.currency, nullif(p_payload->>'notes', ''), v_key
  ) returning * into v_order;

  insert into order_items (order_id, product_id, sku, name, options, unit_price_cents, quantity, line_total_cents)
  select v_order.id, l."productId", l.sku, l.name, l.options, l."unitPriceCents", l.quantity, l."lineTotalCents"
  from jsonb_to_recordset(v_lines) as l(
    "productId" uuid, sku text, name text, options jsonb, "unitPriceCents" int, quantity int, "lineTotalCents" int
  );

  return jsonb_build_object(
    'orderId', v_order.id, 'orderNumber', v_order.order_number, 'currency', v_order.currency,
    'subtotalCents', v_subtotal, 'shippingCents', v_shipping, 'taxCents', v_tax,
    'totalCents', v_order.total_cents, 'lines', v_lines);
end $$;

-- Only the server (service role) may call it — never anon/authenticated keys.
revoke all on function checkout(jsonb, boolean) from public, anon, authenticated;
grant execute on function checkout(jsonb, boolean) to service_role;
