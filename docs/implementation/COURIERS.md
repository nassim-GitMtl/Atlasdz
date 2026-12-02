# Courier integration — research and design

Sellers deliver their own orders (ADR-011), most through an Algerian courier. The integration
lets a seller connect **their own** courier account, create the parcel from the order (no
retyping), print the courier's label and follow the parcel's status. Atlas DZ never holds the
courier contract or the cash.

## What the couriers expose (research, 2026-11-29)

No courier publishes public documentation (Yalidine's needs a login). Facts below come from
open-source clients that call these APIs: [CourierDZ](https://github.com/PiteurStudio/CourierDZ)
(MIT, updated 2026-01) and [dz-delivery](https://github.com/developing-off/dz-delivery). Items
marked _unconfirmed_ must be checked with a real account before going live.

|                   | Yalidine                                                                                                                                                                                                                                                                                                                                            | EcoTrack (DHD and other couriers on `<name>.ecotrack.dz`)                                                                                                                                |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base URL          | `https://api.yalidine.app/v1/`                                                                                                                                                                                                                                                                                                                      | `https://<courier>.ecotrack.dz/api/v1/`                                                                                                                                                  |
| Credentials       | headers `X-API-ID`, `X-API-TOKEN`                                                                                                                                                                                                                                                                                                                   | `Authorization: Bearer <token>`                                                                                                                                                          |
| Check credentials | `GET wilayas/` (200 ok, 401 refused)                                                                                                                                                                                                                                                                                                                | `GET get/wilayas` (200 ok, 401/403 refused)                                                                                                                                              |
| Create parcel     | `POST parcels/` with an array of one parcel: `order_id`, `from_wilaya_name`, `firstname`, `familyname`, `contact_phone`, `address`, `to_wilaya_name`, `to_commune_name`, `product_list`, `price` (≤ 150 000), `do_insurance`, `declared_value`, `length`, `width`, `height`, `weight`, `freeshipping`, `is_stopdesk`, `stopdesk_id`, `has_exchange` | `POST create/order`: `reference`, `nom_client`, `telephone`, `adresse`, `commune` (name), `code_wilaya` (1–58), `montant`, `produit`, `remarque`, `type` (1 delivery), `stop_desk` (0/1) |
| Create reply      | keyed by order_id: `success`, `tracking`, `label` (label URL), `message`                                                                                                                                                                                                                                                                            | `success`; tracking field _unconfirmed_ (`tracking`?)                                                                                                                                    |
| Label             | `label` URL in the reply                                                                                                                                                                                                                                                                                                                            | `GET get/order/label?tracking=` (PDF)                                                                                                                                                    |
| Status            | `GET parcels/{tracking}` → `last_status` (e.g. En préparation, Expédié, Sorti en livraison, Livré, Echèc livraison, Retourné…)                                                                                                                                                                                                                      | `GET get/tracking/info?tracking=` → `activity[]` (keys like en_livraison, livred, return_asked, annule) — _unconfirmed_                                                                  |
| Stop desks        | `GET centers/?wilaya_id=` (center_id, name, address, commune_id)                                                                                                                                                                                                                                                                                    | communes with `has_stop_desk`                                                                                                                                                            |

ZR Express (two APIs, `procolis.com/api_v1` and `api.zrexpress.app`) and Maystro
(`backend.maystro-delivery.com/api`, wilaya/commune ids) come later.

## Design

- **First couriers:** Yalidine (largest network, best known API) and EcoTrack (one integration
  covers every courier running on it).
- **Connection:** a seller saves their courier credentials in the Seller Center; the API checks
  them with the courier, then stores them encrypted (AES-256-GCM, key derived from the identity
  key). They are never shown again, never logged, never sent to the browser.
- **Fixed hosts only:** requests go to `api.yalidine.app` or a `*.ecotrack.dz` subdomain the
  seller picks; nothing else (no open proxy).
- **Shipping:** on an accepted order, "Create the parcel with <courier>" sends the delivery
  contact, commune, amount to collect and products; the reply's tracking number and label become
  the order's shipment (the existing "shipped" step), visible to the buyer.
- **Tracking:** the scheduled tick reads the status of open shipments (rate-limited) and shows
  it to buyer and seller. Order states still change only by seller action in this version.
- **Stop desks:** Yalidine: when the customer agrees (usually by phone) to collect at a Yalidine
  office, the seller lists the offices of the customer's wilaya (`centers/?wilaya_id=`, read only
  when asked), picks one, and the parcel is created with `is_stopdesk`, `stopdesk_id` and the
  office's commune. The customer's order shows the office. EcoTrack: not offered yet, because the
  two open-source clients disagree on the create fields (JSON `stop_desk` vs query `stop_desk` +
  `code_postal`); to check with a real account first.
- **Stop desk at checkout:** a seller sets a stop desk fee on a wilaya rate (empty: not offered).
  The buyer can choose it only when every seller of the cart offers it in the buyer's wilaya;
  the API prices it (never the browser), and placing the order checks the fee again. The seller
  sees the choice and picks the office when creating the parcel.

## Courier price import (2026-12-02)

Couriers do not publish their prices; each account has its own. A seller who connected a
courier can **read its prices** on the Delivery page, from the wilaya its parcels leave:

- **Yalidine:** `GET wilayas/` (`is_deliverable`), then `GET fees/?from_wilaya_id=&to_wilaya_id=`
  per wilaya: `per_commune` → `commune_name`, `express_home`, `express_desk` (also read as
  `express_stopdesk` / `express_stop_desk`). Field names from open-source clients
  ([Laravel-Yalidine](https://github.com/TerminalDZ/Laravel-Yalidine) DTOs,
  [dz-delivery](https://github.com/developing-off/dz-delivery) fixtures); _unconfirmed_ until
  checked with a real account. Read in steps of 6 s (the courier's rate limits: a 429 ends the
  step, the page continues by itself).
- **EcoTrack:** `GET get/fees` → `livraison[]`: `wilaya_id`, `tarif`, `tarif_stopdesk` (0 = no
  office). One price per wilaya; a wilaya missing from the answer is not delivered.
- **Matching:** couriers number 58 wilayas; each commune keeps its 2021 code (`ons2021-WWCC`, WW =
  its wilaya before the 2026 law), so a commune of a new wilaya is looked up under its former
  one (or its new number, if the courier adopted the 69). Names compared without accents, case,
  spaces or punctuation; a commune the courier's list does not name is **switched off and listed**
  for the seller to check, never guessed.
- **Result:** each wilaya takes the most common home price of its served communes (and stop desk
  price); communes with another price keep their own; communes not served are off. The seller
  sees the summary and the price per wilaya, then applies: one transaction, one audit entry
  (`seller_delivery.imported`). Delivery days and existing cash collectors are kept.
