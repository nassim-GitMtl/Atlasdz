# Livraison simple Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The customer picks the shop's Yalidine office at checkout, the seller ships it in one tap,
and seller delivery settings get « Même prix partout », an Anderson preset and no manual offices.

**Architecture:** The chosen desk is stored in the existing JSON order snapshot
(`deliveryRate.desk`), so no migration is needed. The API reads the shop's desks with the shop's
own Yalidine account (the existing adapter, cached in memory), checks the customer's pick before
the quote transaction and hands the checked desk to the order repository. Parcel creation uses the
snapshot desk when the seller sends none.

**Tech Stack:** NestJS API, zod contracts (`packages/contracts`), order repository
(`packages/backend/commerce`), Next 16 (customer-web, seller-center), Expo (mobile).

**Spec:** docs/superpowers/specs/2026-12-22-simple-delivery-design.md

## Global Constraints

- Copy in FR, AR and EN. Desk name and address come only from the courier. No invented delays or guarantees.
- No new migration (ruling: the JSON snapshot holds the desk). Applied migrations are never edited.
- Courier credentials never leave the API. The public desk endpoint is `@Public()` and
  `@RateLimited('anonymous', 'delivery.shop_desks')`.
- Snapshot key order matters (quotes compare as JSON): `desk` goes last in `deliveryRate`,
  after `mode`.
- Only Yalidine lists desks (`CourierService.desks` throws `STOP_DESK_UNAVAILABLE` otherwise). For
  any other courier the customer keeps today's hint (`t.checkout.stopDeskHint`).
- Manual offices are hidden only. Tables, endpoints and stored rows are kept.
- Checks:
  - API: `pnpm -C apps/api build`, unit tests and integration tests (commands in the
    project memory);
  - mobile: `npx tsc --noEmit`, `npx eslint`, `npm test`;
  - Seller Center and customer-web: lint and typecheck;
  - before the hand-off: `pnpm verify`.

## Review Focus

1. Courier down or slow at checkout: the desk list returns `scope: 'NONE'` within 5 s, and checkout still works with the hint.
2. A desk id sent for a shop that is not in the cart, for a home-delivery order, or that the courier does not list: the quote is refused with `STOP_DESK_UNAVAILABLE`, never stored.
3. A cart with two shops, one with Yalidine and one without: only the Yalidine shop shows a list, and the other shop's parcel still quotes.
4. The desk was removed by Yalidine between ordering and shipping: « Expédier » fails with the desk error, and the existing seller desk picker stays usable.
5. « Même prix partout » on a shop that disabled some wilayas: those stay disabled.

---

### Task 1: Contracts

**Files:** Modify `packages/contracts/src/orders.ts`, `packages/contracts/src/delivery.ts`. Test:
`packages/contracts/test/simple-delivery.test.ts`.

**Interfaces — Produces:**

- `DeskSchema = {id: /^[0-9A-Za-z_-]{1,40}$/, name 1–120, address ≤300 | null, communeName 1–120}` (strict).
- `DeskChoiceSchema = {sellerId: Uuid, deskId}` (strict).
- `CreateCheckoutQuoteInputSchema.deskChoices?: DeskChoice[]` (max 20).
- `SellerOrderSnapshotSchema.deliveryRate.desk?: Desk & {provider: 'yalidine'}`, placed after `mode`.
- `ShopDesksSchema = {connected: boolean, scope: 'COMMUNE' | 'WILAYA' | 'NONE', items: Desk[] (max 200)}`; connected = the shop's Yalidine answered.
- `SetAllWilayaRatesInputSchema = {homeFeeMinor: 0–2e9, deskFeeMinor: 0–2e9 | null}`.

- [ ] Step 1: Write tests covering: `deskChoices` accepted; a bad deskId (`'a b'`) refused; a snapshot with `deliveryRate.desk` parses; `ShopDesksSchema` refuses an unknown scope.
- [ ] Step 2: Run `pnpm -C packages/contracts build && pnpm -C packages/contracts test`. Expected: FAIL.
- [ ] Step 3: Add the schemas.
- [ ] Step 4: Run the tests again. Expected: PASS.
- [ ] Step 5: Commit "Contracts: customer desk choice, shop desk list, same price everywhere".

