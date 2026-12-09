import { z } from 'zod';

/**
 * Real-user speed (Core Web Vitals) sent by the shop and Seller Center when a page is left.
 * Only the page's kind, the device kind and the timings are kept, counted per day: no address,
 * visitor or IP.
 */
export const SpeedMetricSchema = z.enum(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']);
export type SpeedMetric = z.infer<typeof SpeedMetricSchema>;
export const SpeedAppSchema = z.enum(['SHOP', 'SELLER']);
export const SpeedDeviceSchema = z.enum(['PHONE', 'COMPUTER']);

export const VitalsInputSchema = z
  .object({
    app: SpeedAppSchema,
    path: z.string().min(1).max(300),
    device: SpeedDeviceSchema,
    metrics: z
      .array(z.object({ name: SpeedMetricSchema, value: z.number().finite().min(0).max(600_000) }))
      .min(1)
      .max(10),
  })
  .strict();
export type VitalsInput = z.infer<typeof VitalsInputSchema>;

export const SpeedRowSchema = z.object({
  app: SpeedAppSchema,
  page: z.string(),
  device: SpeedDeviceSchema,
  metric: SpeedMetricSchema,
  samples: z.number().int(),
  /** 75th percentile: milliseconds, or the layout shift score for CLS. */
  p75: z.number(),
  good: z.number().int(),
  needsImprovement: z.number().int(),
  poor: z.number().int(),
});
export const SpeedReportSchema = z.object({
  days: z.number().int(),
  rows: z.array(SpeedRowSchema),
});
export type SpeedRow = z.infer<typeof SpeedRowSchema>;
export type SpeedReport = z.infer<typeof SpeedReportSchema>;

/** Google's thresholds: good up to the first value, poor above the second. */
export const SPEED_THRESHOLDS: Record<SpeedMetric, readonly [number, number]> = {
  LCP: [2500, 4000],
  INP: [200, 500],
  CLS: [0.1, 0.25],
  FCP: [1800, 3000],
  TTFB: [800, 1800],
};
