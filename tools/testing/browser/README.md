# Browser end-to-end and accessibility checks

Drives the real local apps (customer 3001, Seller Center 3002, API 3003) in headless Chromium at
phone width: customer signup → email verification → account → legal pages → password reset →
guest checkout (email only, then the set-password link) → rating a delivered item on the order
page → cart without an account (email asked at checkout) → pre-order bought with the accepted
delay; seller signup → authenticator enrollment → staff approval → admin page.
`ATLAS_E2E_SHOP_ONLY=1` stops before Seller Center (agent browser access to it needs approval). Every page is scanned
with axe (WCAG 2 A/AA) and checked for horizontal scrolling.

```sh
# 1. Start the local stack as in docs/implementation/LOCAL-TESTING.md, with the API log in a file:
ATLAS_LOCAL_ACCOUNTS=true ATLAS_LOCAL_CHECKOUT=true node --env-file=../../.env.local \
  dist/local-main.js > /tmp/atlas-local-api.log 2>&1   # from apps/api
# 2. In a scratch directory outside the repo:
npm i playwright@1.56.1 @axe-core/playwright@4.10.2 && npx playwright install chromium
cp /path/to/repo/tools/testing/browser/e2e.mjs . && ATLAS_API_LOG=/tmp/atlas-local-api.log node e2e.mjs
```

Result on 2026-11-15 (shop only): 10/10 pass, 0 accessibility/layout findings. The API allows 20
sign-ups per hour per address: restart the local API between many runs.

## Installable app (PWA) check

`pwa.mjs` checks both apps as installable phone apps under the production CSP: manifest and
icons, service worker in control, Chrome's installability check, the French/Arabic offline page
and the iPhone "Add to Home Screen" steps (with an axe scan). Same setup as above, then:

```sh
cp /path/to/repo/tools/testing/browser/pwa.mjs . && node pwa.mjs
```

Result on 2026-11-13: 10/10 checks pass for the shop and Seller Center.

## Android app journey (mobile/)

`mobile-app.mjs` drives the app's web build at phone size against the local API: browse, search,
sign-in prompt, registration, cart, account and Arabic switch, favorites, recently viewed and the
seller's shop page, then, as the local demo customer (local checkout is limited to it): checkout
→ order → help request with a seller reply → reorder → cancel → orders list, a second order
delivered through the seller API and rated in the app (then read on the product page), similar
products, saved address, connected devices and notifications. Both journeys restock the demo
seller's offers first (repeated runs use stock up); the seller journey leaves one offer at 2 so
the dashboard's stock alert shows. It gives the local demo seller one synthetic delivery
destination if it has none.

`mobile-seller.mjs` runs seller mode as the local demo seller: dashboard after a restart in
seller mode; an order (placed by the demo customer through the API) accepted → prepared →
shipped with a tracking number → delivered; a reply to the customer's review; order search, the delivery slip, the sales chart
(after the customer confirms receipt) and the stock alert; the customer's question answered; an offer edited;
a new product submitted (with characteristics and an English title), approved through the local
staff session, given a main and an extra photo from the file picker and an offer, then shown with
its characteristics in French and English; a commune delivery rate; a discount code created (a
duplicate refused, then disabled); finished orders paged 100 older at a time; a team member invited, then removed;
notifications; sign-out.

`seller-legal.mjs` (Seller Center, shop, app): the demo seller fills its legal identity
(law 18-05: register, NIF, address, contacts); an invalid NIF is refused with the typed values
kept; the shop and app store pages show it.

`questions.mjs` (shop, Seller Center, app): a customer asks on a product page, the demo seller
answers in Seller Center, the shop and the app show it, staff hide the question.

`reports.mjs` (shop, app, Seller Center): signed-out visitors are asked to sign in; customers
report a product from the shop and the app; staff see the grouped reasons and details on
/admin/reports and the dashboard, then dismiss them (the product stays on sale).

`password-change.mjs` (shop, Seller Center, app): a customer, a staff account and an app customer
change their password while signed in (mismatch and wrong-password errors shown); the old
password stops working and the new one signs in.

`delivery-days.mjs` (Seller Center, shop, app): the demo seller states 2–4 days for the test
destination; the shop delivery estimate and the app checkout show it next to the fee with the
"stated by the seller" note. Clears the days (and any cart line it added) at the end.