### Task 2: API — shop desk list

**Files:**

- Create: `apps/api/src/couriers/shop-desks.ts` (pure `pickDesks` + `ShopDeskService`).
- Modify: `apps/api/src/couriers/courier-service.ts` (public `connectedDesks(sellerId, wilayaCode): Promise<StopDesk[] | null>`, which returns null when the shop has no Yalidine account) and `couriers.controller.ts`.
- Register the new controller in the couriers module.
- Test: `apps/api/test/shop-desks.test.ts`.

**Interfaces — Produces:**

- `pickDesks(desks: StopDesk[], communeName: string): ShopDesks`. It keeps the desks whose `communeKey(communeName)` matches the commune, with scope COMMUNE. If none match, it returns all desks with scope WILAYA. With no desks at all it returns `{scope:'NONE', items:[]}`. Items are sorted by name.
- `ShopDeskService.list(sellerId, destinationId): Promise<ShopDesks>`. It reads the destination with `readDeliveryDestinations`, then calls `connectedDesks`. The courier list is cached for 10 min per `sellerId:wilayaCode`, the courier call times out after 5 s, and any error gives `{connected:false, scope:'NONE'}`.
- `ShopDeskService.find(sellerId, destinationId, deskId): Promise<Desk | null>`. It searches the wilaya-wide list, because a WILAYA fallback desk is valid.
- `GET api/v1/delivery/desks?sellerId=&destinationId=` returns `ShopDesksSchema`. Invalid ids give `VALIDATION_FAILED`.

- [ ] Step 1: Write tests:
  - `pickDesks` with a desk in « Bab Ezzouar » and the input `'bab ezzouar'` gives COMMUNE with 1 item;
  - an unknown commune gives WILAYA with all items;
  - `[]` gives NONE;
  - a service whose fake `connectedDesks` throws gives NONE;
  - a second call within 10 min does not call the fake again.
- [ ] Step 2: Build and run the unit tests. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run the tests again. Expected: PASS, and all 108 earlier tests still pass.
- [ ] Step 5: Commit.

### Task 3: Quote and order keep the desk

**Files:**

- Modify: `apps/api/src/commerce/order.controller.ts` (it resolves `deskChoices` through `ShopDeskService.find` before `createQuote`).
- Modify: `packages/backend/commerce/src/order-repository.ts`:
  - `createQuote` gets a new last parameter `desks: readonly {sellerId: string; desk: Desk}[] = []`;
  - `DeliveryPlan.desks`;
  - in the own-rate branch, `deliveryRate.desk = {...desk, provider:'yalidine'}` only when `mode === 'STOP_DESK'`.
- Modify the port interface.
- Test: `apps/api/test/integration/live-checkout.integration.test.ts` (new cases).

**Interfaces:**

- Consumes `ShopDeskService.find`.
- Produces `snapshot.deliveryRate.desk` on the quote, and on the seller order after placing.
- Errors are refused as `SafeApplicationError('STOP_DESK_UNAVAILABLE')` in these cases:
  - `find` returned null;
  - the seller is not in the cart;
  - the mode is HOME;
  - the same seller is listed twice.

- [ ] Step 1: Write integration tests with the desk resolver stubbed through the controller's injected service, or by calling the repository with `desks` directly:
  - a STOP_DESK quote with a desk stores `deliveryRate.desk.id`, and placing the order keeps it;
  - a HOME quote with a desk is refused;
  - a desk for a seller not in the cart is refused;
  - a quote without desks is unchanged (an existing test still passes).
- [ ] Step 2: Run the integration tests. Expected: the new cases FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run the tests again. Expected: PASS, and all 58 earlier tests still pass.
- [ ] Step 5: Commit.

