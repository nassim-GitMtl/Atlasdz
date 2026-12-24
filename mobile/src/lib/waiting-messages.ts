/** A customer conversation the shop neither answered nor closed (owner, 2026-12-23). */
export interface WaitingMessage {
  readonly kind: 'ORDER' | 'SHOP';
  readonly threadId: string;
  readonly sellerOrderId: string | null;
  readonly name: string | null;
  readonly body: string;
  readonly at: string;
}
export interface WaitingMessages {
  readonly count: number;
  /** Null on an API without the list: only the unread count is known. */
  readonly items: readonly WaitingMessage[] | null;
  /** Conversations the shop closed, nothing new since; absent on an older API. */
  readonly closed?: readonly string[];
}

type Request = <T>(path: string) => Promise<T>;

/** « À répondre » for a shop; on an older API, the unread messages. Throws when both fail. */
export async function loadWaiting(request: Request): Promise<WaitingMessages> {
  try {
    return await request<WaitingMessages>('/api/v1/seller/messages/waiting');
  } catch {
    const [threads, chats] = await Promise.allSettled([
      request<{ unread: number }>('/api/v1/messages'),
      request<{ unread: number }>('/api/v1/shop-chat'),
    ]);
    if (threads.status === 'rejected' && chats.status === 'rejected') throw threads.reason;
    return {
      count:
        (threads.status === 'fulfilled' ? threads.value.unread : 0) +
        (chats.status === 'fulfilled' ? chats.value.unread : 0),
      items: null,
    };
  }
}

export const waitingPath = (item: WaitingMessage) =>
  item.kind === 'ORDER'
    ? `/messages/${item.sellerOrderId ?? ''}`
    : `/messages/chat?thread=${item.threadId}`;

export type MessageState = 'toAnswer' | 'answered' | 'settled';

/** What a conversation's label says; null when the list of waiting ones is unknown. */
export function messageState(
  waiting: readonly WaitingMessage[] | null | undefined,
  threadId: string,
  shopWroteLast: boolean,
  closed: readonly string[] = [],
): MessageState | null {
  if (!waiting) return null;
  if (closed.includes(threadId)) return 'settled';
  if (waiting.some((item) => item.threadId === threadId)) return 'toAnswer';
  return shopWroteLast ? 'answered' : 'settled';
}
