import { z } from 'zod';

/**
 * The shop's social accounts (owner, 2026-12-22): account names only, so the page links to the
 * real network and never to a link the shop typed. Facebook also takes a numeric profile id.
 */
export const SOCIAL_NETWORKS = ['instagram', 'facebook', 'tiktok'] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];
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
export const SellerSocialsSchema = z
  .object({
    instagram: z.string().regex(PATTERNS.instagram).nullable(),
    facebook: z.string().regex(PATTERNS.facebook).nullable(),
    tiktok: z.string().regex(PATTERNS.tiktok).nullable(),
  })
  .strict();
export type SellerSocials = z.infer<typeof SellerSocialsSchema>;

/**
 * The account name in what the shop typed: « @atlas.import », « atlas.import » or a link to the
 * network's own site. Empty: null (removed). Anything else: undefined (refused).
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

/** The public page of an account name. */
export function socialUrl(network: SocialNetwork, handle: string): string {
  if (network === 'instagram') return `https://www.instagram.com/${handle}/`;
  if (network === 'tiktok') return `https://www.tiktok.com/@${handle}`;
  return /^[0-9]+$/.test(handle)
    ? `https://www.facebook.com/profile.php?id=${handle}`
    : `https://www.facebook.com/${handle}`;
}
