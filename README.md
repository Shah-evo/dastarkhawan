# Dastarkhawan — The Cinematic Table

An interactive restaurant website and university project built with HTML, CSS and JavaScript. Explore pizza, burgers, shawarma, rolls and ten combo deals through interactive 3D food models, cinematic scrolling, cursor-responsive backgrounds, and a searchable menu.

The checkout supports pizza sizes, item quantities and delivery-details validation. It demonstrates order placement only; no actual delivery order is transmitted and no payment is collected.

## Run locally

Open `index.html` in a modern browser. All images and scripts are local, and GitHub Pages can serve the repository root without a build step.

## Developers

- Syed Hussain Ali Hashmi
- Sheikh Muhammad Huzaifa
- Muhammad Burhan Moeed


## Dastarkhawan 2.0 — Phase 1 frontend preview

- Original animated 3D chapters and food illustrations retained.
- Catalogue separated into `catalogue.js` (27 original items/deals plus 10 illustrative sides and drinks).
- Full menu search, category filters and sorting.
- Pizza sizes, paid extras, quantity controls, cart persistence and removal.
- Delivery or pickup checkout with validated demo contact fields and an explicit demo receipt.
- Added sides and drinks feature matching illustrative AI-generated food photographs in an optimized WebP contact sheet. Replace demonstration imagery with restaurant-approved photos for production.
- The delivery fee and added menu prices are sample values, not restaurant-approved prices.
- No backend, live orders, payment collection or personal-data storage is included in this phase. Do not use this demo for real customers' orders.
- Next phase: replace the local catalogue and demo checkout with secure database-backed services and admin access.


## Phase 2 — database-connected menu demo

The repository includes a complete Supabase migration for a dedicated restaurant
project. It seeds all 27 food products, ten deals, seven categories, 20
pizza-size variants, ten extras and the sample delivery fee. It also creates
private tables for staff profiles, order history, order items, payment records,
discounts and audit events. No real orders or payments are accepted yet.

The Dastarkhawan demonstration is configured for the dedicated Supabase project. Do not rerun its migration against that existing project.

### Activate the database for a new client

1. Create a **new dedicated** Supabase project on an appropriate plan. Do not
   purchase subscriptions without deciding the budget.
2. In its SQL Editor, run the complete
   `supabase/migrations/202612260001_phase2.sql` exactly once. Do not run it
   against another project's production data.
3. Run `supabase/verify_phase2.sql`. It should report 27 products, ten deals,
   seven categories, 20 variants, ten extras. All thirteen tables must have
   RLS enabled. Only the seven catalogue tables have read-only browser grants;
   private tables and all browser writes are denied. The invoker menu RPC
   should return 27 products and ten deals as anon.
4. In project settings, copy the HTTPS Project URL and the **publishable**
   key starting with `sb_publishable_`. Never use a secret key, service-role
   key, database password or connection string in frontend code.
5. Update `supabase-config.js`: set `enabled: true`, `url` and the
   `publishableKey`. The website loads the menu from `get_public_menu()`.
6. Deploy the updated configuration. Check that the menu status displays
   "Database-connected menu · demo checkout only". Change one sample price
   using the Supabase table editor, refresh, verify, and restore the original.
7. If connection fails, the website explicitly marks the fallback catalogue
   as a demonstration. The public menu API and catalogue tables are read-only; private tables
   are not accessible to browser roles. Never publish credentials with elevated privileges.

The checkout continues to simulate an order without collecting or transmitting
personal information. Phase 3 will introduce authenticated administration and
server-validated order creation. Live payments require later merchant approval.

### Local tests

`node tests/frontend.test.cjs` and `node tests/menu-api.test.cjs`

The SQL migration and Supabase API must additionally be verified in the actual
project; mocked API tests do not prove that a remote database exists.

## Phase 3A — persistent test checkout and protected order dashboard

- The public storefront saves **test orders only** to PostgreSQL, with no real
  names, phone numbers, addresses, notes or payment details. A fixed fictional
  customer is used for all demo orders. It is not a live delivery service.
- The Edge Function `submit-demo-order` accepts the public publishable API key
  and sends selected product IDs, extras, quantities, delivery/pickup and expected
  total to the server-only SQL RPC. The database calculates every price, rejects
  unavailable items and changed prices, and saves the order and line items in
  one transaction. An idempotent request ID prevents duplicate orders on retry.
- For a free public demonstration, the API limits submissions to 40 saved
  orders per rolling hour and 500 retained test orders. The owner can disable
  demo ordering via `restaurant_settings.demo_orders_enabled`. Actual restaurant
  fulfillment stays disabled. No checkout succeeds on a disconnected fallback.
- Apply `supabase/migrations/202612260002_saved_demo_orders.sql` once after
  Phase 2, then deploy `supabase/functions/submit-demo-order/index.ts` as
  `submit-demo-order` with JWT verification disabled **because the function
  validates the public API key itself** and uses server-only credentials.
  When deploying for another client, update the allowed origin in the function
  and configure the corresponding project's publishable key, never a secret.
- Open `admin.html` for the protected staff dashboard. The project owner
  creates a staff user in Supabase Authentication and explicitly provisions its
  `public.profiles` record with the matching auth user UUID, display name,
  role ('owner', 'manager', or 'staff') and active=true. Do not grant owner access
  to unverified accounts. The dashboard does not offer public signup and holds
  session tokens only in memory; sign in again after a reload or expiry.
- Authenticated non-staff users have no order access. Staff may see orders
  only after their active profile is verified through RLS, and only the status
  column is editable; the database enforces valid transitions.
- Dashboard auto-refreshes every 15 seconds, displays the latest 100 test
  orders, and has search and status filters. No financial report or actual
  revenue is represented by the test totals.

Run `node tests/frontend.test.cjs`, `node tests/menu-api.test.cjs` and
`node tests/order-api.test.cjs` to test local code. Verify the deployed Edge
Function and dashboard in the project before enabling real customer ordering.

## Phase 3B — owner/manager menu management

Open the existing staff dashboard and choose **Menu management**. Owner and
manager accounts can create and edit products, all four pizza size prices and
availability, product extras, deal prices and components. Staff accounts retain
order-management access but cannot change the catalogue.

Products, deals and extras can be hidden or restored rather than deleted.
Historical order snapshots remain unchanged. Deals with an unavailable component
or unavailable pizza size are automatically excluded from the customer menu.
A product's category is fixed after creation to preserve references.

Optional food photographs are converted in the browser to WebP (maximum
1280 pixels on the longest side), then uploaded to the public `menu-photos`
Storage bucket (2 MB maximum per object). The bucket only allows new, uniquely
named WebP objects from authorized owners/managers; there is no client overwrite,
delete, or public listing policy. Original sample photos remain in place until
replaced. Old/orphaned image files are retained for owner review and can be
cleaned up via the Storage dashboard; never upload personal or private files.
The storefront accepts only validated file paths from this bucket, not arbitrary
external image URLs.

Apply `supabase/migrations/202612270001_admin_menu_management.sql` once after
Phase 3A. The public RPC remains backward compatible and includes optional
photo_paths. The new admin RPCs are SECURITY INVOKER and all relevant tables
use role-based RLS. `node tests/menu-api.test.cjs` covers both synthetic and
database-supplied image paths. All trial data edits should be restored before
showing the demo to potential clients.
