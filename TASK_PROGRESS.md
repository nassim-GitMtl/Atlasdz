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

- [ ] 3.2 Seller attaches photos to the proposal; staff see them; they become the product's photos

## 4. Sharing with link previews

- [ ] 4.1 Open Graph/Twitter tags per product and store (title, price, photo)
- [ ] 4.2 Share to WhatsApp/Facebook buttons (shop and app)

## 5. Verified seller badge

- [ ] 5.1 Staff record the RC + NIF check; badge on store, offers, app

## Notes

- Couriers: docs/implementation/COURIERS.md.
- Older checkpoint in git history; launch status: docs/implementation/LAUNCH-READINESS.md.
- Test copy: shop auto-deploys; API (32f5b28) + Seller Center (b3797f9) by hand; Supabase at 000054.
