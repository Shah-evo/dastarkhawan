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
