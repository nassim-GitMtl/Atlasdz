# Launch readiness — first vendor and first client (2026-11-28)

Business model (ADR-011, ADR-012): Atlas DZ is a **seller-fulfilled cash-on-delivery
marketplace**. "Vendor" = an approved seller (company, craftsman or auto-entrepreneur) that lists
offers, ships its own parcels and collects cash on delivery (itself or through its courier).
"Client" = a buyer (account or guest). "Administrator" = Atlas DZ staff (moderation, accounts,
support escalations). Atlas DZ never holds money: online payment, refunds as money movements,
payouts and platform invoices are **out of scope by owner decision**, not missing features.

Evidence types: **INT** = automated integration test against PostgreSQL; **UNIT** = unit test;
**BROWSER** = Playwright suite on the local stack (`tools/testing/browser`); **STAGING** =
production images on the local staging stack (`tools/deployment/local-staging.sh`); **CODE** =
inspection only. Nothing here was verified against real users, a real domain, real SMTP or a
physical phone.

## Feature verification table

| Area              | Feature (intended behaviour)                                                                                                                                                                  | Roles                 | Status                                                                                     | Evidence                                                                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalogue         | Browse, search (accent/Arabic tolerant), categories, price/stock filters, sort, pagination                                                                                                    | public                | working                                                                                    | INT; BROWSER e2e (search 15/15), search-suggest 4/4                                                                                                         |
| Catalogue         | "Delivered to my commune" filter (same rule as checkout)                                                                                                                                      | public                | working                                                                                    | INT; BROWSER commune-filter 3/3 (shop + app)                                                                                                                |
| Product           | Gallery, characteristics, offers per seller, delivery fee + seller-stated days per commune                                                                                                    | public                | working                                                                                    | INT; BROWSER gallery 7/7, delivery-days 3/3                                                                                                                 |
| Product           | Questions & answers (anonymous asker, seller answers, staff hide)                                                                                                                             | client, vendor, admin | working                                                                                    | INT; BROWSER questions 5/5                                                                                                                                  |
| Product           | Report a listing → staff queue (dismiss / remove product)                                                                                                                                     | client, admin         | working                                                                                    | INT; BROWSER reports 4/4                                                                                                                                    |
| Product           | Reviews after delivery, seller reply, staff moderation                                                                                                                                        | client, vendor, admin | working                                                                                    | INT; BROWSER e2e                                                                                                                                            |
| Store             | Store page with law 18-05 legal identity, logo, holiday notice                                                                                                                                | public                | working                                                                                    | INT; BROWSER seller-legal 2/2, logo 3/3, holiday 3/3                                                                                                        |
| Client account    | Register, email verification, login, logout, forgot/reset password                                                                                                                            | client                | working                                                                                    | INT; BROWSER e2e                                                                                                                                            |
| Client account    | Change password (other devices signed out)                                                                                                                                                    | client, vendor, admin | working                                                                                    | INT; BROWSER password-change 3/3                                                                                                                            |
| Client account    | Phone verification for COD                                                                                                                                                                    | client                | working (SMS optional)                                                                     | INT; without an SMS gateway the seller confirms by phone (documented)                                                                                       |
| Client account    | Data export, account deletion (law 18-07)                                                                                                                                                     | client                | working                                                                                    | INT                                                                                                                                                         |
| Client account    | Favorites, recently viewed (device), back-in-stock alerts (email)                                                                                                                             | client                | working                                                                                    | BROWSER favorites, stock-alerts; STAGING journey email                                                                                                      |
| Checkout          | Multi-seller cart, commune, contact, courier note, discount code, pre-order consent                                                                                                           | client                | working                                                                                    | INT; BROWSER e2e 15/15, delivery-note 2/2, coupons 3/3                                                                                                      |
| Checkout          | Guest checkout (email only, set-password link)                                                                                                                                                | client                | working                                                                                    | INT; BROWSER e2e                                                                                                                                            |
| Checkout          | One order per quote under retries/concurrency; stock reserved; price/terms re-checked                                                                                                         | system                | working                                                                                    | INT (duplicate concurrent checkout, foreign quote, changed terms)                                                                                           |
| Orders (client)   | Track status/history, cancel while awaiting seller, confirm delivery, reorder                                                                                                                 | client                | working                                                                                    | INT; BROWSER e2e, reorder                                                                                                                                   |
| Orders (client)   | Printable order summary with seller legal identity (not an invoice)                                                                                                                           | client                | working                                                                                    | BROWSER print-order 2/2                                                                                                                                     |
| Support           | Help/return requests per seller order, escalation to staff                                                                                                                                    | client, vendor, admin | working                                                                                    | INT (support isolation)                                                                                                                                     |
| Notifications     | In-app notifications; order emails via retrying outbox; 6 h reminder                                                                                                                          | all                   | working                                                                                    | INT; STAGING Mailpit                                                                                                                                        |
| Vendor onboarding | Registration with legal identity, authenticator (TOTP) enrolment, staff approval                                                                                                              | vendor, admin         | working                                                                                    | INT; BROWSER e2e, seller-legal; STAGING journey                                                                                                             |
| Vendor catalogue  | Product submission (photos, gallery, specs, FR/AR/EN), revisions, staff review                                                                                                                | vendor, admin         | working                                                                                    | INT; BROWSER gallery; STAGING journey                                                                                                                       |
| Vendor offers     | Offers, promotions, pre-orders, quick update, CSV export and import                                                                                                                           | vendor, admin         | working                                                                                    | INT; BROWSER quick-update 3/3, offer-import 1/1                                                                                                             |
| Product options   | Sizes, colours or styles (2–30 per product): proposed and reviewed with the product, one offer per option, chosen by buyers on the shop and in the app, kept on cart, order and delivery slip | vendor, admin, client | working                                                                                    | INT (catalog, commerce); BROWSER variants 5/5                                                                                                               |
| Vendor delivery   | Rates per commune/wilaya, COD collector, stated delivery days                                                                                                                                 | vendor                | working                                                                                    | INT; BROWSER delivery-days                                                                                                                                  |
| Vendor orders     | Inbox tabs + search, history 100 orders at a time, accept/prepare/ship/report delivery or failure, reject, customer signal                                                                    | vendor                | working                                                                                    | INT; BROWSER order-filter 3/3; STAGING journey                                                                                                              |
| Vendor orders     | Private follow-up notes (calls, confirmations)                                                                                                                                                | vendor                | working                                                                                    | INT (incl. cross-seller isolation); BROWSER order-notes 3/3                                                                                                 |
| Vendor orders     | Parcel copy (printable summary)                                                                                                                                                               | vendor                | working                                                                                    | BROWSER print-order                                                                                                                                         |
| Vendor shop       | Holiday mode, logo, legal identity, discount codes                                                                                                                                            | vendor                | working                                                                                    | BROWSER holiday, logo, seller-legal, coupons, mobile-seller                                                                                                 |
| Vendor team       | Invite/remove members (orders, delivery, support only)                                                                                                                                        | vendor owner          | working                                                                                    | INT; BROWSER team 3/3                                                                                                                                       |
| Vendor reports    | Dashboard metrics, orders CSV export                                                                                                                                                          | vendor                | working                                                                                    | INT; CODE for CSV                                                                                                                                           |
| Admin             | First staff account (CLI, password from stdin) with TOTP                                                                                                                                      | admin                 | working                                                                                    | STAGING journey (create-staff)                                                                                                                              |
| Admin             | Approve sellers, products, offers                                                                                                                                                             | admin                 | working                                                                                    | INT; BROWSER e2e; STAGING journey                                                                                                                           |
| Admin             | Seller/customer accounts (suspend, close, erase), audit log, dashboard metrics                                                                                                                | admin                 | working                                                                                    | INT; BROWSER audit-log                                                                                                                                      |
| Admin             | Moderation: reviews, questions, reported listings                                                                                                                                             | admin                 | working                                                                                    | BROWSER questions, reports                                                                                                                                  |
| App (Expo)        | Customer and seller modes, FR/AR/EN                                                                                                                                                           | client, vendor        | working on web build and iOS simulator                                                     | BROWSER mobile-app 20/20, mobile-seller 15/15; iOS simulator development build (Arabic right-to-left checked); **no signed build, no physical device test** |
| Payments          | Online payment, refunds, payouts, invoices                                                                                                                                                    | —                     | out of scope                                                                               | ADR-011/012: COD collected by sellers; Atlas DZ handles no funds                                                                                            |
| Push              | Phone notifications: new order (seller team), status changes (buyer); tap opens the order                                                                                                     | client, vendor        | code + integration test (fake push service); needs the Expo project and `PUSH_GATEWAY_URL` |
| Courier APIs      | Yalidine/EcoTrack parcels, status sync, stop desk (docs/implementation/COURIERS.md)                                                                                                           | vendor                | code + tests against a fake courier service; no real courier account yet                   |

