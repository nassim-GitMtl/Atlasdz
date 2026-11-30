# Task progress — Algeria growth features

Resume here on "continue": do the first unchecked step, tick it, commit and push.
Owner decisions are marked **[owner]**: build around them, never fake them.

## 1. Courier integration

- [x] 1.1 Research courier APIs (Yalidine, ZR Express, Maystro, EcoTrack): create parcel, label, tracking, stop desks
- [x] 1.2 Design: seller connects their own courier account (keys encrypted at rest), provider adapter
- [x] 1.3 Yalidine + EcoTrack adapters (mock-tested), sealed seller accounts, "create the parcel" fills the ship form (migration 000050)
- [x] 1.4 Tick reads open parcels (≤ every 30 min), stage shown to buyer (shop, app) and seller (migration 000051)
- [ ] 1.5 Stop desk (pickup point) delivery option
- [ ] **[owner]** a courier account to test with real keys

## 2. Order confirmation (SMS / WhatsApp)

- [ ] 2.1 Buyer confirmation link (SMS via the existing gateway, email fallback); seller sees "confirmed by buyer"
- [ ] 2.2 WhatsApp click-to-chat for sellers (no provider needed), prefilled confirmation message
- [ ] **[owner]** SMS/WhatsApp provider account

## 3. Android app on Play Store

- [ ] 3.1 Build config, store listing (fr/ar/en), privacy page, screenshots
- [ ] **[owner]** domain, Expo account, Play Console account

## 4. Sharing with link previews

- [ ] 4.1 Open Graph/Twitter tags per product and store (title, price, photo)
- [ ] 4.2 Share to WhatsApp/Facebook buttons (shop and app)

## 5. Verified seller badge

- [ ] 5.1 Record when staff checked RC + NIF at approval; badge on store, offers and app, with its meaning

## Notes

- Courier research + design: docs/implementation/COURIERS.md (Yalidine + EcoTrack first; some reply fields unconfirmed).
- Earlier checkpoint (2026-11-28) is in git history; launch status: docs/implementation/LAUNCH-READINESS.md.
- Vercel/Supabase test copy: migrations 000050–000051 not applied, not redeployed since 793bc85.
