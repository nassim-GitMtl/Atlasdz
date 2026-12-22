import { DurableObject } from 'cloudflare:workers';

export class AtlasService extends DurableObject {
  async fetch(request) {
    const container = this.ctx.container;
    if (!container.running) {
      const env = JSON.parse(this.env.RUNTIME_JSON);
      container.start({
        image: container.images.base,
        // basic: 1/4 vCPU, 1 GiB (Vercel ran the API in 1 GiB). Raise in wrangler vars if needed.
        instance: this.env.CONTAINER_INSTANCE || 'basic',
        enableInternet: true,
        env: { ...env, NODE_ENV: 'production', HOSTNAME: '0.0.0.0', PORT: '3000' },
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
  fetch(request, env) {
    if (!env.RUNTIME_JSON) return new Response('Service unconfigured', { status: 503 });
    const headers = new Headers(request.headers);
    headers.set('x-forwarded-host', new URL(request.url).host);
    headers.set('x-forwarded-proto', 'https');
    headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') ?? '');
    return env.SERVICE.getByName('primary').fetch(new Request(request, { headers }));
  },
};
