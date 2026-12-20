import { ANDROID_PACKAGE, appLinksConfig } from '@/lib/app-links';

/** Android checks this file before shop links open the app (owner, 2026-12-20). */
export function GET() {
  const { fingerprints } = appLinksConfig(process.env);
  if (fingerprints.length === 0) return new Response('Not found', { status: 404 });
  return Response.json(
    [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: ANDROID_PACKAGE,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ],
    { headers: { 'cache-control': 'public, max-age=3600' } },
  );
}
