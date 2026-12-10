alter table orders
  alter column payment_method set default 'interac_etransfer',
  drop constraint if exists orders_payment_method_check;

alter table orders
  add constraint orders_payment_method_check
    check (payment_method in ('interac_etransfer', 'bank_transfer', 'cash_on_delivery'));