### Task 4: Parcel uses the customer's desk

**Files:** Modify `apps/api/src/couriers/courier-service.ts` (`createParcel`). Test: `apps/api/test/couriers.test.ts`.

- [ ] Step 1: Write tests:
  - when `stopDeskId` is undefined, provider is yalidine and `snapshot.deliveryRate.desk` is set, the parcel is created with that desk (fake adapter sees `stopDeskId === desk.id`);
  - with an explicit `stopDeskId`, the explicit one wins;
  - when the desk is no longer listed, `STOP_DESK_UNAVAILABLE` is thrown.
- [ ] Step 2: Run the tests. Expected: FAIL.
- [ ] Step 3: Implement: `stopDeskId ??= provider === 'yalidine' ? snapshot.deliveryRate?.desk?.id : undefined`.
- [ ] Step 4: Run the tests again. Expected: PASS.
- [ ] Step 5: Commit.

### Task 5: Same price everywhere

**Files:**

- Modify `apps/api/src/commerce/delivery.controller.ts`: add `POST api/v1/seller/delivery/all` with `delivery.manage` and MFA, rate-limited as `commerce.seller_delivery.write`.
- Modify the repository: `setAllWilayaRates(sellerId, {homeFeeMinor, deskFeeMinor}): Promise<SellerDeliveryRate[]>`.
- Test: the integration test file.

**Behaviour:**

- Runs in one transaction over every wilaya destination.
- An existing wilaya rate keeps its `enabled` and `codCollector`, and gets both fees with version + 1.
- A missing wilaya rate is created enabled, with `codCollector` `'SELLER'`.
- Commune rates are untouched.

- [ ] Step 1: Write tests:
  - all 58 wilaya rates end with home 60000 and desk 40000;
  - a wilaya disabled before stays disabled;
  - `deskFeeMinor: null` clears the desk fee everywhere.
- [ ] Step 2: Run the tests. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run the tests again. Expected: PASS.
- [ ] Step 5: Commit.

### Task 6: App checkout and order view

**Files:**

- Create: `mobile/src/lib/shop-desks.ts` with:
  - `deskChoicesFor(selected: Record<string,string>, sellerIds: string[]): {sellerId; deskId}[]`;
  - `deskNotice(scope, communeLabel, wilayaLabel, locale): string | null`.
- Test: `mobile/src/lib/shop-desks.test.ts`.
- Modify: `mobile/src/app/checkout/index.tsx` and `mobile/src/app/order/[orderId].tsx`.

**UI (approved mockup screens 1–2):**

- When `chosenMode === 'STOP_DESK'`, each shop gets a radio list from `/api/v1/delivery/desks`. A cart with more than one shop shows the shop name as the title above each list.
- Scope WILAYA: amber notice « Pas de bureau à {commune}. Voici les bureaux les plus proches dans la wilaya de {wilaya}. »
  - AR: « لا يوجد مكتب في {commune}. إليك أقرب المكاتب في ولاية {wilaya}. »
  - EN: « No office in {commune}. Here are the nearest offices in {wilaya}. »
- `connected` false (not on Yalidine, or courier down): today's `stopDeskHint`.
- `connected` true and scope NONE: « Au bureau » greyed with « Pas de bureau dans cette wilaya » (AR « لا يوجد مكتب في هذه الولاية », EN « No office in this wilaya »), home only.
- If a shop has a list, a desk must be picked before « Continuer » (it is blocked until then). The first desk is not preselected.
- `deskChoices` is sent with the quote.
- The order view shows « Bureau : {name} — {address} » when `snapshot.deliveryRate.desk` is set.

- [ ] Step 1: Write tests:
  - `deskChoicesFor({a:'d1'}, ['a','b'])` gives `[{sellerId:'a',deskId:'d1'}]`;
  - `deskNotice('WILAYA','Sidi Rached','Tipaza','fr')` contains « Sidi Rached » and « Tipaza »;
  - `deskNotice('COMMUNE', …)` is null.
