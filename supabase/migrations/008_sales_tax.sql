-- 008: Canadian sales tax by destination province (GST / PST / QST / HST), like the shop's receipts.
--
-- Tax follows where the order is DELIVERED (the shipping province), on subtotal + shipping.
-- Each tax is rounded to the cent on its own (half away from zero), e.g. Quebec:
--   $429.90 → GST 5% = $21.50, QST 9.975% = $42.88, total $494.28.
--
-- Rates live in `tax_rates` so they can change without a deploy:
--   update tax_rates set pst_pct = 0 where region = 'BC';
-- Orders keep their own copy of the amounts and rates, so a later rate change never alters them.
-- store_settings.tax_rate_bps (one flat rate) is no longer used.

create table if not exists tax_rates (
  region     text primary key check (region ~ '^[A-Z]{2}$'),   -- province/territory code, e.g. QC
  gst_pct    numeric(6,3) not null default 0 check (gst_pct between 0 and 100),
  pst_pct    numeric(6,3) not null default 0 check (pst_pct between 0 and 100),   -- BC PST, MB RST, SK PST
  qst_pct    numeric(6,3) not null default 0 check (qst_pct between 0 and 100),   -- Quebec only
  hst_pct    numeric(6,3) not null default 0 check (hst_pct between 0 and 100),   -- replaces GST + PST where harmonized
  updated_at timestamptz not null default now()
);
alter table tax_rates enable row level security;   -- server (service role) only, like every other table

-- Standard rates (verify against canada.ca before going live; NS HST is 14% since 2025-04-01).
insert into tax_rates (region, gst_pct, pst_pct, qst_pct, hst_pct) values
  ('AB', 5, 0, 0,     0),
  ('BC', 5, 7, 0,     0),
  ('MB', 5, 7, 0,     0),
  ('NB', 0, 0, 0,     15),
  ('NL', 0, 0, 0,     15),
  ('NS', 0, 0, 0,     14),
  ('NT', 5, 0, 0,     0),
  ('NU', 5, 0, 0,     0),
  ('ON', 0, 0, 0,     13),
  ('PE', 0, 0, 0,     15),
  ('QC', 5, 0, 9.975, 0),
  ('SK', 5, 6, 0,     0),
  ('YT', 5, 0, 0,     0)
on conflict (region) do update set
  gst_pct = excluded.gst_pct, pst_pct = excluded.pst_pct,
  qst_pct = excluded.qst_pct, hst_pct = excluded.hst_pct, updated_at = now();

-- Per-tax amounts on each order (tax_cents stays as their sum) and the rates that were applied.
alter table orders
  add column if not exists gst_cents int not null default 0 check (gst_cents >= 0),
  add column if not exists pst_cents int not null default 0 check (pst_cents >= 0),
  add column if not exists qst_cents int not null default 0 check (qst_cents >= 0),
  add column if not exists hst_cents int not null default 0 check (hst_cents >= 0),
  add column if not exists tax_rates jsonb;   -- { "gst": 5, "pst": 0, "qst": 9.975, "hst": 0 }

-- ── sales_tax(region, base) ──────────────────────────────────────────────────
-- { region, gstCents, pstCents, qstCents, hstCents, taxCents, rates: { gst, pst, qst, hst } },
-- or null when the region has no rates (unknown province, or none chosen yet).
create or replace function sales_tax(p_region text, p_base int)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'region', t.region,
    'gstCents', t.gst, 'pstCents', t.pst, 'qstCents', t.qst, 'hstCents', t.hst,
    'taxCents', t.gst + t.pst + t.qst + t.hst,
    'rates', jsonb_build_object('gst', t.gst_pct, 'pst', t.pst_pct, 'qst', t.qst_pct, 'hst', t.hst_pct))
  from (
    select r.*,
           round(p_base * r.gst_pct / 100)::int as gst,
           round(p_base * r.pst_pct / 100)::int as pst,
           round(p_base * r.qst_pct / 100)::int as qst,
           round(p_base * r.hst_pct / 100)::int as hst
      from tax_rates r
     where r.region = upper(trim(p_region))
  ) t
$$;

