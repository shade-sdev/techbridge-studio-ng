-- 007: customer accounts.
-- Shoppers can register, sign in and see their own orders. Separate from staff_users: a customer
-- account never grants backoffice access, and staff tokens never open a customer's account.
-- Guest checkout still works; orders placed while signed in are linked to the account.

create table customers (
  id             uuid primary key default gen_random_uuid(),
  email          citext not null unique,
  name           text not null,
  phone          text,
  company        text,
  password_hash  text not null,                      -- pbkdf2 "salt:hash" (api/_auth.ts)
  is_blocked     boolean not null default false,
  last_login_at  timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create trigger customers_updated_at before update on customers
  for each row execute function set_updated_at();

alter table customers enable row level security;   -- no policies: service role only

-- Deleting a customer account keeps their orders (the order has its own copy of name, email and address).
alter table orders add column customer_id uuid references customers(id) on delete set null;
create index orders_customer_idx on orders (customer_id, created_at desc) where customer_id is not null;
