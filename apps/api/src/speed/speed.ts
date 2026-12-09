import {
  SPEED_THRESHOLDS,
  type SpeedMetric,
  type SpeedReport,
  type SpeedRow,
  type VitalsInput,
} from '@atlas/contracts';
import type { Pool } from 'pg';

export const SPEED = Symbol('atlas.speed');

/** Upper edges of the time bands (ms). They include Google's thresholds, so bands rate cleanly. */
const MS_EDGES = [
  100, 200, 300, 500, 800, 1000, 1500, 1800, 2000, 2500, 3000, 4000, 5000, 7000, 10000, 15000,
  20000,
];
/** Layout shift bands (score). */
const CLS_EDGES = [0.01, 0.025, 0.05, 0.1, 0.15, 0.25, 0.4, 0.6, 1];
const edgesOf = (metric: SpeedMetric) => (metric === 'CLS' ? CLS_EDGES : MS_EDGES);

/** The band a value falls in: 0 for below the first edge, edges.length above the last. */
export function bucketOf(metric: SpeedMetric, value: number): number {
  const edges = edgesOf(metric);
  const index = edges.findIndex((edge) => value < edge);
  return index === -1 ? edges.length : index;
}

/** The value reported for a band: its upper edge (1.5× the last edge for the open band). */
export function bucketValue(metric: SpeedMetric, bucket: number): number {
  const edges = edgesOf(metric);
  return edges[bucket] ?? (edges.at(-1) ?? 0) * 1.5;
}

/** Page kinds: every address maps to one of these, so the table cannot grow with addresses. */
const SHOP_PAGES: [RegExp, string][] = [
  [/^\/$/, 'home'],
  [/^\/search/, 'search'],
  [/^\/product\//, 'product'],
  [/^\/(category|c)\//, 'category'],
  [/^\/store\//, 'store'],
  [/^\/cart/, 'cart'],
  [/^\/checkout/, 'checkout'],
  [/^\/orders/, 'orders'],
  [/^\/(account|favorites|notifications|support)/, 'account'],
  [/^\/(login|forgot-password|reset-password|verify-email)/, 'login'],
];
const SELLER_PAGES: [RegExp, string][] = [
  [/^\/$/, 'home'],
  [/^\/orders/, 'orders'],
  [/^\/products/, 'products'],
  [/^\/offers/, 'offers'],
  [/^\/(promote|billing)/, 'ads-billing'],
  [/^\/admin/, 'admin'],
  [/^\/(login|register|forgot-password|reset-password|verify-email)/, 'login'],
];
export function pageOf(app: VitalsInput['app'], path: string): string {
  const pathname = path.split(/[?#]/)[0] ?? '/';
  const match = (app === 'SHOP' ? SHOP_PAGES : SELLER_PAGES).find(([pattern]) =>
    pattern.test(pathname),
  );
  return match?.[1] ?? 'other';
}

export class SpeedService {
  public constructor(private readonly pool: Pool) {}

  /** Adds one page view's timings to today's counts (Algiers days). */
  public async record(input: VitalsInput): Promise<void> {
    const page = pageOf(input.app, input.path);
    // One count per metric per page view, the last value winning (CLS and INP grow over time).
    const latest = new Map(input.metrics.map((m) => [m.name, m.value]));
    const metrics = [...latest.keys()];
    const buckets = metrics.map((name) => bucketOf(name, latest.get(name) ?? 0));
    await this.pool.query(
      `INSERT INTO platform.speed_daily (day, app, page, device, metric, bucket, samples)
       SELECT (clock_timestamp() AT TIME ZONE 'Africa/Algiers')::date, $1, $2, $3, m, b, 1
         FROM unnest($4::text[], $5::smallint[]) AS t(m, b)
       ON CONFLICT (day, app, page, device, metric, bucket)
       DO UPDATE SET samples = platform.speed_daily.samples + 1`,
      [input.app, page, input.device, metrics, buckets],
    );
    // Old days are dropped now and then, by whichever request comes along.
    if (Math.random() < 0.01) {
      await this.pool.query(
        `DELETE FROM platform.speed_daily
          WHERE day < (clock_timestamp() AT TIME ZONE 'Africa/Algiers')::date - 90`,
      );
    }
  }

  /** Per page kind, device and metric over the last `days` days: p75 and how many were good. */
  public async report(days: number): Promise<SpeedReport> {
    const { rows } = await this.pool.query<{
      app: SpeedRow['app'];
      page: string;
      device: SpeedRow['device'];
      metric: SpeedMetric;
      bucket: number;
      samples: string;
    }>(
      `SELECT app, page, device, metric, bucket, sum(samples)::text AS samples
         FROM platform.speed_daily
        WHERE day > (clock_timestamp() AT TIME ZONE 'Africa/Algiers')::date - $1::int
        GROUP BY app, page, device, metric, bucket
        ORDER BY app, page, device, metric, bucket`,
      [days],
    );
    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = `${row.app}|${row.page}|${row.device}|${row.metric}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    const result: SpeedRow[] = [];
    for (const group of groups.values()) {
      const first = group[0];
      if (first === undefined) continue;
      const [goodUpTo, poorAbove] = SPEED_THRESHOLDS[first.metric];
      let samples = 0;
      let good = 0;
      let poor = 0;
      for (const row of group) {
        const count = Number(row.samples);
        const upper = bucketValue(first.metric, row.bucket);
        samples += count;
        if (upper <= goodUpTo) good += count;
        else if (upper > poorAbove) poor += count;
      }
      let seen = 0;
      let p75 = 0;
      for (const row of group) {
        seen += Number(row.samples);
        if (seen >= samples * 0.75) {
          p75 = bucketValue(first.metric, row.bucket);
          break;
        }
      }
      result.push({
        app: first.app,
        page: first.page,
        device: first.device,
        metric: first.metric,
        samples,
        p75,
        good,
        needsImprovement: samples - good - poor,
        poor,
      });
    }
    return { days, rows: result };
  }
}