-- ── checkout(payload, place) — now with tax by province ──────────────────────
-- Same as 003, plus:
--   payload.region (quotes) or payload.shippingAddress.region (orders) picks the tax rates.
--   A quote without a known region returns taxRegion = null and zero tax; placing needs one (BAD_REGION).
-- Returns additionally: taxRegion, taxes: { gstCents, pstCents, qstCents, hstCents }, taxRates.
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
  v_region    text := upper(nullif(trim(coalesce(p_payload->'shippingAddress'->>'region', p_payload->>'region')), ''));
  v_taxes     jsonb;
  v_gst       int;
  v_pst       int;
  v_qst       int;
  v_hst       int;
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
        'taxCents', v_existing.tax_cents, 'totalCents', v_existing.total_cents,
        'taxRegion', v_existing.shipping_address->>'region',
        'taxes', jsonb_build_object('gstCents', v_existing.gst_cents, 'pstCents', v_existing.pst_cents,
                                    'qstCents', v_existing.qst_cents, 'hstCents', v_existing.hst_cents),
        'taxRates', v_existing.tax_rates,
        'lines', '[]'::jsonb);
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

  -- Sales tax by delivery province, on goods + shipping.
  v_taxes := sales_tax(v_region, v_subtotal + v_shipping);
  if v_taxes is null and p_place then
    raise exception 'BAD_REGION';
  end if;
  v_gst := coalesce((v_taxes->>'gstCents')::int, 0);
  v_pst := coalesce((v_taxes->>'pstCents')::int, 0);
  v_qst := coalesce((v_taxes->>'qstCents')::int, 0);
  v_hst := coalesce((v_taxes->>'hstCents')::int, 0);
  v_tax := v_gst + v_pst + v_qst + v_hst;

  if not p_place then
    return jsonb_build_object(
      'orderId', null, 'orderNumber', null, 'currency', v_settings.currency,
      'subtotalCents', v_subtotal, 'shippingCents', v_shipping, 'taxCents', v_tax,
      'totalCents', v_subtotal + v_shipping + v_tax,
      'taxRegion', v_taxes->>'region',
      'taxes', jsonb_build_object('gstCents', v_gst, 'pstCents', v_pst, 'qstCents', v_qst, 'hstCents', v_hst),
      'taxRates', v_taxes->'rates',
      'lines', v_lines);
  end if;

  -- ── Place: decrement stock, write the order + line snapshots ──
  update products p set stock = p.stock - r.qty
  from (select key::uuid as id, value::int as qty from jsonb_each_text(v_reserved)) r
  where p.id = r.id;

  insert into orders (
    status, payment_status, payment_method, customer_name, customer_email, customer_phone, company,
    shipping_address, subtotal_cents, shipping_cents, tax_cents, total_cents, currency, notes, idempotency_key,
    gst_cents, pst_cents, qst_cents, hst_cents, tax_rates
  ) values (
    'pending', 'unpaid', p_payload->>'paymentMethod',
    p_payload->'customer'->>'name', p_payload->'customer'->>'email',
    nullif(p_payload->'customer'->>'phone', ''), nullif(p_payload->'customer'->>'company', ''),
    p_payload->'shippingAddress', v_subtotal, v_shipping, v_tax, v_subtotal + v_shipping + v_tax,
    v_settings.currency, nullif(p_payload->>'notes', ''), v_key,
    v_gst, v_pst, v_qst, v_hst, v_taxes->'rates'
  ) returning * into v_order;

  insert into order_items (order_id, product_id, sku, name, options, unit_price_cents, quantity, line_total_cents)
  select v_order.id, l."productId", l.sku, l.name, l.options, l."unitPriceCents", l.quantity, l."lineTotalCents"
  from jsonb_to_recordset(v_lines) as l(
    "productId" uuid, sku text, name text, options jsonb, "unitPriceCents" int, quantity int, "lineTotalCents" int
  );

  return jsonb_build_object(
    'orderId', v_order.id, 'orderNumber', v_order.order_number, 'currency', v_order.currency,
    'subtotalCents', v_subtotal, 'shippingCents', v_shipping, 'taxCents', v_tax,
    'totalCents', v_order.total_cents,
    'taxRegion', v_taxes->>'region',
    'taxes', jsonb_build_object('gstCents', v_gst, 'pstCents', v_pst, 'qstCents', v_qst, 'hstCents', v_hst),
    'taxRates', v_taxes->'rates',
    'lines', v_lines);
