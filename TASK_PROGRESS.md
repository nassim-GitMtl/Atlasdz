# Task progress — Algeria growth features

Resume here on "continue": do the first unchecked step, tick it, commit and push.
**[owner]** items wait for the owner: skip them, never fake them.

## 1. Courier integration

- [x] 1.1–1.2 Research and design (seller's own account, sealed keys)
- [x] 1.3 Yalidine + EcoTrack parcels from the order (000050)
- [x] 1.4 Status sync on the tick, shown to buyer and seller (000051)
- [x] 1.5 Yalidine stop desk chosen by the seller (000052)
- [x] 1.6a Stop desk fee per wilaya, priced by the API (000053)
- [x] 1.6b Stop desk choice at checkout (shop, app), buyer pages and print
- [ ] **[owner]** 1.7 EcoTrack stop desk (needs a real account)
- [ ] **[owner]** a courier account to test with real keys

## 2. Order confirmation (SMS / WhatsApp)

- [x] 2.1 Signed confirmation link (email; SMS when a gateway is set); seller sees the answer (000054)
- [x] 2.2 WhatsApp click-to-chat (FR/AR prefilled confirmation), Seller Center and app
- [ ] **[owner]** SMS/WhatsApp provider account

## 3. Android app on Play Store

- [x] 3.1a Build config, listing + data safety (docs/store)
- [ ] 3.1b Icon 512, feature graphic, screenshots
- [ ] **[owner]** domain, Expo account, Play Console account

## 4. Sharing with link previews

- [ ] 4.1 Open Graph/Twitter tags per product and store (title, price, photo)
- [ ] 4.2 Share to WhatsApp/Facebook buttons (shop and app)

## 5. Verified seller badge

- [ ] 5.1 Record when staff checked RC + NIF at approval; badge on store, offers and app, with its meaning

## Notes

- Couriers: docs/implementation/COURIERS.md.
- Older checkpoint in git history; launch status: docs/implementation/LAUNCH-READINESS.md.
- Test copy: shop auto-deploys; API (32f5b28) + Seller Center (b3797f9) by hand; Supabase at 000054.
