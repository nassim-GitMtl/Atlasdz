# Test copy on Vercel + Supabase

A public **test/demo** copy of Atlas DZ, not the real marketplace. Law 18-05 (art. 8) and the
personal-data rules (18-07) require the live site to be hosted in Algeria, and Vercel's Hobby plan
excludes commercial use, so this copy has: fictional catalogue data only, cash-on-delivery checkout
off (`ATLAS_LIVE_CHECKOUT=false`), no payments. The real launch stays on an Algerian server with
`infra/release/vps`.

| Part          | Where                                                                   |
| ------------- | ----------------------------------------------------------------------- |
| Shop          | https://atlas-dz-shop.vercel.app (Vercel project `atlas-dz-shop`)       |
| Seller Center | https://atlas-dz-vendeur.vercel.app (Vercel project `atlas-dz-vendeur`) |
| API           | https://atlas-dz-api.vercel.app (Vercel project `atlas-dz-api`)         |
| Database      | Supabase project `atlas-dz-test` (`blybxnrgrwpzayyjpcof`, Paris)        |

## How it differs from the VPS

- **API as one function** (`apps/api/src/vercel.ts`, `apps/api/api/index.js`, `apps/api/vercel.json`):
  the Nest app is built once per instance; no timers run between requests.
- **Background work** (order emails, seller reminders, order expiry when live checkout is on) runs
  on `POST /internal/tick`, called every minute by Supabase `pg_cron` + `pg_net` (job
  `atlas-tick`) with a bearer token. The token is in the Vercel variable `CRON_SECRET` and in the
  private table `deploy.scheduler_secret` (readable by the database admin only, not by the API role).
- **Photos in the database** (`platform.media_files`, migration 000049) instead of a disk; the VPS
  still uses its disk. Free Supabase holds 500 MB (about a thousand product photos). Vercel limits
  a request body to 4.5 MB, so photos above that cannot be uploaded here (the VPS takes 5 MB).
- **Database roles** as on the VPS: `atlas_owner` (migrations) and `atlas_app` (API, data only),
  through the Supabase pooler with TLS verified against Supabase's CA (`DATABASE_CA`).
- **The whole API has a public domain** (on the VPS, Caddy hides staff paths). Staff and seller
  routes still require their sessions and two-step sign-in.
- **Security headers** come from `next.config.ts` (web) and the API itself, the same values as
  the VPS proxy.

## Pilot: test orders with friends (2026-12-02)

`ATLAS_PILOT_CHECKOUT=true` on the API and shop projects opens ordering to any registered
account, from shops created by real accounts (the built-in demo shops cannot be ordered). Every
order is a **test order**: no payment, no delivery promise, `NOT_APPLICABLE_TEST` in the
database, "Test" for staff and sellers, never sent to a courier, expired after 24 h without an
answer. A banner on every shop page asks testers to use made-up details. Real cash on delivery
(`ATLAS_LIVE_CHECKOUT`) stays for the server in Algeria (hosting law); the API refuses to run
both. To stop the pilot: remove the variable from both projects and redeploy them.

**Switches on the test copy (2026-12-02):** `ATLAS_MFA_REQUIRED=false` on the API (sellers and
staff sign in with their password only; the default everywhere else is on) and no
`ATLAS_SELLER_LEGAL_REQUIRED` (simple seller sign-up). The built-in demo shops are suspended
there so every listed product can be ordered (`UPDATE sellers.sellers SET status='APPROVED'`
for `is_synthetic` sellers brings them back).

**Real orders on the test copy (owner decision, 2026-12-02):** `ATLAS_LIVE_CHECKOUT=true` on the
API, shop and Seller Center: real cash-on-delivery orders for the trial with friends and
colleagues (the pilot variable is removed). Checkout asks name, phone, wilaya and commune only;
the commune chosen once (header "Livrer à", product page or checkout) is kept in the
`atlas_commune` cookie. The launch itself still belongs on the server in Algeria (law 18-05).

## Not working yet

- **Email**: no mail provider is set (`SMTP_URL`), so confirmation and password emails are not sent.
  Account sign-up therefore cannot be completed. Add an SMTP provider's URL to the API project and
  redeploy to enable it.
- The mobile app is not built against this copy.

## Secrets

Generated on the owner's Mac in `~/atlas-vercel` (never in the repository): database passwords,
identity key, scheduler token, server-action keys, Supabase CA. Vercel stores the secret variables
as "sensitive" (write-only).

## Redeploy

From any folder outside the repository root (the repository pins Node 24 for npm):

```sh
VERCEL_ORG_ID=team_ZvQC39RKdk1QPwojfSOUfr7W VERCEL_PROJECT_ID=<project id> \
  npx vercel@latest deploy --cwd /path/to/Amazon --prod --yes
```

Project ids: API `prj_O3ds18nomttU1agy7uNUNtn6pH5U`, shop `prj_NcsU3BqexR0XSfOfUmmOqa8HVHKt`,
Seller Center `prj_ZesrM2oMDY98opHQgXuoZaP2JKop`. The shop project also redeploys by itself on
every push to `main` (GitHub integration); the API and Seller Center only when deployed by hand.
Checkout stays off, but delivery settings are open (`deliverySettingsWithoutCheckout` in
`apps/api/src/vercel.ts`, "preview" mode): any shop, demo or real, approved or awaiting review,
sets rates and stop-desk fees; product pages show the fees; quotes and orders are still refused.
New migrations: run `node dist/cli.js migrate`
in `packages/database` with the `atlas_owner` URL (pooler port 5432) and
`NODE_EXTRA_CA_CERTS=~/atlas-vercel/supabase-ca.pem`. `.vercelignore` keeps `.env*`, secrets and
local data out of every upload.

## Administrator and staff

Two levels (migration 000058): the **administrator** (`PLATFORM_ADMIN`) has every staff power
and manages the team; **staff members** (`MARKETPLACE_STAFF`) do the approval work only. The
owner creates the administrator with `tools/deployment/test-copy-create-staff.mjs` (password
typed in the terminal, read from stdin), signs in to the Seller Center and enrolls an
authenticator app, then invites staff from **Équipe Atlas** (`/admin/staff`): a one-time link
(7 days) to send to each member.

One account can hold every space: given an existing account's address and **its** password,
the script adds the administrator role to it; the seller sign-up with that address and password
adds a shop to it. The Seller Center then asks "Administration Atlas" or "Ma boutique" after the
password (each needs the authenticator code) and offers a switch in the header; the shop always
signs the account in as a customer.

No email service on the test copy: "forgot password" links are not delivered. The owner sets a
new password with `tools/deployment/test-copy-reset-password.mjs <email>` (typed in the
terminal, read from stdin): the app's own reset runs (password rules, lockout cleared, every
open session signed out).