`stop-desk-checkout.mjs` (shop, API): with only the demo product in the cart and the demo seller
offering stop desk in one wilaya, checkout offers office pickup at the seller's fee and the API
prices the summary with it. Restores the cart and the seller's rate; places no order.

`couriers.mjs` (Seller Center, API): the Delivery page offers Yalidine and EcoTrack with a masked
token field (FR and AR), a host outside `ecotrack.dz` is refused before anything is sent, and a
test order never offers a courier parcel. No request reaches a real courier.

`proposal-photos.mjs` (Seller Center, API): the demo seller proposes a product, adds a photo
from its card (shown as the main photo), the demo admin sees it read-only while reviewing, the
seller removes it. The test proposal is refused at the end.

`link-previews.mjs` (shop, API; no browser needed, run with the shop's `CUSTOMER_WEB_ORIGIN`
set): a product, a store and the home page fetched like WhatsApp's and Facebook's crawlers carry
Open Graph tags (price line, absolute image) and the image loads as JPEG/PNG under 600 KB.

`share-buttons.mjs` (shop with `CUSTOMER_WEB_ORIGIN`, app web export, API): product and store
pages link to WhatsApp and Facebook with their canonical address in the reader's language,
"Partager" copies the link without a share sheet, the bar fits 360 px, and the app's store
screen shares the store page.

`verified-seller.mjs` (shop, app web export, API, local database; run with
`node --env-file=.env.local verified-seller.mjs <repo>`): a temporary register + NIF check on a
seller shows "Vendeur vérifié" with its meaning on the shop store page, its offers and the app
store screen; a check of other values shows nothing, and the demo seller's account page says
the badge is hidden (then shown). The row is removed at the end. The staff
panel needs a real staff login with MFA; its API flow is in the integration test.

`proposal-photos.mjs` (Seller Center, API; run with `<repo> <output dir>`): the new-product
form requires a main photo and sends it with the proposal; a proposal without photo is flagged
for the seller, its Approve button is off for staff and the API refuses it (422). The test
proposals are refused at the end.

`staff-levels.mjs` (Seller Center, API, local database; run with
`node --env-file=.env.local staff-levels.mjs <repo> <output dir>`): an administrator made with
the operator command signs in with an authenticator code, invites a team member and gets a
one-time link; the member sets a password, signs in, sees only the approval tools and is
refused the administrator's pages; once removed, the member's access ends.

`one-account.mjs` (Seller Center, shop, API, local database; the shop started without
`CUSTOMER_WEB_ORIGIN`, which requires HTTPS for forms): a shop account becomes administrator with
its own password, opens a shop with the same address, chooses its space at sign-in, switches
between administration and the shop with a new code, and signs in to the shop as a customer.

`orders-desk.mjs` (Seller Center, API; demo staff login): the staff orders desk lists orders
from every shop, filters (closed) and searches by reference (a too-short search is explained),
opens an order with its items, buyer details and history; a seller cannot open it.

`admin-dashboard.mjs` (Seller Center, API, local database; run with
`node --env-file=.env.local admin-dashboard.mjs <repo> <output dir>`): an administrator signs in
with an authenticator code; the dashboard's to-do cards match the database and link to each
queue, the menu shows the same counts, the trends switch between 30 and 7 days with tables, and
seller performance shows on the sellers list and on a seller's page.

`print-order.mjs` (shop, Seller Center): the demo customer places a test order through the API;
the shop order page opens the printable summary (seller legal identity recorded at order time,
lines, totals, no site chrome) and the seller opens its parcel copy. Cancels the order at the end.

`logo.mjs` (Seller Center, shop, app): the demo seller uploads a store logo from its account
page; the shop and app store pages show it; removing it deletes the file (404 afterwards).

`commune-filter.mjs` (shop, app): the "delivered to my commune" filter keeps only products a
seller delivers to the test destination; the shop count matches the API and the app filter panel
applies it.

`offer-import.mjs` (Seller Center): the demo seller downloads the offers export, raises one stock,
adds a bad line and imports the file from « Mise à jour rapide »; the stock changes and the bad
line is reported by number. The original stock is restored at the end.

`delivery-note.mjs` (shop, Seller Center): the demo customer adds a courier note (landmark) in the
shop checkout form; the order page, the printable summary and the seller's order page show it.
The order is cancelled at the end.

