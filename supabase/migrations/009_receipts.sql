-- 009: business details printed on receipts / invoices (api/_receipt.ts).
--
-- Pre-filled from the shop's existing receipts; change them any time, e.g.
--   update store_settings set business_phone = '514-555-0100';
-- Canada Revenue Agency / Revenu Québec expect the GST/HST and QST registration numbers on
-- invoices of $30 or more — fill them in and they appear under the address:
--   update store_settings set gst_number = '123456789 RT0001', qst_number = '1234567890 TQ0001';

alter table store_settings
  add column if not exists business_address text,   -- one line per row of the header
  add column if not exists business_email   text,
  add column if not exists business_phone   text,
  add column if not exists business_website text,
  add column if not exists gst_number       text,   -- GST/HST registration no.
  add column if not exists qst_number       text;   -- QST registration no. (Quebec)

update store_settings set
  business_address = coalesce(business_address, E'335 Rue Datura, Ile Perrot\nMontreal, Quebec J7V 7N1'),
  business_email   = coalesce(business_email, 'studiotechbridge@gmail.com'),
  business_phone   = coalesce(business_phone, '780-700-6745'),
  business_website = coalesce(business_website, 'Techbridge.Studio')
where id;
