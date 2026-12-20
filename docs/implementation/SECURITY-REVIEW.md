# Security review — 20 December 2026 (update)

Scope: everything added since 29 November (187 commits): seller and admin spaces in the app, app
links, release builds, marketing, deals, delivery history, bulk import, shipping offices, the
Vercel + Supabase test copy. Evidence labels as below; **TEST COPY** = attacked from outside the
Vercel test copy (read-only, one synthetic guest account).

| Area                                           | What was checked                                                                                                                                            | Result                                                                                                                                                                                                        |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Secrets                                        | gitleaks on the whole git history; source and native folders; the Android JS bundle                                                                         | Clean. One made-up test password ignored (`.gitleaksignore`). `google-services.json` is not in git (its Firebase key ships in the app by design)                                                              |
| Dependencies                                   | `pnpm audit`, `npm audit` (mobile)                                                                                                                          | Only build tools (ESLint, Expo CLI, Terser): cross-spawn (Windows only), minimatch, semver. Nothing in the running apps                                                                                       |
| Database                                       | Supabase security advisor, grants                                                                                                                           | No table reachable through Supabase's public API (no grants to anon/authenticated, nothing in `public`). 20 trigger functions without a fixed `search_path` (not SECURITY DEFINER; low)                       |
| One account reading or changing another's data | **TEST** new sweep in `live-checkout`: a second client and a second shop call all 131 routes that take an id with 41 ids owned by the first client and shop | 0 leaks, 0 rows changed. Bodies are empty, so writes stop at validation; field-level writes stay covered by the 145 existing refusal checks                                                                   |
| Role escalation                                | **TEST** a client on every shop and staff route, a shop on every staff route                                                                                | All refused (no 2xx, no 422)                                                                                                                                                                                  |
| Outside attack                                 | **TEST COPY** `probe.mjs` (HTTPS, headers, CSP nonces, XSS, CORS, CSRF, debug, staff API, validation, SQL, reset links, sign-in throttling, exposed files)  | 23/23                                                                                                                                                                                                         |
| Web code                                       | open redirects (`next` allow-list), JSON-LD escaping, uploads (magic bytes, re-encode, pixel cap, 5 MB), maps links (Google Maps only), pixel ids validated | No issue                                                                                                                                                                                                      |
| Android app                                    | APK manifest, bundle, storage                                                                                                                               | Not debuggable, no cleartext traffic, token in Keystore (excluded from backups), only drafts in plain storage, deep links map to fixed screens, admin and shop screens guarded by account type and by the API |
| iPhone app                                     | Info.plist                                                                                                                                                  | `NSAllowsArbitraryLoads` false, token in Keychain                                                                                                                                                             |

Fixed: public sponsored-ad clicks (300/min) and page-speed reports (600/min) are capped per
address; they had no limit.

Remaining (accepted or owner):

- Sign-in throttling lives in memory: one server (the Algerian VPS) is fine; on Vercel each
  instance counts alone. The database lockout (5 wrong passwords → 15 min) holds everywhere.
- Marketing on by default without consent (owner decision, 2026-12-20; law 18-07 risk accepted).
- Restrict the Firebase key in Google Cloud to the Android app (package + signing SHA-1).
- Vercel's own bot protection briefly challenged this machine after the probe (about 5 min).
- An independent penetration test before scaling up is still recommended.

# Security review — 29 November 2026

Scope: the whole Atlas DZ platform (API, shop, Seller Center incl. staff pages, mobile app,
database, deployment files) at commit `2cfdfcc` and later, tested on the production-like staging
stack (same images, Caddy proxy, HTTPS, PostgreSQL). Evidence is labelled:
**CODE** (read in the source), **TEST** (automated test in the repo), **STAGING** (attacked from
outside the running staging stack with `tools/testing/security/probe.mjs` or a browser).

Not covered: a real domain and certificate, a real mail provider, physical phones, and an
independent penetration test (recommended before scaling up).

## Result

No critical or high-severity issue was found. Two medium issues were fixed (vulnerable Next.js,
inline scripts allowed by the page policy) and three low ones were improved. One low,
development-only advisory remains.

