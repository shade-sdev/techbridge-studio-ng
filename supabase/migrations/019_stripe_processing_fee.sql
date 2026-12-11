-- Stripe orders include only the domestic online-card processing rate.
-- The fee is grossed up to cover the processing cost on the fee itself, and
-- sales tax is recalculated on the added fee. Interac orders remain unchanged.

alter table orders
  add column if not exists stripe_fee_cents int not null default 0 check (stripe_fee_cents >= 0);

alter function checkout(jsonb, boolean) rename to checkout_without_stripe_fee;

create or replace function stripe_processing_fee_cents(p_region text, p_taxable_base int)
returns int
language plpgsql
stable
set search_path = public
as $$
declare
  v_base_taxes jsonb;
  v_candidate_taxes jsonb;
  v_base_tax int := 0;
  v_candidate_tax int;
  v_total_rate numeric := 0;
  v_base_total int;
  v_fee int;
  v_cost int;
begin
  if p_taxable_base < 0 then raise exception 'BAD_TAXABLE_BASE'; end if;

  v_base_taxes := sales_tax(p_region, p_taxable_base);
  v_base_tax := coalesce((v_base_taxes->>'taxCents')::int, 0);
  select coalesce(gst_pct + pst_pct + qst_pct + hst_pct, 0)
    into v_total_rate
    from tax_rates
   where region = upper(trim(coalesce(p_region, '')));
  v_total_rate := coalesce(v_total_rate, 0);
  v_base_total := p_taxable_base + v_base_tax;

  -- Start near the exact gross-up, then adjust by cents for separately rounded taxes.
  v_fee := ceil(
    (v_base_total * 0.029 + 30)
    / ((1 - 0.029) * (1 + v_total_rate / 100))
  )::int;

  loop
    v_candidate_taxes := sales_tax(p_region, p_taxable_base + v_fee);
    v_candidate_tax := greatest(
      0,
      coalesce((v_candidate_taxes->>'taxCents')::int, 0) - v_base_tax
    );
    v_cost := ceil((v_base_total + v_fee + v_candidate_tax) * 0.029 + 30)::int;

    if v_fee + v_candidate_tax >= v_cost then
      exit when v_fee = 0;

      v_candidate_taxes := sales_tax(p_region, p_taxable_base + v_fee - 1);
      v_candidate_tax := greatest(
        0,
        coalesce((v_candidate_taxes->>'taxCents')::int, 0) - v_base_tax
      );
      v_cost := ceil((v_base_total + v_fee - 1 + v_candidate_tax) * 0.029 + 30)::int;
      exit when v_fee - 1 + v_candidate_tax < v_cost;
      v_fee := v_fee - 1;
    else
      v_fee := v_fee + 1;
    end if;
  end loop;

  return v_fee;
end $$;

create or replace function checkout(p_payload jsonb, p_place boolean default false)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_result jsonb;
  v_order orders%rowtype;
  v_region text;
  v_subtotal int;
  v_shipping int;
  v_fee int := 0;
  v_taxes jsonb;
  v_gst int;
  v_pst int;
  v_qst int;
  v_hst int;
  v_tax int;
begin
  v_result := checkout_without_stripe_fee(p_payload, p_place);

  if p_place then
    select * into v_order
      from orders
     where id = (v_result->>'orderId')::uuid;
    if not found then raise exception 'ORDER_NOT_FOUND_AFTER_CHECKOUT'; end if;

    v_region := upper(nullif(trim(v_order.shipping_address->>'region'), ''));
    v_subtotal := v_order.subtotal_cents;
    v_shipping := v_order.shipping_cents;
    if v_order.payment_method = 'stripe' then
      v_fee := stripe_processing_fee_cents(v_region, v_subtotal + v_shipping);
    end if;

    v_taxes := sales_tax(v_region, v_subtotal + v_shipping + v_fee);
    v_gst := coalesce((v_taxes->>'gstCents')::int, 0);
    v_pst := coalesce((v_taxes->>'pstCents')::int, 0);
    v_qst := coalesce((v_taxes->>'qstCents')::int, 0);
    v_hst := coalesce((v_taxes->>'hstCents')::int, 0);
    v_tax := v_gst + v_pst + v_qst + v_hst;

    update orders set
      stripe_fee_cents = v_fee,
      gst_cents = v_gst,
      pst_cents = v_pst,
      qst_cents = v_qst,
      hst_cents = v_hst,
      tax_cents = v_tax,
      tax_rates = v_taxes->'rates',
      total_cents = v_subtotal + v_shipping + v_fee + v_tax
    where id = v_order.id;

    return v_result || jsonb_build_object(
      'stripeFeeCents', v_fee,
      'taxCents', v_tax,
      'taxRegion', v_taxes->>'region',
      'taxes', jsonb_build_object(
        'gstCents', v_gst, 'pstCents', v_pst, 'qstCents', v_qst, 'hstCents', v_hst
      ),
      'taxRates', v_taxes->'rates',
      'totalCents', v_subtotal + v_shipping + v_fee + v_tax
    );
  end if;

  v_subtotal := (v_result->>'subtotalCents')::int;
  v_shipping := (v_result->>'shippingCents')::int;
  v_region := upper(nullif(trim(coalesce(p_payload->'shippingAddress'->>'region', p_payload->>'region')), ''));
  if p_payload->>'paymentMethod' = 'stripe' then
    v_fee := stripe_processing_fee_cents(v_region, v_subtotal + v_shipping);
  end if;

  v_taxes := sales_tax(v_region, v_subtotal + v_shipping + v_fee);
  v_gst := coalesce((v_taxes->>'gstCents')::int, 0);
  v_pst := coalesce((v_taxes->>'pstCents')::int, 0);
  v_qst := coalesce((v_taxes->>'qstCents')::int, 0);
  v_hst := coalesce((v_taxes->>'hstCents')::int, 0);
  v_tax := v_gst + v_pst + v_qst + v_hst;

  return v_result || jsonb_build_object(
    'stripeFeeCents', v_fee,
    'taxCents', v_tax,
    'taxRegion', v_taxes->>'region',
    'taxes', jsonb_build_object(
      'gstCents', v_gst, 'pstCents', v_pst, 'qstCents', v_qst, 'hstCents', v_hst
    ),
    'taxRates', v_taxes->'rates',
    'totalCents', v_subtotal + v_shipping + v_fee + v_tax
  );
end $$;

revoke all on function stripe_processing_fee_cents(text, int) from public, anon, authenticated;
revoke all on function checkout_without_stripe_fee(jsonb, boolean) from public, anon, authenticated;
revoke all on function checkout(jsonb, boolean) from public, anon, authenticated;
grant execute on function stripe_processing_fee_cents(text, int) to service_role;
grant execute on function checkout_without_stripe_fee(jsonb, boolean) to service_role;
grant execute on function checkout(jsonb, boolean) to service_role;
