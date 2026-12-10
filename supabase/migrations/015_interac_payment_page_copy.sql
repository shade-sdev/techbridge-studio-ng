update site_pages
set body = replace(
  body,
  '- **What we don''t collect:** we never receive or store your bank card details. Bank transfers and cash on delivery are handled outside this website.',
  '- **What we don''t collect:** we never receive or store your bank card details. Interac e-Transfers are handled through your financial institution.'
)
where slug = 'privacy-policy';

update site_pages
set body = replace(
  body,
  E'- **Bank transfer:** your order ships once the payment is received. Use your order number as the payment reference.\n- **Cash on delivery:** pay the courier when your order arrives.',
  '- **Interac e-Transfer:** send payment to sales@techbridgestudio.ca after placing your order. Include your order number in the message. Your order ships once payment is received.'
)
where slug = 'terms-of-sale';

update site_pages
set body = replace(
  body,
  E'- Orders paid by bank transfer ship once the payment is received.\n- Cash-on-delivery orders ship once confirmed.',
  '- Orders paid by Interac e-Transfer ship once the payment is received.'
)
where slug = 'shipping-delivery';

update site_pages
set body = replace(
  body,
  'Refunds are made with the same payment method, or by bank transfer for cash-on-delivery orders, within 15 days of us receiving the returned product. Taxes are refunded with the product.',
  'Refunds are made by Interac e-Transfer within 15 days of us receiving the returned product. Taxes are refunded with the product.'
)
where slug = 'returns-refunds';
