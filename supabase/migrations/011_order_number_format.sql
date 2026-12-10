-- 011 · Order / receipt / invoice numbers in the form BRN-18750-YYYY-XXXX
--
--   BRN-18750 fixed prefix
--   YYYY      year the order was placed, in the shop's time zone (America/Toronto)
--   XXXX      running count within that year, zero-padded to 4 digits; starts again at 0086 each January
--             (a 10 000th order in one year becomes 10000 — the number grows rather than wrapping)
--
-- The counter is a row per year updated with a row lock, so two checkouts at the same moment
-- can never get the same number. Orders that already exist keep their current numbers.

create table if not exists order_number_counters (
  year        int primary key,
  last_value  int not null check (last_value >= 0)
);
alter table order_number_counters enable row level security;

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

create or replace function orders_set_order_number()
returns trigger
language plpgsql
as $$
begin
  if new.order_number is null or new.order_number = '' then
    new.order_number := next_order_number(coalesce(new.created_at, now()));
  end if;
  return new;
end;
$$;

-- The column default used the old TB- sequence; the trigger now fills the number in.
alter table orders alter column order_number drop default;

drop trigger if exists orders_order_number on orders;
create trigger orders_order_number
  before insert on orders
  for each row execute function orders_set_order_number();

revoke all on function next_order_number(timestamptz) from public, anon, authenticated;