| #   | Severity | Finding                                                                                                                          | Status                                                                                    |
| --- | -------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1   | Medium   | Next.js 16.4.3 had 7 published advisories, incl. cross-client response disclosure on self-hosted Next.js                         | **Fixed**: 16.4.6 in both web apps                                                        |
| 2   | Medium   | Page Content Security Policy allowed inline scripts (`script-src 'unsafe-inline'`), weakening XSS protection                     | **Fixed**: a new random nonce per response; only Next.js's own scripts carry it           |
| 3   | Low      | No alert on password guessing or scanning                                                                                        | **Fixed**: monitor emails on refused sign-ins (audit log) and 403/429 bursts at the proxy |
| 4   | Low      | API and web apps also listened on the server's loopback (127.0.0.1:3100–3102), a way around the proxy for anything on the server | **Fixed**: only Caddy has ports on the VPS                                                |
| 5   | Info     | Unused packages (`class-validator`, `class-transformer`, a no-op validation pipe, `tsx` in the database package)                 | **Removed**                                                                               |
| 6   | Low      | `minimatch` advisory (denial of service with crafted glob patterns) in ESLint                                                    | **Accepted**: development tool only, never in the images or the app                       |
| 7   | Low      | Styles may be inline (`style-src 'unsafe-inline'`), needed by React style attributes                                             | Accepted: styles cannot run code                                                          |
| 8   | Low      | Invitation and guest "choose your password" links last 7 days (one use, stored hashed)                                           | Accepted; can be shortened to 72 h if preferred                                           |
| 9   | Info     | Rate limits are kept in the API process memory                                                                                   | Fine for the single-server design; use a shared store before adding API replicas          |

## Your checklist

