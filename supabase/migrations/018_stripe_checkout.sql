-- Hosted Stripe Checkout session tracking and expiry cleanup.

alter table orders
  drop constraint if exists orders_payment_method_check,
  add constraint orders_payment_method_check
    check (payment_method in ('stripe', 'interac_etransfer', 'bank_transfer', 'cash_on_delivery')),
  add column stripe_checkout_session_id text;

create unique index orders_stripe_checkout_session_idx
  on orders(stripe_checkout_session_id)
  where stripe_checkout_session_id is not null;

create or replace function admin_edit_order_items(p_id uuid, p_items jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  o orders%rowtype;
  v_quote jsonb;
begin
  select * into o from orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.status <> 'pending' or o.payment_status <> 'unpaid' or o.payment_method = 'stripe' then
    raise exception 'NOT_EDITABLE';
  end if;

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

-- An expired or failed Stripe Checkout session releases its reserved inventory exactly once.
create or replace function stripe_expire_order(p_order_id uuid, p_session_id text)
returns void
language plpgsql
set search_path = public
as $$
declare
  o orders%rowtype;
begin
  select * into o from orders where id = p_order_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  -- Ignore events for an older session replaced by a later payment attempt.
  if o.payment_method <> 'stripe' or o.stripe_checkout_session_id <> p_session_id then return; end if;
  if o.payment_status <> 'unpaid' or o.status <> 'pending' then return; end if;

  update products p set stock = p.stock + items.quantity
    from (
      select product_id, sum(quantity)::int as quantity
      from order_items
      where order_id = p_order_id and product_id is not null
      group by product_id
    ) items
    where p.id = items.product_id;

  update orders
     set status = 'cancelled', payment_status = 'failed', cancelled_at = now()
   where id = p_order_id;
end $$;

revoke all on function stripe_expire_order(uuid, text) from public, anon, authenticated;
grant execute on function stripe_expire_order(uuid, text) to service_role;

update site_pages
set body = replace(
  body,
  '- **What we don''t collect:** we never receive or store your bank card details. Interac e-Transfers are handled through your financial institution.',
  '- **What we don''t collect:** card details are entered on Stripe''s secure checkout and are never stored on this website.'
)
where slug = 'privacy-policy';

update site_pages
set body = replace(
  body,
  '- **Interac e-Transfer:** send payment to sales@techbridgestudio.ca after placing your order. Include your order number in the message. Your order ships once payment is received.',
  '- **Stripe:** complete payment on Stripe''s secure checkout page. Your order is processed after Stripe confirms payment.'
)
where slug = 'terms-of-sale';

update site_pages
set body = replace(
  body,
  '- Orders paid by Interac e-Transfer ship once the payment is received.',
  '- Orders paid through Stripe ship once Stripe confirms the payment.'
)
where slug = 'shipping-delivery';

update site_pages
set body = replace(
  body,
  'Refunds are made by Interac e-Transfer within 15 days of us receiving the returned product. Taxes are refunded with the product.',
  'Stripe payments are refunded to the original payment method within 15 days of us receiving the returned product. Taxes are refunded with the product.'
)
where slug = 'returns-refunds';
