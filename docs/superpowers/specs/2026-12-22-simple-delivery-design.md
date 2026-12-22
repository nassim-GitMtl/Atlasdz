# Livraison simple — design

Owner-approved 2026-12-22 (canvas « Livraison simple — maquette », 5 screens, Anderson added).

## Intent

Shipping setup is too much work for sellers, and customers who choose « Au bureau » do not
know which office until the shop tells them. Make it like the best Algerian COD shops: the
customer picks wilaya → commune → home or office (with price) → the office itself; the seller
sets one courier and two prices; shipping is one button.

## What exists (keep)

- Checkout already has wilaya → commune → « À domicile » / « Au bureau » cards with prices
  (app `mobile/src/app/checkout/index.tsx`, site `apps/customer-web/src/components/order-forms.tsx`).
- Per-wilaya home fee + `stop_desk_fee_minor`, per-commune overrides, platform default grid,
  courier rate import, free shipping from X DA.
- Yalidine / EcoTrack adapters: credentials check, parcel creation, status sync,
  `stopDesks(account, wilayaCode)` (Yalidine only).

## Goals

1. **Customer picks the office** when the shop's Yalidine account is connected: list of the
   courier's desks in the chosen commune; none there → desks of the wilaya, with the notice
   « Pas de bureau à <commune>. Voici les bureaux … dans la wilaya de <wilaya>. »; none in the
   wilaya → « Au bureau » greyed « Pas de bureau dans cette wilaya ». A cart with several shops
   gets one desk list per shop that offers it.
2. Other couriers (EcoTrack, Anderson, Autre): unchanged hint, the shop tells the office.
3. **Ship**: an order whose customer picked a desk ships with that desk in one tap
   (« Expédier avec Yalidine »), no desk picker for the seller. Manual courier keeps the
   tracking-number field.
4. **Seller delivery settings**: courier choice chips Yalidine / EcoTrack / Anderson / Autre;
   Anderson = EcoTrack with host `anderson.ecotrack.dz` prefilled, seller only pastes the key;
   « Même prix partout » switch (two fields applied to every wilaya) or the per-wilaya
   two-price list; free shipping from X DA kept.
5. Hide the manual « Mes bureaux » screen and its entry points (data kept, nothing deleted).

## Non-goals

- EcoTrack/Anderson desk lists (their API is untested; needs a real key) — later.
- An open national desk dataset (licence unchecked) — later.
- Converting existing per-commune rates: they stay valid; the switch only writes wilaya rates.

## Constraints

- FR/AR/EN copy. Never fabricate delays, guarantees or desk addresses: desk name/address come
  from the courier only.
- New migration only (checksum-locked history); owner applies it in production.
- Desk list is read with the seller's credentials inside the API; credentials never leave it.
  Public endpoint is rate-limited and cached briefly per seller+wilaya.
- The chosen desk is part of the order snapshot (id, name, address, commune) and is shown to
  the customer on the order and to the seller.
- The desk must still exist when shipping; if Yalidine refuses it, the seller sees the usual
  desk picker as fallback.

## Approaches

- **A (chosen)**: customer picks from the seller's live Yalidine desks; stored on the order.
  Matches the mockup, reuses the adapter.
- B: platform-wide desk dataset — licence unknown, stale data risk.
- C: keep seller-chosen desks, only simplify settings — does not solve the customer's question.

## Left to the builder

Exact endpoint names, cache duration, snapshot field names, how the « Même prix partout »
switch derives its initial state (all enabled wilayas share both prices).
