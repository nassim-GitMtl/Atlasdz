// External security probe of a deployment (staging or production): what an attacker sees from
// outside. Read-only except one synthetic guest account (probe-*@example.dz) and failed sign-ins
// with made-up addresses. Run it last: it uses up this machine's sign-in rate limit for a minute.
//
//   SHOP=https://shop.localhost:8443 SELLER=https://vendeur.localhost:8443 \
//   HTTP_SHOP=http://shop.localhost:8088 NODE_TLS_REJECT_UNAUTHORIZED=0 node probe.mjs
//   (Vercel test copy: also API_ORIGIN=https://atlas-dz-api.vercel.app)
//
// (NODE_TLS_REJECT_UNAUTHORIZED=0 only for local staging, whose certificates are self-issued.)
import { randomBytes } from 'node:crypto';

const SHOP = process.env.SHOP ?? 'https://shop.localhost:8443';
const SELLER = process.env.SELLER ?? 'https://vendeur.localhost:8443';
const HTTP_SHOP =
  process.env.HTTP_SHOP ?? SHOP.replace('https://', 'http://').replace(':8443', ':8088');
// The VPS serves the API under the shop's domain (Caddy); elsewhere (e.g. the Vercel test copy)
// it has its own origin: API_ORIGIN=https://<api>.
const API_ORIGIN = process.env.API_ORIGIN ?? SHOP;
const API = `${API_ORIGIN}/api/v1`;
const results = [];
const check = async (area, name, fn) => {
  try {
    const detail = await fn();
    results.push(['PASS', area, name, detail ?? '']);
  } catch (error) {
    results.push(['FAIL', area, name, String(error?.message ?? error).slice(0, 220)]);
  }
};
const get = (url, init = {}) => fetch(url, { redirect: 'manual', ...init });
const json = (body) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const must = (ok, message) => {
  if (!ok) throw new Error(message);
};

// --- Transport and headers -------------------------------------------------------------------
await check('HTTPS', 'plain HTTP redirects to HTTPS', async () => {
  const r = await get(`${HTTP_SHOP}/`);
  const location = r.headers.get('location') ?? '';
  must(
    [301, 302, 307, 308].includes(r.status) && location.startsWith('https://'),
    `${r.status} ${location}`,
  );
  return `${r.status} → ${location}`;
});
for (const [label, url] of [
  ['shop page', `${SHOP}/`],
  ['seller page', `${SELLER}/login`],
  ['API', `${API}/catalog/categories`],
]) {
  await check('Headers', `${label}: HSTS, nosniff, framing, referrer, permissions`, async () => {
    const h = (await get(url)).headers;
    const hsts = /max-age=(\d+)/.exec(h.get('strict-transport-security') ?? '');
    must(hsts && Number(hsts[1]) >= 31536000, `HSTS ${h.get('strict-transport-security')}`);
    must(h.get('x-content-type-options') === 'nosniff', 'nosniff');
    must(
      h.get('x-frame-options') === 'DENY' ||
        /frame-ancestors 'none'/.test(h.get('content-security-policy') ?? ''),
      'framing',
    );
    must(!!h.get('referrer-policy') && !!h.get('permissions-policy'), 'referrer/permissions');
    // No framework or version disclosure; a bare platform name ("Server: Vercel") is not one.
    const server = h.get('server') ?? '';
    must(!h.get('x-powered-by') && !/\d/.test(server), `leaks ${h.get('x-powered-by') ?? server}`);
  });
}
for (const [label, url] of [
  ['shop', `${SHOP}/`],
  ['Seller Center', `${SELLER}/login`],
]) {
  await check(
    'XSS',
    `${label}: scripts need the per-response nonce (no inline scripts)`,
    async () => {
      const r = await get(url);
      const policy = r.headers.get('content-security-policy') ?? '';
      const script = /script-src([^;]*)/.exec(policy)?.[1] ?? '';
      must(
        /'nonce-[A-Za-z0-9+/=]{16,}'/.test(script) && !script.includes('unsafe-inline'),
        `script-src${script}`,
      );
      const html = await r.text();
      const nonce = /'nonce-([^']+)'/.exec(script)[1];
      const tags = html.match(/<script\b[^>]*>/g) ?? [];
      const unsigned = tags.filter(
        (tag) => !tag.includes(`nonce="${nonce}"`) && !tag.includes('application/ld+json'),
      );
      must(unsigned.length === 0, `${unsigned.length} script tags without the nonce`);
      must((await get(url)).headers.get('content-security-policy') !== policy, 'nonce reused');
      return `${tags.length} script tags, all signed`;
    },
  );
}
await check('XSS', 'search text is escaped in the page', async () => {
  const payload = '<script>alert(1)</script><img src=x onerror=alert(2)>';
  const html = await (await get(`${SHOP}/search?q=${encodeURIComponent(payload)}`)).text();
  must(!html.includes(payload) && !html.includes('<img src=x onerror'), 'payload reflected raw');
});

