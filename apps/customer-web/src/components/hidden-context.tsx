'use client';

import type { HiddenContent } from '@atlas/contracts';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

type Hidden = {
  readonly signedIn: boolean;
  readonly data: HiddenContent | null;
  readonly sellerBlocked: (sellerId: string) => boolean;
  readonly isHidden: (kind: 'REVIEW' | 'QUESTION' | 'ANSWER', id: string) => boolean;
};

const HiddenContext = createContext<Hidden>({
  signedIn: false,
  data: null,
  sellerBlocked: () => false,
  isHidden: () => false,
});

/**
 * What the signed-in customer reported or chose not to see (loaded once by the layout). Lists
 * stay public and cacheable; this filters them in the page.
 */
export function HiddenProvider({
  data,
  signedIn,
  children,
}: {
  readonly data: HiddenContent | null;
  readonly signedIn: boolean;
  readonly children: ReactNode;
}) {
  const value = useMemo<Hidden>(() => {
    const sellers = new Set(data?.sellers.map((s) => s.sellerId) ?? []);
    const sets = {
      REVIEW: new Set(data?.hidden.reviews ?? []),
      QUESTION: new Set(data?.hidden.questions ?? []),
      ANSWER: new Set(data?.hidden.answers ?? []),
    };
    return {
      signedIn,
      data,
      sellerBlocked: (id) => sellers.has(id),
      isHidden: (kind, id) => sets[kind].has(id),
    };
  }, [data, signedIn]);
  return <HiddenContext.Provider value={value}>{children}</HiddenContext.Provider>;
}

export const useHidden = () => useContext(HiddenContext);

/** Shows its content unless every one of these shops is blocked by the customer. */
export function UnlessBlocked({
  sellerIds,
  children,
}: {
  readonly sellerIds: readonly string[];
  readonly children: ReactNode;
}) {
  const hidden = useHidden();
  if (sellerIds.length > 0 && sellerIds.every((id) => hidden.sellerBlocked(id))) return null;
  return <>{children}</>;
}
