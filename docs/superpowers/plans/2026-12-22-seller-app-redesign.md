# Seller space redesign (mobile app) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give all 35 seller-mode screens of the Expo app the owner-approved modern look without changing what they do.

**Architecture:** Restyle and extend the shared blocks in `mobile/src/components/ui.tsx` (every screen improves at once), add pure helpers for the Compte hub in `mobile/src/lib/seller-hub.ts` (tested), then rework each screen group to use the new blocks.

**Tech Stack:** Expo SDK 58, React Native, expo-router, Ionicons; tests `node --import tsx --test "src/**/*.test.ts"`.

**Spec:** `docs/superpowers/specs/2026-12-22-seller-app-redesign-design.md` · Canvas https://claude.ai/artifact/53Xts1X4XTQ8hoSquotf5F

## Global Constraints

- Colors only from `mobile/src/lib/theme.ts` (navy `#0e1730`, navySub `#1b2a52`, amber `#ffb020`, primary `#2957f5`, line `#e3e7ef`, border `#8792a6`, page `#eef1f6`).
- Card radius 14, control radius 12; buttons 50 px high; touch targets ≥ 44 px.
- No API, data, rule or permission change. Every action reachable today stays reachable.
- No invented numbers or badges; counters only from data already loaded.
- Legal info not asked: hide the legal row/tile and any legal next step while the switch is off.
- Copy in FR/AR/EN, RTL-safe (use existing `start`/`end` styles, no left/right).
- Checks after each task: `cd mobile && npx tsc --noEmit && npx eslint <changed files> && npm test` (91+ pass), then `./node_modules/.bin/prettier --write` from the repo root on changed files.
- Commit per task on branch `cloudflare-migration`; no push or deploy without the owner.

## Review Focus

- Arabic (RTL): headers, tiles and save bar mirror correctly; arrows point the right way.
- Team member (role STAFF): hub hides owner-only tiles (Présentation, Logo, Codes promo, Équipe), as today.
- Shop not APPROVED: « Vendre plus » hidden, « Voir ma boutique » hidden, next step shown.
- Long shop names / long Arabic labels wrap without overflowing tiles (no fixed heights on text).
- Small phones (iPhone SE width 320): 2-column tile grid still fits; save bar does not hide the last field (screen bottom padding ≥ save bar height).

---

### Task 1: Shared blocks

**Files:**

- Modify: `mobile/src/components/ui.tsx`

**Interfaces:**

- Produces (exported from `@/components/ui`):
  - `Button` gains `variant?: 'primary' | 'secondary' | 'danger' | 'strong'` (`strong` = amber `#ffb020` on `#101522`); height 50, radius 12.
  - `Card` radius 14, 1 px `colors.line` border, padding 16, gap 12.
  - `Badge` → pill (radius 999, 12 px bold); keeps its `tone` prop.
  - `Notice` gains a leading Ionicon per tone; radius 14.
  - `Empty({ icon?, title, text?, action?: { label: string; onPress: () => void } })` — keeps current callers working (title/text props unchanged).
  - New `ScreenHeader({ title: string; subtitle?: string })` — navy block, 24 px/800 title, subtitle `#c9d3ee`.
  - New `Section({ title: string; children })` — 13 px/700 muted heading above its children.
  - New `SaveBar({ children })` — fixed white bar at the bottom with top border; `Screen` gains `footer?: ReactNode` rendered outside the ScrollView and adds bottom padding equal to the bar.
  - New `Tile({ icon, label, todo?: string; badge?: number; onPress })` and `TileGrid({ children })` (2 columns, gap 10).
  - `Screen` background `colors.page`.

- [ ] Step 1: Implement the changes above; existing call sites must compile unchanged.
- [ ] Step 2: Run checks (Global Constraints). Expected: tsc 0 errors, eslint clean, all tests pass.
- [ ] Step 3: Commit `App: modern shared blocks (ScreenHeader, Section, SaveBar, Tile, strong button)`.

### Task 2: Compte hub logic (tested)

**Files:**

- Create: `mobile/src/lib/seller-hub.ts`
- Test: `mobile/src/lib/seller-hub.test.ts`

**Interfaces:**