// --- Debug surfaces ---------------------------------------------------------------------------
await check('Debug mode', 'local test sign-in endpoint does not exist', async () => {
  const r = await get(`${API}/local/session`, json({ account: 'seller' }));
  must(r.status === 404, `HTTP ${r.status}`);
});
await check('Debug mode', 'errors carry no stack trace or internals', async () => {
  const r = await get(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"email": broken',
  });
  const body = await r.text();
  must(r.status >= 400 && r.status < 500, `HTTP ${r.status}`);
  must(!/\bat .+\(.+:\d+:\d+\)|SyntaxError|node_modules|\/app\//.test(body), body.slice(0, 120));
  const missing = await get(`${API}/does-not-exist`);
  must(
    missing.status === 404 && !/node_modules|\.js:\d+/.test(await missing.text()),
    'unknown route',
  );
});

// --- CORS and CSRF ------------------------------------------------------------------------------
await check('CORS', 'foreign origins get no CORS permission; the shop does', async () => {
  const preflight = (origin) =>
    get(`${API}/auth/login`, {
      method: 'OPTIONS',
      headers: {
        origin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });
  const evil = await preflight('https://evil.example');
  must(
    !evil.headers.get('access-control-allow-origin'),
    `evil allowed: ${evil.headers.get('access-control-allow-origin')}`,
  );
  const own = await preflight(SHOP);
  must(
    own.headers.get('access-control-allow-origin') === SHOP,
    `shop: ${own.headers.get('access-control-allow-origin')}`,
  );
});
for (const [label, url] of [
  ['Seller Center', `${SELLER}/login`],
  ['shop', `${SHOP}/login`],
]) {
  await check(
    'CSRF',
    `${label}: a server action posted from another site is refused before it runs`,
    async () => {
      const post = (origin) =>
        get(url, {
          method: 'POST',
          headers: {
            origin,
            'next-action': '7f00000000000000000000000000000000000000aa',
            'content-type': 'text/plain;charset=UTF-8',
          },
          body: '[]',
        });
      const foreign = await post('https://evil.example');
      const own = await post(new URL(url).origin);
      // Same origin reaches the action lookup (unknown id); a foreign origin stops earlier.
      must(
        foreign.status >= 400 && foreign.status !== own.status,
        `foreign ${foreign.status}, own ${own.status}`,
      );
      return `foreign ${foreign.status}, same-origin ${own.status}`;
    },
  );
}

// --- Authentication, admin routes, validation ---------------------------------------------------
const email = `probe-${randomBytes(4).toString('hex')}@example.dz`;
let customerToken = '';
await check('Admin routes', 'staff API is not reachable from the internet', async () => {
  // The proxy forwards only the shop and seller API paths; staff calls go server-side from the
  // Seller Center with a staff session (the API checks the permission again).
  const open = [];
  for (const path of ['/admin/sellers', '/admin/customers', '/admin/audit', '/admin/dashboard']) {
    for (const host of [...new Set([SHOP, SELLER, API_ORIGIN])]) {
      const r = await get(`${host}/api/v1${path}`);
      const body = await r.text();
      if (r.status === 200 && body.trim().startsWith('{')) open.push(`${host}${path}`);
      if (![401, 403, 404].includes(r.status) && r.status !== 200)
        open.push(`${host}${path} ${r.status}`);
    }
  }
  must(open.length === 0, open.join(', '));
});
await check('Admin routes', 'seller API refuses customers', async () => {
  const guest = await get(`${API}/auth/register/guest`, json({ email, locale: 'fr' }));
  must(guest.ok, `guest register ${guest.status}`);
  customerToken = (await guest.json()).accessToken;
  const wrong = [];
  for (const path of ['/seller/orders', '/seller/team', '/seller/offers', '/seller/coupons']) {
    const r = await get(`${API}${path}`, { headers: { authorization: `Bearer ${customerToken}` } });
    if (r.status !== 403) wrong.push(`${path} ${r.status}`);
  }
  const anonymous = await get(`${API}/seller/orders`);
  if (anonymous.status !== 401) wrong.push(`anonymous ${anonymous.status}`);
  must(wrong.length === 0, wrong.join(', '));
});
await check(
  'Admin routes',
  'Seller Center staff pages send visitors without a session to sign in',
  async () => {
    const open = [];
    for (const path of [
      '/admin/reports',
      '/admin/customers',
      '/admin/audit',
      '/moderation/sellers',
    ]) {
      const r = await get(`${SELLER}${path}`);
      const location = r.headers.get('location') ?? '';
      const body = r.status === 200 ? await r.text() : '';
      // A redirect, or (once the page has started streaming) Next's redirect marker; never data.
      const redirected =
        ([302, 303, 307, 308].includes(r.status) && location.includes('/login')) ||
        (r.status === 200 &&
          /NEXT_REDIRECT;[a-z]+;\/login/.test(body) &&
          !/@[a-z0-9-]+\./i.test(body.replace(/@context|@type|@id/g, '')));
      if (!redirected) open.push(`${path} ${r.status}`);
    }
    must(open.length === 0, open.join(', '));
  },
);
await check('Validation', 'unknown fields (e.g. a client-chosen price) are refused', async () => {
  const r = await get(`${API}/checkout/quotes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      destinationId: '00000000-0000-4000-8000-000000000000',
      priceMinor: 1,
      totalMinor: 1,
    }),
  });
  must(r.status === 422, `HTTP ${r.status}`);
});
await check('Validation', 'SQL-like input is data, not code', async () => {
  const search = await get(
    `${API}/catalog/products?query=${encodeURIComponent("' OR '1'='1' --")}`,
  );
  must(
    search.status === 200 && (await search.json()).items.length === 0,
    `search ${search.status}`,
  );
  const slugs = await get(
    `${API}/catalog/products?slugs=${encodeURIComponent("a'b;DROP TABLE x")}`,
  );
  must(slugs.status === 422, `slugs ${slugs.status}`);
});
await check(
  'Passwords',
  'reset links: a made-up token is refused; unknown and known emails answer alike',
  async () => {
    const reset = await get(
      `${API}/auth/password/reset`,
      json({ token: randomBytes(32).toString('base64url'), password: 'Probe-password-123456' }),
    );
    must(reset.status === 422, `reset ${reset.status}`);
    const forgot = (address) =>
      get(`${API}/auth/password/forgot`, json({ email: address, locale: 'fr', origin: SHOP }));
    const unknown = await forgot(`nobody-${randomBytes(4).toString('hex')}@example.dz`);
    const known = await forgot(email);
    const [a, b] = [await unknown.text(), await known.text()];
    must(
      unknown.status === 202 && known.status === 202 && a === b,
      `${unknown.status} ${a} vs ${known.status} ${b}`,
    );
    return `both ${known.status}`;
  },
);
await check('Rate limiting', 'repeated sign-in attempts are throttled (HTTP 429)', async () => {
  let throttledAt = 0;
  for (let attempt = 1; attempt <= 40 && !throttledAt; attempt += 1) {
    const r = await get(
      `${API}/auth/login`,
      json({
        email: `nobody-${attempt}-${randomBytes(3).toString('hex')}@example.dz`,
        password: 'wrong-password-123',
      }),
    );
    if (r.status === 429) throttledAt = attempt;
  }
  must(throttledAt > 0, 'no 429 after 40 attempts');
  return `429 at attempt ${throttledAt}`;
});

await check('Exposed files', 'no browser source maps', async () => {
  const html = await (await get(`${SHOP}/`)).text();
  const chunk = /src="(\/_next\/static\/[^"]+\.js)"/.exec(html)?.[1];
  must(chunk, 'no chunk found');
  const r = await get(`${SHOP}${chunk}.map`);
  must(r.status !== 200, `${chunk}.map is served`);
});
// --- Exposed files (last: hosts such as Vercel challenge a client that scans for them) ----------
const secretMarkers =
  /DATABASE_URL|PRIVATE KEY|IDENTITY_SECRET|POSTGRES_PASSWORD|"dependencies"|ref: refs\/|\[core\]|lockfileVersion|smtp:\/\//;
for (const host of [...new Set([SHOP, SELLER, API_ORIGIN])]) {
  await check(
    'Exposed files',
    `${new URL(host).hostname}: no config, source, git or backup files`,
    async () => {
      const paths = [
        '/.env',
        '/.env.local',
        '/.env.production',
        '/atlas.env',
        '/.git/HEAD',
        '/.git/config',
        '/package.json',
        '/pnpm-lock.yaml',
        '/next.config.ts',
        '/server.js',
        '/Dockerfile',
        '/compose.yml',
        '/secrets/postgres-owner-password',
        '/backups/',
        '/node_modules/next/package.json',
        '/media/..%2f..%2fpackage.json',
        '/media/%2e%2e/%2e%2e/etc/passwd',
        '/_next/../server.js',
        '/api/v1/../../package.json',
        '/api/docs',
        '/api/swagger.json',
        '/graphql',
        '/debug',
        '/__nextjs_original-stack-frame',
        '/_next/webpack-hmr',
        '/.DS_Store',
      ];
      const exposed = [];
      for (const path of paths) {
        const r = await get(`${host}${path}`);
        const body = r.status === 200 ? await r.text() : '';
        if (r.status === 200 && secretMarkers.test(body)) exposed.push(`${path} (${r.status})`);
      }
      must(exposed.length === 0, exposed.join(', '));
      return `${paths.length} paths`;
    },
  );
}
for (const r of results) console.log(r.join(' | '));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
