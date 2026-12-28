# Dastarkhawan — The Cinematic Table
A restaurant ordering and management application, built around an interactive storefront, database-backed menu and protected staff workspace.

## Current deployment (Phase 8 hosting preparation)
- Public menu and cart: https://shah-evo.github.io/dastarkhawan/
- Staff dashboard: https://shah-evo.github.io/dastarkhawan/admin.html
- Guest order tracking: https://shah-evo.github.io/dastarkhawan/track.html
- GitHub Pages is a portfolio showcase, not commercial hosting. Real ordering and contact collection are intentionally closed there.
- PostgreSQL is the only menu and price source of truth. When the database is unavailable, the storefront does not substitute local prices.
- Owner/manager accounts can manage products, variants, deals, extras, availability and public food photos. Staff can manage order status.
- Production checkout code is implemented for PKR cash on delivery/pickup, with validated Pakistani mobile numbers, delivery addresses, optional instructions and pending confirmation. Premium adds gated Safepay hosted checkout, pending/verified payment records and server-side verification. Live merchant activation is not included.
- The former demonstration-order RPC has been removed, test records cleared, and the former Edge Function returns HTTP 410. Earlier migrations remain as historical setup steps; do not rerun them on the existing project.
- New checkout requests are validated on the server; price/quantity totals are recalculated from the current database menu. Order and line creation is atomic. Request IDs and request fingerprints prevent duplicate orders and detect conflicting retries. Separate per-request/per-phone locks replace the single global lock, and each normalized phone may submit up to five valid new orders per rolling 15 minutes. The rate limit is a starting policy, adjustable for restaurant needs.
- The security check uses Cloudflare Turnstile and verifies the returned hostname/action and success server-side. Public visitors have no direct permission to create or read orders; service credentials live only in the Edge Function environment. Contact information is not saved in browser storage; staff must protect it.

## Before enabling real ordering
1. Obtain commercially permitted HTTPS hosting and a custom domain if desired. Set the restaurant's actual contact information, location, approved menu prices, food photos, delivery area/charges, opening hours and privacy/retention notice. The original illustrations are not actual food photographs unless replaced by the restaurant.
2. Configure a Turnstile widget for the commercial domain. In Supabase Edge Function secrets set `ORDER_ALLOWED_ORIGIN` to the exact HTTPS origin (without trailing slash), and `TURNSTILE_SECRET_KEY` to the widget's secret. Do not place a secret or service role key in repository/client code.
3. Deploy the same frontend to that hosting. In its public `supabase-config.js`, set `checkoutEnabled: true` and the widget's **public** `turnstileSiteKey`. Keep checkout disabled on GitHub Pages. Both browser and Edge Function block GitHub Pages checkout.
4. Verify signed-in staff permissions, mobile checkout and Turnstile, rate-limiting and privacy safeguards. For a commercial deployment add provider-level traffic controls and monitor traffic and failures. Review database retention, backups and Supabase Auth password security.
5. Validate the complete ordering flow on a separate staging database with a distinct approved staging origin and isolated test accounts. Run real concurrent load tests there, not on the live restaurant database.
6. Only after this succeeds, set `restaurant_settings.accepting_orders=true` on the client-owned project. Set it false to pause ordering.

## Checks
```sh
node tests/frontend.test.cjs
node tests/menu-api.test.cjs
node tests/order-api.test.cjs
node tests/analytics.test.cjs
node tests/tracking.test.cjs
node tests/communication.test.cjs
```
The checkout test launches 500 concurrent localhost HTTP requests using the actual Edge Function handler with a mocked CAPTCHA provider and database. It verifies successful requests and unique order IDs. `supabase/verify_production_ordering.sql` tests the real PostgreSQL RPC for 500 synthetic orders in one rolled-back transaction, plus closed-ordering, duplicate, per-phone, price and contact checks. The latter is sequential, not a 500-connection database benchmark. Never claim production capacity from these two tests alone.

