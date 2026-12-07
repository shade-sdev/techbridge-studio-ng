-- Phase 4 — backoffice: inventory filters, atomic product save, order status changes, dashboard stats.
-- Requires 001–003. All functions are service-role only (called from /api/admin).

-- ── Stock state as a column, so the API can filter "low" / "out" ─────────────
-- (PostgREST can't compare two columns, e.g. stock <= low_stock_threshold.)
alter table products
  add column stock_state text generated always as (
    case when stock <= 0 then 'out' when stock <= low_stock_threshold then 'low' else 'in' end
  ) stored;
create index products_stock_state_idx on products(stock_state);

-- When each step happened (shown on the order page; set by admin_update_order).
alter table orders
  add column paid_at      timestamptz,
  add column shipped_at   timestamptz,
  add column delivered_at timestamptz,
  add column cancelled_at timestamptz;

-- ── Product photo bucket: enforce type and size in Storage itself ────────────
-- (The API already checks both; this stops anything else slipping into the public bucket.)
update storage.buckets
   set file_size_limit = 3145728,                                      -- 3 MB, matches api/admin.ts
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'product-images';

-- ── Restock / adjust stock atomically ───────────────────────────────────────
create or replace function adjust_stock(p_product_id uuid, p_delta int)
returns int
language plpgsql as $$
declare
  v_stock int;
begin
  update products set stock = stock + p_delta
   where id = p_product_id
  returning stock into v_stock;
  if not found then raise exception 'NOT_FOUND'; end if;
  return v_stock;
exception
  when check_violation then raise exception 'NEGATIVE_STOCK';
end $$;

-- ── Create or update a product and replace its images in one transaction ────
-- p: { sku, slug, name, tagline, description, categoryId, priceCents, compareAtCents, stock,
--      lowStockThreshold, status, isFeatured, badge, specs, options, images: [{ url, alt }] }
-- Input is validated in api/_admin-products.ts; constraints here are the backstop.
create or replace function admin_save_product(p_id uuid, p jsonb)
returns uuid
language plpgsql as $$
declare
  v_id uuid := p_id;
begin
  if v_id is null then
    insert into products (sku, slug, name, tagline, description, category_id, price_cents, compare_at_cents,
                          stock, low_stock_threshold, status, is_featured, badge, specs, options)
    values (p->>'sku', p->>'slug', p->>'name', p->>'tagline', p->>'description',
            nullif(p->>'categoryId', '')::uuid, (p->>'priceCents')::int, (p->>'compareAtCents')::int,
            (p->>'stock')::int, (p->>'lowStockThreshold')::int, (p->>'status')::product_status,
            (p->>'isFeatured')::boolean, nullif(p->>'badge', ''), p->'specs', p->'options')
    returning id into v_id;
  else
    update products set
      sku = p->>'sku', slug = p->>'slug', name = p->>'name', tagline = p->>'tagline',
      description = p->>'description', category_id = nullif(p->>'categoryId', '')::uuid,
      price_cents = (p->>'priceCents')::int, compare_at_cents = (p->>'compareAtCents')::int,
      stock = (p->>'stock')::int, low_stock_threshold = (p->>'lowStockThreshold')::int,
      status = (p->>'status')::product_status, is_featured = (p->>'isFeatured')::boolean,
      badge = nullif(p->>'badge', ''), specs = p->'specs', options = p->'options'
    where id = v_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    delete from product_images where product_id = v_id;
  end if;

  insert into product_images (product_id, url, alt, sort_order)
  select v_id, img->>'url', coalesce(img->>'alt', ''), (ord - 1)::int
    from jsonb_array_elements(coalesce(p->'images', '[]'::jsonb)) with ordinality as t(img, ord);

  return v_id;
end $$;

-- ── Order status / payment changes ──────────────────────────────────────────
-- Fulfilment: pending → processing → shipped → delivered; pending/processing → cancelled.
-- Payment:    unpaid → paid → refunded.
-- Cancelling puts the ordered quantities back into stock (products that still exist).
create or replace function admin_update_order(p_id uuid, p_status order_status, p_payment payment_status)
returns void
language plpgsql as $$
declare
  o orders%rowtype;
begin
  select * into o from orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if p_status is not null and p_status <> o.status then
    if not (
      (o.status = 'pending'    and p_status in ('processing', 'shipped', 'cancelled')) or
      (o.status = 'processing' and p_status in ('shipped', 'cancelled')) or
      (o.status = 'shipped'    and p_status = 'delivered')
    ) then
      raise exception 'BAD_TRANSITION';
    end if;

    if p_status = 'cancelled' then
      update products pr set stock = pr.stock + agg.qty
        from (select product_id, sum(quantity)::int as qty from order_items
               where order_id = p_id and product_id is not null group by product_id) agg
       where pr.id = agg.product_id;
    end if;

    update orders set
      status       = p_status,
      shipped_at   = case when p_status = 'shipped'   then now() else shipped_at end,
      delivered_at = case when p_status = 'delivered' then now() else delivered_at end,
      cancelled_at = case when p_status = 'cancelled' then now() else cancelled_at end
    where id = p_id;
  end if;

  if p_payment is not null and p_payment <> o.payment_status then
    if not (
      (o.payment_status = 'unpaid' and p_payment = 'paid' and coalesce(p_status, o.status) <> 'cancelled') or
      (o.payment_status = 'paid'   and p_payment = 'refunded')
    ) then
      raise exception 'BAD_TRANSITION';
    end if;
    update orders set
      payment_status = p_payment,
      paid_at = case when p_payment = 'paid' then now() else paid_at end
    where id = p_id;
  end if;
end $$;

-- ── Dashboard numbers ───────────────────────────────────────────────────────
-- Revenue counts every order placed this calendar month (UTC) that wasn't cancelled or refunded.
create or replace function admin_stats()
returns jsonb
language sql stable as $$
  with month as (
    select date_trunc('month', now()) as this_start,
           date_trunc('month', now()) - interval '1 month' as prev_start
  ),
  counted as (
    select o.total_cents, o.created_at >= m.this_start as this_month
      from orders o, month m
     where o.created_at >= m.prev_start
       and o.status <> 'cancelled' and o.payment_status <> 'refunded'
  )
  select jsonb_build_object(
    'revenueThisMonthCents', coalesce((select sum(total_cents) from counted where this_month), 0),
    'revenueLastMonthCents', coalesce((select sum(total_cents) from counted where not this_month), 0),
    'ordersThisMonth',       (select count(*) from counted where this_month),
    'pendingFulfillment',    (select count(*) from orders where status in ('pending', 'processing')),
    'awaitingPayment',       (select count(*) from orders where payment_status = 'unpaid' and status <> 'cancelled'),
    'activeSkus',            (select count(*) from products where status = 'active'),
    'lowStockSkus',          (select count(*) from products where status = 'active' and stock_state <> 'in')
  );
$$;

revoke all on function adjust_stock(uuid, int)                                    from public, anon, authenticated;
revoke all on function admin_save_product(uuid, jsonb)                            from public, anon, authenticated;
revoke all on function admin_update_order(uuid, order_status, payment_status)    from public, anon, authenticated;
revoke all on function admin_stats()                                              from public, anon, authenticated;
grant execute on function adjust_stock(uuid, int)                                 to service_role;
grant execute on function admin_save_product(uuid, jsonb)                         to service_role;
grant execute on function admin_update_order(uuid, order_status, payment_status) to service_role;
grant execute on function admin_stats()                                           to service_role;
