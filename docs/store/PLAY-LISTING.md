# Google Play listing — atlas dz (Android)

Draft for the Play Console, checked against what the app does today (2026-11-30). Nothing here is
published: the owner creates the Play Console app, pastes these texts and uploads the build.
Items marked **[owner]** are decisions or accounts only the owner has.

## Store listing

Title ≤ 30, short description ≤ 80, full description ≤ 4000 characters (all within limits).

### Français

**Title:** atlas dz

**Short description:** Achetez à des vendeurs algériens et payez à la livraison dans votre commune.

**Full description:**

```text
atlas dz réunit des vendeurs algériens enregistrés dans une seule application. Vous commandez chez eux et vous payez à la livraison.

• Parcourez les produits par catégorie et cherchez par nom.
• Choisissez votre wilaya et votre commune : les frais de livraison de chaque vendeur s'affichent avant de commander.
• Paiement à la livraison : rien n'est payé dans l'application.
• Retrait au bureau du transporteur (stop desk) quand le vendeur le propose dans votre wilaya.
• Suivez vos commandes : acceptation, préparation, expédition, et l'étape indiquée par le transporteur quand le vendeur l'a relié.
• Avis laissés par des acheteurs qui ont reçu le produit.
• Français, arabe et anglais.

Vous vendez ? Le mode vendeur sert à traiter les commandes, gérer vos offres et codes promo, régler vos tarifs de livraison par wilaya et commune, et confirmer une commande par WhatsApp depuis votre propre téléphone. L'espace vendeur web permet en plus de créer le colis chez votre transporteur (Yalidine ou EcoTrack).

atlas dz ne vend rien lui-même : chaque commande est préparée, livrée et encaissée par le vendeur.
```

### العربية

**Title:** atlas dz

**Short description:** اشترِ من بائعين جزائريين وادفع عند الاستلام في بلديتك.

**Full description:**

```text
يجمع atlas dz بائعين جزائريين مسجلين في تطبيق واحد. تطلب منهم وتدفع عند الاستلام.

• تصفّح المنتجات حسب الفئة وابحث بالاسم.
• اختر ولايتك وبلديتك: تظهر رسوم توصيل كل بائع قبل الطلب.
• الدفع عند الاستلام: لا يُدفع أي شيء داخل التطبيق.
• الاستلام من مكتب شركة التوصيل (stop desk) عندما يقترحه البائع في ولايتك.
• تابع طلباتك: القبول، التحضير، الشحن، والمرحلة التي تعلنها شركة التوصيل عندما يربطها البائع.
• آراء يتركها مشترون استلموا المنتج.
• الفرنسية والعربية والإنجليزية.

هل تبيع؟ وضع البائع لمعالجة الطلبات، وإدارة عروضك ورموز التخفيض، وضبط أسعار التوصيل حسب الولاية والبلدية، وتأكيد الطلب عبر واتساب من هاتفك. وتتيح مساحة البائع على الويب أيضًا إنشاء الطرد لدى شركة التوصيل (Yalidine أو EcoTrack).

لا يبيع atlas dz أي شيء بنفسه: يحضّر البائع كل طلب ويوصله ويستلم ثمنه.
```

### English

**Title:** atlas dz

**Short description:** Buy from Algerian sellers and pay on delivery in your commune.

**Full description:**

```text
atlas dz brings registered Algerian sellers together in one app. You order from them and pay on delivery.

• Browse products by category and search by name.
• Pick your wilaya and commune: each seller's delivery fee shows before you order.
• Cash on delivery: nothing is paid in the app.
• Pickup at the courier's office (stop desk) where the seller offers it in your wilaya.
• Follow your orders: accepted, being prepared, shipped, and the courier's stage when the seller has connected it.
• Reviews from buyers who received the product.
• French, Arabic and English.

Selling? Seller mode handles orders, your offers and discount codes, delivery rates by wilaya and commune, and confirming an order on WhatsApp from your own phone. The web seller space also creates the parcel with your courier (Yalidine or EcoTrack).

atlas dz sells nothing itself: each order is prepared, delivered and collected by its seller.
```

## Store settings

