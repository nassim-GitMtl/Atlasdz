import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { api } from './api';
import {
  addressKey,
  currentSummaries,
  rememberViewed,
  saveAddress,
  toggleFavorite,
  type DeliveryChoice,
  type ProductSummary,
  type SavedAddress,
} from './collections';
import { localized } from './format';
import { useI18n } from './i18n';
import { readJson, writeJson } from './local-store';
import { useSession } from './session';
import type { CatalogProductList, Localized } from './types';
import { useRequest } from './use-request';

const KEYS = {
  favorites: 'atlas.favorites',
  recent: 'atlas.recent',
  addresses: 'atlas.addresses',
  delivery: 'atlas.delivery',
};

/** An address kept on the account, as GET /api/v1/account/addresses returns it. */
interface AccountAddress {
  readonly id: string;
  readonly recipientName: string;
  readonly phone: string;
  readonly destinationId: string;
  readonly destinationName: Localized;
  readonly wilayaId: string | null;
  readonly deliveryMode: 'HOME' | 'STOP_DESK';
}

interface Library {
  readonly favorites: readonly ProductSummary[];
  readonly recent: readonly ProductSummary[];
  readonly addresses: readonly SavedAddress[];
  readonly isFavorite: (slug: string) => boolean;
  readonly toggle: (item: ProductSummary) => void;
  readonly viewed: (item: ProductSummary) => void;
  readonly rememberAddress: (address: SavedAddress) => void;
  readonly forgetAddress: (address: SavedAddress) => void;
  /** The last commune and delivery way: this phone's last choice, else the account's. */
  readonly delivery: DeliveryChoice | null;
  readonly rememberDelivery: (choice: DeliveryChoice) => void;
  /** Phone storage and the account (when signed in) have been read: `delivery` is final. */
  readonly deliveryKnown: boolean;
  /** Reads the account's addresses again (after an order). */
  readonly refreshAddresses: () => void;
}

const LibraryContext = createContext<Library | null>(null);

