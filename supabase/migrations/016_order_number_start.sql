-- New invoice/receipt numbers use the updated prefix and start at 0086 each calendar year.
create or replace function next_order_number(p_at timestamptz default now())
returns text
language plpgsql
as $$
declare
  v_year int := extract(year from (p_at at time zone 'America/Toronto'))::int;
  v_n    int;
begin
  insert into order_number_counters as c (year, last_value)
  values (v_year, 86)
  on conflict (year) do update set last_value = c.last_value + 1
  returning c.last_value into v_n;

  return 'BRN-18750-' || v_year::text || '-' || lpad(v_n::text, greatest(4, length(v_n::text)), '0');
end;
$$;

insert into order_number_counters (year, last_value)
values (extract(year from (now() at time zone 'America/Toronto'))::int, 85)
on conflict (year) do update set last_value = 85;

revoke all on function next_order_number(timestamptz) from public, anon, authenticated;