## Database migrations
Apply in order only to a new dedicated project (existing project already migrated):
1. `202612260001_phase2.sql`
2. `202612260002_saved_demo_orders.sql`
3. `202612270001_admin_menu_management.sql`
4. `202612280001_production_ordering.sql`
5. `202612280002_sales_analytics.sql`
6. `202612280003_customer_tracking.sql`
7. `202612280004_communication.sql`
8. `202612280005_secure_payments.sql`
9. `202612280006_payfast.sql`

Deploy `supabase/functions/submit-order/index.ts` as `submit-order` with JWT verification disabled because the function independently validates public API key, approved origin and server-side anti-bot challenge; keep the service-only RPC inaccessible to browser roles. Deploy the 410 stub for old cached clients if the old endpoint previously existed. Set up an active owner profile with the client's own Supabase Auth account.

**Important:** Before real order collection use commercial hosting; the current project is a controlled portfolio showcase. No merchant account, live payment gateway or live restaurant delivery operation has been activated.


## Phase 4 — Sales analytics
Sign in to the administrator dashboard as an active owner or manager, then open **Sales analytics**. Choose Today, 7/30/90 days, This month, or an inclusive custom date range of no more than 366 days. Reports use Asia/Karachi dates; an indexed, read-only database RPC aggregates all orders placed in the selected period, not just the 100 most recent orders displayed in the Orders tab.

- Completed order value is the total for delivered/completed orders, including delivery fees and after discounts. Pending, preparing, dispatched and cancelled orders are excluded. This is **not** profit, banked revenue, or verified cash/payment receipts.
- Order status reflects current status, assigned to the date the order was placed. Historical date ranges can change when those orders are completed or cancelled.
- Top 10 menu items are ranked by quantities in completed orders, using order-line name/price snapshots, including extras before delivery and discounts. A deal counts as one bundle selection.
- Owners/managers only: the security-invoker RPC checks the existing active profile permission and respects order-table RLS. Ordinary staff and anonymous users are denied the report. No customer names, phone numbers, addresses or order IDs are returned by analytics or exported.
- Export CSV downloads the selected summary, daily values, status counts, fulfillment totals and best sellers. CSV uses UTF-8 and escapes formula-like menu names.
- On an empty database, sales and order metrics correctly remain zero. No demonstration sales are inserted or fabricated.

`node tests/analytics.test.cjs` verifies date boundaries, report reconciliation, formula-safe CSV and mocked UI states. `supabase/verify_sales_analytics.sql` creates temporary synthetic data in a rollback-only transaction, verifies totals/rankings/status/date boundaries and owner authorization, then leaves no orders behind. Use an empty staging project for this verification.


## Phase 5 — Customer order tracking
The commercial checkout receipt now includes a unique UUIDv4 tracking code, assigned by the database and preserved across idempotent retries. Customers can copy the private code or choose **Track my order**. The **Track order** navigation link opens the same guest page; no customer account is needed.

- Tracking codes are separate from visible order references and checkout request IDs, expire for lookup 30 days after placement, and act as read-only bearer capabilities. Treat them as private; no name, phone, address, items or card details are returned. Phase 7 adds payment method/status and, only on the commercial origin with a private tracking code, an existing unpaid hosted checkout link.
- The customer page displays staff-managed order statuses for pickup and delivery, refreshes every 15 seconds while visible, pauses when hidden, and stops periodic refresh after delivery, pickup or cancellation. It does not promise delivery times or GPS location.
- The tracking link fragment is removed on page load and is not sent to the web server. The code is not persisted in local/session storage. Tracking requests use POST and no-store caching.
- Deploy `supabase/functions/track-order/index.ts` with JWT verification disabled (it authenticates the private tracking code, validates the origin and publishable key, bounds request size, and calls a service-only security-invoker RPC). Redeploy `submit-order` after the tracking migration; it calls the new service-only wrapper around the validated checkout function.
- If `ORDER_ALLOWED_ORIGIN` is unset, the portfolio origin is allowed for tracking only (no real checkout). As soon as a valid commercial origin is configured, only that origin is accepted for both tracking and checkout. An invalid configured origin fails closed. Provider-side request quotas and abuse controls are still necessary for commercial hosting; CORS is not a bot protection mechanism.
- The same admin status transitions feed the tracking page. The database indexes the private tracking code and never grants browser roles direct access to it or to the lookup function.
- `node tests/tracking.test.cjs` checks input validation, authorization, filtered responses, refresh scheduling, terminal states and stale state removal with isolated mocks. `supabase/verify_customer_tracking.sql` checks the underlying database workflow in a rollback-only transaction on staging.
- Commercial real-order collection stays closed until the existing hosting, Turnstile, privacy and full staging checks are complete. No demo orders are inserted or retained.


