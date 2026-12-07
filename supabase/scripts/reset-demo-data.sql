-- ⚠ DESTRUCTIVE — development only. Never run against a live store.
-- Deletes every order, product, product image row and category, and restarts order numbers at TB-10001.
-- Uploaded files in the product-images storage bucket are not removed.
-- Afterwards run supabase/seed.sql to load the demo catalogue.

begin;
delete from order_items;
delete from orders;
delete from product_images;
delete from products;
delete from categories;
alter sequence order_number_seq restart with 10001;
commit;