- Consumes: onboarding steps `{ key: string; done: boolean }[]` from `/api/v1/seller/onboarding` (keys seen live: PROFILE, PHONE, APPROVED, DELIVERY, PRODUCTS, DETAILS, LEGAL when the switch is on).
- Produces:
  - `setupProgress(steps): { done: number; total: number }` — counts steps except `APPROVED` and `LEGAL`.
  - `nextStep(steps): 'PROFILE' | 'PHONE' | 'DELIVERY' | 'PRODUCTS' | 'DETAILS' | null` — first not-done in that order; never `LEGAL`.
  - `hubTiles(seller: { role: 'OWNER' | 'STAFF' | string; status: string }): HubTileKey[]` where `HubTileKey = 'profile' | 'logo' | 'phones' | 'delivery' | 'holiday' | 'coupons' | 'preorders' | 'promote' | 'team'`.

- [ ] Step 1: Write tests:
  - `setupProgress([{key:'PROFILE',done:false},{key:'PHONE',done:true},{key:'APPROVED',done:true},{key:'LEGAL',done:false}])` → `{done:1,total:2}`.
  - `nextStep` of the Dar Bazar live steps (PROFILE false, PHONE true, APPROVED true, DELIVERY true, PRODUCTS false, DETAILS false) → `'PROFILE'`; all done → `null`; only LEGAL missing → `null`.
  - `hubTiles({role:'STAFF',status:'APPROVED'})` excludes `profile`, `logo`, `coupons`, `team`; `hubTiles({role:'OWNER',status:'PENDING_REVIEW'})` excludes `coupons`, `promote`, `team`; owner approved includes all 9.
- [ ] Step 2: Run `npm test`; expected FAIL (module missing).
- [ ] Step 3: Implement.
- [ ] Step 4: Run `npm test`; expected PASS.
- [ ] Step 5: Commit `App: seller hub helpers (progress, next step, tiles)`.

### Task 3: Compte hub screen

**Files:**

- Modify: `mobile/src/app/(seller)/seller-account.tsx`
- Create: `mobile/src/components/shop-header.tsx`

**Interfaces:**

- Consumes: Task 1 blocks; Task 2 `setupProgress`, `nextStep`, `hubTiles`; `shareLink('/store/<slug>', locale)` from `@/lib/config`; React Native `Share.share`.
- Produces: `ShopHeader({ seller, steps, onNext })` — logo or initials (first letters of the 2 first words), name, status pill (APPROVED « Boutique en ligne », PENDING_REVIEW « En attente de validation », others from `t.seller[status]`); pending: progress bar + next-step text + amber « Compléter maintenant » (routes: PROFILE→`/seller/profile`, PHONE→`/seller/phones`, DELIVERY→`/seller/delivery`, PRODUCTS/DETAILS→`/seller/product/new`); approved: « Voir ma boutique » (web page as today) + « Partager le lien ».

- [ ] Step 1: Rewrite the screen as canvas rows 1: ShopHeader; Section « Ma boutique » TileGrid (Présentation, Logo → existing LogoCard moved to its own tile route or kept inline below grid, Téléphones et WhatsApp → `/seller/phones` which links to WhatsApp, Livraison et bureaux → `/seller/delivery` which links to offices, Congés → HolidayCard); « Vendre plus » (Codes promo, Précommandes, Mise en avant → web `/promote` on vendeur site as today if present else omit, Équipe); « Aide et messages » rows (Aide Atlas with unread badge, Messages clients, Notifications, Aide); « Réglages » rows (Langue opens Alert chooser like the customer screen, PushCard state, Appareils, Mot de passe); small sign-out button; small legal links row. No legal tile.
- [ ] Step 2: Add a link row from `/seller/phones` to `/seller/whatsapp` and from `/seller/delivery` to `/seller/offices` (one ListRow each) so nothing is lost.
- [ ] Step 3: Checks; then grep the old file's `router.push(` targets and confirm each is still reachable (list them in the commit message).
- [ ] Step 4: Commit `App: new seller Compte hub`.

### Task 4: Dashboard

**Files:** Modify `mobile/src/app/(seller)/dashboard.tsx`

