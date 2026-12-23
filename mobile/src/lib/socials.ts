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

type SocialNetwork = ShopSocial['network'];
const PATTERNS: Record<SocialNetwork, RegExp> = {
  instagram: /^[A-Za-z0-9._]{1,30}$/,
  facebook: /^[A-Za-z0-9.]{5,80}$/,
  tiktok: /^[A-Za-z0-9._]{2,24}$/,
};
const HOSTS: Record<SocialNetwork, readonly string[]> = {
  instagram: ['instagram.com'],
  facebook: ['facebook.com', 'fb.com', 'm.facebook.com', 'web.facebook.com'],
  tiktok: ['tiktok.com'],
};

/**
 * The account name in what the shop typed, as socialHandle in @atlas/contracts (the API checks it
 * again): « @atlas.import », « atlas.import » or a link to the network's own site. Empty: null
 * (removed). Anything else: undefined (refused).
 */
export function socialHandle(network: SocialNetwork, input: string): string | null | undefined {
  let text = input.trim();
  if (text === '') return null;
  if (/^(https?:\/\/)?([a-z0-9-]+\.)*[a-z0-9-]+\.[a-z]{2,}\//i.test(text)) {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    } catch {
      return undefined;
    }
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (!HOSTS[network].includes(host)) return undefined;
    const id = url.searchParams.get('id');
    text =
      network === 'facebook' && url.pathname === '/profile.php' && id
        ? id
        : (url.pathname.split('/').find((part) => part !== '') ?? '');
  }
  text = text.replace(/^@/, '');
  return PATTERNS[network].test(text) ? text : undefined;
}