/** Favorites, recently viewed products and delivery addresses, kept on this phone. */
export function LibraryProvider({ children }: { readonly children: ReactNode }) {
  const [favorites, setFavorites] = useState<readonly ProductSummary[]>([]);
  const [recent, setRecent] = useState<readonly ProductSummary[]>([]);
  const [addresses, setAddresses] = useState<readonly SavedAddress[]>([]);
  const [choice, setChoice] = useState<DeliveryChoice | null>(null);
  const [stored, setStored] = useState(false);
  const session = useSession();
  const { locale } = useI18n();

  useEffect(() => {
    void Promise.all([
      readJson<ProductSummary[]>(KEYS.favorites, []),
      readJson<ProductSummary[]>(KEYS.recent, []),
      readJson<SavedAddress[]>(KEYS.addresses, []),
      readJson<DeliveryChoice | null>(KEYS.delivery, null),
    ]).then(([f, r, a, d]) => {
      setFavorites(f);
      setRecent(r);
      setAddresses(a);
      setChoice(d);
      setStored(true);
    });
  }, []);

  // Addresses on the account (owner, 2026-12-18): a signed-in client sees the ones every
  // order saved, from the app, the shop or another phone.
  const { status, actor, request } = session;
  const customer = status === 'signedIn' && actor === 'customer';
  const accountList = useRequest(customer ? 'account-addresses' : null, () =>
    request<{ items: AccountAddress[] }>('/api/v1/account/addresses'),
  );
  // The commune on the account (owner, 2026-12-18): picked last on the site, the app or another
  // phone, else the last order's.
  const accountLocation = useRequest(customer ? 'account-location' : null, () =>
    request<{ commune: { id: string; wilayaId: string } | null }>('/api/v1/account/location'),
  );
  const { reload: reloadAccount } = accountList;
  const loadAccount = useCallback(() => reloadAccount(), [reloadAccount]);
  const [removed, setRemoved] = useState<readonly string[]>([]);
  // Offline or older API: the phone's own list stays.
  const account = useMemo(
    () =>
      customer && accountList.data
        ? accountList.data.items.filter((entry) => !removed.includes(entry.id))
        : null,
    [customer, accountList.data, removed],
  );

  // Addresses are personal: they leave the phone's storage when the customer signs out.
  const previous = useRef(status);
  useEffect(() => {
    if (previous.current === 'signedIn' && status === 'signedOut') {
      setAddresses([]);
      void writeJson(KEYS.addresses, []);
    }
    previous.current = status;
  }, [status]);

  const update = useCallback(
    <T,>(key: string, set: (next: (current: T) => T) => void, change: (current: T) => T) =>
      set((current) => {
        const next = change(current);
        if (next !== current) void writeJson(key, next);
        return next;
      }),
    [],
  );

  // Actions only use functional updates, so they keep the same identity across renders.
  const toggle = useCallback(
    (item: ProductSummary) =>
      update<readonly ProductSummary[]>(KEYS.favorites, setFavorites, (list) =>
        toggleFavorite(list, item),
      ),
    [update],
  );
  const viewed = useCallback(
    (item: ProductSummary) =>
      update<readonly ProductSummary[]>(KEYS.recent, setRecent, (list) =>
        rememberViewed(list, item),
      ),
    [update],
  );
  const rememberAddress = useCallback(
    (address: SavedAddress) => {
      update<readonly SavedAddress[]>(KEYS.addresses, setAddresses, (list) =>
        saveAddress(list, address),
      );
      // The order saved it on the account too: show the account's list again.
      if (customer) void loadAccount();
    },
    [update, customer, loadAccount],
  );
  const forgetAddress = useCallback(
    (address: SavedAddress) => {
      update<readonly SavedAddress[]>(KEYS.addresses, setAddresses, (list) =>
        list.filter((entry) => addressKey(entry) !== addressKey(address)),
      );
      if (address.id === undefined) return;
      const id = address.id;
      setRemoved((list) => [...list, id]);
      void request(`/api/v1/account/addresses/${id}`, { method: 'DELETE' }).catch(() =>
        loadAccount(),
      );
    },
    [update, request, loadAccount],
  );
  const rememberDelivery = useCallback(
    (next: DeliveryChoice) =>
      setChoice((current) => {
        if (
          current?.destinationId === next.destinationId &&
          current.mode === next.mode &&
          current.wilayaId === next.wilayaId
        )
          return current;
        void writeJson(KEYS.delivery, next);
        // A new commune is kept on the account too (best effort; the phone keeps it anyway).
        if (customer && current?.destinationId !== next.destinationId)
          void request('/api/v1/account/location', {
            method: 'POST',
            body: { communeId: next.destinationId },
          }).catch(() => undefined);
        return next;
      }),
    [customer, request],
  );

  // Signed in: the account's addresses (the phone's own list is only for signed-out use).
  const shown = useMemo<readonly SavedAddress[]>(
    () =>
      account === null
        ? addresses
        : account.map((entry) => ({
            id: entry.id,
            contact: { recipientName: entry.recipientName, phone: entry.phone },
            destinationId: entry.destinationId,
            destinationLabel: localized(entry.destinationName, locale),
            wilayaId: entry.wilayaId ?? '',
            deliveryMode: entry.deliveryMode,
          })),
    [account, addresses, locale],
  );
  const latest = account?.[0];
  const saved = accountLocation.data?.commune;
  const delivery = useMemo<DeliveryChoice | null>(
    () =>
      choice ??
      (saved
        ? {
            destinationId: saved.id,
            wilayaId: saved.wilayaId,
            mode: latest?.deliveryMode ?? 'HOME',
          }
        : latest
          ? {
              destinationId: latest.destinationId,
              wilayaId: latest.wilayaId,
              mode: latest.deliveryMode,
            }
          : null),
    [choice, saved, latest],
  );

  const deliveryKnown =
    stored &&
    status !== 'loading' &&
    (!customer || choice !== null || (!accountLocation.loading && !accountList.loading));

  const value = useMemo<Library>(
    () => ({
      favorites,
      recent,
      addresses: shown,
      isFavorite: (slug) => favorites.some((item) => item.slug === slug),
      toggle,
      viewed,
      rememberAddress,
      forgetAddress,
      delivery,
      rememberDelivery,
      deliveryKnown,
      refreshAddresses: () => {
        if (customer) void loadAccount();
      },
    }),
    [
      favorites,
      recent,
      shown,
      toggle,
      viewed,
      rememberAddress,
      forgetAddress,
      delivery,
      rememberDelivery,
      deliveryKnown,
      customer,
      loadAccount,
    ],
  );
  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): Library {
  const value = useContext(LibraryContext);
  if (value === null) throw new Error('useLibrary outside LibraryProvider');
  return value;
}

/** Slugs per catalogue request (the API's `slugs` filter takes at most 60). */
const SLUG_BATCH = 60;

/**
 * Saved products with today's catalogue data (see currentSummaries). `items` is null until the
 * first answer: screens show nothing rather than a stored, possibly outdated price.
 */
export function useCurrentProducts(saved: readonly ProductSummary[]) {
  const slugs = saved.map((item) => item.slug);
  const key = slugs.join(',');
  const request = useRequest(key === '' ? null : `current-products:${key}`, async () => {
    const batches: string[][] = [];
    for (let at = 0; at < slugs.length; at += SLUG_BATCH)
      batches.push(slugs.slice(at, at + SLUG_BATCH));
    const pages = await Promise.all(
      batches.map((batch) =>
        api<CatalogProductList>(
          `/api/v1/catalog/products?slugs=${batch.join(',')}&limit=${SLUG_BATCH}`,
        ),
      ),
    );
    return pages.flatMap((page) => page.items);
  });
  return {
    items: key === '' ? [] : request.data ? currentSummaries(saved, request.data) : null,
    /** The same products in full, in the saved order (their category, their offers). */
    products: slugs.flatMap((slug) => request.data?.find((item) => item.slug === slug) ?? []),
    loading: request.loading,
    error: request.data ? undefined : request.error,
    reload: request.reload,
  };
}
