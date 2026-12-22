# Seller space redesign (mobile app) — design

Approved by the owner on 2026-12-22 (canvas https://claude.ai/artifact/53Xts1X4XTQ8hoSquotf5F).

## Intent

The shop side of the app looks dated: long flat lists, small badges, everything the same weight.
Make all 35 seller-mode screens modern, clear and consistent for every shop, without changing
what they do.

## Goals

- Modern shared building blocks (button, field, card, list row, badge, notice, empty state,
  segmented, save bar) used by every screen.
- Every seller screen reviewed: navy header that says what the screen is for, sections in cards,
  « Enregistrer » fixed at the bottom on forms, real empty states with an action.
- New « Compte » hub: shop header (logo/initials, name, status in words, next step or
  « Voir ma boutique » + « Partager le lien »), grouped tiles (Ma boutique · Vendre plus ·
  Aide et messages), short Réglages, small legal links and sign-out at the bottom.
- Dashboard: amber « À accepter maintenant » banner, « À faire » rows with counters, stock
  faible, « Ce mois-ci » with the not-a-profit note.

## Non-goals

- No change to API, data, rules or permissions (80-char descriptions, team roles, approval).
- No Seller Center (web) redesign; only its approval error copy (below).

## Anti-goals

- No invented numbers, badges, guarantees or verification claims: counters only from data the
  app already loads.
- No lost function: every row/action reachable today stays reachable.

## Decisions

- Legal information is not asked of sellers (switch ATLAS_SELLER_LEGAL_REQUIRED stays off):
  hide the legal row/tile and any « informations légales » next-step in the app; Seller Center
  approval error names only what is really missing when the switch is off.
- Approach 1 (owner): restyle shared blocks first (customer screens move a little too, same
  direction), then go through the screens one by one.
- Palette from lib/theme.ts (navy #0e1730, navySub, amber #ffb020, primary #2957f5); radius 14
  for cards, 12 for controls; 44–50 px touch targets.
- Grouping on Compte: Téléphones + WhatsApp one tile, Livraison + Bureaux one tile (each opens
  a screen linking to both); Logo and Congés tiles; Changer d'espace stays in the header pill.

## Approaches considered

1. Shared blocks then screen by screen — chosen: one change improves all, fewer diffs.
2. Separate seller blocks — rejected by owner (double maintenance).
3. One mockup per screen — rejected (too slow).

## Left to the builder

Exact spacing per screen, icon choice (Ionicons already used), order of rows inside sections,
how each long screen (order detail, product form) splits into sections.
