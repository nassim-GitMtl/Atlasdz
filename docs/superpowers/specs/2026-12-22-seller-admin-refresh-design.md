# Seller Center and admin refresh — design

Approved by the owner on 2026-12-22 (mockup canvas https://claude.ai/artifact/ByAikGzo86eE23c7L6XwsA: « Vendeur · Accueil », « Vendeur · Commandes », « Admin · Accueil »).

## Intent

The phone app's seller screens were redesigned (approved 2026-12-21). The Seller Center website (vendeur.atlasdz.shop) and its admin area still use the older look. Give both the app's look and make the first screens answer « what do I do now ».

## Goals

- Same visual language as the app: navy top bar (#0e1730, amber accent #ffb020), white sidebar with a soft-blue active item and count badges, white cards with #e3e7ef borders on #eef1f6, Atlas blue #2957f5 buttons.
- Seller home: « Prochaine étape » navy card (set-up progress, hidden when complete), four « À faire maintenant » tiles (à accepter, à expédier, messages clients, stock bas), « Dernières commandes » with coloured status pills, « Raccourcis » card.
- Orders: step tabs with counts (Toutes, À accepter, À expédier, En route, Terminées), each row's main action as a button (Accepter / Préparer et expédier / Ouvrir).
- Admin home: « Ce qui attend l'équipe » tiles (urgent ones red), « Boutiques à approuver » list, « Messages » list (customers and shops), the existing activity block kept.

## Non-goals / anti-goals

- No new API endpoints, no data changes; every number comes from calls the site already makes.
- No invented figures: a count that cannot be read is left out, never shown as 0 or guessed.
- Other pages are not rebuilt; they only inherit the new bar, menu, cards and buttons.
- Arabic (RTL) and English keep working; phone width keeps the existing mobile menu.

## Approaches

1. **New stylesheet layered last + targeted markup changes (chosen).** `app/refresh.css` imported after the existing sheets restyles the shell and shared blocks; the three screens get new markup. Small, reversible, every page benefits.
2. Rewrite the four existing stylesheets (≈10 000 lines). Cleaner in theory, far riskier, touches every page at once.
3. Rebuild the site on new components page by page. Much longer; pages would look mixed for weeks.

## Decisions (builder's calls, owner may correct)

- The « Précommandes » tab of the mockup stays the existing Précommandes page in the menu (it already has its own steps); orders tabs are the five above.
- « Expédier avec Yalidine » in the list opens the order page, where the one-tap ship already lives (the list does not ship by itself).
- The top bar shows the shop name only when the account can read it; staff see the red « Administration » pill.
