# Stripe Embedded Checkout Integration

Checkout offers both Stripe's embedded Checkout Form (`ui_mode: "form"`) for one-time payments and Interac e-Transfer to `sales@techbridgestudio.ca`. The existing server-side Checkout Session flow was updated rather than adding a second payment endpoint.

## Values to Replace

The Session parameters use the saved order's real line items and a return URL based on `SITE_URL`; there are no `price_...` or return-URL placeholders in the Session call.

**Files containing environment placeholders:**
- [.env.example](.env.example)

| Field | Current Value | What to Set |
|-------|--------------|-------------|
| `STRIPE_PUBLISHABLE_KEY` | `pk_test_replace_with_your_test_publishable_key` | Your Stripe test publishable key (`pk_test_...`); use `pk_live_...` only when switching to live mode. |
| `STRIPE_SECRET_KEY` | `sk_test_replace_with_your_test_secret_key` | Your Stripe test secret key (`sk_test_...` or restricted `rk_test_...`); use the matching `sk_live_...` or `rk_live_...` key in live mode. |
| `STRIPE_WEBHOOK_SECRET` | `whsec_replace_with_your_webhook_signing_secret` | The signing secret for the configured Stripe webhook endpoint. For local testing, use the `whsec_...` value from Stripe CLI. |
| `SITE_URL` | `http://localhost:4200` | Keep for local development; set your public HTTPS storefront origin in production. |

## Configured Parameters

**Files containing the Checkout Session parameters:**
- [api/_stripe.ts](api/_stripe.ts)

| Parameter | Value |
|-----------|-------|
| `ui_mode` | `form` |
| `mode` | `payment` |
| `billing_address_collection` | `auto` |
| `phone_number_collection` | `{ enabled: false }` |
| `automatic_tax` | `{ enabled: false }` |
| `submit_type` | `auto` |
| `saved_payment_method_options` | `{ payment_method_save: "enabled" }` |
| `integration_identifier` | `custom_embedded_web_0002` |
| `customer_creation` | `always` (supports saving payment methods when no Stripe customer ID is supplied by the app) |
| `return_url` | `<SITE_URL>/orders/<order-id>?payment=success&session_id={CHECKOUT_SESSION_ID}` |
| `line_items` | Built from the saved, server-priced order; shipping, Stripe processing fee, and tax are included when applicable. |

`payment_method_collection` is omitted because these are one-time payment Sessions; Stripe supports it only for subscription Sessions. The server SDK uses API version `2026-11-18.endive`, and Stripe.js is loaded from `https://js.stripe.com/dahlia/stripe.js`.

The previous hosted-mode parameters were removed:

| Removed parameter | Previous value |
|-------------------|----------------|
| `success_url` | `${publicOrigin()}/orders/${order.id}?payment=success&session_id={CHECKOUT_SESSION_ID}` |
| `cancel_url` | `${publicOrigin()}/orders/${order.id}?payment=cancelled` |

## Setup and Next Steps

1. Copy the Stripe values from `.env.example` into local `.env` or your deployment's server environment. `STRIPE_PUBLISHABLE_KEY` is safe to send to Stripe.js; never expose `STRIPE_SECRET_KEY` or `STRIPE_WEBHOOK_SECRET` to the browser.
2. Keep `STRIPE_MODE=test` while validating. The backend accepts standard (`sk_`) or restricted (`rk_`) secret keys and checks that the key mode matches `STRIPE_MODE`.
3. Apply the Supabase migrations through [019_stripe_processing_fee.sql](supabase/migrations/019_stripe_processing_fee.sql). This adds the Checkout Session ID and expiry/refund handling, and itemizes the domestic-rate Stripe fee on Stripe orders only. Interac e-Transfer remains fee-free.
4. Configure `/api/store/stripe-webhook` in Stripe Workbench to send Checkout Session completed, async-payment succeeded/failed, and expired events. The handler accepts both snapshot event names (`checkout.session.*`) and thin event names (`v1.checkout.session.*`). Use the signing secret for that exact endpoint and mode; live events require its live-mode secret. Locally, run `stripe listen --forward-to localhost:3001/api/store/stripe-webhook` and use the CLI's signing secret.
5. Test the embedded form in test mode with card `4242 4242 4242 4242`, any future expiry date, and any three-digit CVC. Use Stripe's other documented test cards to exercise authentication and declines.
6. Confirm a successful payment updates the order through the webhook before fulfilling or shipping it. The order and receipt pages show the server-confirmed payment status.
7. Before accepting real payments, set production HTTPS `SITE_URL`, live keys and the production webhook signing secret, then switch `STRIPE_MODE=live`.
8. Maintain product prices in the admin; Checkout line items are built from the saved server-priced order and do not require Stripe Price IDs. If you later move prices into Stripe Products/Prices, add an explicit server-side mapping.

## Project Structure and Flow

- `src/index.html` loads Stripe.js directly from Stripe's hosted Dahlia URL; it is not bundled or self-hosted.
- `src/app/features/store/order-confirmation/` mounts the embedded form for unpaid Stripe orders and wires its confirm action.
- `src/app/features/account/account-order/` links unpaid orders to the shared order page for payment retry.
- `api/_stripe.ts` creates or reuses the Checkout Session from immutable order items and validates payment events.
- `api/store.ts` returns the Session client secret and publishable key to the browser and verifies signed webhook events.
- `supabase/migrations/018_stripe_checkout.sql` stores the Session ID and handles expiry cleanup.
- `supabase/migrations/019_stripe_processing_fee.sql` calculates the Stripe-only fee and applies the provincial tax update.

For Stripe orders, the server calculates and saves a separately itemized processing fee using Stripe's published domestic online-card rate (2.9% + CA$0.30; [pricing](https://stripe.com/en-ca/pricing)), grossed up only enough to cover the estimated processing charge. The fee is included in the order's provincial sales-tax calculation and appears in Checkout, Stripe's embedded form, order details, invoices and receipts. Interac e-Transfer orders remain fee-free. The merchant absorbs any additional international-card, currency-conversion, or manually-entered-card charges. Costs can differ by payment method; the specific card or method selected inside Stripe's form isn't known when the quote is calculated, so this remains a fixed estimate. Verify applicable surcharge and tax rules and current Stripe rates before enabling this policy in production.

For Stripe orders, the order page requests a payment session, initializes Stripe.js with the publishable key, and mounts the embedded Stripe form. Stripe confirms payment in its iframe; the signed webhook updates the order's payment status. Interac e-Transfer orders instead show the payment email and order number on the confirmation page.

## Resources

- [Stripe Support](https://support.stripe.com)
- [Stripe documentation and MCP](https://docs.stripe.com/mcp)