- [ ] Step 2: Run `npm test`. Expected: FAIL.
- [ ] Step 3: Implement the helpers and the screens.
- [ ] Step 4: Run tsc, eslint and `npm test`. Expected: PASS.
- [ ] Step 5: Commit.

### Task 7: Site checkout and order summary

**Files:** Modify:

- `apps/customer-web/src/components/order-forms.tsx`;
- `apps/customer-web/src/app/orders/actions.ts` (pass `deskChoices` from form fields `desk-<sellerId>`);
- `apps/customer-web/src/lib/orders-api.ts`;
- `apps/customer-web/src/components/order-summary.tsx`.

The behaviour and copy are those of Task 6, with the lists fetched from the same endpoint.

- [ ] Step 1: Implement.
- [ ] Step 2: Run customer-web lint and typecheck. Expected: 0 errors.
- [ ] Step 3: Commit.

### Task 8: Seller Center

**Files:** Modify:

- `apps/seller-center/src/components/courier-forms.tsx`:
  - with a customer desk, show « Bureau choisi par le client : {name} » and a single « Expédier avec Yalidine » button, no desk select;
  - the EcoTrack connect form gets an « Anderson » choice that sets host `anderson.ecotrack.dz`.
- `apps/seller-center/src/app/delivery/page.tsx` (with `actions.ts` and `lib/api.ts`):
  - add a « Même prix partout » card with 2 fields and « Enregistrer », calling `/seller/delivery/all`;
  - hide the offices section.
- `apps/seller-center/src/app/orders/[sellerOrderId]/page.tsx`: hide the manual office picker when there is a customer desk; show the desk.
- `apps/seller-center/src/lib/whatsapp.ts`: use the desk name and address when present.
- Test: `apps/seller-center/src/lib/shop-order.test.ts` (new `customerDesk(snapshot)` helper in `shop-order.ts`).

- [ ] Step 1: Write the test: `customerDesk` returns `{name,address}` from `deliveryRate.desk`, and null without it.
- [ ] Step 2: Run the test. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run lint, typecheck and `node --test src/lib/*.test.ts`. Expected: PASS.
- [ ] Step 5: Commit.

### Task 9: App seller screens

**Files:** Modify:

- `mobile/src/app/seller/delivery.tsx`:
  - add a « Même prix partout » card: a switch, shown on when every enabled wilaya rate shares both fees; switched on, it shows 2 fields and `SaveBar`, which POSTs `/api/v1/seller/delivery/all`;
  - add a « Transporteur » card listing connected couriers from `/api/v1/seller/couriers`, with a link « Connecter sur vendeur.atlasdz.shop » opening `${SELLER_CENTER_URL}/delivery`;
  - remove the offices row.
- `mobile/src/app/(seller)/seller-account.tsx`: remove the offices link if present.
- `mobile/src/app/seller/order/[id].tsx`:
  - in « À faire », when the order is ACCEPTED/PREPARING, the shop has Yalidine connected and there is no parcel yet, show a strong « Expédier avec Yalidine » button (POST `/api/v1/seller/orders/{id}/parcel` with `{provider:'yalidine'}`);
  - show the customer desk;
  - hide the manual office picker when a customer desk exists.
- `mobile/src/lib/whatsapp.ts`: use the desk.
- `mobile/src/lib/shop-order.ts`: add `customerDesk`, with a test in `shop-order.test.ts`.

- [ ] Step 1: Write the `customerDesk` test (same cases as Task 8).
- [ ] Step 2: Run the test. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run tsc, eslint and `npm test`. Expected: PASS.
- [ ] Step 5: Commit.

## Closing checks

- `pnpm verify` from the repo root. Expected: exit 0.
- Gitleaks on `origin/main..HEAD`. Expected: no leaks.
- iPhone Release build + install (memory command). Expected: the build succeeds and the app launches.
- Hand-off: no migration. The API, vendeur and atlasdz deploys need the owner's approval.
