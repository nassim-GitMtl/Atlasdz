# Task progress — Algeria growth features

Resume here on "continue": do the first unchecked step, tick it, commit and push.
**[owner]** items wait for the owner: skip them, never fake them.

## 1. Courier integration

- [x] 1.1–1.6 Yalidine/EcoTrack parcels, status sync, stop desk (000050–000053)
- [ ] **[owner]** 1.7 EcoTrack stop desk (needs a real account)
- [ ] **[owner]** a courier account to test with real keys

## 2. Order confirmation (SMS / WhatsApp)

- [x] 2.1–2.2 Signed confirmation link (000054), WhatsApp click-to-chat
- [ ] **[owner]** SMS/WhatsApp provider account

## 3. Android app on Play Store

- [x] 3.1 Build config, listing, data safety, graphics (docs/store)
- [ ] **[owner]** domain, Expo account, Play Console account

## 3b. Product photos when proposing (owner: yes)

- [x] 3.2 Photos on a proposal (SC + app), seen by staff, adopted on approval (000055)
- [x] 3.3 1–2 photos per new proposal (required before approval), stored under 2 MP

## 4. Sharing with link previews

- [x] 4.1 Link previews: product (price, seller, COD), store, default card; JPEG copies
- [x] 4.2 Share bar (share sheet/copy, WhatsApp, Facebook) on product + store; app store share

## 5. Verified seller badge

- [x] 5.1 RC + NIF check recorded at approval or by staff (000056); badge on store, offers, app

## 6. Push notifications (owner: yes)

- [x] 6.1 Phone tokens per sign-in (000057); new order → seller team, status → buyer; app card + tap opens order
- [ ] **[owner]** Expo account (EAS projectId in the build) + `PUSH_GATEWAY_URL` on the server

## Notes

- Couriers: docs/implementation/COURIERS.md.
- Older checkpoint in git history; launch status: docs/implementation/LAUNCH-READINESS.md.
- Test copy: shop auto-deploys; API (32f5b28) + Seller Center (b3797f9) by hand; Supabase at 000055 (000056–000057 not applied).
