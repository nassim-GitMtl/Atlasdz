# Atlas DZ improvement pass — 2026-12-21

Scope: implementation and synthetic verification of the owner-authorized pack feature,
then follow-up to the linked Claude review. Live provider delivery and live database counts
are not independently verified. Evidence is from this run, under
`/private/tmp/atlas-improvement/output/playwright/`.

## Product direction

- Product: an Algeria-first marketplace where each shop prepares, delivers and collects payment.
- Character: practical, reassuring, direct.
- World: shop counters, product photography and delivery paperwork; retain navy, amber,
  Manrope and Noto Sans Arabic.
- Moments: real product photos and a legible per-shop order summary.
- Signature: seller responsibility, pack size and destination costs stay clear at purchase.

Product Design audit and UI UX Pro Max guide the work. The marketplace guidance is only
partially RTL compatible, so Arabic layouts receive explicit checks. The product-options
catalogue search did not yield relevant guidance; selector accessibility follows the skill's
general rules. Focused polish also follows Unslop by Damir Sokolovsky
([source](https://heydamir.design/unslop), CC BY 4.0).

## Evidence and findings

| Evidence                                                                | Finding                                                                       | Action                                                                                 |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `00-first-visit-location-prompt.png`                                    | Location blocks first-visit browsing                                          | Keep the existing location control; remove automatic interruption                      |
| `02-two-packs-added.png`, `04-pack-order.png`                           | Pack labels and prices must survive the complete order                        | Verified two packs, 2,400 DA items + 500 DA delivery, cancellation and reorder         |
| Phone checkout test                                                     | Bottom navigation intercepted the confirmation button                         | Move checkout controls above navigation and reserve content space                      |
| `06-mobile-pack-cart.png`                                               | Mobile pack choice and price                                                  | Verified; then fixed stale totals after guest-to-account merge                         |
| `07-seller-three-packs.png`                                             | Seller pack settings                                                          | Three packs, size 999 and packs-only saved; original synthetic offer restored          |
| `09-arabic-pack-phone.png`                                              | Arabic reflow                                                                 | RTL and 320px width passed with no horizontal overflow                                 |
| `10-seller-onboarding-before.png`                                       | Obsolete production-login message, decorative parcel, no selling steps        | Replace with concrete onboarding and current public pricing                            |
| `11-public-help-before.png`                                             | Help redirects visitors to login                                              | Add public FAQs; keep order cases authenticated                                        |
| `30-production-landscape-header.png`, `31-production-arabic-search.png` | Landscape header overlap and isolated Arabic search punctuation               | Responsive header rows; isolate and wrap the search term                               |
| `39-web-pack-suggestion.png`, `40-mobile-pack-suggestion.png`           | Pack prices lacked size; website suggestions clipped and inherited white text | Show pack size, restore dropdown visibility and text contrast; selection opens product |

## Claude review disposition

[Original review](https://claude.ai/artifact/Kd89XC4bSbtYJZ1AwCfrgx#df24acf1-035f).
It did not exercise checkout, the native app or seller dashboard. Live database/account/provider
findings have not been independently revalidated in this local pass.

| #   | Finding                               | Disposition                                                                                                                                                                                                                                                        |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Failed alerts                         | Order channels run independently with durable progress; failed WhatsApp sends retry. Log-only/test messages never replay automatically. Real credentials and delivery verification remain operational inputs. Push retains existing best-effort handling.          |
| 2   | Acceptance window                     | Current new-order default is 48 hours, without the former extra client-confirmation window. First seller reminder now starts after 2 hours. Historical deadlines unchanged.                                                                                        |
| 3   | Seller landing                        | Concrete selling steps, registration CTA and current plan prices. Public API exposes four price/limit fields only.                                                                                                                                                 |
| 4   | Legal placeholders                    | Owner-approved brand; missing facts omitted. Incomplete facts cannot be marked reviewed. Legal review remains required.                                                                                                                                            |
| 5   | Help behind login                     | Public FR/AR/EN FAQs; private cases remain authenticated. Owner declined to supply a public contact.                                                                                                                                                               |
| 6   | Missing wilayas                       | Reference tests verify 69 wilayas and 1,541 bilingual communes. Actual seller/courier coverage is separate; unsupported blanket delivery claims removed.                                                                                                           |
| 7   | Email-first checkout                  | Current sign-in accepts phone or email; guest checkout allows no email on web/mobile. Obsolete registration copy corrected.                                                                                                                                        |
| 8–9 | Thin/duplicate/multilingual inventory | Requires approved seller photos, descriptions and translations. Synthetic fixtures were not substituted into the live catalogue.                                                                                                                                   |
| 10  | Search                                | Bounded single-term title fallback within one edit, only when literal matches are empty, explicitly labeled similar. Category counts follow the query on web/mobile. Brand choices already use brand specs; inaccurate values require catalogue review.            |
| 11  | Buy box/options                       | Shared phone/desktop selection, quantity and pack prices; accurate labels, centime comparisons, stock checks and suggestions. Preparation stays distinct from transit; destination quote is authoritative. Existing photos are shared, without per-option mapping. |
| 12  | Question URL                          | Locale links merge existing parameters/fragments without a second question mark; regression tests cover nested destinations.                                                                                                                                       |
| 13  | Authenticity/photos                   | Blanket product-authenticity implications removed from legal template. Authenticity and image rights require supplier evidence.                                                                                                                                    |
| 14  | Shop trust/blocking                   | Blocking behind keyboard-accessible shop options. Existing verified badge explains identity-document check and date independently from product authenticity.                                                                                                       |
| 15  | Category overlap                      | Consolidation requires approved taxonomy and URL redirects; no destructive inventory migration.                                                                                                                                                                    |
| 16  | Phone home                            | COD visible before product sections; first-visit location choice optional on web/app. Tablet header and Arabic query wrapping checked explicitly.                                                                                                                  |
| 17  | Couriers                              | Integration paths exist; real accounts/rates and shipment verification remain operational inputs.                                                                                                                                                                  |
| 18  | Billing                               | Fee explanation now includes subscriptions/options/commissions. Explicit missing-payment-instructions state; no invented bank details.                                                                                                                             |
| 19  | Terms/password                        | Existing versioned seller-terms flow preserved; approved terms require business/legal review. Six-character customer/seller minimum is an explicit owner decision from 2026-12-11. Staff retain stronger policy and MFA.                                           |
| 20  | Preorder deposits                     | Existing owner-approved feature preserved; no new legal assurance or invented refund period. Approved policy remains needed.                                                                                                                                       |
| 21  | Seller dashboard                      | Local read-only audit: dashboard, offers, orders, Arabic notifications and billing; native/web pack editor persistence also verified.                                                                                                                              |
| 22  | Staff test account                    | Code enforces staff MFA and local/test-only synthetic access. Deployed role audit/removal requires account evidence; no real account deleted.                                                                                                                      |
| 23  | RLS                                   | Earlier repository audit found no anonymous/authenticated grants. This does not revalidate live configuration; no blanket RLS change that could break API access.                                                                                                  |
| 24  | Function paths/extensions             | Fixed search paths on 21 application functions, retaining invoker privileges and qualified object/extension calls. Existing public unaccent placement remains deployment-specific.                                                                                 |
| 25  | Cron secret                           | API tick requires the environment secret. Rotation and replacing any deployed plaintext cron job with secret-store lookup require deployment access. No secrets printed/copied.                                                                                    |
| 26  | FK indexes                            | Five full product/cart/wishlist/review lookup indexes complement partial storefront indexes. Remaining audit/configuration FK indexes require workload evidence.                                                                                                   |

## Verification and limits

- Catalogue 25/25 and commerce 57/57 (34 order + 23 cart/delivery/reference) integration checks pass after migrations 115–119 in disposable databases.
- API live-style COD journey and billing: 12/12, including simultaneous SMTP/WhatsApp outages, independent push and durable retry/deduplication; fake providers only.
- Focused API boundary/auth/channel checks: 36/36. Web 49/49, Seller Center 61/61, mobile 86/86, contracts 18/18 and catalogue 5/5 unit checks passed.
- Browser pack journey: guest → account → two packs → 2,900 DA test order → cancel → reorder. Native guest transfer totals and editor save/reload/restoration passed.
- Public help, shop options, search, onboarding and seller sections checked at 320/375/390/1280px; landscape and keyboard FAQ/shop disclosures checked. Screenshots: `/private/tmp/atlas-improvement/output/playwright/`.
- Reduced-motion loader verified stationary in React Native web. Uses React Native 0.88 [AccessibilityInfo](https://reactnative.dev/docs/0.88/accessibilityinfo); native settings still require device verification. App is explicitly light; text wrappers preserve native font scaling.
- Website/API production builds and Expo web/Android/iOS bundle exports passed. Production browser checks cover public pages, pack transfer, seller editor persistence/restoration, billing copy and autocomplete selection. Stock regressions cover a cheaper large pack without enough pieces, sold-out shops, preorder availability and matching catalogue price filters; the production browser check restored the synthetic offer afterward.
- Browser tests do not certify iOS/Android devices, VoiceOver/TalkBack, full WCAG conformance, live provider delivery or production performance. No real customer order, live message or account deletion performed. Deployment progress is recorded below.
- Owner identity is “Atlas DZ — Algérie”; registration/contact/returns/payment facts remain unverified. Legal pages remain awaiting review.

## Release (owner authorized 2026-12-21)

- Hosted migrations 115–119 applied through the migration-owner account with verified TLS;
  all 119 checksums match. Existing counts unchanged: 22 orders and 51 offers.
- Private pre-115 application-schema backup restored into a disposable local database.
  Local restore omitted Supabase-only `pg_attver` column metadata; the archive is unchanged.
- API and both websites promoted successfully; public readiness, catalogue, categories,
  safe seller plans, shop, help, search and seller onboarding return HTTP 200.
  Browser checks cover French/Arabic mobile help, payment FAQ, product controls and
  seller pricing; no console errors.

  | Service       | Release deployment                 | Previous deployment                |
  | ------------- | ---------------------------------- | ---------------------------------- |
  | API           | `dpl_Cyj8tXeRX5oxQjys9HS3CrJXXNsw` | `dpl_AtQ9b1znYrTMtESiWc8AaRNYuFKE` |
  | Shop          | `dpl_GBBiz8UwHHhyAoRise6ZdqdtkM6W` | `dpl_DFfyxjhEk9o7vLAnGyuNk2iuBZDu` |
  | Seller Center | `dpl_3zZ3vBnTRMSSDA6W5ZszTSDj3v87` | `dpl_8Pbz8F7nTbNKxotJPDY2dEzuawHz` |

- Android APK build uses the real API/shop addresses. Firebase client configuration is supplied
  through the EAS secret file variable `GOOGLE_SERVICES_JSON`, with a local-file fallback.
  Initial build failed on the missing uploaded file; corrected build succeeded:
  [EAS build](https://expo.dev/accounts/nams-dza/projects/atlas-dz/builds/8a26ed45-4d9e-4ef0-850f-4386e10b3380),
  Android package `dz.atlasdz.app`, version 1.0.0 (1), APK 101,548,660 bytes.
  Local artifact: `artifacts/atlas-dz-2026-12-21.apk` (ignored).
  APK signature verification passes; SHA-256:
  `7dc154cd87e78d490c97f6bdf0249d997e4499f6c1f630ca14449855642c4fdc`.
- Initial emulator update was rejected with `INSTALL_FAILED_UPDATE_INCOMPATIBLE`.
  Owner explicitly approved replacing that installation and clearing its local data.
  The verified APK is installed on `emulator-5554` (1.0.0 / versionCode 1), launches,
  loads live catalogue/product data, and handles a real public product URL in
  `dz.atlasdz.app/.MainActivity`. Android reports the shop domain **verified**;
  app process remains running with zero fatal startup/JavaScript errors.
  Server accounts/orders were not altered.
- Verified APK signing certificate configured as production `ANDROID_CERT_SHA256`;
  customer-site redeploy complete; public `/.well-known/assetlinks.json` returns HTTP 200
  with package `dz.atlasdz.app` and the verified APK certificate.
- EAS Expo Doctor: 19/20 checks pass; dependency-version check recommends updates to
  Expo 58.1.4, Router 58.1.1, screens 4.31.0, Metro runtime 58.0.19, notifications 58.1.12,
  secure-store 58.0.4, status-bar 58.0.6 and React Native 0.88.2. Tested versions are retained
  for this release; dependency updates require a separate validated build.
- Release source: `c620cf8`, pushed to `main` with release record `089d674`.
  [GitHub foundation-ci](https://github.com/nassim-GitMtl/Atlasdz/actions/runs/50925719551)
  and Vercel commit status pass. Staged gitleaks scan, mobile lint/typecheck and changed-file
  formatting pass. APK artifacts are excluded from Vercel uploads.
- Existing provider settings and checkout mode retained. Approved business policies,
  provider delivery, catalogue cleanup and physical-device checks remain open.
