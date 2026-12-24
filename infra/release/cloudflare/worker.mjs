import { DurableObject } from 'cloudflare:workers';

export class AtlasService extends DurableObject {
  async fetch(request) {
    const container = this.ctx.container;
    // A container keeps running across deploys and secret changes (each makes a new Worker
    // version): one started by an older version is replaced, so new code and secrets apply.
    const version = this.env.VERSION?.id ?? 'unknown';
    if (this.version !== version) {
      const started = await this.ctx.storage.get('version');
      if (container.running && started !== version) {
        await container.destroy().catch(() => {});
        this.ready = undefined;
      }
      this.version = version;
    }
    if (!container.running) {
      await this.ctx.storage.put('version', version);
      const env = JSON.parse(this.env.RUNTIME_JSON);
      container.start({
        image: container.images.base,
        // basic: 1/4 vCPU, 1 GiB (Vercel ran the API in 1 GiB). Raise in wrangler vars if needed.
        instance: this.env.CONTAINER_INSTANCE || 'basic',
        enableInternet: true,
        env: {
          ...env,
          ...(this.env.DATABASE_POOL_MAX ? { DATABASE_POOL_MAX: this.env.DATABASE_POOL_MAX } : {}),
          // Its own secret (Resend), so it changes without rebuilding RUNTIME_JSON.
          ...(this.env.ACCOUNT_SMTP_URL ? { ACCOUNT_SMTP_URL: this.env.ACCOUNT_SMTP_URL } : {}),
          // The usual sender (Cloudflare Email Sending): a secret and two settings of its own.
          ...(this.env.SMTP_URL ? { SMTP_URL: this.env.SMTP_URL } : {}),
          ...(this.env.MAIL_FROM ? { MAIL_FROM: this.env.MAIL_FROM } : {}),
          ...(this.env.MAIL_SCOPE ? { MAIL_SCOPE: this.env.MAIL_SCOPE } : {}),
          NODE_ENV: 'production',
          HOSTNAME: '0.0.0.0',
          PORT: '3000',
        },
      });
      this.ready = undefined;
      container
        .monitor()
        .catch(() => {})
        .finally(() => {
          this.ready = undefined;
        });
    }
    await container.setInactivityTimeout(300000);
    const port = container.getTcpPort(3000);
    this.ready ??= this.waitForServer(port);
    if (!(await this.ready)) {
      this.ready = undefined;
      // The API explains a failed start (names and messages only) in the Worker's log.
      const check = await port
        .fetch('http://container/__startup-check', { signal: AbortSignal.timeout(8000) })
        .then((r) => (r.ok ? r.text() : `HTTP ${r.status}`))
        .catch((error) => `unreachable: ${error}`);
      console.log(`container not ready: ${check.slice(0, 500)}`);
      return new Response('Starting service', { status: 503, headers: { 'Retry-After': '5' } });
    }
    // The container speaks plain HTTP inside Cloudflare (HTTPS to it is refused); the public
    // scheme travels in x-forwarded-proto.
    const url = new URL(request.url);
    url.protocol = 'http:';
    return port.fetch(url.toString(), {
      method: request.method,
      headers: request.headers,
      body: request.body,
      redirect: 'manual',
    });
  }

  async waitForServer(port) {
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        const response = await port.fetch('http://container/health/live', {
          signal: AbortSignal.timeout(1500),
        });
        await response.body?.cancel();
        if (response.ok) return true;
      } catch {
        // Retry startup probes only. Never replay a checkout request.
      }
      await scheduler.wait(250);
    }
    return false;
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/__startup-check') return new Response(null, { status: 404 });
    if (!env.RUNTIME_JSON) return new Response('Service unconfigured', { status: 503 });
    // Product photos never change: Cloudflare's cache keeps them as their s-maxage says, so
    // the container is not woken for each one (no effect on workers.dev, only on own domains).
    const photo = request.method === 'GET' && url.pathname.startsWith('/media/');
    if (photo) {
      const cached = await caches.default.match(request);
      if (cached) return cached;
    }
    const headers = new Headers(request.headers);
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', 'https');
    headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') ?? '');
    const response = await env.SERVICE.getByName('primary').fetch(
      new Request(request, { headers }),
    );
    if (
      photo &&
      response.status === 200 &&
      /s-maxage=\d+/.test(response.headers.get('cache-control') ?? '')
    )
      ctx.waitUntil(caches.default.put(request, response.clone()));
    return response;
  },
};