`team.mjs` (Seller Center; needs `ATLAS_API_LOG`): the demo seller invites a team member; the
member opens the welcome link from the API log, chooses a password, enrols two-step sign-in, can
open orders but not the shop settings or the team; the owner removes the member.

`variants.mjs` (Seller Center, shop, app): the demo seller proposes a T-shirt in sizes S, M, L;
staff see the sizes in the review queue and approve; the offer form asks for the size (the API
refuses an offer without one); M and L are offered at different prices; on the shop the buyer
picks L, sees its price and the cart shows "— L"; the app's product page offers the same sizes.

`order-filter.mjs` (Seller Center, read-only): the order inbox tabs (to handle / shipped / closed /
all) add up, the search finds an order by its number, and older orders load 100 at a time
(no repeats; tabs keep the loaded history; needs more than 100 orders).

`order-notes.mjs` (Seller Center, app): the demo seller records a confirmed call with a note on
an order; the app's seller order screen shows it; the customer's order view never contains it.

`coupons.mjs` (Seller Center, shop, app): the demo seller creates a 10 % code; the shop refuses an
unknown code (form kept) and applies the valid one on the review and the order (totals checked
against the API); the app review shows it. Cancels the order and disables the code at the end.

`deployed-journey.mjs` with `KEEP_DATA=1` keeps the vendor, product and buyer (no final deletions), so
`deployed-shop.mjs` has a catalogue to check; set `ATLAS_SHOP_URL` for a non-default origin.

`deployed-shop.mjs` (production rehearsal, https://shop.localhost): search suggestions, favorites,
product schema.org data and the live sitemap under the production CSP, with no CSP violations.

`search-suggest.mjs` (shop): header suggestions while typing (combobox, keyboard, axe, RTL).

`holiday.mjs` (Seller Center, shop, app): the demo seller starts holiday mode from the account
page; offers leave the catalogue, store pages show the date, the app's seller account reopens.

`favorites.mjs` (shop): favorites and recently viewed on /favorites (device-only), header width.

`audit-log.mjs` (Seller Center): a staff account made with `create-staff` opens the audit log,
filters by area and pages to older events.

`stock-alerts.mjs` (shop, app web, API): a sold-out product offers "tell me when it is back"
to a registered customer, the account page lists it, the app shows it as waiting; with
`ATLAS_DISPATCHER=1` (a stack running the outbox dispatcher, e.g. the rehearsal) the restock
email closes it. The local API has no dispatcher: the API integration test covers that part.

`quick-update.mjs` (Seller Center on 3002): the demo seller changes price and stock of several
offers at once; pre-order terms are kept, a row edited elsewhere meanwhile is refused, an
invalid value is reported. If a suite fails with 429 on `/api/v1/local/session`, the local
test login's rate limit was reached by back-to-back runs: restart the local API.

`offers-table.mjs` (Seller Center on 3002, or `ATLAS_SELLER_URL`; signs in with an API session
cookie): tabs count the offers and "Stock faible" filters; selected offers go out of stock and
"Annuler" restores them; + on a stock and +10 % on a price are saved from the table and read
back from the API (then put back); no accessibility findings or sideways scroll, computer and
phone.

`vendor-admin.mjs` (Seller Center on 3002 or `ATLAS_SELLER_URL`, API session cookies): the
Admin vendor page lists offers, proposed products, discount codes and delivery prices; staff
change an offer price, the shop name, a delivery price, switch a code off and delete it;
everything is put back. `auto-approve.mjs`: the automatic approval switch and the guided
product form (the switch is turned off again at the end).

`gallery.mjs` (same stack, plus Seller Center on 3002): a seller adds extra photos in Seller
Center, makes one the main photo and removes another; shop and app thumbnails switch the large
photo; a staff account made with `create-staff` takes down an extra photo by its address.

```sh
# API with the app's test origin allowed (apps/api)
ATLAS_LOCAL_ACCOUNTS=true ATLAS_LOCAL_CHECKOUT=true \
  CORS_ALLOWED_ORIGINS=http://localhost:3001,http://127.0.0.1:3001,http://localhost:3002,http://127.0.0.1:3002,http://127.0.0.1:8090 \
  node --env-file=../../.env.local dist/local-main.js
# In mobile/ (Node 24): web build of the app, served with a single-page fallback on 8090
EXPO_PUBLIC_API_URL=http://127.0.0.1:3003 EXPO_PUBLIC_SHOP_URL=http://127.0.0.1:3001 \
  npx expo export --platform web --output-dir dist/web
npx serve -s dist/web -l 8090
# In the scratch directory with Playwright
cp /path/to/repo/tools/testing/browser/mobile-{app,seller}.mjs .
node mobile-app.mjs && node mobile-seller.mjs
```

Result on 2026-11-18: customer 20/20, seller 12/12, gallery 7/7. On 2026-11-15: customer 20/20
(cart without account, pre-order) and seller 11/11,
0 accessibility findings. The
only HTTP error is a 404 on `/api/v1/account` for the demo customer, which has no email account.

## Custom roles (`roles.mjs`)

Local API (3003) and Seller Center (`ATLAS_SELLER_URL`): the owner builds a role with the
switches and gives it to a test member from the team page; the administrator builds and removes
an Atlas DZ role. It removes its test member and roles. Result on 2026-12-10: 6/6 (phone and
computer), 0 accessibility findings.

## Notifications (`notifications.mjs`)

Local API (3003) and Seller Center (`ATLAS_SELLER_URL`), local data only: the bell panel (latest
lines, Escape closes), the page (kind filters, day groups), a click opens the order and marks it
read, « Tout marquer comme lu », and the staff panel. Result on 2026-12-10: 9/9 (phone and
computer), 0 accessibility findings in the page and the panel.

## Customer notifications (`customer-notifications.mjs`)

Local API (3003) and shop (`ATLAS_SHOP_URL`, 3001): the header bell panel and the page (day
groups, unread filter, a click opens the order). Result on 2026-12-10: 4/4 (phone and computer),
0 accessibility findings. `notifications.mjs` also covers the team's work feed (Admin ›
Notifications).

