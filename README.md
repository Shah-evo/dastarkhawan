# Dastarkhawan — The Cinematic Table
A restaurant ordering and management application, built around an interactive storefront, database-backed menu and protected staff workspace.

## Current deployment (Phase 5)
- Public menu and cart: https://shah-evo.github.io/dastarkhawan/
- Staff dashboard: https://shah-evo.github.io/dastarkhawan/admin.html
- Guest order tracking: https://shah-evo.github.io/dastarkhawan/track.html
- GitHub Pages is a portfolio showcase, not commercial hosting. Real ordering and contact collection are intentionally closed there.
- PostgreSQL is the only menu and price source of truth. When the database is unavailable, the storefront does not substitute local prices.
- Owner/manager accounts can manage products, variants, deals, extras, availability and public food photos. Staff can manage order status.
- Production checkout code is implemented for PKR cash on delivery/pickup, with validated Pakistani mobile numbers, delivery addresses, optional instructions and pending confirmation. Online payment integration is not included yet.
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

Deploy `supabase/functions/submit-order/index.ts` as `submit-order` with JWT verification disabled because the function independently validates public API key, approved origin and server-side anti-bot challenge; keep the service-only RPC inaccessible to browser roles. Deploy the 410 stub for old cached clients if the old endpoint previously existed. Set up an active owner profile with the client's own Supabase Auth account.

**Important:** Before real order collection use commercial hosting; the current project is a controlled portfolio showcase. No payment gateway or live restaurant delivery operation has been activated.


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

- Tracking codes are separate from visible order references and checkout request IDs, expire for lookup 30 days after placement, and act as read-only bearer capabilities. Treat them as private; no name, phone, address, items, price or payment details are returned.
- The customer page displays staff-managed order statuses for pickup and delivery, refreshes every 15 seconds while visible, pauses when hidden, and stops periodic refresh after delivery, pickup or cancellation. It does not promise delivery times or GPS location.
- The tracking link fragment is removed on page load and is not sent to the web server. The code is not persisted in local/session storage. Tracking requests use POST and no-store caching.
- Deploy `supabase/functions/track-order/index.ts` with JWT verification disabled (it authenticates the private tracking code, validates the origin and publishable key, bounds request size, and calls a service-only security-invoker RPC). Redeploy `submit-order` after the tracking migration; it calls the new service-only wrapper around the validated checkout function.
- If `ORDER_ALLOWED_ORIGIN` is unset, the portfolio origin is allowed for tracking only (no real checkout). As soon as a valid commercial origin is configured, only that origin is accepted for both tracking and checkout. An invalid configured origin fails closed. Provider-side request quotas and abuse controls are still necessary for commercial hosting; CORS is not a bot protection mechanism.
- The same admin status transitions feed the tracking page. The database indexes the private tracking code and never grants browser roles direct access to it or to the lookup function.
- `node tests/tracking.test.cjs` checks input validation, authorization, filtered responses, refresh scheduling, terminal states and stale state removal with isolated mocks. `supabase/verify_customer_tracking.sql` checks the underlying database workflow in a rollback-only transaction on staging.
- Commercial real-order collection stays closed until the existing hosting, Turnstile, privacy and full staging checks are complete. No demo orders are inserted or retained.
