import { z } from 'zod';
import { IsoTimestampSchema, UuidSchema } from './primitives.js';

/**
 * Custom roles. A role is a list of features with « Voir » (view) and « Modifier » (edit)
 * switches; each switch maps onto the permission codes the API checks. Edit includes view.
 * The administrator (Atlas DZ team) and the owner (shop team) are full and fixed; team
 * management itself is never part of a custom role.
 */
export interface RoleFeature {
  readonly key: string;
  /** Codes granted by « Voir ». */
  readonly view: readonly string[];
  /** Codes added by « Modifier » (empty: the feature has view only). */
  readonly edit: readonly string[];
}

/** Atlas DZ team features, in menu order. */
export const STAFF_FEATURES = [
  { key: 'dashboard', view: ['marketplace.dashboard'], edit: [] },
  { key: 'sellers', view: ['admin.sellers.view'], edit: ['seller.approve', 'seller.manage'] },
  { key: 'products', view: ['admin.products.view'], edit: ['product.review'] },
  { key: 'offers', view: ['admin.offers.view'], edit: ['offer.approve'] },
  { key: 'orders', view: ['admin.orders.view'], edit: [] },
  { key: 'support', view: ['admin.support.view'], edit: ['support.escalations'] },
  { key: 'moderation', view: ['admin.moderation.view'], edit: ['review.moderate'] },
  { key: 'customers', view: ['admin.customers.view'], edit: ['customer.manage'] },
  { key: 'catalog', view: ['admin.catalog.view'], edit: ['catalog.manage'] },
  { key: 'revenue', view: ['admin.billing.view'], edit: ['billing.manage'] },
  { key: 'delivery', view: ['admin.delivery.view'], edit: ['delivery.admin'] },
  { key: 'audit', view: ['admin.audit.view'], edit: [] },
] as const satisfies readonly RoleFeature[];

/** Shop team features, in menu order. */
export const SHOP_FEATURES = [
  { key: 'orders', view: ['order.read'], edit: ['order.process', 'order.reject'] },
  { key: 'offers', view: ['offer.read'], edit: ['offer.update', 'offer.create'] },
  { key: 'coupons', view: ['shop.coupons.view'], edit: ['shop.coupons.manage'] },
  { key: 'products', view: ['shop.products.view'], edit: ['product.submit'] },
  { key: 'shop', view: ['shop.profile.view'], edit: ['shop.profile.manage'] },
  { key: 'delivery', view: ['delivery.read'], edit: ['delivery.manage'] },
  { key: 'billing', view: ['shop.billing.view'], edit: ['shop.billing.manage'] },
  { key: 'reviews', view: ['shop.reviews.view'], edit: ['review.reply'] },
  { key: 'support', view: ['support.manage'], edit: [] },
] as const satisfies readonly RoleFeature[];

export type RoleSpace = 'staff' | 'shop';
export const featuresOf = (space: RoleSpace): readonly RoleFeature[] =>
  space === 'staff' ? STAFF_FEATURES : SHOP_FEATURES;

export const RoleAccessSchema = z.enum(['NONE', 'VIEW', 'EDIT']);
export type RoleAccess = z.infer<typeof RoleAccessSchema>;

/** What a role allows, per feature key (missing: no access). */
export const RoleGrantsSchema = z.record(z.string().min(1).max(40), RoleAccessSchema);
export type RoleGrants = z.infer<typeof RoleGrantsSchema>;

export const SaveRoleInputSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    grants: RoleGrantsSchema,
  })
  .strict();
export type SaveRoleInput = z.infer<typeof SaveRoleInputSchema>;

export const RoleSchema = z
  .object({
    /** null for the fixed full role (administrator or owner). */
    id: UuidSchema.nullable(),
    name: z.string(),
    /** The fixed full role, or the default team role made before custom roles. */
    kind: z.enum(['FULL', 'DEFAULT', 'CUSTOM']),
    grants: RoleGrantsSchema,
    members: z.number().int().nonnegative(),
    updatedAt: IsoTimestampSchema.nullable(),
  })
  .strict();
export type Role = z.infer<typeof RoleSchema>;

export const AssignRoleInputSchema = z.object({ roleId: UuidSchema }).strict();

/** The permission codes a role's switches grant (edit includes view; unknown keys ignored). */
export function permissionsFor(space: RoleSpace, grants: RoleGrants): string[] {
  const codes = new Set<string>();
  for (const feature of featuresOf(space)) {
    const access = grants[feature.key];
    if (access === 'VIEW' || access === 'EDIT') feature.view.forEach((code) => codes.add(code));
    if (access === 'EDIT') feature.edit.forEach((code) => codes.add(code));
  }
  return [...codes].sort();
}

/** The switches matching a set of permission codes (edit only when every edit code is held). */
export function grantsFor(space: RoleSpace, codes: Iterable<string>): RoleGrants {
  const held = new Set(codes);
  const grants: RoleGrants = {};
  for (const feature of featuresOf(space)) {
    const view = feature.view.every((code) => held.has(code));
    const edit = feature.edit.length > 0 && feature.edit.every((code) => held.has(code));
    grants[feature.key] = view && edit ? 'EDIT' : view ? 'VIEW' : 'NONE';
  }
  return grants;
}
