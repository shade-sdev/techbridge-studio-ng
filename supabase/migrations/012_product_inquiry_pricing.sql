-- A null price means the product requires a sales inquiry instead of online checkout.
alter table products
  alter column price_cents drop not null,
  add constraint products_compare_at_requires_price
    check (compare_at_cents is null or price_cents is not null);
