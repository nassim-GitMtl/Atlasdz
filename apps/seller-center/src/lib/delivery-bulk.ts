import { z } from 'zod';
import { SetSellerDeliveryRateInputSchema, UuidSchema } from '@atlas/contracts';
import { moneyToMinor } from './offer-input.ts';

const targetsSchema = z
  .array(
    z
      .object({
        id: UuidSchema,
        version: z.number().int().min(0).max(2_147_483_646),
      })
      .strict(),
  )
  .min(1)
  .max(100)
  .refine((items) => new Set(items.map((item) => item.id)).size === items.length);

/** Explicit selection only; never infer activation from a wilaya or an empty selection. */
export function parseBulkDelivery(form: FormData) {
  let selected: unknown;
  const raw = String(form.get('targets') ?? '');
  if (raw.length > 12000) return null;
  try {
    selected = JSON.parse(raw);
  } catch {
    return null;
  }
  const targets = targetsSchema.safeParse(selected);
  const mode = form.get('mode');
  if (
    !targets.success ||
    !['enable', 'disable'].includes(String(mode)) ||
    form.get('confirm') !== 'yes'
  )
    return null;
  const enabled = mode === 'enable';
  const min = String(form.get('minDays') ?? '').trim();
  const max = String(form.get('maxDays') ?? '').trim();
  const days =
    enabled && (min || max)
      ? {
          min: /^\d{1,2}$/.test(min) ? Number(min) : NaN,
          max: /^\d{1,2}$/.test(max) ? Number(max) : NaN,
        }
      : undefined;
  const input = SetSellerDeliveryRateInputSchema.safeParse({
    expectedVersion: 0,
    enabled,
    shippingFeeMinor: enabled ? moneyToMinor(String(form.get('fee') ?? '')) : 0,
    codCollector: enabled ? form.get('collector') : 'SELLER',
    useWilayaRate: false,
    ...(days ? { deliveryDays: days } : {}),
  });
  return input.success ? { targets: targets.data, input: input.data } : null;
}
