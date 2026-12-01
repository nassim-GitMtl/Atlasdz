# App Store listing — atlas dz (iPhone)

Draft for App Store Connect, checked against what the app does today (2026-12-01). Nothing here
is published. Owner decisions: iPhone only (`supportsTablet: false`); the first builds go to
TestFlight, pointing at the Vercel test copy (no orders possible there). Items marked **[owner]**
are accounts or decisions only the owner has.

## Accounts and identifiers

- **[owner]** Apple Developer Program, $99 a year. Enrolling as an organisation shows the
  company as the seller and needs a D-U-N-S number; as an individual, the owner's legal name is
  shown. Payment needs a card that works internationally.
- **[owner]** Expo account (also needed for Android and push notifications).
- Bundle identifier `dz.atlasdz.app` (as on Android). It cannot change once the app exists.
- Encryption: the app only uses standard HTTPS, so `usesNonExemptEncryption: false` is set
  in `mobile/app.json` (no export compliance question on each upload).

## Store listing

Name ≤ 30, subtitle ≤ 30, promotional text ≤ 170, keywords ≤ 100 (comma-separated, no spaces
needed), description ≤ 4000. All texts below fit. **[owner]** If the name "atlas dz" is taken on
the App Store, choose an alternative (for example "atlas dz – Achats").

| Field            | Français                                                                                                                          | العربية                                                                             | English                                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Subtitle         | Paiement à la livraison                                                                                                           | الدفع عند الاستلام                                                                  | Cash on delivery in Algeria                                                                               |
| Promotional text | Commandez chez des vendeurs algériens et payez à la livraison. Frais de livraison affichés pour votre commune avant de commander. | اطلب من بائعين جزائريين وادفع عند الاستلام. تظهر رسوم التوصيل إلى بلديتك قبل الطلب. | Order from Algerian sellers and pay on delivery. The delivery fee to your commune shows before you order. |
| Keywords         | algérie,achat,livraison,paiement à la livraison,vendeurs,boutique,wilaya,commune,stop desk                                        | الجزائر,تسوق,توصيل,الدفع عند الاستلام,بائعين,ولاية                                  | algeria,shopping,delivery,cash on delivery,sellers,store,wilaya,commune,stop desk                         |

Description: the full descriptions of `PLAY-LISTING.md` (French, Arabic, English), with these
two lines added after "Avis laissés par des acheteurs…" (and their translations):

```text
• Notifications de commande sur votre téléphone, si vous les activez.
• Badge « Vendeur vérifié » quand l'équipe a contrôlé le registre du commerce et le NIF du vendeur.
```

```text
• إشعارات الطلبات على هاتفك، إذا فعّلتها.
• شارة «بائع موثّق» عندما يتحقق الفريق من السجل التجاري والرقم الجبائي للبائع.
```

```text
• Order notifications on your phone, if you turn them on.
• "Verified seller" badge when staff have checked the seller's trade register and tax number.
```

| Field              | Value                                                                   |
| ------------------ | ----------------------------------------------------------------------- |
| Primary language   | French; add Arabic and English localizations                            |
| Category           | Shopping                                                                |
| Support URL        | `https://<shop domain>/legal/mentions-legales` (contact details)        |
| Marketing URL      | **[owner]** `https://<shop domain>` (optional)                          |
| Privacy policy URL | `https://<shop domain>/legal/confidentialite`                           |
| Price              | Free; no in-app purchases                                               |
| Availability       | **[owner]** Algeria (add other countries only if sellers deliver there) |

## App Privacy (answers from the code)

- **Tracking:** none. No advertising or analytics SDK, so no App Tracking Transparency prompt.
- **Data collected, linked to the user, used for app functionality only:**
  - Contact info: name, email address, phone number, physical address (delivery contact).
  - User content: photos (sellers' product photos and logo), customer support messages, other
    user content (reviews, product questions).
  - Purchases: purchase history (orders).
  - Identifiers: user ID (the account).
- **[owner, with counsel]** Two items Apple's list does not name exactly: the push notification
  token (sent to Expo's push service, deleted with the account) and the IP addresses in
  security logs. Decide whether to declare them (for example under Identifiers or Other data).
- **Not collected:** location, contacts, financial or card data (cash on delivery), health,
  browsing history, diagnostics.

## Review readiness

- **Physical goods paid on delivery:** no in-app purchase is involved (App Review guideline
  3.1.5 covers physical goods sold outside in-app purchase).
- **Account deletion** in the app: Account → Delete my account (guideline 5.1.1(v)).
- **Sign in with Apple** is not required: the app has its own email sign-in only, no Google or
  Facebook login.
- **User content (guideline 1.2): a gap to close before review.** Staff can hide reviews and
  questions and anyone can report a product, but a reader cannot report a single review or
  question, and users cannot be blocked. Apple may ask for both.
- **Permissions:** camera (seller photos, asked when used; the French text is in
  `mobile/app.json`), photo library through the system picker, notifications (asked only when
  the user taps "Activer les notifications").
- **[owner]** App Review access: a test customer and a test seller account on the live server,
  given in App Store Connect → App Review Information. Review of the live listing needs the
  real server (.dz domain, hosted in Algeria); the test copy cannot take orders.

## Screenshots

iPhone 6.9-inch display, 1320 × 2868 portrait (2 to 10 per language). Take them from the iOS
build on a real iPhone or the iPhone 16 Pro Max simulator, with demo data, in French and Arabic.
No iPad screenshots are needed (iPhone only).

## Build and submit (owner accounts needed)

1. **[owner]** Expo: `npx eas-cli@latest login`, then `npx eas init` in `mobile/` (adds the
   project id; this also enables push notifications).
2. **[owner]** Apple Developer Program membership, and an App Store Connect API key (Users and
   Access → Integrations → App Store Connect API, role App Manager) so builds and uploads run
   without an interactive Apple login. EAS creates the signing certificate, provisioning
   profile and push key with it.
3. TestFlight build (test copy): `npx eas build -p ios --profile testflight`, then
   `npx eas submit -p ios --latest` (creates the App Store Connect app if needed and uploads the
   build). Internal testers (up to 100 App Store Connect users) can install it right away;
   external testers need Apple's beta review first.
4. Store build, once the real server exists: set `EXPO_PUBLIC_SHOP_URL` (production profile),
   `npx eas build -p ios --profile production`, `npx eas submit -p ios --latest`. The owner
   fills in this listing, privacy answers and review information, then submits for review in
   App Store Connect.
