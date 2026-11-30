import {
  OrderConfirmationRefSchema,
  OrderConfirmationViewSchema,
  type OrderConfirmationAnswer,
  type OrderConfirmationView,
} from '@atlas/contracts';
import { customerApiOrigin } from './customer-security';

/**
 * The buyer's order confirmation link (no account needed): the signed reference is the only
 * credential. Null: unknown, tampered or expired link; throws when the API is unreachable.
 */
async function call(ref: string, body?: unknown): Promise<OrderConfirmationView | null> {
  if (!OrderConfirmationRefSchema.safeParse(ref).success) return null;
  const response = await fetch(
    new URL(
      `/api/v1/order-confirmations/${encodeURIComponent(ref)}`,
      customerApiOrigin(process.env),
    ),
    {
      method: body === undefined ? 'GET' : 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('confirmation unavailable');
  return OrderConfirmationViewSchema.parse(await response.json());
}

export const getConfirmation = (ref: string) => call(ref);
export const answerConfirmation = (ref: string, answer: OrderConfirmationAnswer) =>
  call(ref, { answer });
