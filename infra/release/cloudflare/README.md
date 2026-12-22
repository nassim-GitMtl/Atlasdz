# Atlas Cloudflare deployment

Use Wrangler 4.176.2 with Docker running and Workers Paid enabled. Run from the
repository root. The existing atlasdz Worker uses wrangler.jsonc at the repository root for the shop. Add the atlasdz.shop custom domain after staging checks. Seller and API use seller.jsonc and api.jsonc in this directory. Each configuration builds a separate Linux image from the shared
release Dockerfile. Run this check for api, shop and seller before deploying.

```sh
pnpm exec npx --yes wrangler@4.176.2 deploy --dry-run --config infra/release/cloudflare/api.jsonc
```

Each Worker expects its own RUNTIME_JSON secret containing a JSON object of
string environment variables. Use Wrangler secrets from a private file outside
the repository. Never forward the operator shell environment. Deploy initially
without the production routes and verify on staging hostnames. A missing secret
returns 503. Restart the container after changing secrets.

- api.atlasdz.shop uses the existing Supabase runtime role, TLS CA, identity key,
  database media, CORS, checkout mode, import shop, notification settings and
  cron secret. Keep the migration role outside the runtime.
- atlasdz.shop uses CATALOG_API_BASE_URL, SELLER_CENTER_ORIGIN and the existing
  shop settings including Android app links.
- vendeur.atlasdz.shop uses SELLER_API_BASE_URL, SELLER_WEB_ORIGIN and
  CUSTOMER_WEB_ORIGIN. Match checkout flags across all services.

Verify health/live on all three, API health/ready, product photos, sessions,
checkout, seller actions and mobile deep links. Move the authenticated
/internal/tick schedule once. Keep Vercel available for rollback and old app
versions until mobile URLs and links have migrated. Restore the previous
routes and scheduler together if checks fail.

## RUNTIME_JSON keys (names only; values stay in the private file)

- API (atlas-dz-api): DATABASE_URL, DATABASE_SSL=true, DATABASE_CA, IDENTITY_SECRET_KEY,
  CRON_SECRET, CORS_ALLOWED_ORIGINS, CUSTOMER_WEB_ORIGIN, SELLER_WEB_ORIGIN,
  ATLAS_LIVE_CHECKOUT, ATLAS_PILOT_CHECKOUT, ATLAS_MFA_REQUIRED, ATLAS_IMPORT_SHOP,
  ENABLE_ELECTRONIC_PAYMENTS, ENABLE_REAL_PAYOUTS, REQUEST_BODY_LIMIT_BYTES, SERVICE_NAME,
  LOG_LEVEL, PUSH_GATEWAY_URL, WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, SMTP_URL
  (no email is sent without it), and TRUST_PROXY.
- Shop (atlasdz): APP_ENV, ATLAS_LIVE_CHECKOUT, ATLAS_PILOT_CHECKOUT, CATALOG_API_BASE_URL,
  CUSTOMER_WEB_ORIGIN, SELLER_CENTER_ORIGIN, ANDROID_CERT_SHA256,
  NEXT_SERVER_ACTIONS_ENCRYPTION_KEY.
- Seller Center (atlas-dz-seller): APP_ENV, ATLAS_LIVE_CHECKOUT, CUSTOMER_WEB_ORIGIN,
  SELLER_API_BASE_URL, SELLER_WEB_ORIGIN, NEXT_SERVER_ACTIONS_ENCRYPTION_KEY.

The API reads the client address from X-Forwarded-For, which worker.mjs sets from
CF-Connecting-IP. TRUST_PROXY must be an Express "trust proxy" list such as
`loopback, linklocal, uniquelocal`; the word `true` stops the API from starting (503).
Production refuses DATABASE_SSL=false and non-HTTPS CORS origins.

Each Worker sets CONTAINER_INSTANCE in its vars (basic: 1/4 vCPU, 1 GiB). Local test on
2026-12-22: the three containers used 160–230 MiB each.

## Test on workers.dev first (2026-12-22)

The configs deploy to workers.dev only (workers_dev: true, no routes), so the live domains stay
on Vercel. For the domain switch, add back, after approval:
- api.jsonc: "routes": [{ "pattern": "api.atlasdz.shop", "custom_domain": true }]
- seller.jsonc: "routes": [{ "pattern": "vendeur.atlasdz.shop", "custom_domain": true }]
- wrangler.jsonc (shop): atlasdz.shop and www as custom domains.
