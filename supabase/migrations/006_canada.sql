-- 006: TechBridge is a Canadian store — prices and orders are in Canadian dollars.
-- Product prices are stored as plain cents, so the amounts stay as they are and now mean CAD.
-- Past orders keep the currency they were placed in.

alter table orders         alter column currency set default 'CAD';
alter table store_settings alter column currency set default 'CAD';
update store_settings set currency = 'CAD' where id;