Every API handler (128) carries an explicit access rule, enforced by
`apps/api/test/route-access-inventory.test.ts`.

## Onboarding the first real vendor and client

Prerequisites: the server is deployed (`infra/release/vps/README.md` §1–3) with real
`atlas.env` values, SMTP working (send yourself a password reset first), and
`ATLAS_LIVE_CHECKOUT=false` until the last step.

1. **Administrator account.** `read -rs PW && printf '%s' "$PW" | atlas run --rm -T api node start-release.mjs create-staff you@yourdomain.dz`.
   Sign in at `https://<seller-domain>/login`, scan the authenticator key, keep the recovery of
   that phone in mind (there is no SMS fallback for staff). Invite staff members (approval work
   only) from **Équipe Atlas** (`/admin/staff`) with a one-time link.
2. **Categories.** Eight starter categories are seeded; review names and the restricted-goods
   policy in Seller Center → Administration before inviting sellers.
3. **Vendor registration.** The vendor opens `https://<seller-domain>/register` and enters the
   shop name, descriptions and the law 18-05 identity (register type and number, NIF, address,
   phone, email), then enrols an authenticator app at first sign-in.
4. **Approval.** Staff → _Demandes vendeurs_: ask the vendor for the register extract and the
   NIF document, compare them with the declared values, tick both confirmations, then approve
   (the API refuses an approval without them, or while the legal identity is incomplete).
   The approval records that check: the store and its offers show "Vendeur vérifié" with what
   was checked and when. If the vendor later changes its name, register or NIF, the badge hides
   until staff check again (Admin → seller → _Vérification RC + NIF_), where staff can also
   remove it with a reason. Sellers approved before 000056 have no badge until checked there.
