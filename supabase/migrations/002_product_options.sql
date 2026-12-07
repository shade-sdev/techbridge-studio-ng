-- Purchasable options per product (e.g. "Warranty": 2 years / 5 years).
-- Shape: [{ "name": "Warranty", "values": [{ "label": "2 years", "priceDeltaCents": 0 }, ...] }, ...]
-- The first value of each option is the default. Price = price_cents + sum of the chosen values' deltas.
-- Stock stays per product. Checkout (phase 3) re-prices on the server from this column — never from the cart.

alter table products
  add column options jsonb not null default '[]'::jsonb
    check (jsonb_typeof(options) = 'array');
