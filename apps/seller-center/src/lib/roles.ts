import { cache } from 'react';
import { RoleSchema, type RoleGrants, type RoleSpace } from '@atlas/contracts';
import { z } from 'zod';
import { apiOrigin } from './security.ts';
import { accessToken } from './session.ts';

/** Why a roles call failed (the screens word each one). */
export type RolesFailure =
  | 'taken'
  | 'invalid'
  | 'inUse'
  | 'limit'
  | 'notFound'
  | 'forbidden'
  | 'unauthorized'
  | 'unavailable';

export class RolesApiError extends Error {
  public constructor(public readonly code: RolesFailure) {
    super(code);
  }
}

const base = (space: RoleSpace) =>
  space === 'staff' ? '/api/v1/admin/roles' : '/api/v1/seller/roles';

async function call<T>(path: string, schema: z.ZodType<T>, token: string, body?: unknown) {
  let response: Response;
  try {
    response = await fetch(new URL(path, apiOrigin(process.env)), {
      method: body === undefined ? 'GET' : 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new RolesApiError('unavailable');
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      details?: { fields?: { reason?: string }[] };
    } | null;
    const reason = payload?.details?.fields?.[0]?.reason;
    if (response.status === 422)
      throw new RolesApiError(
        reason === 'TAKEN'
          ? 'taken'
          : reason === 'IN_USE'
            ? 'inUse'
            : reason === 'LIMIT'
              ? 'limit'
              : 'invalid',
      );
    if (response.status === 401) throw new RolesApiError('unauthorized');
    if (response.status === 403) throw new RolesApiError('forbidden');
    if (response.status === 404) throw new RolesApiError('notFound');
    throw new RolesApiError('unavailable');
  }
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw new RolesApiError('unavailable');
  return parsed.data;
}

const RolesListSchema = z.object({
  features: z.array(z.object({ key: z.string(), editable: z.boolean() })),
  items: z.array(RoleSchema),
});
export type RolesList = z.infer<typeof RolesListSchema>;

export const listRoles = (space: RoleSpace, token: string) =>
  call(base(space), RolesListSchema, token);
export const saveRole = (
  space: RoleSpace,
  token: string,
  id: string | null,
  input: { name: string; grants: RoleGrants },
) => call(id ? `${base(space)}/${encodeURIComponent(id)}` : base(space), z.unknown(), token, input);
export const removeRole = (space: RoleSpace, token: string, id: string) =>
  call(`${base(space)}/${encodeURIComponent(id)}/remove`, z.unknown(), token, {});
export const assignRole = (space: RoleSpace, token: string, userId: string, roleId: string) =>
  call(`${base(space)}/members/${encodeURIComponent(userId)}`, z.unknown(), token, { roleId });

/**
 * What the signed-in account may do (menus only; the API checks every call). Null when it
 * cannot be read: the menu then shows everything, as before custom roles.
 */
export const myPermissions = cache(async (): Promise<ReadonlySet<string> | null> => {
  const token = await accessToken();
  if (!token) return null;
  return call('/api/v1/access', z.object({ permissions: z.array(z.string()) }), token)
    .then((data) => new Set(data.permissions))
    .catch(() => null);
});
