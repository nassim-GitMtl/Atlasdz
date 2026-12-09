import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import type {
  BlockInput,
  ContentKind,
  ContentReason,
  HiddenContent,
} from '../../../packages/contracts/src/moderation';
import { useSession } from './session';

export type { ContentKind, ContentReason, HiddenContent };

interface Hidden {
  readonly data: HiddenContent | null;
  /** True for a signed-in customer (others cannot report or block). */
  readonly enabled: boolean;
  readonly sellerBlocked: (sellerId: string) => boolean;
  readonly isHidden: (kind: 'REVIEW' | 'QUESTION' | 'ANSWER', id: string) => boolean;
  readonly report: (
    kind: ContentKind,
    targetId: string,
    reason: ContentReason,
    details?: string,
  ) => Promise<void>;
  readonly block: (kind: BlockInput['kind'], targetId: string) => Promise<void>;
  readonly unblock: (blockId: string) => Promise<void>;
  readonly refresh: () => Promise<void>;
}

const EMPTY = new Set<string>();
const HiddenContext = createContext<Hidden | null>(null);

/**
 * Report and block (App Store guideline 1.2): what this customer reported or chose not to see.
 * Lists stay public; this filters them on the phone.
 */
export function HiddenProvider({ children }: { readonly children: ReactNode }) {
  const session = useSession();
  const enabled = session.status === 'signedIn' && session.actor === 'customer';
  const [loaded, setData] = useState<HiddenContent | null>(null);
  const { request } = session;

  const load = useCallback(
    () => request<HiddenContent>('/api/v1/account/hidden').catch(() => null),
    [request],
  );
  const refresh = useCallback(async () => {
    if (enabled) setData(await load());
  }, [enabled, load]);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void load().then((next) => {
      if (live) setData(next);
    });
    return () => {
      live = false;
    };
  }, [enabled, load]);

  const value = useMemo<Hidden>(() => {
    // Signed out (or a seller): nothing is hidden, whatever was loaded before.
    const data = enabled ? loaded : null;
    const sellers = new Set(data?.sellers.map((s) => s.sellerId) ?? []);
    const sets = {
      REVIEW: new Set(data?.hidden.reviews ?? []),
      QUESTION: new Set(data?.hidden.questions ?? []),
      ANSWER: new Set(data?.hidden.answers ?? []),
    };
    return {
      data,
      enabled,
      sellerBlocked: (id) => sellers.has(id),
      isHidden: (kind, id) => (sets[kind] ?? EMPTY).has(id),
      report: async (kind, targetId, reason, details) => {
        await request('/api/v1/catalog/content-reports', {
          body: { kind, targetId, reason, ...(details ? { details } : {}) },
        });
        await refresh();
      },
      block: async (kind, targetId) => {
        await request('/api/v1/account/blocks', { body: { kind, targetId } });
        await refresh();
      },
      unblock: async (blockId) => {
        await request(`/api/v1/account/blocks/${encodeURIComponent(blockId)}/remove`, {
          body: {},
        });
        await refresh();
      },
      refresh,
    };
  }, [loaded, enabled, refresh, request]);

  return <HiddenContext.Provider value={value}>{children}</HiddenContext.Provider>;
}

export function useHidden(): Hidden {
  const value = useContext(HiddenContext);
  if (value === null) throw new Error('useHidden outside HiddenProvider');
  return value;
}