## Phase 6 — Notifications and customer communication
- All active restaurant staff see an **Incoming orders** panel throughout the signed-in dashboard. A security-invoker RPC uses the existing orders indexes and staff RLS to return the exact pending count (not limited to the latest 100 orders) and the count of arrivals in a fixed, server-clock-based overlapping window. The first poll sets a baseline; increases become unacknowledged arrivals for that dashboard session. Acknowledgment clears the local badge only, not an order or its status.
- The alert summary refreshes every 15 seconds while visible, across all dashboard sections. Optional browser alerts can continue polling while the dashboard tab is hidden, subject to browser throttling. The session-level notifications use generic messages without customer names, contact details, order references, or tracking codes. No browser alerts are triggered automatically on sign-in.
- Customers see an in-page announcement when a tracked order changes status. They can explicitly enable browser updates for that open tracking page. Refresh stops at a terminal order status; the opt-in resets when looking up another code or leaving the page. No service worker, closed-tab push, email or SMS delivery is implemented. Browser permission, browser support, network, active session and an open tab are required; background delivery is not guaranteed.
- Owners and managers can open **Communication** and publish or clear the restaurant's official business phone, WhatsApp number, email and address. Enter international-format phone numbers (for example, a plus sign and the country code); blank fields are hidden. Only the intended public contact fields are accessible anonymously. Ordinary staff cannot change them, even if they call the REST API directly.
- The storefront footer and order tracking page read the public contact table dynamically. Phone and email links open a user-selected application and WhatsApp opens a chat with the configured business number; nothing is sent automatically. Links carry no private tracking code or order/customer information. Previous hardcoded contact details were removed rather than assuming that they were authorized public business contacts.
- No real contact details, demonstration orders or messaging-provider credentials are seeded. Configure verified client business details before launch. If paid SMS, automated WhatsApp Business or email updates are requested later, use a client-owned approved provider, explicit customer consent, verified sender details and server-side credentials. Do not represent the current local browser notifications or contact links as automated messaging.
- `node tests/communication.test.cjs` verifies secure contact link construction, notification permission and deduplication, baseline/acknowledgment, session cleanup, customer status updates, and hidden/terminal page behavior with isolated mocks. `supabase/verify_communication.sql` checks 108 temporary orders, public contact validation, and owner/manager/staff/inactive/unassigned/anonymous permissions in a rollback-only staging transaction.