end $$;

-- ── Recalculate a pending order's tax (after its province, items or shipping change) ──
-- Only while pending and unpaid: once money has changed hands the amounts on the order are final.
create or replace function admin_recalc_order_tax(p_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  o       orders%rowtype;
  v_taxes jsonb;
begin
  select * into o from orders where id = p_id for update;
  if not found or o.status <> 'pending' or o.payment_status <> 'unpaid' then
    return;
  end if;
  v_taxes := sales_tax(o.shipping_address->>'region', o.subtotal_cents + o.shipping_cents);
  update orders set
    gst_cents   = coalesce((v_taxes->>'gstCents')::int, 0),
    pst_cents   = coalesce((v_taxes->>'pstCents')::int, 0),
    qst_cents   = coalesce((v_taxes->>'qstCents')::int, 0),
    hst_cents   = coalesce((v_taxes->>'hstCents')::int, 0),
    tax_cents   = coalesce((v_taxes->>'taxCents')::int, 0),
    tax_rates   = v_taxes->'rates',
    total_cents = o.subtotal_cents + o.shipping_cents + coalesce((v_taxes->>'taxCents')::int, 0)
  where id = p_id;
end $$;

-- ── admin_edit_order_items — as 005, priced for the order's own province ──
create or replace function admin_edit_order_items(p_id uuid, p_items jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  o       orders%rowtype;
  v_quote jsonb;
begin
  select * into o from orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.status <> 'pending' or o.payment_status <> 'unpaid' then raise exception 'NOT_EDITABLE'; end if;

  -- Lock every product involved (old and new lines) in id order, same as checkout(), to avoid deadlocks.
  perform 1 from products
   where id in (
     select product_id from order_items where order_id = p_id and product_id is not null
     union
     select (e->>'productId')::uuid from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
   )
   order by id
   for update;

  update products p set stock = p.stock + r.qty
    from (select product_id, sum(quantity)::int as qty
            from order_items where order_id = p_id and product_id is not null
           group by product_id) r
   where p.id = r.product_id;

  v_quote := checkout(jsonb_build_object('items', p_items, 'region', o.shipping_address->>'region'), false);

  update products p set stock = p.stock - r.qty
    from (select (l->>'productId')::uuid as id, sum((l->>'quantity')::int)::int as qty
            from jsonb_array_elements(v_quote->'lines') l
           group by 1) r
   where p.id = r.id;

  delete from order_items where order_id = p_id;
  insert into order_items (order_id, product_id, sku, name, options, unit_price_cents, quantity, line_total_cents)
  select p_id, l."productId", l.sku, l.name, l.options, l."unitPriceCents", l.quantity, l."lineTotalCents"
    from jsonb_to_recordset(v_quote->'lines') as l(
      "productId" uuid, sku text, name text, options jsonb, "unitPriceCents" int, quantity int, "lineTotalCents" int);

  update orders set
    subtotal_cents = (v_quote->>'subtotalCents')::int,
    shipping_cents = (v_quote->>'shippingCents')::int,
    tax_cents      = (v_quote->>'taxCents')::int,
    gst_cents      = (v_quote->'taxes'->>'gstCents')::int,
    pst_cents      = (v_quote->'taxes'->>'pstCents')::int,
    qst_cents      = (v_quote->'taxes'->>'qstCents')::int,
    hst_cents      = (v_quote->'taxes'->>'hstCents')::int,
    tax_rates      = v_quote->'taxRates',
    total_cents    = (v_quote->>'totalCents')::int
  where id = p_id;
end $$;

-- Only the server (service role) may call these.
revoke all on function sales_tax(text, int) from public, anon, authenticated;
revoke all on function checkout(jsonb, boolean) from public, anon, authenticated;
revoke all on function admin_recalc_order_tax(uuid) from public, anon, authenticated;
revoke all on function admin_edit_order_items(uuid, jsonb) from public, anon, authenticated;
grant execute on function sales_tax(text, int) to service_role;
grant execute on function checkout(jsonb, boolean) to service_role;
grant execute on function admin_recalc_order_tax(uuid) to service_role;
grant execute on function admin_edit_order_items(uuid, jsonb) to service_role;
