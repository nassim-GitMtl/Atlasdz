import { CatalogSlugSchema } from '@atlas/contracts';

/**
 * The shop that receives clients' « Demander une importation » requests (owner, 2026-12-21):
 * the owner's own import shop, by its slug in `ATLAS_IMPORT_SHOP`. Unset: no request button.
 */
export const IMPORT_SHOP = Symbol('atlas.import-shop');
export const importShopFromEnv = (env: NodeJS.ProcessEnv = process.env): string | null => {
  const slug = env['ATLAS_IMPORT_SHOP']?.trim();
  return slug && CatalogSlugSchema.safeParse(slug).success ? slug : null;
};
