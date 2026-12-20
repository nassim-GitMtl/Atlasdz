/** Fixture policy is explicit and cannot be mistaken for an approved launch policy. */
export interface SyntheticCheckoutPolicy {
  readonly environment: 'local' | 'test';
  readonly customerId: string;
  readonly quoteLifetimeSeconds: number;
  readonly acceptanceWindowSeconds: number;
}
/**
 * LIVE cash-on-delivery checkout for any registered customer. Only non-synthetic sellers,
 * products and categories can be ordered; sellers (or their couriers) deliver and collect.
 */
export interface LiveCheckoutPolicy {
  readonly environment: 'live';
  readonly quoteLifetimeSeconds: number;
  readonly acceptanceWindowSeconds: number;
  /**
   * The client confirms the order (link or order page) before the shop accepts, within 48 h
   * (owner, 2026-12-12). Off since 2026-12-20 (owner): placing the order is the confirmation.
   */
  readonly clientConfirmation?: boolean;
}
/**
 * PILOT (the online test copy): any registered customer may order from approved shops, as a
 * test: no payment, no delivery promise, every order stored and shown as a test. Not the launch
 * (which needs the server in Algeria and `live`).
 */
export interface PilotCheckoutPolicy {
  readonly environment: 'pilot';
  readonly quoteLifetimeSeconds: number;
  readonly acceptanceWindowSeconds: number;
}
export type CheckoutPolicy = SyntheticCheckoutPolicy | LiveCheckoutPolicy | PilotCheckoutPolicy;
/** Real shops and products (live, or a pilot with them); otherwise synthetic fixtures only. */
export const realInventory = (policy: CheckoutPolicy) =>
  policy.environment === 'live' || policy.environment === 'pilot';

export function validateSyntheticCheckoutPolicy(policy: SyntheticCheckoutPolicy): void {
  const minimumSeconds = policy.environment === 'test' ? 1 : 60;
  if (
    !['local', 'test'].includes(policy.environment) ||
    !Number.isInteger(policy.quoteLifetimeSeconds) ||
    policy.quoteLifetimeSeconds < minimumSeconds ||
    policy.quoteLifetimeSeconds > 3600 ||
    !Number.isInteger(policy.acceptanceWindowSeconds) ||
    policy.acceptanceWindowSeconds < minimumSeconds ||
    policy.acceptanceWindowSeconds > 86400
  ) {
    throw new Error(
      'Explicit LOCAL/TEST checkout fixture policy with bounded deadlines is required',
    );
  }
}

export function validateCheckoutPolicy(policy: CheckoutPolicy): void {
  if (policy.environment === 'local' || policy.environment === 'test') {
    validateSyntheticCheckoutPolicy(policy);
    return;
  }
  // Pilot orders are test orders: their acceptance window stays within a day.
  const longest = policy.environment === 'pilot' ? 86400 : 7 * 86400;
  if (
    !Number.isInteger(policy.quoteLifetimeSeconds) ||
    policy.quoteLifetimeSeconds < 60 ||
    policy.quoteLifetimeSeconds > 3600 ||
    !Number.isInteger(policy.acceptanceWindowSeconds) ||
    policy.acceptanceWindowSeconds < 3600 ||
    policy.acceptanceWindowSeconds > longest
  ) {
    throw new Error('Live checkout policy requires bounded quote and acceptance windows');
  }
}
