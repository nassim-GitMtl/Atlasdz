# Task progress — Algeria growth features

Resume here on "continue": do the first unchecked step, tick it, commit and push.
Owner decisions are marked **[owner]**: build around them, never fake them.

## 1. Courier integration

- [x] 1.1–1.2 Research and design (seller's own account, sealed keys)
- [x] 1.3 Yalidine + EcoTrack parcels from the order (000050)
- [x] 1.4 Status sync on the tick, shown to buyer and seller (000051)
- [x] 1.5 Yalidine stop desk chosen by the seller (000052)
- [ ] 1.6 Buyer picks stop desk at checkout (seller-set fee); EcoTrack stop desk after a real-account check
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

- Couriers: docs/implementation/COURIERS.md (some fields unconfirmed).
- Earlier checkpoint (2026-11-28) is in git history; launch status: docs/implementation/LAUNCH-READINESS.md.
- Vercel/Supabase test copy: migrations 000050–000052 not applied, not redeployed since 793bc85.
