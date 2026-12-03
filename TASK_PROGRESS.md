# Task progress — Algeria growth features

On "continue": do the first unchecked non-owner step, tick it, commit, push.
**[owner]** items wait for the owner: never fake them.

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
- [ ] S3 Delivery: phone-friendly; deploy test copy

## Revenue (approved canvas EDjqPJg5qiN7FN6SWesqmN, 2026-12-03)

Cash on delivery: sellers collect; Atlas DZ bills them monthly (CCP/BaridiMob/transfer),
staff record payment; unpaid after grace days -> offers paused (billing_paused, like holiday).
Commission 0 % at launch (owner), editable for all / category / seller.

- [x] R1 Migration 000061 (billing schema) + API: seller billing, promotions, admin billing
- [x] R2 Seller Center: Abonnement et factures, Mettre en avant, Free-plan offer limit
- [x] R3 Admin: Revenus page (statements, mark paid, requests, prices), vendor plan/commission
- [x] R4 Shop: sponsored products (search/category/home, labeled), featured shops, Pro badge
- [x] R5 Tick: close months, end promotions, pause/unpause; tests; deploy test copy (000061, 6b6b961)
- [ ] Follow-up: remember a closed month even when it had no statement (the tick re-checks it each minute)
- [ ] **[owner]** Payment details (CCP, RIP) and prices in Admin > Revenus; company RC/NIF before billing

### Seller/Admin page quality pass (2026-12-02)

- Updated page layouts for offers/editing, product submissions/moderation, orders/details, coupons, team, questions, reviews, support, notifications and account settings; Admin categories/staff/questions/reviews use real summary totals.
- Shared form, table, timeline, panel, empty and access-denied states polished across the workspace. Product status/search and offer category filters work.
- Browser: 14 Seller and 15 Admin route checks at 1440px; 9 Seller and 7 Admin phone checks at 390px, no viewport overflow. Local staff fixture lacks some administrator-only permissions; those content states remain unverified.
- Lint/typecheck, 42 unit tests and production build passed. Deployed Seller/Admin production `dpl_3HEoderqry7gKV1vo5hAFrPfVui4` (READY). Existing Customer Web checkout changes belong to another task and were preserved.

- [ ] Before App Review: report a review/question, block a user (guideline 1.2)
- [ ] **[owner]** Expo account (test APK, TestFlight, push projectId)
- [ ] **[owner]** Apple Developer Program + App Store Connect API key
- [ ] **[owner]** Play Console account; .dz domain + server in Algeria
- [ ] **[owner]** Courier account (real keys; EcoTrack stop desk); SMS/WhatsApp provider

## Notes

- Couriers: docs/implementation/COURIERS.md; launch status: LAUNCH-READINESS.md.
- Test copy: shop auto-deploys; API + Seller Center (f708366) by hand; Supabase at 000059.
- `eas.json` preview/testflight builds point at the test copy.