5. **Vendor setup.** Delivery rates (wilaya rate plus commune exceptions, COD collector, stated
   days), products with photos (staff review each), offers with stock, optional logo, holiday
   mode off. Optional: team members and discount codes.
6. **Staff review.** Approve products and offers (_Modération des produits_, _Offres à valider_).
   Check the product page on the shop, the store page legal block and the delivery estimate for
   a commune the vendor serves.
7. **Go-live switch** (after the owner checklist in `infra/release/README.md`): set
   `ATLAS_LIVE_CHECKOUT=true`, `atlas up -d`.
8. **First client.** The client registers (or checks out as a guest with an email), confirms
   the email, places a COD order. The vendor receives the order email and sees it under
   _Commandes → À traiter_, calls the client (logs the call in _Suivi interne_), accepts,
   prepares, ships with carrier and tracking reference, then reports delivery after cash
   collection; the client confirms receipt and can review the item.
9. **Watch the first days.** Staff dashboard: stuck emails, open orders, 30-day funnel; the
   monitor cron alerts by email; check `atlas logs -f api` after each first event.

## Required configuration and external blockers

| Item                                                                                             | Where                                                    | Status                                                                                                           |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Server in Algeria (hosting law), domains (`.dz`), DNS A/AAAA                                     | owner                                                    | **external — not provided**                                                                                      |
| SMTP provider with SPF/DKIM for the sender domain                                                | `secrets/smtp-url`                                       | **external — not provided** (API refuses live mode without it)                                                   |
| Company legal facts (name, address, RC, NIF, contact, host)                                      | `atlas.env` `ATLAS_LEGAL_*`                              | **external — not provided**                                                                                      |
| Counsel review of legal pages, seller agreement, returns policy                                  | `ATLAS_LEGAL_REVIEWED=true`                              | **external — not provided**                                                                                      |
| Off-site backup target (e.g. rclone remote) and uptime monitor                                   | ops                                                      | **external — not provided**                                                                                      |
| Seller legal identity (register, NIF, address) at sign-up, staff document checks, verified badge | `ATLAS_SELLER_LEGAL_REQUIRED=true` (API + Seller Center) | **off by owner decision (2026-12-02)**: simple sign-up; law 18-05 expects it for the launch, decide with counsel |
| SMS gateway for phone verification                                                               | `SMS_GATEWAY_URL`, `secrets/sms-token`                   | optional (sellers call to confirm without it)                                                                    |
| App store release: real shop domain in `mobile/eas.json`, signing keys, store accounts           | owner                                                    | **external — not provided**; web shop works without it                                                           |
| Secrets (DB passwords, identity key, action keys), PostgreSQL TLS chain                          | `setup.sh`                                               | generated on the server; back up `secrets/` off the machine                                                      |

