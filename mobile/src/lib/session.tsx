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
import { AppState } from 'react-native';

import { signInId } from './account-phone';
import { api, ApiError, type RequestOptions } from './api';
import { SHOP_URL } from './config';
import { pushToken } from './push';
import { readValue, removeValue, writeValue } from './storage';
import type { Account, Locale, LoginResult, SellerAccount } from './types';

const TOKEN_KEY = 'atlas.session';
const SESSION_ENDED = new Set(['AUTHENTICATION_REQUIRED', 'SESSION_REVOKED', 'SESSION_NOT_FOUND']);

export type Actor = 'customer' | 'seller';
/** After the password: done, or the seller's authenticator step (code, or first-time setup). */
export type SignInStep =
  | { readonly step: 'done'; readonly actor: Actor }
  | { readonly step: 'code' }
  | { readonly step: 'enroll'; readonly secret: string; readonly otpauthUri: string }
  /** The account has several spaces: sign in again naming one. */
  | { readonly step: 'space'; readonly spaces: readonly AppSpace[] };

/** The app's spaces; the Atlas DZ team uses the Seller Center website (owner, 2026-12-20). */
export type AppSpace = 'customer' | 'seller_user';

export interface SellerRegistration {
  readonly email: string;
  readonly password: string;
  readonly storeName: string;
  /** The shop's phone, required at sign-up (owner, 2026-12-12). */
  readonly phone: string;
}

interface Stored {
  readonly token: string;
  readonly actor: Actor;
  /** Every space of the account, for « Changer d'espace » (absent on older sign-ins). */
  readonly spaces?: readonly AppSpace[];
  /** When the session was last offered for renewal (ms). */
  readonly checkedAt?: number;
}

const DAY_MS = 86_400_000;

/**
 * Stay signed in (owner, 2026-12-18): once a day, a session a day old or more is swapped for a
 * fresh 30-day one, so a client who keeps using the app is never signed out. Offline or refused:
 * the current session is kept as it is.
 */
async function renewed(saved: Stored): Promise<Stored> {
  if (saved.checkedAt !== undefined && Date.now() - saved.checkedAt < DAY_MS) return saved;
  try {
    const result = await api<{ status: 'RENEWED' | 'UNCHANGED'; accessToken?: string }>(
      '/api/v1/auth/session/renew',
      { token: saved.token, body: {} },
    );
    const next: Stored = {
      ...saved,
      token: result.status === 'RENEWED' && result.accessToken ? result.accessToken : saved.token,
      checkedAt: Date.now(),
    };
    await writeValue(TOKEN_KEY, JSON.stringify(next));
    return next;
  } catch {
    return saved;
  }
}

const actorOf = (actorType: string | undefined): Actor | null =>
  actorType === 'seller_user' ? 'seller' : actorType === 'customer' ? 'customer' : null;
const appSpaces = (spaces: readonly string[] | undefined): readonly AppSpace[] | undefined =>
  spaces?.filter((item): item is AppSpace => item === 'customer' || item === 'seller_user');

interface Session {
  readonly status: 'loading' | 'signedOut' | 'signedIn';
  readonly actor: Actor | null;
  readonly account: Account | null;
  readonly seller: SellerAccount | null;
  /** Authenticated API call; an expired session signs the user out. */
  readonly request: <T>(path: string, options?: RequestOptions) => Promise<T>;
  readonly signIn: (
    email: string,
    password: string,
    totpCode?: string,
    space?: AppSpace,
  ) => Promise<SignInStep>;
  /** Development builds only: the local API's demo accounts (local orders are limited to them). */
  readonly signInDemo: (actor: Actor) => Promise<void>;
  readonly register: (email: string, password: string, locale: Locale) => Promise<void>;
  /** Buy without an account: the API creates it and emails a link to choose a password. */
  /** Without an email (null), the order is followed in the app and through its private link. */
  /** Returns the new session's token, for a call made before the next render. */
  readonly signInGuest: (email: string | null, locale: Locale) => Promise<string>;
  readonly registerSeller: (input: SellerRegistration) => Promise<SignInStep>;
  readonly signOut: () => Promise<void>;
  readonly refreshAccount: () => Promise<void>;
  /** The account's spaces when known (« Changer d'espace »). */
  readonly spaces: readonly AppSpace[] | null;
  /**
   * « Changer d'espace » without signing out (owner, 2026-12-18). `code`: send the 6-digit
   * authenticator code with the same space.
   */
  readonly switchSpace: (space: AppSpace, totpCode?: string) => Promise<'done' | 'code'>;
}

const SessionContext = createContext<Session | null>(null);

