# Seller Center and admin refresh — implementation plan

> For agentic workers: REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** give vendeur.atlasdz.shop and its admin area the app's look and the three approved screens.
**Architecture:** `app/refresh.css` imported last in `app/layout.tsx`; Shell markup gains the navy top bar; three pages get new markup from small pure helpers tested with node:test.
**Tech stack:** Next 16, React server components, plain CSS, node:test.
**Spec:** docs/superpowers/specs/2026-12-22-seller-admin-refresh-design.md

## Global constraints

- Colours: navy #0e1730, navy-sub #1b2a52, amber #ffb020, blue #2957f5 / #1e40c8, soft #eef2ff, line #e3e7ef, page #eef1f6, ink #171c24, muted #5b6779, warning #8a4b00 on #fff4e5, success #146c2e on #e6f4ea, danger #b42318 on #fdecec.
- No new API calls beyond those already in Shell, SellerDashboard, orders page, admin page (plus `listSellerApplications`, `listTeamTickets` already in lib).
- FR/AR/EN copy through `lang(locale, fr, ar, en)`; RTL safe (logical properties).
- Checks per task: `npx tsc --noEmit -p .`, `npx eslint src`, `node --test src/lib/*.test.ts` in apps/seller-center.

## Review focus

- RTL: sidebar and badges flip; no `left/right` in new CSS.
- Phone width: the existing MobileNav still works; the top bar wraps.
- A count that fails to load is hidden, not 0.
- Staff vs seller vs member with limited permissions: menus filtered as today.
- Pages not redesigned still look right under refresh.css.

### Task 1: Shell — top bar, sidebar, shared blocks

Files: create `src/app/refresh.css`; modify `src/app/layout.tsx` (import last), `src/components/shell.tsx` (top bar markup: wordmark, space label, staff pill, bell, account).

- [ ] Write refresh.css: `.workspace` page colour; `.topbar` navy full width; `.sidebar` white, nav items 44px with soft active pill; `.nav-count` blue badge (red for staff); `.panel`, `.button`, `.button.secondary`, chips restyled.
- [ ] Shell: move the wordmark into the top bar on desktop, add the red « Administration » pill for staff.
- [ ] Checks; commit « Seller Center refresh 1: app look for bar, menu and shared blocks ».

### Task 2: seller home

Files: create `src/lib/dashboard-todo.ts` + `src/lib/dashboard-todo.test.ts`; modify `src/components/seller-dashboard.tsx`.

- Interface: `todoTiles(input: { toAccept: number; toShip: number; unread: number | null; lowStock: { title: string; left: number }[] }): { key: 'accept'|'ship'|'messages'|'stock'; count: number; warn: boolean; detail?: string }[]` — messages omitted when `unread` is null; stock omitted when empty; stock warn true with detail = first item title.
- [ ] Test RED: counts mapped, null unread dropped, stock tile detail and warn; run → fails (module missing).
- [ ] Implement; run → passes.
- [ ] Markup: next-step card from onboarding (hidden when complete), tiles grid, « Dernières commandes » (5 latest, status pill), « Raccourcis » (nouvelle commande, livraison, codes promo, Aide Atlas).
- [ ] Checks; commit « Seller Center refresh 2: home like the app ».

### Task 3: orders list

Files: modify `src/lib/order-filter.ts` (+ its test), `src/app/orders/page.tsx`.

- Interface: `ORDER_TABS = ['all','accept','ship','shipped','closed']`; `accept` = AWAITING_SELLER, `ship` = ACCEPTED|PREPARING; old `?tab=todo` maps to `accept`.
- [ ] Test RED for the new tabs and the `todo` alias; implement; GREEN.
- [ ] Rows: pill per status, main action button label (Accepter / Préparer et expédier / Ouvrir le suivi).
- [ ] Checks; commit « Seller Center refresh 3: orders tabs and row actions ».

### Task 4: admin home

Files: create `src/lib/admin-home.ts` + test; modify `src/app/admin/page.tsx`.

- Interface: `waitingTiles(queues: Queues | null): { key: string; count: number; urgent: boolean; href: string }[]` — urgent for lateOrders, reports, escalations when > 0; empty array when queues null.
- [ ] Test RED; implement; GREEN.
- [ ] Markup: heading « Ce qui attend l'équipe », tiles, « Boutiques à approuver » (3 latest from listSellerApplications), « Messages » (3 latest OPEN team tickets, kind pill), existing activity block below.
- [ ] Checks; commit « Seller Center refresh 4: admin home ».

### Task 5: verify and release

- [ ] prettier, `pnpm verify`, gitleaks; final review of the branch.
- [ ] Ask the owner before pushing to main and deploying the seller worker.
