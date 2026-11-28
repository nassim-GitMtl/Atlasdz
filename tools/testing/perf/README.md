# Volume check (throwaway database)

Measures the main API calls and server-rendered shop pages with ~5,000 products and ~20,000
seller orders. Uses a separate database, never the dev or a real one.

1. Create and migrate `atlas_perf` (same server as `.env.local`), then seed it:
   `DATABASE_URL=<…/atlas_perf> node packages/database/dist/cli.js migrate`,
   `NODE_ENV=local … dist/cli.js seed-synthetic`, and the catalogue seed
   (`packages/backend/catalog`, `dist/seed-cli.js`).
2. Start the local API on it (`DATABASE_URL=<…/atlas_perf> … node dist/local-main.js`), give the
   demo seller a delivery rate for the test destination and place one order as the demo customer
   (it is the template cloned by the load script).
3. `psql <…/atlas_perf> -v ON_ERROR_STOP=1 < tools/testing/perf/load.sql` (one transaction).
4. `node tools/testing/perf/perf.mjs` (shop on 3001 and API on 3003), then drop `atlas_perf` and
   restart the API on the dev database.

Result on 2026-11-28 (MacBook, local API pool of 4, 5,010 products, 20,001 seller orders):
catalogue list/search/filters 73–107 ms sequential, ≤ 291 ms p95 at 20 concurrent; order lists
9–13 ms (≤ 177 ms); order details ≤ 12 ms; shop pages 77–158 ms (≤ 531 ms); staff dashboard
metrics query 146 ms.
