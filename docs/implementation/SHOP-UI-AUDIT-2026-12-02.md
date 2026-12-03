# Customer shop UI audit — 2026-12-02

Scope: local Customer Web on port 3001, French, synthetic catalogue. Desktop 1440 × 1000 and phone 390 × 844. Review only; no shop source changes or deployment. Screenshots are in `/private/tmp/atlas-shop-audit/`.

## Findings, in priority order

1. **P1 — Totals look final before delivery is calculated.** The added-item drawer shows “Total” and “Commander · 12 510 DA” while delivery is still unknown (04). Checkout similarly calls the item subtotal “Total à payer à la réception” before selecting a commune (06). Once selected, the local quote correctly adds 500 DA to produce 13 010 DA (07). Label unknown-delivery amounts as subtotals, and reserve final-total wording for a completed delivery quote.
2. **P2 — Cart drops the product photograph.** The drawer and checkout show the air fryer, but the cart shows an empty neutral tile (04–06). Keep the same product photo throughout the journey.
3. **P2 — Search/category filters dominate the page.** Category navigation is repeated in a large filter panel, including empty categories and overlapping names. At desktop size the first product row starts around 660px down (02, 12). Compact filters and reduce duplicated navigation.
4. **P2 — Mobile checkout hides the order total and action below the long form.** At 390px the summary/confirmation is approximately 1200px down the document (07). A compact, accessible bottom summary could keep the price and next action visible without obscuring fields.
5. **P2 — Customer follow-up screens remain visually weak.** Orders emphasize technical references rather than products; Notifications use very tall text cards and plain actions; Support repeats similar text rows without strong status hierarchy (10, 14, 15). Use product/order context, concise dates, meaningful status badges and clearer actions.
6. **P2 — Account entry is unnecessarily long on mobile.** Sign-in, registration and guest checkout are stacked as separate full forms (08–09). Prefer clear sign-in/create-account choices and place guest entry in checkout.
7. **P3 — Demo imagery mismatches product names.** Coffee-maker cards use an air-fryer image; some synthetic test products are solid-color blocks (01, 02, 11, 12). This is fixture content, not proof that production uploads are wrong.
8. **P3 — Customer notifications are not prominent in the mobile header.** The main mobile header presents favorites/account/cart, while Notifications is in the follow-up navigation. Consider a bell/unread count in the customer header too.

## Steps and evidence

| Step | Surface/state                    | Health                                                                       | Screenshot               |
| ---- | -------------------------------- | ---------------------------------------------------------------------------- | ------------------------ |
| 1    | Home                             | Clear hero and product grid; fixture imagery inconsistent                    | 01-home.png              |
| 2    | Category                         | Usable; filter block oversized                                               | 02-category.png          |
| 3    | Product                          | Clear seller, price and add-to-cart action                                   | 03-product.png           |
| 4    | Add-to-cart drawer               | Works; subtotal called total                                                 | 04-added.png             |
| 5    | Cart                             | Works; missing product photo                                                 | 05-cart.png              |
| 6    | Checkout, no commune             | Clear columns; final total wording premature                                 | 06-checkout.png          |
| 7    | Mobile checkout, quoted commune  | Correct 500 DA delivery/13 010 DA total; action far below fields             | 07-checkout-mobile.png   |
| 8    | Account entry                    | Usable, long stacked forms                                                   | 08-account-mobile.png    |
| 9    | Account after local test sign-in | Account endpoint returns to sign-in; settings content unavailable to fixture | 09-account-signed-in.png |
| 10   | Order history                    | Available; weak product context/status hierarchy                             | 10-orders.png            |
| 11   | Seller storefront                | Clear identity/product grid; fixture photo mismatch                          | 11-store.png             |
| 12   | Search                           | Available; duplicated/oversized filters                                      | 12-search.png            |
| 13   | Favorites, loaded empty state    | Works; recently viewed product present                                       | 13-favorites.png         |
| 14   | Notifications                    | Available; excessive card height/plain actions                               | 14-notifications.png     |
| 15   | Support                          | Available; repetitive text-only rows                                         | 15-support.png           |

## Checks and limits

- Add-to-cart feedback, cart navigation, and non-binding delivery quote were exercised. No order was submitted and no account was created.
- Ten main routes at phone width reported no document-level horizontal overflow. Category navigation intentionally scrolls horizontally.
- Browser console returned no error/warning entries during the check.
- Image failures reported immediately after navigation were not accepted as confirmed broken assets: lazy images had not all settled. The blank cart tile and wrong coffee-maker imagery are visible findings.
- Keyboard-only navigation, screen-reader behavior, measured contrast, Arabic/English layouts, print views, every order detail, live Vercel state and actual purchase confirmation were not checked. Screenshots do not establish WCAG compliance.
- The signed-in local test fixture can read Orders/Notifications/Support but cannot expose Account settings; this is a verification limit, not a confirmed production authentication defect.
- Main accessibility follow-up: confirm focus trapping/restoration in the added-item drawer, status announcements for fee recalculation, touch target sizes and keyboard access to horizontal categories.

Recommended implementation order: honest subtotal/final-total states → cart imagery → compact filters → mobile checkout summary → customer follow-up screens → account entry.
