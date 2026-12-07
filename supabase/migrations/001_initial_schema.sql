-- TechBridge Studio — initial schema
--
-- Access model (same as wedding-inviter): the browser never talks to Supabase directly.
-- Every read/write goes through the Vercel functions in /api using the service-role key,
-- so RLS is enabled on every table with NO policies — anon/authenticated keys see nothing.
--
-- Money is stored as integer minor units (cents) to avoid floating-point drift.

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ── updated_at helper ────────────────────────────────────────────────────────
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ── Staff (backoffice accounts) ──────────────────────────────────────────────
-- 'admin' can change everything; 'viewer' is read-only (mirrors api/_auth.ts).
create table staff_users (
  id            uuid primary key default gen_random_uuid(),
  email         citext not null unique,
  name          text not null,
  password_hash text not null,                      -- pbkdf2 "salt:hash" (api/_auth.ts)
  role          text not null default 'viewer' check (role in ('admin', 'viewer')),
  is_blocked    boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger staff_users_updated_at before update on staff_users
  for each row execute function set_updated_at();

-- ── Catalogue ────────────────────────────────────────────────────────────────
create table categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name        text not null,
  description text not null default '',
  icon        text not null default 'category',     -- Material Symbols name
  image_url   text,
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger categories_updated_at before update on categories
  for each row execute function set_updated_at();

create type product_status as enum ('draft', 'active', 'archived');

create table products (
  id                  uuid primary key default gen_random_uuid(),
  sku                 text not null unique,
  slug                text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name                text not null,
  tagline             text not null default '',
  description         text not null default '',
  category_id         uuid references categories(id) on delete set null,
  price_cents         int  not null check (price_cents >= 0),
  compare_at_cents    int  check (compare_at_cents is null or compare_at_cents >= 0),
  stock               int  not null default 0 check (stock >= 0),
  low_stock_threshold int  not null default 5 check (low_stock_threshold >= 0),
  status              product_status not null default 'draft',
  is_featured         boolean not null default false,
  badge               text,                          -- e.g. 'Flagship', 'New'
  specs               jsonb not null default '[]'::jsonb,   -- [{ "label": "...", "value": "..." }]
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index products_category_idx on products(category_id);
create index products_status_idx   on products(status);
create trigger products_updated_at before update on products
  for each row execute function set_updated_at();

create table product_images (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  url        text not null,
  alt        text not null default '',
  sort_order int  not null default 0,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on product_images(product_id, sort_order);

-- ── Orders ───────────────────────────────────────────────────────────────────
create type order_status   as enum ('pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded');
create type payment_status as enum ('unpaid', 'paid', 'failed', 'refunded');

create sequence order_number_seq start 10001;

create table orders (
  id               uuid primary key default gen_random_uuid(),
  order_number     text not null unique default ('TB-' || nextval('order_number_seq')::text),
  status           order_status   not null default 'pending',
  payment_status   payment_status not null default 'unpaid',
  customer_name    text not null,
  customer_email   citext not null,
  customer_phone   text,
  shipping_address jsonb not null,                   -- { line1, line2, city, region, postalCode, country }
  subtotal_cents   int not null check (subtotal_cents >= 0),
  shipping_cents   int not null default 0 check (shipping_cents >= 0),
  tax_cents        int not null default 0 check (tax_cents >= 0),
  total_cents      int not null check (total_cents >= 0),
  currency         text not null default 'USD',
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index orders_created_idx on orders(created_at desc);
create index orders_status_idx  on orders(status);
create index orders_email_idx   on orders(customer_email);
create trigger orders_updated_at before update on orders
  for each row execute function set_updated_at();

-- Line items snapshot name/sku/price so editing or deleting a product never rewrites history.
create table order_items (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references orders(id) on delete cascade,
  product_id       uuid references products(id) on delete set null,
  sku              text not null,
  name             text not null,
  unit_price_cents int  not null check (unit_price_cents >= 0),
  quantity         int  not null check (quantity > 0),
  line_total_cents int  not null check (line_total_cents >= 0)
);
create index order_items_order_idx on order_items(order_id);

-- ── Store settings (single row) ──────────────────────────────────────────────
create table store_settings (
  id                    boolean primary key default true check (id),   -- enforces one row
  store_name            text not null default 'TechBridge Studio',
  currency              text not null default 'USD',
  flat_shipping_cents   int  not null default 0,
  free_shipping_over_cents int,
  tax_rate_bps          int  not null default 0 check (tax_rate_bps between 0 and 10000),  -- 1500 = 15%
  support_email         text,
  updated_at            timestamptz not null default now()
);
insert into store_settings (id) values (true);
create trigger store_settings_updated_at before update on store_settings
  for each row execute function set_updated_at();

-- ── Row-level security: on, no policies (service role only) ─────────────────
alter table staff_users    enable row level security;
alter table categories     enable row level security;
alter table products       enable row level security;
alter table product_images enable row level security;
alter table orders         enable row level security;
alter table order_items    enable row level security;
alter table store_settings enable row level security;

-- ── Storage: public bucket for product photography ──────────────────────────
-- Reads are public (images are shown on the storefront); uploads go through /api/admin/upload.
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;