## Deployment and rollback

Deploy, update, restore and rollback commands are in `infra/release/vps/README.md` (§3 build,
migrate, start; §5 operations, restore, rollback). Summary:

- **Deploy/update:** `git pull && atlas --profile operations build && atlas --profile operations run --rm migrate && atlas up -d`, then `atlas ps` (all healthy) and a quick shop/Seller Center check.
- **Before every update:** copy the latest `/opt/atlas/backups/atlas-*.dump` off the server.
- **Rollback:** `git checkout <previous tag>` then build/up. Migrations are forward-only: if the
  new release applied a migration, restore the pre-upgrade backup (restore procedure in the VPS
  README) instead of running old code on a newer schema.
- **Rehearse locally:** `tools/deployment/local-staging.sh init|build|up` runs the same compose
  files with production images on `https://shop.localhost:8443` / `https://vendeur.localhost:8443`
  (emails at `http://127.0.0.1:8026`).

## Journey results (production images, local staging, 2026-11-28)

**Re-run 2026-12-02 on `f2a0d8c`** (in-place upgrade of the same staging data, migrations
000056–000059 applied by the release image): `deployed-journey.mjs` 28/28 with `KEEP_DATA=1`
(account deletion skipped by design), `deployed-shop.mjs` 5/5, monitor clean after a manual
backup (the laptop's sleep had delayed the 24-hour loop; a dump lists the new tables). The
journey now attaches the proposal photo and opens a shop from the redesigned sellers list.

Stack: images built from commit `9af77b2`, fresh PostgreSQL 17 with TLS, **47/47 migrations
applied from zero** by the release migration image, Caddy HTTPS, Mailpit over STARTTLS, live COD.
`tools/testing/browser/deployed-journey.mjs` — **28/28 steps passed**, then **27/27** on a second
run with `KEEP_DATA=1`. After an in-place upgrade to `395e841` (the update path a server takes:
migrate, recreate services, data kept): **28/28** again, including the new approval checks, and
`deployed-shop.mjs` 5/5:

- **Vendor:** registers with legal identity → confirms the email link → enrols the authenticator
  → (approved) proposes a product → uploads a photo → creates an offer → is refused with a reason
  by email and resubmits → runs a promotion → sets a delivery rate for Alger → creates a discount
  code → sees the order with the courier note and code → logs a confirmed call → prints the parcel
  copy (legal identity, note) → accepts, prepares, ships with tracking, reports delivery → replies
  to support → answers a public question → holiday mode closes and reopens the store.
- **Client (guest):** finds the product (promotion badge, gallery, specs, English title, delivery
  fee for the commune) → checks out with email only, courier note and the discount code → receives
  the confirmation and a set-password link → sets a password and signs in → confirms receipt and
  rates the item → opens a support request → asks for a back-in-stock alert and receives the
  restock email → asks a question.
- **Administrator:** staff account created on the server (CLI, password from stdin) and signs in
  with MFA → approves the seller, the product and the offer, refuses an offer with a reason, sees
  the vendor account and can pause an offer → sees the indicators page → deletes the client and
  vendor accounts.
- Cross-role effects checked in the same run: each action is observed by the other role (emails
  in Mailpit, seller inbox, buyer order page, public store/product pages).

Also on staging: `deployed-shop.mjs` **5/5** (search suggestions under the production CSP,
schema.org data, favorites, sitemap with language alternates, zero CSP violations); demo
logins refused; proxy rules (app paths reach the API, staff/local paths 404, uploads ≤ 7 MB on
photo/logo paths, other bodies > 2 MB → 413); **backup/restore drill** (dump + photos → drop →
restore → identical row counts, shop checks 5/5, a new sign-up succeeds).

## Tests run (actual results)

| Suite                                                                                                                                              | Result                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API unit (incl. route access inventory, 128 handlers)                                                                                              | 74/74                                                                                                                                                                                                               |
| API integration (live checkout journey, identity, password, local catalogue)                                                                       | 23/23                                                                                                                                                                                                               |
| Commerce integration (orders, coupons incl. concurrent one-use, cross-seller isolation)                                                            | 46/46                                                                                                                                                                                                               |
| Security probe on staging (HTTPS, headers, CSP nonce, exposed files, CORS, CSRF, admin routes, validation, rate limits) — see `SECURITY-REVIEW.md` | 22/22                                                                                                                                                                                                               |
| Catalog integration                                                                                                                                | 15/15                                                                                                                                                                                                               |
| Database integration (migrations, checksums)                                                                                                       | 17/17                                                                                                                                                                                                               |
| Seller Center unit / shop unit / app unit                                                                                                          | 34/34 · 23/23 · 60/60                                                                                                                                                                                               |
| Browser, local stack: e2e, mobile-app, mobile-seller                                                                                               | 15/15 · 20/20 · 15/15                                                                                                                                                                                               |
| Browser, local stack, this week's features                                                                                                         | coupons 3/3, team 3/3, order-notes 3/3, order-filter 3/3, delivery-note 2/2, offer-import 1/1, quick-update 3/3, commune-filter 3/3, logo 3/3, print-order 2/2, delivery-days 3/3, password-change 3/3, reports 4/4 |
| Accessibility (axe, WCAG 2.1 AA) on the 8 new pages                                                                                                | 0 violations                                                                                                                                                                                                        |
| Phone width (390 px) on the new Seller Center pages                                                                                                | no horizontal overflow                                                                                                                                                                                              |
| Staging: deployed-journey / deployed-shop / restore drill                                                                                          | 28/28 + 27/27 + 28/28 after upgrade · 5/5 · passed                                                                                                                                                                  |
| Staging at `c7c2d0c` (product options, security hardening): journey (product in two sizes, size on the order) / shop / security probe              | 29/29 · 5/5 · 22/22                                                                                                                                                                                                 |
| Staging: monitor.sh (healthy → shop stopped → recovered)                                                                                           | clean · 2 problems + alert email received · recovered                                                                                                                                                               |
| Release images (api, migrate, customer-web, seller-center)                                                                                         | built                                                                                                                                                                                                               |
| Volume check (5,010 products, 20,001 orders)                                                                                                       | all calls < 300 ms p95 at 20 concurrent, pages < 550 ms                                                                                                                                                             |

Volume check (`tools/testing/perf`, throwaway database, 5,010 products, 20,001 seller orders,
laptop): catalogue list/search/filters 73–107 ms sequential and ≤ 291 ms p95 at 20 concurrent
requests; order lists 9–13 ms (≤ 177 ms); order details ≤ 12 ms; server-rendered shop pages
77–158 ms (≤ 531 ms); staff dashboard metrics query 146 ms.

Not tested: physical Android/iOS devices (the app ran only as an iOS simulator development build), a real SMTP provider (deliverability, SPF/DKIM), a real
domain/TLS certificate, the cron schedule of `monitor.sh` on a real server (the script itself was
run on staging), load beyond one machine (single VPS design).

## Remaining issues, ranked

| Severity           | Issue                                                                                         | Impact / action                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Blocker (external) | No production server/domain, SMTP, legal facts or counsel review                              | Live checkout cannot be switched on; owner must provide them                                                                         |
| Medium (process)   | The app cannot check RC/NIF against official registers                                        | Approval now requires staff to confirm they saw both documents (audited) and a complete legal identity; the check itself stays human |
| Medium             | Mobile app not signed for the stores or tested on physical devices (iOS simulator build runs) | Launch on the web shop and Seller Center (both mobile-friendly); app later                                                           |
| Medium             | Off-site backup copy and uptime monitoring not configured                                     | Configure before go-live (VPS README §5)                                                                                             |
| Low                | Push and courier integrations untested against the real services; no SMS gateway              | Need the Expo project and a courier account; sellers call or use the WhatsApp link to confirm                                        |
| Low                | Rate limits are per API process (in memory)                                                   | Fine for the single-VPS design; revisit if scaling out                                                                               |

Fixed during this review: a signed-in password confirmation (change password, delete account)
had no lockout — wrong guesses now share sign-in's 5-tries/15-minute lock; removing a team member
now erases that account, so the address can be invited again; the monitor's email-outbox check could never alert (its database query
lacked the password and failed silently; now fixed and reports a failed check); Caddy capped app gallery/logo uploads at 2 MB (now 7 MB like main
photos); the restore runbook's `dropdb` could not authenticate (now passes the owner password);
deployed-shop assumed a multi-product catalogue and a fixed origin.

## Decision

**READY WITH LIMITATIONS** — the software, release images, migrations, proxy, email path,
backup/restore and the complete vendor ↔ client ↔ administrator workflow pass on a
production-like stack, with no open critical or high-severity code defects. Going live still
requires the external items in "Required configuration and external blockers" (server and domain
in Algeria, SMTP, company legal facts and counsel review), then `ATLAS_LIVE_CHECKOUT=true`. The
mobile app is not part of this launch.