## Billing by days (`billing-days.mjs`)

Local API (3003) and Seller Center: the shop asks for Pro, staff approve it and set the shop's
rates on its admin page, the shop sees Pro active and no closed place. Puts the demo shop back
(Free, standard rates). Result on 2026-12-10: 6/6 (phone and computer), 0 accessibility findings.

## Simple order steps (`simple-steps.mjs`)

Local API, Seller Center and shop: places a local test order, the shop accepts then ships in one
click without a tracking reference (the order reference is used), the step bar follows on both
sides. Result on 2026-12-10: 4/4 (phone and computer), 0 accessibility findings.

## Order messages (`order-messages.mjs`)

Local API, Seller Center and shop: places a local test order; the customer writes from the order,
the shop sees it new and answers in a word, the customer sees the answer. Result on 2026-12-10:
6/6 (phone and computer), 0 accessibility findings.

## WhatsApp (`whatsapp.mjs`)

Local API, shop and Seller Center: checkout offers WhatsApp updates (unchecked by default); staff
open Admin › WhatsApp (local: sending off, messages only logged). Result on 2026-12-10: 4/4,
0 accessibility findings. The account switch and the sending are covered by the API journey test.

## Categories bar and top bar (`category-bar.mjs`)

Local API, shop and Seller Center: the categories panel opens every category and a choice opens
it; the Seller Center top bar stays on one line and its account menu holds language, account and
sign-out. Result on 2026-12-10: 4/4 (phone and computer), 0 accessibility findings.

## Shop on phones (`shop-app-layout.mjs`)

Local API and shop: on a phone, five bottom tabs, the Compte sheet and the Catégories tab; on a
computer, the usual header and no tab bar. Result on 2026-12-10: 2/2, 0 accessibility findings.

## Phone app new screens (`mobile-new-screens.mjs`)

App web build on 8090 (API with CORS for it): categories bar and list, order steps, a message to
the shop, WhatsApp updates in the account (Arabic), the shop's order steps and Messages inbox.
Result on 2026-12-10: 4/4 at phone size, 0 accessibility findings.

## Delivery pages on phones (`delivery-phone.mjs`)

Local API and Seller Center at 390 px: the shop's Livraison page (closed, then couriers and one
commune opened) and the Atlas DZ delivery and price pages: no sideways scroll, no accessibility
findings. Result on 2026-12-10: 4/4.
