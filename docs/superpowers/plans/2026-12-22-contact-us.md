# Contactez-nous — plan (owner approved mockup 2026-12-22)

Mockup: https://claude.ai/artifact/QDa2sB4oLXrg8MuGoXx29A (5 screens, approved « oui, la maquette est bonne »).

**Goal:** customers and visitors write to the Atlas team by message. Visitors create an account first (guests too: a
guest account must finish its account). The team answers from one admin inbox next to the shops' « Aide Atlas »
requests.

**Architecture:** reuse `sellers.team_tickets` (000123). A ticket belongs to a shop OR a customer. Customers get
`api/v1/contact`; staff keep `api/v1/admin/team-tickets` with a `kind` filter. On a staff reply the customer gets an
in-app notice (`commerce.customer_inbox`, kind MESSAGE, path `/contact/<id>`) and an email.

## Global constraints

- Migration 000125 only adds (nullable column, wider checks); the owner applies it. Never edit 000123/000124.
- Customer topics: ORDER, SHOP, SELL, OTHER. Subject = first words of the message (3–120 chars).
- Optional order reference must be the customer's own order, else 404.
- Guest accounts are refused with ACCOUNT_REQUIRED (the page asks them to finish their account).
- No promised reply time (never fabricate guarantees). FR/AR/EN copy.

## Tasks

1. **DB + contracts**: 000125 (customer_id, seller_order_id, one-owner check, topics, CUSTOMER author/started_by,
   index). Contracts: `shop` nullable, `customer` {id,label,orders} nullable, `sellerOrderId`, topics, author.
   `CreateContactInputSchema` {topic, body 5–2000, sellerOrderId?}. Test: contracts unit test.
2. **API**: TeamTickets CUSTOMER side; `CustomerContactController` (list/create/get/messages/photo/close); staff list
   `?kind=CUSTOMER|SELLER`; notify customer on staff message (inbox + `contactReplyMail`). Test: integration block in
   local-catalog-identity (customer opens, guest refused, foreign order 404, staff sees + answers, unread, kind filter,
   seller cannot read it), route inventory.
3. **Seller Center admin**: /admin/help becomes « Messages » with Tout / Clients / Boutiques tabs; rows and the chat
   show the customer (email or phone, orders count, order ref).
4. **Site**: /contact (visitor: create account / sign in with `next=/contact`; guest: finish account; signed in:
   topic chips, optional order, message, photo, my conversations), /contact/[id] chat; footer + account links.
5. **App**: Compte › Aide › « Contactez-nous » with unread count; contact list/new/chat screens; signed out → login.
6. **Closing**: pnpm verify, gitleaks, review, report; owner applies 000125 then approves push + deploy.