const parseStored = (raw: string | null): Stored | null => {
  if (raw === null) return null;
  // Earlier versions stored the bare customer token.
  if (!raw.startsWith('{')) return { token: raw, actor: 'customer' };
  try {
    const value = JSON.parse(raw) as Stored;
    return typeof value.token === 'string' &&
      (value.actor === 'customer' || value.actor === 'seller')
      ? value
      : null;
  } catch {
    return null;
  }
};

async function revoke(token: string) {
  try {
    const list = await api<{ sessions: { id: string; current: boolean }[] }>(
      '/api/v1/auth/sessions',
      { token },
    );
    const current = list.sessions.find((session) => session.current);
    if (current) await api(`/api/v1/auth/sessions/${current.id}`, { method: 'DELETE', token });
  } catch {
    // The token is forgotten on this phone either way.
  }
}

export function SessionProvider({ children }: { readonly children: ReactNode }) {
  const [stored, setStored] = useState<Stored | null>(null);
  const [status, setStatus] = useState<Session['status']>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  const [seller, setSeller] = useState<SellerAccount | null>(null);
  // The token used by requests, and a promise settled once the saved session has been read:
  // screens opened directly (deep link, restart) must not call the API without their token.
  const token = useRef<string | null>(null);
  const [ready] = useState(() => {
    let settle = () => {};
    const promise = new Promise<void>((resolve) => {
      settle = resolve;
    });
    return { promise, settle };
  });

  // Only the token that was refused ends the session: a request sent with the previous token
  // (« Changer d'espace » closes it) must not sign out the space just opened.
  const forget = useCallback(async (refused?: string | null) => {
    if (refused !== undefined && refused !== token.current) return;
    token.current = null;
    await removeValue(TOKEN_KEY);
    // A new session was kept meanwhile: it stays.
    if (token.current !== null) return;
    setStored(null);
    setAccount(null);
    setSeller(null);
    setStatus('signedOut');
  }, []);

  const loadProfile = useCallback(
    async (current: Stored) => {
      try {
        if (current.actor === 'seller') {
          setSeller(await api<SellerAccount>('/api/v1/seller/account', { token: current.token }));
        } else {
          setAccount(await api<Account>('/api/v1/account', { token: current.token }));
        }
      } catch (error) {
        if (error instanceof ApiError && SESSION_ENDED.has(error.code)) await forget(current.token);
      }
    },
    [forget],
  );

  const keep = useCallback(
    async (next: Stored) => {
      // The new token is used at once, before it is saved on the phone.
      token.current = next.token;
      await writeValue(TOKEN_KEY, JSON.stringify(next));
      setAccount(null);
      setSeller(null);
      setStored(next);
      setStatus('signedIn');
      await loadProfile(next);
    },
    [loadProfile],
  );

  useEffect(() => {
    void readValue(TOKEN_KEY).then(async (raw) => {
      const read = parseStored(raw);
      const saved = read === null ? null : await renewed(read);
      token.current = saved?.token ?? null;
      ready.settle();
      if (saved === null) {
        setStatus('signedOut');
        return;
      }
      setStored(saved);
      setStatus('signedIn');
      await loadProfile(saved);
    });
  }, [loadProfile, ready]);

  // Back in the foreground after a day or more: renew too (the app may stay open for days).
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || stored === null) return;
      void renewed(stored).then((next) => {
        if (next === stored || token.current !== stored.token) return;
        token.current = next.token;
        setStored(next);
      });
    });
    return () => listener.remove();
  }, [stored]);

  const request = useCallback(
    async <T,>(path: string, options: RequestOptions = {}) => {
      await ready.promise;
      const sent = token.current;
      try {
        return await api<T>(path, { ...options, token: sent });
      } catch (error) {
        // Only a rejected token ends the session (not a call made while signed out).
        if (
          sent !== null &&
          sent === token.current &&
          error instanceof ApiError &&
          SESSION_ENDED.has(error.code)
        ) {
          await forget(sent);
        }
        throw error;
      }
    },
    [ready, forget],
  );

  const signIn = useCallback(
    async (
      email: string,
      password: string,
      totpCode?: string,
      space?: AppSpace,
    ): Promise<SignInStep> => {
      const ask = (chosen: AppSpace | undefined) =>
        api<LoginResult>('/api/v1/auth/login', {
          body: {
            ...signInId(email),
            password,
            ...(totpCode ? { totpCode } : {}),
            ...(chosen ? { space: chosen } : {}),
          },
        });
      let result = await ask(space);
      if (result.status === 'SPACE_REQUIRED') {
        const spaces = result.spaces.filter(
          (item): item is AppSpace => item === 'customer' || item === 'seller_user',
        );
        if (spaces.length === 0) throw new ApiError('SPACE_UNAVAILABLE', 403);
        if (spaces.length > 1) return { step: 'space', spaces };
        result = await ask(spaces[0]);
      }
      if (result.status === 'SPACE_REQUIRED' || result.status === 'SPACE_UNAVAILABLE')
        throw new ApiError('SPACE_UNAVAILABLE', 403);
      if (result.status === 'INVALID_CREDENTIALS') throw new ApiError('INVALID_CREDENTIALS', 401);
      if (result.status === 'MFA_REQUIRED') return { step: 'code' };
      if (result.status === 'MFA_ENROLLMENT_REQUIRED') {
        return { step: 'enroll', secret: result.secret, otpauthUri: result.otpauthUri };
      }
      const actor = actorOf(result.actorType);
      if (actor === null) {
        await revoke(result.accessToken);
        throw new ApiError('SPACE_UNAVAILABLE', 403);
      }
      const spaces = appSpaces(result.spaces);
      await keep({ token: result.accessToken, actor, ...(spaces ? { spaces } : {}) });
      return { step: 'done', actor };
    },
    [keep],
  );

  const signInDemo = useCallback(
    async (actor: Actor) => {
      const session = await api<{ accessToken: string }>('/api/v1/local/session', {
        body: { account: actor },
      });
      await keep({ token: session.accessToken, actor });
    },
    [keep],
  );

  const register = useCallback(
    async (email: string, password: string, locale: Locale) => {
      // The sign-up screen only allows this once the terms and community rules are accepted.
      await api('/api/v1/auth/register/customer', {
        body: { ...signInId(email), password, locale, acceptedTerms: true },
      });
      await signIn(email, password);
    },
    [signIn],
  );

  const signInGuest = useCallback(
    async (email: string | null, locale: Locale) => {
      const result = await api<{ accessToken: string }>('/api/v1/auth/register/guest', {
        // The set-password link opens the shop website.
        body: { ...(email ? { email } : {}), locale, origin: SHOP_URL },
      });
      await keep({ token: result.accessToken, actor: 'customer' });
      return result.accessToken;
    },
    [keep],
  );

  const registerSeller = useCallback(
    async (input: SellerRegistration) => {
      await api('/api/v1/auth/register/seller', { body: input });
      return signIn(input.email, input.password);
    },
    [signIn],
  );

  const signOut = useCallback(async () => {
    if (stored) {
      // This phone stops getting the account's order notifications (revoking the sign-in also
      // stops them on the server, so a failure here changes nothing).
      const phone = await pushToken(false).catch(() => null);
      if (phone)
        await api('/api/v1/push-devices/remove', {
          token: stored.token,
          body: { token: phone },
        }).catch(() => undefined);
      await revoke(stored.token);
    }
    await forget();
  }, [stored, forget]);

  const switchSpace = useCallback(
    async (space: AppSpace, totpCode?: string): Promise<'done' | 'code'> => {
      if (stored === null) throw new ApiError('AUTHENTICATION_REQUIRED', 401);
      const result = await request<{
        status: 'AUTHENTICATED' | 'MFA_REQUIRED';
        accessToken?: string;
        actorType?: string;
        spaces?: string[];
      }>('/api/v1/auth/session/switch', {
        body: { space, ...(totpCode ? { totpCode } : {}) },
      });
      if (result.status === 'MFA_REQUIRED') return 'code';
      const actor = actorOf(result.actorType);
      if (actor === null || !result.accessToken) throw new ApiError('SPACE_UNAVAILABLE', 403);
      const spaces = appSpaces(result.spaces);
      await keep({
        token: result.accessToken,
        actor,
        checkedAt: Date.now(),
        ...(spaces ? { spaces } : {}),
      });
      return 'done';
    },
    [stored, request, keep],
  );

  const refreshAccount = useCallback(async () => {
    if (stored !== null) await loadProfile(stored);
  }, [stored, loadProfile]);

  const value = useMemo(
    () => ({
      status,
      actor: stored?.actor ?? null,
      account,
      seller,
      request,
      signIn,
      signInDemo,
      register,
      signInGuest,
      registerSeller,
      signOut,
      refreshAccount,
      spaces: stored?.spaces ?? null,
      switchSpace,
    }),
    [
      status,
      stored,
      account,
      seller,
      request,
      signIn,
      signInDemo,
      register,
      signInGuest,
      registerSeller,
      signOut,
      refreshAccount,
      switchSpace,
    ],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const value = useContext(SessionContext);
  if (value === null) throw new Error('useSession outside SessionProvider');
  return value;
}
