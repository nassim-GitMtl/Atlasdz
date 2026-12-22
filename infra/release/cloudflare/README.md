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