## Phase 7 — Premium online payments (Safepay)
- Professional: cash on delivery/pickup only; keep browser and database online flags false.
- Premium: hosted checkout on Safepay; the restaurant site never collects card data. The service creates the order/payment atomically using server-validated PKR prices; one order has one payment reservation. Payment sessions are claimed once, linked to a unique tracker and persisted before a customer sees a link. An ambiguous failure is held for reconciliation rather than creating another charge. Save the private tracking code before following a payment link.
- The customer returns to a neutral status page, not a success page. Only the signed Safepay event plus independent HTTPS tracker lookup can release an unpaid order. The lookup restricts merchant and environment and compares PKR base and quote amount against the immutable reserved amount. Replayed events are idempotent. An unknown response format fails closed.
- Staff see cash / awaiting verification / verified in Orders; unpaid orders cannot be confirmed, prepared or cancelled through staff status transitions. Incoming alerts count cash orders and online orders after verification. Owners/managers have a read-only Payments tab with live-only verified totals and recent records (sandbox labeled separately). No manual mark-paid control. Gateway fees, settlement, chargebacks and refunds are not implemented; the merchant must reconcile these directly in Safepay. Cancellation of a verified order does not refund it.
- Migration `supabase/migrations/202612280005_secure_payments.sql` creates the database gates and service-only RPCs. Deploy the updated `submit-order` and `track-order` functions plus `payment-webhook` with JWT verification disabled: the first validates Turnstile, the second uses private tracking capability, and webhook verifies HMAC and the provider tracker.
- Protocol references: [Official Safepay Node SDK](https://github.com/getsafepay/safepay-node) (v1 init, hosted checkout and SHA-512 data signature), [provider status lookup example](https://github.com/getsafepay/safepay-whmcs-plugin/blob/master/modules/gateways/callback/safepay.php), [Safepay API reference](https://apidocs.getsafepay.com/). The v1 protocol and strict response schema must be validated with the actual merchant account before activation. No real provider calls were made during development.
### Activation checklist (client-owned merchant account)
1. Get Safepay approval and its sandbox credentials; use a disposable staging Supabase project and a separate commercial HTTPS test origin. Ask Safepay to confirm that their v1 hosted checkout remains supported for the merchant and confirm exact init units, tracker response fields and webhook data signature. Never reuse test merchants or DB records in production.
2. Set Edge Function secrets `SAFEPAY_MODE=sandbox`, `SAFEPAY_API_KEY`, `SAFEPAY_WEBHOOK_SECRET`, `SAFEPAY_CHECKOUT_ENABLED=true` (staging only). Register `https://<project-ref>.supabase.co/functions/v1/payment-webhook` in that environment's merchant dashboard, with the matching webhook signing secret. Set commercial origin and Turnstile as described above. Keep keys out of GitHub, browser, logs and chat.
3. Set `onlinePaymentsEnabled: true` in the staging frontend config and set the staging DB `restaurant_settings.online_payments_enabled=true` only when ordering is approved. Test success, wrong amounts, sandbox isolation, rejection, cancelled checkout, replay, lost connectivity, failed payment, retries, receipt tracking and reconciling the provider dashboard. If tracker schema or signature differs, update integration and retest before live use.
4. For production, use a separate client-controlled live merchant, production-only credentials and `SAFEPAY_MODE=production`, production webhook secret, live hosting/Turnstile, and activate both flags after successful sandbox and merchant acceptance tests. Add provider traffic controls, monitoring, refund and reconciliation operations. Disable `SAFEPAY_CHECKOUT_ENABLED` and restaurant online flag immediately to pause new online payment sessions; leave webhook verification secrets in place for earlier sessions.
5. Do not enable on GitHub Pages. The current portfolio has both ordering and online payment disabled; no subscriptions or payment transactions are initiated.
### Test commands
`node tests/payments.test.cjs`, `node tests/order-api.test.cjs`, `node tests/tracking.test.cjs`, `node tests/communication.test.cjs`. These are isolated mocks, not true bank/network certification. `supabase/verify_secure_payments.sql` is a rollback-only database workflow test. No fixtures should persist.

### Phase 7 extension — PayFast (Easypaisa, JazzCash, bank cards, Raast)

PayFast's [merchant FAQ](https://premierpayfast.com/faqs/) describes wallets, cards and Raast QR/RTP on its payment platform. The integration presents one hosted PayFast option; the payment gateway chooses the actual available instruments for the approved merchant. Safepay and COD remain separate. No card number, PIN or OTP enters Dastarkhawan. An approved merchant's hosted access token is obtained server-side using the exact server-priced PKR total and basket, then stored in a service-only, ten-minute, one-time POST session. The customer must save the private tracking code before opening checkout, and enter their email on the local redirect page. Never retry an ambiguous checkout by issuing another order. Refunds, fees, chargebacks and reconciliation remain the merchant's responsibility.

**Activation withheld:** the official [hosted checkout guide](https://gopayfast.com/wp-content/uploads/google-pay-developer-doc.pdf) gives the UAT token and POST form, and the [REST guide](https://premierpayfast.com/developers/) describes authenticated transaction-status inquiry; its sample does not include the authoritative amount, merchant or currency fields. The exact merchant status-inquiry base URL, accepted customer/IP parameter, terminal success codes, response field names and units, hosted checkout availability and callback delivery/retry contract must be confirmed in writing and verified in sandbox before activation. The current strict contract requires both status codes `00`, exact basket and merchant ID, `currency_code: PKR`, exact `transaction_amount` string in rupees, and a transaction ID. Missing or mismatched values fail closed. If the approved API differs, adapt and retest the verifier; do not bypass it. The production hosted host must be confirmed by PayFast. No live or sandbox merchant traffic occurred.

1. Client obtains merchant approval, pricing and enabled payment instruments, including Raast P2M. The client owns the merchant account, bank settlement account, and recurring/transaction fees. Ask PayFast for the current hosted and status API contracts and sandbox credentials.
2. Use a separate sandbox Supabase project and commercial HTTPS staging host. Apply the migration, deploy `submit-order`, `track-order`, `payfast-webhook` with their own API-key/capability checks. Update the CSP in `payfast-start.html` to staging Supabase hostname. Register the callback/return URLs with the provider.
3. Store secrets only in Supabase: `PAYFAST_MODE=sandbox`, `PAYFAST_MERCHANT_ID`, `PAYFAST_SECURED_KEY`, `PAYFAST_MERCHANT_NAME`, securely random independent `PAYFAST_CALLBACK_SECRET` (32+ characters), provider-confirmed `PAYFAST_STATUS_BASE` on the mode-specific host and `PAYFAST_STATUS_IP` for inquiry (confirm with PayFast). Set `PAYFAST_CONTRACT_CONFIRMED=true` only once the contract matches the implementation. Set `PAYFAST_CHECKOUT_ENABLED=true` only in test mode for staging tests. Existing commercial-origin/Turnstile controls still required.
4. Enable database `accepting_orders`, `online_payments_enabled` and `payfast_enabled`, and frontend `checkoutEnabled`, `onlinePaymentsEnabled`, `payfastEnabled` only in staging. Test all four eligible instruments, pending/failed/mismatched payments, duplicate/replayed callbacks, expiry, browser return, reconciliation and verified orders. Webhook callback only triggers authenticated inquiry; never trusts browser data, callback amount or claimed success. Delayed/missing callbacks require merchant reconciliation; there is no manual mark-paid or refund button. If webhook delivery fails, merchant dashboard support must reconcile before releasing orders.
5. In client-owned production, use approved live gateway and credentials, confirmed production endpoints and all commercial hosting controls. Turn off PayFast flags to pause sessions while retaining the callback credentials for existing payments. Never enable GitHub Pages checkout. Keep provider onboarding fees outside the first-month infrastructure budget unless explicitly agreed.

## Phase 8 — Commercial hosting preparation

The Netlify-ready, dependency-free static release is built with `node scripts/build-site.mjs` into `dist`; `netlify.toml` defines the build and excludes backend sources and test fixtures from the hosted files. The default release is a closed preview. The GitHub Pages portfolio remains closed; real checkout and online payments require the verified client-owned project and exact HTTPS origin. See [Production hosting and domain setup](PRODUCTION_HOSTING.md) for configuration, security headers, free subdomain, environment settings and custom-domain migration. Run `node tests/hosting.test.cjs` for hosting-specific safety checks. No paid domain or subscription is assumed. Phase 9 (final acceptance testing and handover) is separate.