- [ ] Step 1: Navy header with shop name + status pill; amber banner « À accepter maintenant » with the existing count (hidden at 0, show `t.seller.nothingToAccept` in a Card instead); Section « À faire » rows (prepare/ship, précommandes, messages clients, questions, avis) with counts from the data already loaded; « Stock faible » section; « Ce mois-ci » keeps SalesChart/figures and `t.seller.notProfit`. Suspended/holiday notices stay.
- [ ] Step 2: Checks. Step 3: Commit `App: seller dashboard redesign`.

### Task 5: Shop screens

**Files:** Modify `mobile/src/app/seller/{profile,phones,whatsapp,delivery,offices,coupons,team,reviews,preorders}.tsx`

- [ ] Step 1: Each screen: `ScreenHeader` (title + one-line purpose), fields grouped in `Section`+`Card`, forms move their save button into `Screen footer={<SaveBar>…</SaveBar>}` keeping SaveButton/useSaved behaviour; lists get `Empty` with an action; coupons: « + Nouveau code » button on top, one Card per code with status pill.
- [ ] Step 2: Hide `legal.tsx` entry points while the switch is off (screen file stays).
- [ ] Step 3: Checks. Step 4: Commit `App: seller shop screens redesign`.

### Task 6: Orders screens

**Files:** Modify `mobile/src/app/(seller)/seller-orders.tsx`, `mobile/src/app/seller/order/[id].tsx`, `seller/order/new.tsx`, `seller/order-edit/[id].tsx`

- [ ] Step 1: Orders tab: segmented filter on top, one Card per order (ref, client commune, amount, status pill, deadline). Order detail: header with ref + status; sections in this order: À faire (the one next action as `strong`/primary button), Articles, Client et livraison, Paiement, Messages/notes, Historique; secondary actions under a « Plus d'actions » section.
- [ ] Step 2: Checks. Step 3: Commit `App: seller orders screens redesign`.

### Task 7: Products screens

**Files:** Modify `mobile/src/app/(seller)/catalog.tsx`, `seller/product/new.tsx`, `seller/product/[id].tsx`, `seller/offer/[id].tsx`, `seller/quick.tsx`, `seller/questions.tsx`

- [ ] Step 1: Catalog tab: search on top, one row per product (photo, name, price range, stock pill, next action). Forms: ScreenHeader, Sections (Photos, Infos, Prix et stock, Variantes), SaveBar footer. Quick update: one Card per offer with steppers.
- [ ] Step 2: Checks. Step 3: Commit `App: seller products screens redesign`.

### Task 8: Help and shared screens

**Files:** Modify `mobile/src/app/seller/help/{index,new,[id]}.tsx`, `notifications.tsx`, `messages/{index,chat,[sellerOrderId]}.tsx`, `support/{index,new,[caseId]}.tsx`, `sessions.tsx`, `change-password.tsx`, `space.tsx`

- [ ] Step 1: Same patterns (ScreenHeader where the stack header has no title, Empty states with action, SaveBar on forms). Customer use of these screens must still look right.
- [ ] Step 2: Checks. Step 3: Commit `App: help and shared screens redesign`.

### Task 9: Seller Center approval message

**Files:** Modify `apps/seller-center/src/app/auth-actions.ts`, `apps/seller-center/src/components/auth-forms.tsx`, `apps/seller-center/src/lib/auth-copy.ts`

- [ ] Step 1: In the review action, map a `format` error to `'legal'` only when `sellerLegalRequired()`; otherwise to new `'profile'`. Copy for `'profile'`: FR « Boutique incomplète : la présentation doit faire au moins 40 caractères en français et en arabe. », AR « المتجر غير مكتمل: يجب أن يتضمن تقديم المتجر 40 حرفًا على الأقل بالفرنسية والعربية. », EN « Shop incomplete: the presentation needs at least 40 characters in French and Arabic. »
- [ ] Step 2: `npx -y pnpm@11.19.0 -C apps/seller-center lint && … typecheck && … test` (run from the scratchpad). Step 3: Commit `Seller Center: approval message names only what is missing`.

### Task 10: Device check

- [ ] Step 1: iPhone Release build with atlasdz.shop URLs (command in memory `cloudflare-hosting`), install on device C11776A0, launch.
- [ ] Step 2: Owner walks the 4 tabs + Compte tiles in FR and AR; fix what they report.
- [ ] Step 3: Update TASK_PROGRESS.md (one line) and ask the owner before pushing to main.
