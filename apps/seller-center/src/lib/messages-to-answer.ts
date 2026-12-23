import type { SellerWaitingMessage } from '@atlas/contracts';
import { getMessages, getWaitingMessages, listShopChats } from './api';

/**
 * Customer messages the shop has to answer: neither answered nor closed (owner, 2026-12-23).
 * On an API without that list, the ones not read yet. Null when nothing can be read.
 */
export async function messagesToAnswer(
  token: string,
): Promise<{ readonly count: number; readonly items: readonly SellerWaitingMessage[] } | null> {
  try {
    return await getWaitingMessages(token);
  } catch {
    const [orders, chats] = await Promise.all([
      getMessages(token).catch(() => null),
      listShopChats(token).catch(() => null),
    ]);
    if (!orders && !chats) return null;
    return { count: (orders?.unread ?? 0) + (chats?.unread ?? 0), items: [] };
  }
}
