# Task progress — Algeria growth features

## All screens and flows, modern and easy, bullet-proof (owner, 2026-12-23)

Owner: "check all screens and make them modern and easy to use. redesign the delivery as well
for better configuration and easy one. all the screens and all flows need to be covered."
Visual changes wait for owner approval (mockups). Bugs found are fixed directly with a test.

- [x] Prices aligned on shop and app cards (50333c7); seller offers carry promotionReferenceMinor (38bd812, API cff7893d live)
- [x] Seller Center offer page: « Prix et stock » + « Promotion » cards (approved canvas HRvYYzU9CywwtLmrhpSwxh); seller 240ba648 live, Fennou loader checked live
- [x] Same in the app: offer screen, catalog multi-select + « Mettre en promo » sheet (2026-12-23; also app Livraison redesign done)
- [x] Shop page in the app like the owner's template (cover, logo + tick, real chips, « Canaux », Suivre/Écrire, tabs); seller app « Réseaux sociaux » (9e36da5; web build checked with a simulated seller, 14/14; not yet on a phone)
- [ ] Audit: customer site, customer app, seller site, seller app; every flow (browse, cart, checkout, order, tracking, returns; seller onboarding, products, offers, orders, delivery, payouts); bugs first
  - done: customer site signed out, phone width, 70 pages (promotions page sideways scroll fixed, 630fc9a, live)
  - done: admin at phone width, 30 addresses (« atlas admin » icon, lists as cards; f0b2549, 36ce3a5; seller 64904d2c live)
  - done: 19 admin actions at phone width on staging, all pass; shop page sections wrap (needs seller deploy)
  - shop 403 on sw.js: only headless browsers (Cloudflare), 200 for an iPhone; not a bug
  - done: end-to-end journey (deployed-journey.mjs) up to date, 28/28 on staging; checkout kept the wrong commune after an error (aea8112, live)
  - done: shop messages « À répondre » (c5db1c2), checked on staging and the app's web build; live 2026-12-24 (API 83ddb94e, seller 78862c83)
  - done (2026-12-24): app keyboard room on every screen (components/keyboard-room.tsx), order link in messages, calendars and day grids (day-field.tsx; seller center days-select.tsx), app pages Promotions / Mettre en avant / Abonnement et factures; live 2026-12-24
  - done (2026-12-24): free shipping « bureau gratuit, domicile = différence », by wilaya or commune (migration 000129, sellers.free_shipping_covers, wayFeeMinor); checked on staging with an order; live 2026-12-24
  - done (2026-12-24), NOT on main: the site in the app's look (app-theme.css, home rows, « + », tabs) and cart ticks (`later` / `only`); pushed to cloudflare-migration only, waits for the owner's yes (main deploys the shop). Daily cart reminder (outbox-dispatcher, 7 days at most) waits for the API deploy; ship both together
  - done: office refused when free shipping covers it but the office price is empty (Atlas Import,
    Mostaganem): fixed in resolveSellerStopDesk + test; live 2026-12-24
  - done (app): « + » and « Ajouter au panier » open the cart popup; order bar always shown in the cart
  - left: account, favourites, returns, app, seller pages on phones; one order page crash right after a restart, not reproduced
- [ ] Mockups: delivery setup redesign + the audit's top fixes; wait for the owner's yes
- [ ] Build what is approved, phase by phase; end-to-end runs on staging (synthetic data)

## Speed (owner, 2026-12-23): N+1, indexes, cache, lazy images, optimistic UI

Evidence (pg_stat_statements, read-only): communes reloaded 10 221× (15.7 M rows, FOR SHARE);
category list with counts ~139 000 calls; shop rates 5 039 calls (6.9 M rows); sellers FOR UPDATE
waits 491 ms mean (130 calls). Live: /api/v1/delivery/coverage 5.8–6.5 s > site 5 s timeout, so
atlasdz.shop/delivery-destinations answers 503 (commune pickers say « indisponible »).

