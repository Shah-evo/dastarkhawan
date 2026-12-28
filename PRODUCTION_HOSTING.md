# Phase 8 — Netlify hosting and domain configuration

The GitHub Pages site remains a **university portfolio showcase**, not a commercial checkout. A separate Netlify deployment uses a static, allowlisted build of the same source code. The existing Supabase backend is accessible only through its public menu and authorized admin API. All order/payment collection remains closed until separate end-to-end staging acceptance and client approval.

## One-click repository configuration

- Repository: `Shah-evo/dastarkhawan`
- Branch: `main`
- Base directory: repository root
- Build command: `node scripts/build-site.mjs`
- Publish directory: `dist`
- Framework: None / static HTML
- Node: 22 (set by `netlify.toml`)
- Plan: Free for the portfolio/staging launch; review current credits and actual traffic before commercial go-live. Never enable paid auto-recharge without owner consent.

In the client's Netlify account, import the existing repository and grant access only to this repository. The checked-in `netlify.toml` provides these settings. A successful deploy receives a free HTTPS `*.netlify.app` subdomain. Make the project public only as authorized. Verify the public home page, `/admin.html`, `/track.html`, `/payment-return.html`, and `/payfast-start.html`; verify anonymous staff data remains denied. All page links are relative so the same release can use a future domain.

The build requires no external packages. Only a fixed list of HTML, CSS, client-side JS, and food images is copied into `dist`. Tests, SQL migrations, Edge Function sources, README, credentials and repository metadata are excluded. Headers apply anti-framing, a constrained CSP, no-referrer, MIME-sniffing protection, limited browser permissions, HTTPS transport and no-index by default. The authorized Netlify portfolio can opt in to search indexing independently of checkout; sensitive staff, tracking and payment routes retain noindex headers and HTML metadata. Existing page-level CSP remains in place, with the chosen project's exact Supabase URL. Production releases still need browser and real provider integration checks. The portfolio source remains unchanged in checkout availability.

## Environment variables (public build values only)

| Name | Default | Purpose |
|---|---|---|
| DASTARKHAWAN_SUPABASE_URL | Existing portfolio public project | Separate client/staging project's public HTTPS URL |
| DASTARKHAWAN_SUPABASE_PUBLISHABLE_KEY | Existing portfolio publishable key | Public browser key only, never secret or service-role |
| DASTARKHAWAN_SEO_ORIGIN | empty | Exact primary HTTPS origin for approved public search indexing; must match Netlify production URL |
| DASTARKHAWAN_GOOGLE_VERIFY | empty | Optional Google Search Console ownership tag for this exact site, not a password |
| DASTARKHAWAN_PROFILE | professional | professional or premium |
| DASTARKHAWAN_ORDER_ORIGIN | empty | Exact primary HTTPS origin, e.g. the approved Netlify subdomain or future custom domain; no slash or path |
| DASTARKHAWAN_TURNSTILE_SITE_KEY | empty | Public Turnstile widget site key |
| DASTARKHAWAN_CHECKOUT_ENABLED | false | True only after launch acceptance and client approval |
| DASTARKHAWAN_ONLINE_PAYMENTS_ENABLED | false | Premium only; requires checkout and approved merchant |
| DASTARKHAWAN_PAYFAST_ENABLED | false | Requires online payments and approved PayFast contract |

Non-production contexts always build closed. Enabling checkout requires a separate explicitly configured Supabase project, exact approved HTTPS origin and Turnstile public site key. The browser will reject other origins, including GitHub Pages and Netlify preview aliases; the server independently restricts the order origin. The initial Netlify preview uses the existing portfolio's public menu, but new-origin guest tracking remains unavailable until the service's exact commercial origin is configured. Staff sign-in still uses Supabase permissions. No checkout/payment settings or project secrets need to be changed for a closed preview.

Do not put the Supabase service role, Turnstile secret, Safepay/PayFast secrets or any customer's/merchant's financial login details in Netlify's public frontend configuration or GitHub. Configure them in the client-owned Supabase Edge Function secrets only. The launch-approved `ORDER_ALLOWED_ORIGIN` must exactly equal the public build's `DASTARKHAWAN_ORDER_ORIGIN`. The PayFast webhook and return URLs must be confirmed with the merchant. See Phase 7 for payment activation conditions.

## Search visibility
For an explicitly approved public showcase or client storefront, set the site-level production variable `DASTARKHAWAN_SEO_ORIGIN` to the exact primary HTTPS origin (no trailing slash). Only builds in the production context whose Netlify `URL` matches this value can generate indexable metadata and a sitemap. Branch previews and other hosts remain noindex. The sitemap lists only the homepage; staff, tracking and payment routes use noindex, and their actual data remains protected independently. The portfolio description states that checkout is closed. No fictitious opening hours, location, ratings, or business contact details are published. If the domain changes, update the SEO origin and resubmit the sitemap in Google Search Console; verify the new canonical URL. Optionally set the site-specific production `DASTARKHAWAN_GOOGLE_VERIFY` token shown by Google Search Console URL-prefix ownership verification; the tag is emitted only on the chosen indexable origin. Keep it while this owner manages the search property, and never copy it into a different client’s site. Search indexing is not guaranteed or immediate.

## Future custom domain (.com or .shop)

1. Client buys and controls the domain; record the initial and renewal costs; do not buy without explicit approval.
2. In Netlify, select Domain management > Production domains > Add a domain you already own. Follow the exact DNS records shown by Netlify, not guessed values. Use the client's DNS provider to add records and preserve unrelated email/MX or other records.
3. Verify the domain and automatic HTTPS certificate. Choose a canonical primary domain and redirect alternate aliases to it. Do not use a redirect wildcard for private tracking codes; check fragment behavior and checkout only on the primary origin.
4. Update the public environment's exact origin, Supabase Edge Function `ORDER_ALLOWED_ORIGIN`, Turnstile allowed hostname, provider return URLs, and registered merchant callback/website information; redeploy. Keep all checkout/payment gates false during the domain transition. Verify both Professional and Premium flows on a separate staging backend.
5. Only after acceptance enable the client-owned database and frontend switches. Revert both browser and server switches to pause orders if necessary; keep confirmation webhooks active for pending transactions. Keep the old GitHub portfolio link read-only.

## Health and release checks

Run all existing Node suites plus `node tests/hosting.test.cjs`. Run `node scripts/build-site.mjs` for a closed local release. Do not use port or origin hacks to enable checkout. On the real host verify response headers and HTTPS, access to public assets, friendly 404, navigation, staff login screen, cart preview, no closed-checkout contact collection, and no production records. The isolated build tests do not certify real provider payment flows or production capacity.

Official references: [Netlify deploy from repository](https://docs.netlify.com/start/quickstarts/deploy-from-repository/), [Netlify HTTPS](https://docs.netlify.com/manage/domains/secure-domains-with-https/https-ssl/), [Netlify pricing](https://www.netlify.com/pricing/), [Turnstile CSP](https://developers.cloudflare.com/turnstile/reference/content-security-policy/), [GitHub Pages restrictions](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features).
