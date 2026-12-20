import { appLinksConfig, LINKED_PATHS } from '@/lib/app-links';

/** iPhone checks this file before shop links open the app (paid Apple account needed). */
export function GET() {
  const { appleAppId } = appLinksConfig(process.env);
  if (appleAppId === null) return new Response('Not found', { status: 404 });
  return Response.json(
    {
      applinks: {
        details: [
          {
            appIDs: [appleAppId],
            components: LINKED_PATHS.map((path) => ({ '/': path })),
          },
        ],
      },
    },
    { headers: { 'cache-control': 'public, max-age=3600' } },
  );
}