| Item                                | Status                                                                                                                                                                                                                                                               | Evidence                                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Proper authentication               | Passwords + email confirmation; sellers and staff cannot sign in without an authenticator code (TOTP, each code usable once); staff routes and most seller routes also check it explicitly; every route declares who may call it; sessions can be listed and revoked | CODE, TEST (route-access inventory of 128 handlers), STAGING journey                                                  |
| Hide API keys                       | No secret in the code, the git history or the app bundle; production secrets are generated on the server and read from files                                                                                                                                         | gitleaks: 0 in 89 commits; 0 in the working tree outside dependency/build caches; the app only embeds two public URLs |
| Secure the database                 | Not reachable from outside (no port); the API uses a limited role (no schema changes); encrypted connection required in production; daily backups with a tested restore                                                                                              | CODE (compose, init-db.sh, release-env.mjs), STAGING restore drill                                                    |
| Enforce HTTPS                       | HTTP → HTTPS redirect, HSTS one year, HTTPS-only origins enforced at startup                                                                                                                                                                                         | STAGING (308 redirect, headers)                                                                                       |
| Hash passwords                      | scrypt (N=2^15, r=8, p=1) with a random salt; constant-time comparison                                                                                                                                                                                               | CODE                                                                                                                  |
| Validate forms server-side          | Every route validates with strict schemas; unknown fields are refused                                                                                                                                                                                                | TEST; STAGING (a client-chosen price → 422)                                                                           |
| Protect against XSS                 | React escaping; structured data escaped; nonce-based policy; uploads re-encoded                                                                                                                                                                                      | STAGING (search payload not reflected; 41 script tags all signed; 0 policy violations in a browser)                   |
| Log and monitor suspicious activity | Audit log of sign-ins (incl. refused), staff actions and account changes; new alerts on guessing and scanning                                                                                                                                                        | STAGING (forced 5 failed sign-ins → alert email received)                                                             |
| Lock down admin routes              | Staff API is not exposed to the internet at all; inside the network it answers 401/403 to anyone without a staff permission and MFA; staff pages redirect to sign-in                                                                                                 | STAGING (public 404; internal 401 anonymous / 403 customer on 5 staff endpoints)                                      |
| Parameterized queries               | All SQL uses `$1` parameters; the few composed queries only join constants                                                                                                                                                                                           | CODE; STAGING (SQL-like input → no error, no data)                                                                    |
| Check environment variables         | Production refuses to start without HTTPS origins, 32-byte keys, database TLS, `NODE_ENV=production`, and with any test/payment switch on                                                                                                                            | CODE (release-env.mjs + its tests)                                                                                    |
| Rate limiting                       | Sign-in 30/min per client and 10/15 min per email; account lock after 5 wrong passwords (also for password confirmations); limits on registration, reset, uploads, all signed-in routes                                                                              | STAGING (429 at the 31st attempt), TEST                                                                               |
| Restrict CORS                       | Exact allow-list of the platform's own origins                                                                                                                                                                                                                       | STAGING (foreign origin refused, shop allowed)                                                                        |
| Security headers                    | HSTS, `nosniff`, `X-Frame-Options: DENY`, referrer and permissions policies, CSP; no `Server`/`X-Powered-By`                                                                                                                                                         | STAGING (shop, Seller Center, API)                                                                                    |
| Secure session cookies              | `HttpOnly`, `Secure`, `SameSite=Lax` (shop) / `Strict` (Seller Center)                                                                                                                                                                                               | STAGING (checked in the browser after real sign-ins)                                                                  |
| CSRF protection                     | Server actions reject foreign origins (plus an explicit origin check in the Seller Center); the API uses bearer tokens, not cookies                                                                                                                                  | STAGING (foreign post refused before reaching the action)                                                             |
| Password reset links expire         | 30 minutes, one use, stored hashed, 5 per hour per account; a reset signs out every session                                                                                                                                                                          | CODE; STAGING (made-up token refused; known and unknown emails answer the same)                                       |
| Restrict uploads                    | JPEG/PNG/WebP recognised by their bytes (not the declared type), 5 MB, pixel limit, re-encoded to WebP with metadata (GPS) removed; proxy refuses larger bodies                                                                                                      | TEST (SVG disguised as an image → 415); STAGING (3 MB / 8 MB → 413)                                                   |
| Verify prices and payments          | Prices, delivery fees and discounts are computed on the server at quote time and re-checked when the order is placed; clients cannot send prices; cash on delivery only — online payments are switched off and refused in production                                 | TEST (changed terms refused; one-use code under concurrency), STAGING                                                 |
| Disable debug mode                  | Production builds; test sign-in endpoint absent; errors are generic (no stack traces)                                                                                                                                                                                | STAGING                                                                                                               |
| Update vulnerable dependencies      | Next.js upgraded; audit 8 → 1 (development-only)                                                                                                                                                                                                                     | `pnpm audit`                                                                                                          |
| Remove unused packages              | 3 removed; the rest are required (some only as peers or commands)                                                                                                                                                                                                    | script + review                                                                                                       |
| Check for exposed files             | 26 sensitive paths per domain (env, git, sources, backups, traversal attempts) and source maps: none served                                                                                                                                                          | STAGING                                                                                                               |
| Scan git history for secrets        | 0 findings in 89 commits                                                                                                                                                                                                                                             | gitleaks 8.30.1                                                                                                       |
| Revoke and replace compromised keys | Nothing to revoke: no key was ever committed, and production keys do not exist yet (created on the server by `setup.sh`). If a secret was ever pasted elsewhere (chat, screenshot), regenerate it on the server                                                      | —                                                                                                                     |
| Thorough review and tests           | This document                                                                                                                                                                                                                                                        | below                                                                                                                 |

## Tests run

- `tools/testing/security/probe.mjs` against staging: **22/22**.
- Staging browser journey (vendor → staff → buyer, with the cookie check): **28/28**; shop checks
  under the production policy **5/5**; policy scan of 8 pages: **0 violations**, all interactive.
- Monitor: forced failed sign-ins and refused requests → alert email received.
- Automated: API unit 74/74, API integration 24/24, commerce integration 46/46, Seller Center
  unit 34/34, shop unit 23/23, local end-to-end 15/15.

## Before going live (owner)

- Generate production secrets on the server only (`infra/release/vps/setup.sh`); never copy them
  into chats, tickets or the repository.
- Set `ALERT_EMAIL` and a working mail provider (SPF/DKIM) so alerts reach you.
- Off-site backup copies and an external uptime check (VPS README §5).
- Re-run the probe against the real domains (without `NODE_TLS_REJECT_UNAUTHORIZED`).
- Consider an independent penetration test once real traffic grows.

## Re-running

```sh
gitleaks git --redact .                       # git history
npx pnpm@11.19.0 audit                        # dependencies (and `npm audit` in mobile/)
SHOP=https://<shop> SELLER=https://<seller> HTTP_SHOP=http://<shop> node tools/testing/security/probe.mjs
```
