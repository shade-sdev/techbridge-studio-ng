create or replace function set_next_order_number(p_next int)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_year int := extract(year from (now() at time zone 'America/Toronto'))::int;
  v_max_used int;
begin
  if p_next is null or p_next < 1 then
    raise exception 'INVALID_NEXT_ORDER_NUMBER';
  end if;

  insert into order_number_counters (year, last_value)
  values (v_year, 85)
  on conflict (year) do nothing;

  perform last_value from order_number_counters where year = v_year for update;

  select coalesce(max(substring(order_number from '^BRN-18750-' || v_year::text || '-([0-9]+)$')::int), 0)
  into v_max_used
  from orders
  where order_number ~ ('^BRN-18750-' || v_year::text || '-[0-9]+$');

  if p_next <= v_max_used then
    raise exception 'ORDER_NUMBER_IN_USE';
  end if;

  update order_number_counters
  set last_value = p_next - 1
  where year = v_year;

  return jsonb_build_object('year', v_year, 'lastNumber', p_next - 1, 'nextNumber', p_next);
end;
$$;

revoke all on function set_next_order_number(int) from public, anon, authenticated;
grant execute on function set_next_order_number(int) to service_role;