- [x] P1 N+1 coverage: ~59 queries → 9 for 10 shops, geography read 11× → 1× (tests: count fixed,
      same answer as checkout). Needs API deploy (owner's yes)
- [x] P2 (e7831bd): searched/sorted columns already indexed; tiny tables scanned on purpose. Real
      cost was SQL shape: delivering-shops EXISTS under OR (162 ms) → IN (21 ms). No migration needed
- [x] P3 (ae76151): category menu kept 60 s in the API. Media cached 1 year, destinations 1 h on
      the site; courier fee settings left live (1 row, staff expect instant effect)
- [x] P4 (6525311): site + Seller Center images say lazy/eager (guard test). App: seller catalog
      and flash lists render all at once → FlatList is a layout change, propose first
- [x] P5 optimistic UI. Site (1a7b304, 23/23 local checks with a slow/refusing relay): follow,
      chats ×3, add to cart « Ajouté ✓ », cart quantity/remove, mark all read. App (next commit,
      tsc/lint/tests only, no simulator: needs a real customer session): follow, chats ×3, signed-in
      cart, stock alert. Not done: wishlists (rare), Seller Center
- [x] Found while testing: reviews' report menu inside a <p> broke hydration on store/product
      pages with reviews (739c754)
- [x] Fennou loader in the middle of the screen, site + Seller Center + app (1ef887a)
- [ ] Investigate: sellers FOR UPDATE 491 ms mean waits (max 6.3 s)
      Deploy (owner's yes): API carries P1 + P2 + P3 and fixes the live commune pickers; the seller
      worker (P4) can wait for the next seller deploy.

## Import requests: questionnaire + follow-up (owner, 2026-12-23)

Owner: "better solution to attract people and keep them, like a questionnaire". Owner said ok to
plan B (my pick) in two deliveries; mockup canvas MyLWzqzJw6Xp7tYZ67z2hH approved (« oui »).

- [x] L1 site (6fe7f7d, 8fdf879) and app (2026-12-23: 5 questions, search card, « Importation »
      category and home section). Sent without an account (guest session, as a checkout), then invited
      to finish it with the request's mobile. A new account on ANOTHER phone does not find the request:
      no SMS check exists, so a typed mobile proves nothing
- [ ] L2 (API table + migration, Seller Center, site, app): photos (≤3, as team tickets), offer
      (price, delivery, deposit, delay, valid until), accept/refuse, « Mes demandes », a notification
      per step, « Refaire une demande »; deposit paid offline, marked received by the shop

## Promotions everywhere (approved 2026-12-23, canvas AUSBq5b2AN5nG175oMzi8v)

Rules approved: min 5 % cut; struck price = old price if the shop raised it in the last 30 days;
home carousel 5 places max, 3 paid max, 1 kept for Atlas; « Sponsorisé » on paid ones.

- [x] 1 Shop site: /promotions page, phone buy bar saving, added panel saving, shop's other promos, cart/checkout savings + free-shipping bar (98afb32)
- [x] 2 Seller « Mettre en promo » + 5 %/30-day rules (a26c631). Needs: migration 000127 on prod, then API + seller deploy (owner yes)
- [~] 3 Home carousel. App done (owner, 2026-12-23: « the top should be accepted by admin, they need
  to pay for it »): top = paid « Accueil » ads only (existing HOME place, team accepts each, 3 max),
  then « Promos du moment ». Left: shop banners with their own text, ordering, the same on the site
- [ ] 4 App: same screens
      Paused: staging seed for the order product picker needs a photo per product (mobile files uncommitted).

## Current work — 2026-12-22

Vercel hosts atlasdz.shop, vendeur.atlasdz.shop and api.atlasdz.shop. Cloudflare Free
DNS only. Mobile URLs pushed in 1937506, installed APK still uses Vercel URLs.
Performance changes 36e6c65 and 6e553e7 deployed. Homepage public listing cache,
shared categories, empty ad slots, no product-card prefetch, media proxy exclusions,
three-minute seller refresh, five-minute warm-instance reminder scans. Verified shop
checkout without submission, product photos, category, seller login page and API
health. No plan changes. Check monthly usage separately.

Hosted schema through 119. Demo recorded in 152f0bf. Import flow tested locally
through delivery and cancellation. Uncommitted preorder UI and collection fixes
still need release. Seller manual orders and edits before dispatch, corrections
afterward still pending. Physical iPhone build needs signing.

Private evidence/scripts: `/private/tmp/atlas-improvement/`; local fixture metadata
`import-flow-local.json`, synthetic sessions `import-flow-sessions.json` (never print tokens).
Disposable DB `atlas_improve_1797857941476`; API 3004 (import shop maison-plus), websites
3001/3002, app preview 8082. Original API 3003 / Expo 8081 untouched.

### Seller workflow polish (2026-12-03)

- Continued offers, orders/detail and notifications. Order action panel and deadline-priority inbox retained; added priority regression coverage. Offers put secondary tools behind a disclosure, reject invalid bulk restock values and preserve centimes in percentage changes; stock steppers have 44px targets and safe bounds.
- Notifications have all/unread/read page-scoped filters, preserved older-page filtering, compact counters and accurate historical-event copy. No unsupported email-delivery claim.
- Checks: 52 Seller unit tests, lint and production build passed. Read-only synthetic browser checks covered mobile offers/order detail, notification read/unread filters and desktop order action panel. No order/stock/read-state submissions or deployment. Preview: `/private/tmp/atlas-seller-workflows/order-desktop.png`.

On "continue": do the first unchecked non-owner step, tick it, commit, push.
**[owner]** items wait for the owner: never fake them.

## Security check (owner, 2026-12-20): full, website + API + app

Rules: active attacks only on local staging/tests; test copy read-only probe (real orders).

- [x] S1 Scans: gitleaks clean (1 test-password false positive ignored); audits: dev tools only (eslint/expo cli); Supabase: no public data access, 20 trigger fns without search_path (not definer, low)
- [x] S2 Sweep test added (131 id routes × 41 victim ids, role escalation on all seller/admin routes): 0 leaks. Found: public sponsored click + vitals have no rate limit; auth limiter is in-memory (weak on Vercel, ok on VPS; DB lockout 5/15 min holds)
- [x] S3 App: clean (Keystore/Keychain token, no cleartext, guarded screens, no secrets)
- [x] S4 Probe on test copy 23/23
- [x] S5 Fixed: caps on public click + vitals (0c8af1d, API deployed)
- [x] S6 Report docs/implementation/SECURITY-REVIEW.md

## Market push (owner, 2026-12-20)

- [x] Smaller app: test APK ARM only (101 → 52 MB); Play bundle sends ~34 MB to an arm64 phone (estimate)
- [x] Delivery history by account OR phone, warning from 2 failures/90 d, free « Client à risque » refusal, COD blocked from 3 (319afa2, migration 000110 on test copy, API + Seller Center deployed)
- [x] Bulk import (Seller Center › Produits › Importer un fichier): CSV template, per-line errors, 1 photo per product, send all; max 100 lines; not checked in a browser yet

## Marketing (owner, 2026-12-20)

Choices: Umami on own server (cookieless). Owner decision 2026-12-20 (risk accepted): Meta +
TikTok on for everyone, no banner (off only in Compte › Confidentialité); « Bons plans » on by
default (000111, off in Compte); cart reminders on; WhatsApp stays opt-in (Meta rules).

- [x] M1 Deals list (6b9c108, migration 000109 on test copy; API + Seller Center deployed)
- [x] M2+M3 Site: consent banner + Meta/TikTok pixels, Umami (d4961d4); env META_PIXEL_ID, TIKTOK_PIXEL_ID, UMAMI_SCRIPT_URL, UMAMI_WEBSITE_ID
- [x] M4 Shop links open the app (Android filters in app.config.ts, +native-intent); site serves assetlinks/AASA from ANDROID_CERT_SHA256 / APPLE_APP_ID; banner from PLAY_STORE_URL / APP_STORE_ID; iOS links need APPLE_LINKS=1 + paid account
- [ ] App: Meta/TikTok SDKs need Meta App ID / TikTok app id (native); app statistics not sent yet
- [ ] [owner] Pixel IDs, Umami server, Apple/Google accounts; app rebuild after M2–M4

## Engagement features (owner: "do all", 2026-12-18)

Defaults while the owner has not chosen: chat open before an order (product/shop page); cart
reminders by push + e-mail (no WhatsApp template yet); shop coupons also in fixed DZD. Items
2, 3, 4, 13 of the owner's list of 14 were not given. Windows PC: Node 24 portable in
%LOCALAPPDATA%\node-v24.24.0-win-x64; Docker blocked (WSL2 kernel missing) → integration in CI.

- [x] F1 Commune on the account: picked anywhere → saved (000095), new browser/app restores it
- [x] F5 Shop ratings after a delivered order; score on shop + product pages
- [x] F6 Chat with a shop before ordering (product/shop page), same inbox as order messages
- [x] F7 Several wishlists on the account (device favorites move in on sign-in)
- [x] F8 Share a wishlist by a private link
- [x] F9 Follow shops: button, follower count, « Boutiques suivies » with new products and promotions (no phone push yet)
- [x] F10 Coupons: fixed DZD amounts besides percent (codes only; automatic stays %)
- [x] F11 Flash sales: « Vente flash » label + countdown, home row and page (promotion in stock ending within 48 h; `?flash=true`)
- [x] F12 Cart reminders (push + e-mail, once per cart, opt-out) (migration 000101; dispatcher `cartReminders`, every minute and in the Vercel tick)
- [x] F14 Low-stock alert to shops (threshold); check back-in-stock alerts are sent (migration 000102; threshold 5 by default, 0 = never, on Seller Center › Offres › Stock faible; back-in-stock e-mails confirmed: sent when an offer goes live or is updated, not when a cancelled order puts stock back)
- [x] Extras (owner, 2026-12-18): app checkout e-mail optional; guest accounts finished from their own device, e-mail and/or mobile sign-in (000103); back-in-stock push and followed-shop « Nouveauté » push, once a day per shop (000104)
- [x] [owner] Deploy test copy (all migrations to 000109 applied 2026-12-20): migrations 000095–000108 (owner password in ~/atlas-vercel), then API, then Seller Center; shop already auto-deployed; then EAS app build

## Shipping + customer redesign (owner, 2026-12-12)

Decisions in memory: shipping-choices, order-client-confirmation. Canvas approved: claude.ai/artifact/NDfjGJBBAqaw2ay9QXtjkH ("use it").

- [x] Phones + phone-friendly forms (fc661a5, Supabase 000088)
- [x] S1 Free shipping « dès X DA » (Supabase 000089)
- [x] S2 Courier chosen by the shop at acceptance + default (Supabase 000090)
- [x] R1 Header (navy 2 rows, category search, account/orders, sell link via SELLER_CENTER_ORIGIN)
- [x] R2 Home: 4 rayon tiles (real photos), rows in white cards, « Nouveautés » (no fake best sellers), COD banner
- [x] R3 Product page: gallery · details (brand, shop, about, specs table) · sticky buy box; reviews + Q&A side by side
- [x] R4 Search: filter sidebar (categories, in stock, price ranges, commune), sort applies at once, chips, 5 per row; phone: products first
- [x] R5 Cart: white cards on grey, amber order button, per-shop free-shipping progress (saved-for-later needs a backend: not built)
- [x] R6 Shop page: meta under name, in-shop rayon chips, search in shop, 5 per row, about
- [x] R7 Account tiles (8, real pages; no Addresses page yet) + footer (back to top, 4 columns)
- [x] R8 Phone product: title, photos, buy box, details; sticky price + « Ajouter au panier » bar

## Done

- [x] Couriers: Yalidine/EcoTrack parcels, status sync, stop desk (000050–53)
- [x] Order confirmation: signed link (000054), WhatsApp click-to-chat
- [x] Android: build config, Play listing, data safety, graphics (docs/store)
- [x] Proposal photos: 1–2 required before approval, under 2 MP (000055)
- [x] iPhone: iPhone only, encryption flag, `testflight` profile, App Store listing
- [x] Link previews and share bar (product, store, app)
- [x] Verified seller badge: RC + NIF check (000056)
- [x] Push notifications: tokens per sign-in (000057), new order → sellers, status → buyer
- [x] Staff levels: administrator (CLI) + invited staff, approvals only (000058)
- [x] One account, every space: choose admin/shop at sign-in, switch; shop = customer

## Admin (owner: these three, each deployed to the test copy)

- [x] A1 Orders desk: all orders, search (ref, phone, email), filters, order detail
- [x] A2 To-do dashboard: queues with links, menu counts, 7/30-day trends
- [x] A3 Seller performance: acceptance, time to accept, cancellations, failures, rating; flags

## Admin redesign (approved canvas 6kRUHbScWkMfFj1qHYLHiv) + courier prices

- [x] R1 Shell: grouped full-height menu, light top bar with breadcrumb (staff)
- [x] R2 Dashboard: to-do, trends, 8 figures; categories → /admin/categories
- [x] R3 Lists: sellers (search, filters, pages, performance), staff, customers, questions, reports
- [x] R4 Queues: seller requests two-column; offers/products tables; support (no seller tab for staff)
- [x] R5 Audit log readable, grouped by day
- [x] S1 Seller imports courier prices (Yalidine per commune, EcoTrack per wilaya): preview, apply, unserved communes off
- [x] Deploy test copy (authorized): f708366, Supabase 000059

## Pilot (owner: test orders with friends on the test copy)

- [x] P1 Pilot checkout mode: real accounts, test orders only; banner; 24 h expiry
- [x] P2 Deployed with ATLAS_PILOT_CHECKOUT=true (API + shop), 7aca3cc
- [ ] **[owner]** P3 A test shop with approved products, offers and delivery prices

## Shop checkout + seller pages (approved canvas A1g2GQbpfaTNDd4M1LYtke, 2026-12-02)

- [x] C1 Panel after "Ajouter au panier": item, qty, total with commune delivery, Commander
- [x] C2 One-page checkout: commune preselected, home/desk, name + phone, total + button visible
- [x] C3 Guest e-mail optional (order followed by private link)
- [x] S1 Offers: inline price/stock, multi-select actions, filters, phone cards
- [x] S2 Products: cards with status + next action; 5-step guided form with preview
- [x] A1 Automatic approval of offers + products: admin switch for all vendors or per vendor (000060)
- [x] S3 Delivery: phone-friendly (Q2, 2026-12-10)

## Revenue (approved canvas EDjqPJg5qiN7FN6SWesqmN, 2026-12-03)

Cash on delivery: sellers collect; Atlas DZ bills them monthly (CCP/BaridiMob/transfer),
staff record payment; unpaid after grace days -> offers paused (billing_paused, like holiday).
Commission 0 % at launch (owner), editable for all / category / seller.

- [x] R1 Migration 000061 (billing schema) + API: seller billing, promotions, admin billing
- [x] R2 Seller Center: Abonnement et factures, Mettre en avant, Free-plan offer limit
- [x] R3 Admin: Revenus page (statements, mark paid, requests, prices), vendor plan/commission
- [x] R4 Shop: sponsored products (search/category/home, labeled), featured shops, Pro badge
- [x] R5 Tick: close months, end promotions, pause/unpause; tests; deploy test copy (000061, 6b6b961)
- [x] R6 Featured shops first on the home page with photos (hidden without stock); Admin
      Revenus: promotion tabs, vendor links, stop early (days run billed), statement filters,
      search and CSV (canvas 3aACCQeZwK9xED3GoxDK39)
- [x] Follow-up: closed months remembered (000064) + in-memory skip (Q4, 2026-12-10)
- [ ] **[owner]** Payment details (CCP, RIP) and prices in Admin > Revenus; company RC/NIF before billing

## Advertising (approved canvas YEVnbbDVTb8z5Pbt2DvmNk, 2026-12-03)

Owner chose all of 1-8; sold-out promotions pause their days. Prices stay owner-set ([prix]).

- [x] A1 Auto-start (Admin switch), start date, renew/auto-renew, packs; sold-out pause;
      orders/sales per promotion (click then order within 7 days); seller messages
      (migration 000063; also fixed: month statements never written, no plan fee before 000063)
- [x] A2 New places: product page "Produits similaires", cart "Vous aimerez aussi", weekly
      category banner (staff-approved); per-place capacity and real remaining slots
- [x] A3 Prepaid ad credit: top-up declared by seller, confirmed by staff; spent first
- [x] A4 Pro: free promotion days per month, shop banner, results export
      (A2-A4 begun by Codex, finished by Claude; migrations 000064-000066; browser ads-places
      4/4, promote 4/4, admin-revenue 7/7, sponsored 6/6)

## Revenue management (approved canvas N4YeoSeMT77SwJbGX7eade, 2026-12-04)

- [x] M1 Bill emails (ready, reminder 3 days before, overdue on pause, paid) + Seller Center
      banner; ad credit adjustments with reason, history, CSV, total held (000067)
- [x] M2 Revenus > Rapports (monthly chart by source, places fill/results, top advertisers, CSV)
      and Places (editable limits, 6-week banner calendar) (000068)

### Seller/Admin page quality pass (2026-12-02)

- Updated page layouts for offers/editing, product submissions/moderation, orders/details, coupons, team, questions, reviews, support, notifications and account settings; Admin categories/staff/questions/reviews use real summary totals.
- Shared form, table, timeline, panel, empty and access-denied states polished across the workspace. Product status/search and offer category filters work.
- Browser: 14 Seller and 15 Admin route checks at 1440px; 9 Seller and 7 Admin phone checks at 390px, no viewport overflow. Local staff fixture lacks some administrator-only permissions; those content states remain unverified.
- Lint/typecheck, 42 unit tests and production build passed. Deployed Seller/Admin production `dpl_3HEoderqry7gKV1vo5hAFrPfVui4` (READY). Existing Customer Web checkout changes belong to another task and were preserved.

- [x] Before App Review: report a review/question, block a user (guideline 1.2) — built (report on product, « Bloqués » screen)
- [x] **[owner]** Expo account (test APK, TestFlight, push projectId) — nams-dza, Firebase key in EAS
- [ ] **[owner]** Apple Developer Program + App Store Connect API key
- [ ] **[owner]** Play Console account; .dz domain + server in Algeria
- [ ] **[owner]** Courier account (real keys; EcoTrack stop desk); SMS/WhatsApp provider

## Notes

### Orders inbox and shop polish (2026-12-03, finished by Claude after Codex)

- Orders: replies awaiting the seller come first (by deadline); one next-step panel per order with
  section links; reject folded under the main action. Shop: categories folded into one menu
  (empty ones hidden); notification cards with date, short order number and actions.
- Badge text darkened globally (#8a4b00 / #146c2e) for 4.5:1 on pale fills.
- Checks: browser `tools/testing/browser/seller-inbox-delivery.mjs` 7/7 (inbox, order, delivery
  search/editor, bulk on then off; computer + phone, axe clean); shop category menu axe clean.
  Customer notifications page not browser-checked (needs a customer session).

### Seller product list (2026-12-03)

- Replaced cropped gallery cards with inventory rows (responsive phone cards): contained thumbnails, localized names, category/variant metadata, price ranges, declared stock and one main next action. Revision/photo tools remain under details.
- Corrected “on sale” classification: distinguishes pending/rejected/suspended offers and approved offers without stock. Added attention tab, category filtering, explicit search submit/reset, accent-insensitive title/category/ID search, result count, and filter preservation across status tabs.
- Data scope is explicitly latest 100 products/offers, matching existing APIs. No backend/migration change. Live page requires seller login; used normal synthetic local seller login for inspection.
- 50 Seller tests passed, including 4 new classification/aggregation/search tests; final lint and production build passed. Browser verified combined filters (3 T-shirts, price ranges/variant stock), desktop rows and 390px mobile reflow without horizontal overflow. Screenshots `/private/tmp/atlas-product-list/`. Not deployed; prior deployment unchanged.

### Deployment (2026-12-03)

- Published API `dpl_8gZVRHFsZWWcbCdPysE342eVaJ57` and Seller/Admin `dpl_DZfW72BCJNLiGYbcS1MaUZ9NAwy7`; both Vercel production deployments READY and canonical domains aliased.
- Applied only additive migration `000062` to the existing Supabase deployment database after checking all prior checksums. API live/readiness checks return 200 with PostgreSQL up; admin list/detail routes return 401 without authentication.
- Existing permissions, checkout settings and Customer Web deployment unchanged. Authenticated production moderation submissions/destructive operations not exercised.
- Seller health/login and delivery/product/moderation page responses passed smoke checks; protected pages contain their sign-in gate without server-error markers.

### Admin moderation inspection (2026-12-03)

- Added permission-protected admin submission detail endpoint/page, large photo gallery, bilingual descriptions, specs/variants, previous revision comparison and declared initial selling details. Approved/rejected records remain accessible; existing pending-only auto-approval queue unchanged.
- Staff history has status filtering and 100-item pagination (pending oldest first). Queue links to inspection before decisions; one explicit decision panel requires confirmation and a refusal reason, retaining concurrency/authorization checks. Decision success returns to the retained record.
- Follow-up links reach existing seller/product/offer management tools; permissions unchanged. Automatic-approval settings collapsed. Mobile seller queue bounded and selection anchors the file.
- Visual evidence: `/private/tmp/atlas-moderation-audit/` (pending desktop/mobile, approved desktop/Arabic mobile, queue, seller queue, offer empty state). 390px French/Arabic preview has no horizontal overflow. Normal admin login restored by rebuilding/restarting stale local API (session `23277`), not changing grants.
- Checks: 46 Seller tests, 7 focused API HTTP tests (approved record, denied roles, missing IDs, invalid filters/pages), 20 catalogue integrations plus focused status-filter test passed; lint/typechecks and final Seller production build passed. Deploy API + Seller together; production unchanged. No moderation decisions submitted in browser; browser submission test requires explicit approval because it changes state. Administrator-only destructive tools and populated offer queue remain visually unverified.

### Delivery controls (2026-12-03)

- Compact searchable commune selection with a shared bulk activation/deactivation form; only the requested individual editor mounts. Mobile rows use two columns and coverage counters stay compact.
- Explicit confirmation, valid fee/collector, optimistic versions and bounded requests retained. Partial failures identify unsaved communes. Defaults remain disabled; inheritance copy corrected in French, Arabic and English.
- 46 Seller unit tests, typecheck and lint passed. Browser confirms local delivery settings are gated by checkout being disabled; new controls still need desktop/mobile interaction verification with that gate enabled. Production not changed.

### One-save product editor (2026-12-03)

- Product creation now includes price, stock and preparation time in one save; optional translations/specifications/variants stay collapsed, with photo dropzones and a live preview.
- Migration `000062` stores selling details with pending submissions. Product approval creates variant offers in the same transaction, respecting offer moderation, plan limits and permissions; retries do not duplicate offers.
- Verified a synthetic local zero-stock submission with its photo and 2,500 DA price retained. Local migration applied and test API restarted; production unchanged.
- Checks: 43 Seller unit tests, 98 API tests plus focused permission check, 20 catalogue integration tests, typechecks and production build passed. Deploy API + Seller together after migration `000062`; preserve unrelated billing/shop work.

- Couriers: docs/implementation/COURIERS.md; launch status: LAUNCH-READINESS.md.
- Test copy: shop auto-deploys; API + Seller Center (f708366) by hand; Supabase at 000059.
- `eas.json` preview/testflight builds point at the test copy.

## Delivery: customer chooses the courier (approved canvas MoS7GT6tssXtYbMmMePeVo, 2026-12-09)

Owner choices: Atlas DZ's own courier accounts; Yalidine + Guepex and Ecotrack couriers first;
Atlas DZ fee on top of courier prices; one courier choice per shop's parcel.

- [x] D1 Platform courier accounts (sealed keys), nightly sync of communes, offices, prices;
      fee settings; Admin › Livraison › Transporteurs + Grille des prix
- [x] D2 Shop pickup commune (Seller Center › Livraison; required for courier prices)
- [x] D3 Checkout: per-shop courier choice (home/office + office picker), price = courier
      price from pickup wilaya + Atlas fee; recorded on the order; product page price table
      (shop + app)
- [x] D4 (owner 2026-12-10: the SHOP collects COD) Parcels on the shop's own account: 000078
      twins of shop connections (same sealed key) read from the shop's pickup wilaya; checkout offers
      only the shop's couriers (+ Atlas DZ fee); Atlas accounts = reference grid; one-click parcel
      with the customer's choice; the Atlas DZ fee comes back on the shop's monthly bill (line).
- [ ] [owner] Shops connect their own Yalidine / EcoTrack accounts (Livraison); Atlas DZ
      accounts only for the reference price grid (optional)

## Shop profile changes (approved 2026-12-09)

Sellers change name, description FR/AR/EN and logo; customers see it only after staff approve
(old version stays meanwhile). Staff: « Profils à valider » under À valider, old vs new,
Approve or Refuse with a reason. Parked draft: scratchpad 000073_shop_profile_changes.sql and
profile-catalog.patch (shop page reads description_en).

- [x] P1 Migration 000073 + API (seller profile, pending logo, staff queue, approve/refuse)
- [x] P2 Seller Center « Ma boutique » + staff queue page; app logo copy says « en attente »

## Custom roles (approved 2026-12-09)

Atlas DZ team (administrator creates roles) and shops (owner creates roles for its team). Role =
features with « Voir » / « Modifier » switches grouped like the menu; administrator/owner role
is full and fixed; one role per member (dropdown on the team page); hidden menu items; API
refuses the rest.

- [x] R1 Migration 000074 (role label/seller, split codes: admin._.view, shop._, customer/billing/
      delivery.admin; system roles keep what they had); RolesService + /admin/roles, /seller/roles,
      /access; 73 routes moved to the split codes; tests roles.integration + live journey block
- [x] R2 Seller Center: /team/roles, /admin/roles (switch editor), role dropdown on /team and
      /admin/staff, menu filtered by /api/v1/access; browser test roles.mjs 6/6

## Notifications (approved 2026-12-10: bell panel + page, Seller Center)

- [x] API: `detail=1` order summary (items, amount, commune, first item), `unread=1`, `kind`
      filters, POST read-all; older clients unchanged
- [x] Seller Center: bell panel (latest 6, mark all; staff: what waits), page with day groups,
      kind chips, click opens order + marks read; browser test notifications.mjs 9/9
- [x] Customers (web + phone) and Atlas DZ team (approved 2026-12-10): shop header bell panel +
      page (photo, shop, amount, day groups, mark all); phone screen for customers and shops; team
      work feed GET /api/v1/admin/inbox (by role) in the bell and Admin › Notifications.
      Browser: customer-notifications.mjs 4/4, notifications.mjs 9/9, phone web build checked.

## Billing restructure (approved 2026-12-10)

Staff approve every Pro subscription and promotion (starts on approval). Bills count days used
(Pro: monthly price × days/days-in-month; promotions: days active), one line per item with dates.
Per shop (admin): own price per place, discount %, allowed places, free days, credit.
Shop page: 1 Abonnement · 2 En cours ce mois · 3 Factures (lines). Admin vendor panel:
requests, shop rates table, offer days + credit.

- [x] B1 Migration 000075 (subscriptions, seller terms/place prices, statement lines) + API
- [x] B2 Seller Center › Abonnement et factures (3 blocks)
- [x] B3 Admin vendor panel « Abonnement et mise en avant »
- [x] B4 Tests (billing-days.integration, live journey), browser billing-days.mjs 6/6, deploy
      Renewals and planned packs also wait for staff. A partly run last day counts; billed days never
      exceed the promotion's days. Promotions approved before 000075 keep the old rule.

## Shipping, messages, WhatsApp (owner: "approve all recommended", 2026-12-10)

Simple steps everywhere (shop, customer, app): Nouvelle → Acceptée → Expédiée → Livrée, plus
« Problème » (refused, cancelled, failed). Existing statuses stay underneath (history kept);
one button per step for the shop; PREPARING folds into Acceptée, DELIVERY_REPORTED into Expédiée.
Messages: one conversation per order between customer and shop, in the customer's account
(web + app) and the Seller Center; staff see it on escalation. WhatsApp: automatic updates at
each step and on a shop reply (WhatsApp Cloud API templates, customer opt-in at checkout);
built in log-only mode until the owner adds the Meta business number and keys (no real sends
without them).

- [x] W1 Simple steps: contracts simpleOrderStep; step bar on shop/customer/app order pages and
      simple badges; « Expédier » from Acceptée (prepare+ship), tracking optional (order ref);
      browser simple-steps.mjs 4/4
- [x] W2 Order messages: the support thread per order becomes a conversation (000076: 1-char
      messages, read markers); /api/v1/messages inbox/send/read; shop may write first or reopen;
      web /messages + chat, Seller Center /messages (menu count) + order link, app Messages screens;
      browser order-messages.mjs 6/6
- [x] W3 WhatsApp (000077): consent (account web/app + checkout box, off by default), sender on
      the outbox (simple steps + shop messages, once per event), Meta Cloud API templates
      atlas_order_update / atlas_shop_message (fr, ar), log-only without keys or for test orders;
      Admin › WhatsApp log. Browser whatsapp.mjs 4/4.
- [ ] **[owner]** WhatsApp Business number + Meta app; approve the 2 templates; set
      WHATSAPP_ACCESS_TOKEN + WHATSAPP_PHONE_NUMBER_ID on the API (then messages are sent)
- [ ] W4 Customer replies by WhatsApp into the order thread (Meta webhook) — after the keys

## Categories bar and Seller Center top bar (approved 2026-12-10)

- [x] Shop: « Toutes les catégories » panel (icon, name, products) + popular chips with arrows;
      phone: icon button + chips, full-width panel. App: same (menu button opens a full-screen
      list, popular chips). Seller Center: bell + account menu (language, account, switch space,
      sign out); nothing wraps. Browser category-bar.mjs 4/4.

## Shop on phones works like an app (approved 2026-12-10)

- [x] Slim top bar (logo, bell, cart) + search + categories; bottom tabs Accueil, Catégories
      (/categories), Panier, Commandes, Compte (sheet: account, messages, notifications, favourites,
      help, commune, language). Computers unchanged. Browser shop-app-layout.mjs 2/2.

## Queue (owner, 2026-12-10)

- [x] Q1 Phone app new screens checked (web build, phone, fr + ar): mobile-new-screens.mjs 4/4;
      fixed the message list's role (axe)
- [x] Q2 Delivery pages on phones: stacked filters, compact commune rows (secondary button,
      no lone dash), wide day fields; delivery-phone.mjs 4/4
- [x] Q3 « À traiter » shows Pro and back-to-Free requests (type PLAN, admin.billing.view)
- [x] Q4 Closed months were already remembered (000064); the tick now also skips the claim
      check in memory until the month changes (re-checked hourly)
- [x] Q5 Mes produits: 24 cards at once + « Afficher plus » (HTML 627→259 KB, DOM 4912→1686,
      load on 3G 4.9→3.2 s, LCP ≈1.1 s like other pages); AutoApproveForm in its own module (−41 KB JS)

## Pre-orders with deposit and import list (owner, 2026-12-20; mockups approved)

Micro-importer profile removed (6640d16, migration 000113). Canvas FGyZbWrNWwg5LHECobsPVn.
Rules: deposit % required on pre-order offers, shop types the amount received to accept; client
may cancel until « Acheté »; stages TO_BUY → BOUGHT → ARRIVED, then the normal order flow.

- [x] PO1 DB + API: deposit %, accept with deposit, import stages, guards, client cancel, notices
- [x] PO2 Seller Center: offer deposit field, Précommandes page (À accepter / Liste / Arrivés)
- [x] PO3 Shop website: product page deposit, order timeline
- [x] PO4 App: order timeline and deposit
- [x] PO5 Deploy test copy

## Shop filters (owner, 2026-12-20; mockup approved: artifact 3YzmHCzZ8Vg4zYSMrQ19KL)

Filters: Marque (with counts), « Expédié en 3 jours max » (handling days only: no delivery
promise), Livraison gratuite (from the item's price), Retrait en point relais, En promotion,
Masquer les précommandes, Vendeur vérifié, 4 étoiles et plus. Active filters as chips +
« Tout effacer »; phone: « Filtres (n) » sheet with « Voir N produits ». Shop site and app.

- [x] F1 API: ListProductsInput brands/maxHandlingDays/freeShipping/stopDesk/promo/noPreorder/verified/minRating + brand counts
- [x] F2 Shop site: filters column, chips, phone sheet
- [x] F3 App: filter sheet
- [x] F4 Checks, deploy test copy, iPhone + APK

## Import build (owner, 2026-12-21, mockup 5ufjUvzcQi1fj1qtYNZc22 approved)

Decisions: import requests go to the owner's own shop (API env ATLAS_IMPORT_SHOP, test copy = slug `test`); up to 3 packs per offer, unit sale optional.

- [x] P1 Filter « ✈️ Import sur commande » (API importOnly, web chips + home chip, app chips)
- [x] P2 « Demander une importation » form (web + app) → shop chat with ATLAS_IMPORT_SHOP (text: link, description, qty, budget; no photo). Shipped baa8f75, API env set + deployed
- [x] P3 Packs shipped in c620cf8 (sizes 2–999, pack-only offers priced by their packs)
- [x] P4 deployed with c620cf8; Android APK installed; iPhone still needs Apple signing
- [x] Pre-order payment: deposit shown in cart/checkout (site + app); seller views, slips and
      courier COD amount collect only the balance after the recorded deposit

## Shop-made and edited orders (owner, 2026-12-22, canvas WtQkxBs8XARXud9ALwRAL2 approved)

Decisions: no commission on shop-made orders; edits notify the client (no client approval);
products/prices/discount editable until shipped, after that only address/phone/notes.

- [x] O1 Migration 000120: seller_orders.source/revision/delivery_contact, seller_order_revisions
      history, trigger allows a same-status edit with revision+1 before SHIPPED
- [x] O2 API: POST seller/orders (manual, guest client, ACCEPTED, stock reserved), PUT
      seller/orders/:id/edit (lines, prices, packs, discount, fee, contact, reason; stock delta),
      client notification, billing skips source<>'ONLINE'; integration tests
- [~] O3 Seller Center (built, not yet seen in a browser): « Nouvelle commande » + « Modifier » pages, history
- [x] O4a App: client order shows « Modifiée » + before/after, cancel until shipped
- [x] O4b App: seller new/edit screens (artboards AppNew/AppEdit); not yet seen on a device
- [x] O5 Web client notice; 000122 applied (ledger 122, orders 23/offers 52 kept); API + shop deployed
- [x] O6 Android APK built locally 2026-12-23 (live URLs, ARM, 52 MB): ~/Desktop/atlas-dz-live.apk; EAS cloud build not used
- [x] Store header with socials (mockup QYEpA5EKA5b5BuHSmGPcxy approved): migration 000121, Seller Center « Réseaux sociaux », web shop header (app shop screen not done)
- [x] Commune asked at first visit restored (web + app; c620cf8 had removed it) — 393da40

- [x] Shops more visible (7e8feb4, approved): card shop chip, product-page shop card, app welcome account card. NOT deployed: Vercel team blocked 2026-12-22 (Hobby Active CPU 5.37 h / 4 h; all sites 402) — owner to decide Pro or wait.

## Shop ↔ Atlas team channel (owner, 2026-12-22, approved: tickets + chat, 6 topics, badge + email)

Topics: ACCOUNT, PRODUCTS, ORDERS, PAYMENTS, PROBLEM, OTHER. Status OPEN (waits for team) /
ANSWERED (waits for shop) / CLOSED. Staff may start a ticket to a shop. Optional photo (/media/).
Shop: support.manage seller_user; staff: support.escalations. Template: shop-chat.ts + 000097.

- [x] T1 Migration 000123 sellers.team_tickets + team_ticket_messages; contracts
- [x] T2 API controller (shop + staff), staff inbox type SHOP_TICKET, email to shop on team reply
- [x] T3 Seller Center: « Aide Atlas » (list, new, chat, badge) + admin « Boutiques » tab, « Écrire à une boutique »
- [x] T4 App shop mode screens (not seen on a device)
- [~] T5 API integration 58/58, verify OK; 000123 NOT applied live; release blocked by Vercel

## Cloudflare migration (owner brief 2026-12-22): branch cloudflare-migration only; ask before spend/deploy/DNS. Phase 1 audit first, then wait.

## Retours + Bilan vendeur (owner, 2026-12-24)

- [x] R « Retours »: live 2026-12-24 (000131, API afcf2d86, seller d14c6935, app installed)
- [x] B « Bilan »: live 2026-12-24 (000132, API b99b3170, seller 57c33e17, app installed)
- [x] A Late orders: live 2026-12-24; reminders only 9–21 h and late returns run in production (420c363, vercel.ts tick)
- [~] M E-mails: production sent NONE before 2026-12-24 17:12 UTC (SMTP_URL never reached the API). Now live (API 8c92ee2b, 5e9cf72): SMTP_URL Worker secret, MAIL_SCOPE=account in api.jsonc = only address confirmation and forgotten password, with the Atlas DZ look. Owner's decision 2026-12-24: only these 2 e-mails (« just 2 »), MAIL_SCOPE stays account; sellers without the app get no order e-mail. Left: owner verifies atlasdz.shop on resend.com/domains (falls back to Cloudflare until then); first e-mails land in Hotmail spam
