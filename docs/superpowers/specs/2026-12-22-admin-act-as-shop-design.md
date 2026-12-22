# Admin « Agir comme cette boutique » — design (owner-approved 2026-12-22)

## Intent

The owner wants Atlas DZ admins to be able to do everything a seller can do, on any shop,
from the vendeur site (vendeur.atlasdz.shop). No limits on what the admin can do.

## Decisions (owner)

- Approach: act as the shop (one time-limited session), not a copy of every seller screen.
- Where: Seller Center web only; the mobile app is unchanged.
- Limits: none (orders, products, delivery, coupons, team, password, everything).
- The seller is told: at the start and at the end, with a summary of what changed.
- 1 hour, red « MODE ADMIN » band on every page, « Quitter le mode » button.
- New staff permission « Agir comme une boutique » (`admin.sellers.act_as`), given to the
  platform admin role; can be given to other staff from Rôles.

## How (my calls)

- New system role `SELLER_SUPPORT` (seller_user, SELLER scope) with every permission of
  `SELLER_OWNER` (copied by the migration). Not `SELLER_OWNER` itself: queries that look for
  « the owner » (emails, team, sellerRole) must never pick the admin.
  `is_system = false` so it never shows as a login space or in « Changer d'espace ».
- Start (`POST /api/v1/admin/sellers/:id/act-as`, staff + `admin.sellers.act_as`): one
  transaction inserts the assignment (valid_until = now + 1 h), a row in
  `identity.support_sessions` (staff user, seller, assignment, started/ends/ended), and a
  seller_user session for that scope; audit event; returns the token.
  The principal resolver already refuses the assignment after `valid_until`, so the session
  dies after 1 h by itself.
- `GET /api/v1/seller/account` adds `support: { staffEmail, endsAt } | null` (band data);
  `sellerRole` returns `OWNER` for `SELLER_SUPPORT` (the seller screens open as for the owner).
- End (`POST /api/v1/seller/act-as/end`): revokes assignment and session, sets `ended_at`,
  audit event. Expired-but-not-ended sessions are closed by the existing periodic scan.
- Seller notice: an « Aide Atlas » team ticket to the shop (existing in-app badge + email):
  at start « L'équipe Atlas DZ intervient sur votre boutique », at end the list of audited
  actions done by that admin on that shop during the session.
- Seller Center: button on admin › Boutiques › [shop]; server action keeps the staff token in
  an httpOnly cookie `atlas_admin_return`, sets the seller session cookie, opens the seller
  space; the layout shows the red band when `support` is present; « Quitter le mode » ends it
  and restores the staff cookie.

## Non-goals

App support; acting as a customer; changing what sellers can do.

## Constraints

Migration needs the owner to apply it (production DB); deploy only with the owner's OK; no
secret in code; FR/AR/EN copy.
