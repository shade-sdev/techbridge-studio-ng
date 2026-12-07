-- 005: full backoffice CRUD — delete/edit orders, reorder categories.
--
-- Cascades already in place (001):
--   categories → products.category_id   ON DELETE SET NULL  (products become "Uncategorized")
--   products   → product_images         ON DELETE CASCADE
--   products   → order_items.product_id ON DELETE SET NULL  (orders keep their sku/name/price copy)
--   orders     → order_items            ON DELETE CASCADE
-- Product and category deletes are plain deletes from the API; the functions below cover the
-- cases that also have to move stock.

-- ── Replace a pending order's line items ─────────────────────────────────────
-- Only while the order is pending and unpaid. The old quantities go back into stock, then the new
-- items are priced, validated and reserved by checkout() exactly like a storefront order (current
-- prices, options, stock), and the totals are recalculated. Any error rolls the whole thing back.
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

  v_quote := checkout(jsonb_build_object('items', p_items), false);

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
    total_cents    = (v_quote->>'totalCents')::int
  where id = p_id;
end $$;

-- ── Delete an order ──────────────────────────────────────────────────────────
-- Pending/processing orders still hold stock, so it goes back first. Cancelled orders were already
-- restocked; shipped/delivered goods have left the building.
create or replace function admin_delete_order(p_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  o orders%rowtype;
begin
  select * into o from orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if o.status in ('pending', 'processing') then
    update products p set stock = p.stock + r.qty
      from (select product_id, sum(quantity)::int as qty
              from order_items where order_id = p_id and product_id is not null
             group by product_id) r
     where p.id = r.product_id;
  end if;

  delete from orders where id = p_id;   -- order_items cascade
end $$;

-- ── Category order ───────────────────────────────────────────────────────────
-- p_ids: every category id in the new display order.
create or replace function admin_reorder_categories(p_ids uuid[])
returns void
language sql
set search_path = public
as $$
  update categories c
     set sort_order = t.ord - 1
    from unnest(p_ids) with ordinality as t(id, ord)
   where c.id = t.id;
$$;

revoke all on function admin_edit_order_items(uuid, jsonb)    from public, anon, authenticated;
revoke all on function admin_delete_order(uuid)                from public, anon, authenticated;
revoke all on function admin_reorder_categories(uuid[])        from public, anon, authenticated;
grant execute on function admin_edit_order_items(uuid, jsonb) to service_role;
grant execute on function admin_delete_order(uuid)             to service_role;
grant execute on function admin_reorder_categories(uuid[])     to service_role;
