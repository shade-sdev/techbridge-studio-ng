-- Sample catalogue: general electronic parts and equipment. Safe to re-run (upserts on slug / sku).
-- Placeholder data only — replace it with the real catalogue through the backoffice.
-- Requires migrations 001–003.
-- To replace an older demo catalogue first, run supabase/scripts/reset-demo-data.sql.
-- Staff accounts are NOT seeded here — create one with:  pnpm create-admin <email> "<name>" <password>

insert into categories (slug, name, description, icon, sort_order) values
  ('components',        'Components',          'Resistors, capacitors, semiconductors, connectors and boards.', 'memory',         1),
  ('test-measurement',  'Test & Measurement',  'Multimeters, oscilloscopes and other bench instruments.',       'electric_meter', 2),
  ('power',             'Power',               'Power supplies, batteries and power accessories.',              'power',          3),
  ('tools-accessories', 'Tools & Accessories', 'Soldering, cables, test leads and workshop tools.',             'handyman',       4)
on conflict (slug) do update set
  name = excluded.name, description = excluded.description, icon = excluded.icon, sort_order = excluded.sort_order;

insert into products (sku, slug, name, tagline, category_id, price_cents, compare_at_cents, stock, status, is_featured, badge, specs)
select v.sku, v.slug, v.name, v.tagline, c.id, v.price_cents, v.compare_at_cents, v.stock, 'active', v.is_featured, v.badge, v.specs::jsonb
from (values
  ('TB-OSC-2204', 'digital-oscilloscope-200mhz-4ch', 'Digital Oscilloscope 200 MHz, 4-Channel',
   '4 analog channels, 1 GSa/s sample rate and a 7" touch display.',
   'test-measurement', 129000, null::int, 9, true, null,
   '[{"label":"Bandwidth","value":"200 MHz"},
     {"label":"Channels","value":"4 analog"},
     {"label":"Sample Rate","value":"1 GSa/s"},
     {"label":"Display","value":"7\" touchscreen"}]'),
  ('TB-DMM-TRMS', 'true-rms-digital-multimeter', 'True-RMS Digital Multimeter',
   '6000-count handheld multimeter rated CAT III 600 V.',
   'test-measurement', 18900, 21900, 30, true, null,
   '[{"label":"Display","value":"6000 counts"},
     {"label":"Measurements","value":"AC/DC voltage and current, resistance, capacitance, frequency"},
     {"label":"Safety Rating","value":"CAT III 600 V"}]'),
  ('TB-PSU-3005', 'programmable-dc-power-supply-30v-5a', 'Programmable DC Power Supply 30 V / 5 A',
   'Linear bench supply with USB control and low ripple.',
   'power', 34900, null, 4, true, null,
   '[{"label":"Output","value":"0–30 V, 0–5 A"},
     {"label":"Ripple","value":"< 1 mVrms"},
     {"label":"Interface","value":"USB"}]'),
  ('TB-SLD-ST80', 'soldering-station-80w', 'Soldering Station 80 W',
   'Temperature-controlled station, 200–480 °C, with stand and tip cleaner.',
   'tools-accessories', 15900, null, 12, true, 'New', '[]'),
  ('TB-RES-KIT600', 'resistor-assortment-kit-600', 'Resistor Assortment Kit (600 pcs)',
   '30 values, 1/4 W metal film, 1% tolerance.',
   'components', 1490, null, 120, true, null, '[]'),
  ('TB-MCU-DEV32', 'microcontroller-development-board-32bit', '32-bit Microcontroller Development Board',
   'Wi-Fi and Bluetooth dev board with USB-C and breadboard-friendly pins.',
   'components', 2400, null, 0, true, null, '[]'),
  ('TB-CAP-KIT500', 'ceramic-capacitor-assortment-500', 'Ceramic Capacitor Assortment (500 pcs)',
   '25 values from 10 pF to 100 nF.',
   'components', 1290, null, 80, false, null, '[]'),
  ('TB-LEAD-SET', 'silicone-test-lead-set', 'Silicone Test Lead Set',
   'Probes, alligator clips and banana plugs, rated CAT III 1000 V.',
   'tools-accessories', 2900, null, 45, false, null, '[]')
) as v(sku, slug, name, tagline, category_slug, price_cents, compare_at_cents, stock, is_featured, badge, specs)
join categories c on c.slug = v.category_slug
on conflict (sku) do update set
  slug = excluded.slug, name = excluded.name, tagline = excluded.tagline, category_id = excluded.category_id,
  price_cents = excluded.price_cents, compare_at_cents = excluded.compare_at_cents, stock = excluded.stock,
  status = excluded.status, is_featured = excluded.is_featured, badge = excluded.badge, specs = excluded.specs;

-- Detail copy + purchasable options (sample).
update products set
  description = 'A four-channel bench oscilloscope with deep memory, serial decoding and a touch display. Includes four passive probes and a USB cable.',
  options = '[
    {"name":"Probes","values":[{"label":"Standard (included)","priceDeltaCents":0},{"label":"High-voltage probe set","priceDeltaCents":18000}]},
    {"name":"Warranty","values":[{"label":"2 years (included)","priceDeltaCents":0},{"label":"5 years","priceDeltaCents":19000}]}
  ]'::jsonb
where sku = 'TB-OSC-2204';

update products set
  description = 'A single-output linear bench supply with constant-voltage and constant-current modes, memory presets and USB remote control.',
  options = '[
    {"name":"Outputs","values":[{"label":"Single","priceDeltaCents":0},{"label":"Triple","priceDeltaCents":25000}]}
  ]'::jsonb
where sku = 'TB-PSU-3005';
