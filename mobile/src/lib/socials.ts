import type { CatalogSeller } from './types';

/**
 * The shop's social accounts on its app page (owner, 2026-12-22, mockup QYEpA5EKA5b5BuHSmGPcxy),
 * as on the site: only the networks it filled in, linked to the network's own site. Same links
 * as socialUrl in @atlas/contracts (the app bundles no runtime code from it).
 */
export type ShopSocial = {
  readonly network: 'instagram' | 'facebook' | 'tiktok';
  readonly name: string;
  readonly url: string;
};

export function shopSocials(socials: CatalogSeller['socials']): ShopSocial[] {
  const list: ShopSocial[] = [];
  const instagram = socials?.instagram;
  const facebook = socials?.facebook;
  const tiktok = socials?.tiktok;
  if (instagram) {
    list.push({
      network: 'instagram',
      name: 'Instagram',
      url: `https://www.instagram.com/${instagram}/`,
    });
  }
  if (facebook) {
    list.push({
      network: 'facebook',
      name: 'Facebook',
      url: /^[0-9]+$/.test(facebook)
        ? `https://www.facebook.com/profile.php?id=${facebook}`
        : `https://www.facebook.com/${facebook}`,
    });
  }
  if (tiktok) {
    list.push({ network: 'tiktok', name: 'TikTok', url: `https://www.tiktok.com/@${tiktok}` });
  }
  return list;
}