| Field            | Value                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| App category     | Shopping                                                                                                |
| Tags             | Shopping, marketplace                                                                                   |
| Contact email    | **[owner]** a support address on the shop domain                                                        |
| Website          | **[owner]** `https://<shop domain>` (.dz, hosted in Algeria)                                            |
| Privacy policy   | `https://<shop domain>/legal/confidentialite` (exists; FR/AR; filled from the operator's legal details) |
| Default language | French (fr-FR); add Arabic and English listings                                                         |
| Ads              | No ads                                                                                                  |
| Target audience  | 18+ recommended (purchases with cash on delivery) **[owner]**                                           |

## Data safety (answers from the code)

- **Data collected:** email address, name, phone number, postal address (delivery contact),
  purchase history (orders), user-generated content (reviews, questions, support messages,
  sellers' product photos and logo), technical security logs (may include IP addresses), and a
  push notification token (device ID) when the user turns on order notifications.
- **Shared with third parties:** the delivery contact (name, phone, address, commune) and the
  ordered items go to the seller of the order, to deliver it (app functionality). The push token
  and the notification text go to Expo's push service (a service provider). Nothing is sold.
- **Not collected:** precise or approximate location, contacts, financial or card data (cash on
  delivery), health, browsing history outside the app. No analytics or advertising SDK.
- **Security:** data encrypted in transit (HTTPS only in store builds); passwords stored as
  one-way hashes.
- **Deletion:** users can delete their account in the app (Account → Delete my account) and on
  the website (Mon compte). Orders are kept as long as commercial records require (policy text).
- **Photos:** the app asks for the camera only when a seller takes a product photo; the gallery
  uses Android's system photo picker (no storage permission).

## Permissions in the store build

`INTERNET`, `CAMERA` (seller photos, asked when used), `VIBRATE`, `POST_NOTIFICATIONS` (asked
only when the user taps "Activer les notifications"). Blocked in `app.config.ts`:
storage and media reads (the system photo picker needs none), microphone, and "display over
other apps" (development menu only). No photo/video permission declaration is needed.

## Content rating questionnaire (IARC)

Shopping marketplace; users can buy physical goods (cash on delivery, no in-app payment); user
content (reviews, questions) is shown publicly with the product; no violence, gambling, or
user-to-user chat beyond order support.

## App access for review

Shop browsing works without an account. For the seller mode the reviewer needs a seller login:
**[owner]** create a test seller account on the live platform and give its credentials in Play
Console → App access.

## Build and submit (owner accounts needed)

1. **[owner]** Expo account: `npx eas login`, then `npx eas init` in `mobile/` (adds the project id).
2. Set the shop address in `eas.json` (`EXPO_PUBLIC_SHOP_URL`, both profiles). A store build
   refuses the placeholder.
3. Test build: `npx eas build -p android --profile preview` (APK to install on a phone).
4. Store build: `npx eas build -p android --profile production` (app bundle; version code
   incremented by EAS). EAS keeps the upload key; Play App Signing holds the app signing key.
5. **[owner]** Play Console: create the app (package `dz.atlasdz.app`: permanent once
   published), fill this listing, data safety, content rating, target audience, app access.
6. **[owner]** A Play service account JSON as `mobile/play-service-account.json` (git-ignored),
   then `npx eas submit -p android --profile production`: uploads to the internal testing
   track as a draft. Promotion to production is done by the owner in Play Console.

## Graphics (`docs/store/graphics/`)

| File                               | Play field                                  | Size                                   |
| ---------------------------------- | ------------------------------------------- | -------------------------------------- |
| `icon-512.png`                     | App icon                                    | 512×512, from `mobile/assets/icon.png` |
| `feature-graphic-1024x500.png`     | Feature graphic                             | 1024×500                               |
| `fr/01…05-*.png`, `ar/01…05-*.png` | Phone screenshots (French, Arabic listings) | 1080×1920                              |

Screenshots: catalogue, product, cart, an order, seller dashboard, with the synthetic demo
data. They are drafts made from the app's web version (`node tools/store/graphics.mjs <repo>`
with the local stack running): the web version only partly mirrors right-to-left layouts, so
take the final ones, Arabic especially, from the Android build on a phone (Play accepts 2–8).
