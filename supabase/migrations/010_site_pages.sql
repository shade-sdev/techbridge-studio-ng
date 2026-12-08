-- 010: storefront information pages (privacy policy, terms, shipping, returns…) and the privacy
-- officer contact, both managed in the backoffice (Settings).
--
-- Page bodies use a small Markdown subset (## heading, ### subheading, - list item, **bold**,
-- [link](https://…)) and placeholders filled from Settings → Company when shown:
--   {{company.name}} {{company.address}} {{company.email}} {{company.phone}} {{company.website}}
--   {{privacy.name}} {{privacy.email}}
-- The four pages below are starting DRAFTS (not published): review them — ideally with a lawyer —
-- then publish each one from Settings → Pages. Only published pages appear on the storefront.

alter table store_settings
  add column if not exists privacy_officer_name  text,   -- Quebec Law 25: person in charge of personal information
  add column if not exists privacy_officer_email text;

create table if not exists site_pages (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  title          text not null check (length(title) between 1 and 120),
  summary        text not null default '' check (length(summary) <= 300),   -- search-engine description
  body           text not null default '' check (length(body) <= 60000),
  is_published   boolean not null default false,
  show_in_footer boolean not null default true,
  sort_order     int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists site_pages_footer_idx on site_pages (sort_order, title) where is_published;
drop trigger if exists site_pages_updated_at on site_pages;
create trigger site_pages_updated_at before update on site_pages
  for each row execute function set_updated_at();
alter table site_pages enable row level security;   -- server (service role) only

insert into site_pages (slug, title, summary, sort_order, body) values
('privacy-policy', 'Privacy policy',
 'How {{company.name}} collects, uses and protects your personal information.', 10,
$body$This policy explains what personal information {{company.name}} collects when you use this website, why, and the choices you have. It is written to meet Canada's Personal Information Protection and Electronic Documents Act (PIPEDA) and Quebec's Act respecting the protection of personal information in the private sector (Law 25).

## Who is responsible

The person in charge of the protection of personal information at {{company.name}} is {{privacy.name}}. You can reach them at {{privacy.email}} or by mail at {{company.address}}.

## What we collect

- **When you order:** your name, email address, phone number, company (optional), shipping address and any delivery notes.
- **When you create an account:** the same contact details, plus your password, which we store only in scrambled (hashed) form.
- **Your orders:** the products, amounts, taxes, payment method and order status.
- **What we don't collect:** we never receive or store your bank card details. Bank transfers and cash on delivery are handled outside this website.

## Why we use it

- To process, ship and support your orders, and to send you information about them.
- To keep your account working and secure.
- To keep the accounting and tax records the law requires.

We do not sell your personal information, and we do not use it for advertising.

## Cookies and similar technologies

This website does not use advertising or analytics cookies. Your browser's local storage keeps your shopping cart and, if you sign in, your session on your own device. You can clear it at any time in your browser settings.

## Who we share it with

Only with service providers who help us run the store, and only what they need: our website and database hosting providers, and the carriers who deliver your order. These providers may store information outside Quebec or Canada; we choose providers that protect it to a standard comparable to ours.

## How long we keep it

We keep order records for as long as tax and accounting laws require (generally six years). If you delete your account, your sign-in and profile are removed right away; your past orders are kept only for those legal records.

## Your rights

You can ask to see the personal information we hold about you, ask us to correct it, or withdraw your consent where it applies. If you have an account, you can update your details or delete your account yourself under **Account → Profile & security**. For anything else, write to {{privacy.email}}. We will answer within 30 days.

If you are not satisfied with our answer, you can contact the Office of the Privacy Commissioner of Canada or, in Quebec, the Commission d'accès à l'information.

## Security incidents

If an incident involving your personal information creates a risk of serious harm, we will notify you and the authorities as the law requires.

## Changes to this policy

We will post any change on this page with its new date.
$body$),

('terms-of-sale', 'Terms of sale',
 'The terms that apply when you buy from {{company.name}}.', 20,
$body$These terms apply to every order placed on this website with {{company.name}}, {{company.address}}.

## Prices and taxes

- Prices are in Canadian dollars (CAD).
- Sales taxes (GST, PST, QST or HST) are added at checkout based on the province your order is delivered to, and shown separately on your receipt.
- The total shown at checkout, before you place your order, is the amount you pay.

## Placing an order

When you place an order you receive an order number and a confirmation page. We may cancel an order — and refund anything you paid — if an item turns out to be unavailable or a price was clearly wrong; we will tell you by email.

## Payment

- **Bank transfer:** your order ships once the payment is received. Use your order number as the payment reference.
- **Cash on delivery:** pay the courier when your order arrives.

## Delivery

We ship within Canada. See our Shipping & delivery page for details.

## Returns and warranty

See our Returns & refunds page. Products also carry the manufacturer's warranty and the legal warranties provided by provincial consumer protection laws, including Quebec's Consumer Protection Act.

## Contact

{{company.name}} — {{company.email}} — {{company.phone}}
$body$),

('shipping-delivery', 'Shipping & delivery',
 'Where we ship, how long delivery takes and what it costs.', 30,
$body$## Where we ship

We ship to addresses in Canada only.

## Costs

Shipping costs, if any, are shown at checkout before you place your order. Shipping is taxed at the same rate as the products.

## When your order ships

- Orders paid by bank transfer ship once the payment is received.
- Cash-on-delivery orders ship once confirmed.

You can follow your order's status from the link on your confirmation page or, if you have an account, under **Account → Orders**.

## Delivery problems

If your parcel arrives damaged or doesn't arrive, contact us at {{company.email}} or {{company.phone}} and we will make it right.
$body$),

('returns-refunds', 'Returns & refunds',
 'How to return a product and how refunds work.', 40,
$body$## Returns

You can return most products within **30 days** of delivery, unused and in their original packaging. To start a return, email {{company.email}} with your order number.

## Defective or wrong items

If a product is defective or not what you ordered, contact us and we will repair, replace or refund it, and cover the return shipping.

## Refunds

Refunds are made with the same payment method, or by bank transfer for cash-on-delivery orders, within 15 days of us receiving the returned product. Taxes are refunded with the product.

## Warranty

This policy does not limit the legal warranties you have under provincial consumer protection laws.
$body$)
on conflict (slug) do nothing;
