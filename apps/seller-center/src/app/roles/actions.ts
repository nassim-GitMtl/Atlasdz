'use server';

import { featuresOf, UuidSchema, type RoleGrants, type RoleSpace } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { assignRole, removeRole, RolesApiError, saveRole, type RolesFailure } from '@/lib/roles';
import { trustedMutationOrigin } from '@/lib/security';
import { accessToken } from '@/lib/session';

export interface RoleState {
  readonly error?: RolesFailure | 'csrf' | 'name' | 'empty';
  readonly done?: 'saved' | 'removed' | 'assigned';
  /** Bumps on success so a new-role form starts empty again. */
  readonly at?: number;
}

async function signedIn(): Promise<string | null> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return null;
  return (await accessToken()) ?? null;
}
const spaceOf = (form: FormData): RoleSpace => (form.get('space') === 'staff' ? 'staff' : 'shop');
const failure = (error: unknown): RoleState => ({
  error: error instanceof RolesApiError ? error.code : 'unavailable',
});
function refresh(space: RoleSpace) {
  if (space === 'staff') {
    revalidatePath('/admin/roles');
    revalidatePath('/admin/staff');
  } else {
    revalidatePath('/team/roles');
    revalidatePath('/team');
  }
}

/** Creates or edits a role from its name and « Voir » / « Modifier » switches. */
export async function saveRoleAction(_state: RoleState, form: FormData): Promise<RoleState> {
  const token = await signedIn();
  if (!token) return { error: 'csrf' };
  const space = spaceOf(form);
  const id = UuidSchema.safeParse(form.get('id'));
  const name = String(form.get('name') ?? '').trim();
  if (name.length < 2 || name.length > 60) return { error: 'name' };
  const grants: RoleGrants = {};
  for (const feature of featuresOf(space)) {
    const edit = feature.edit.length > 0 && form.get(`edit:${feature.key}`) === 'on';
    grants[feature.key] = edit
      ? 'EDIT'
      : form.get(`view:${feature.key}`) === 'on'
        ? 'VIEW'
        : 'NONE';
  }
  if (Object.values(grants).every((access) => access === 'NONE')) return { error: 'empty' };
  try {
    await saveRole(space, token, id.success ? id.data : null, { name, grants });
  } catch (error) {
    return failure(error);
  }
  refresh(space);
  return { done: 'saved', at: Date.now() };
}

/** Retires a role nobody holds. */
export async function removeRoleAction(_state: RoleState, form: FormData): Promise<RoleState> {
  const token = await signedIn();
  if (!token) return { error: 'csrf' };
  const space = spaceOf(form);
  const id = UuidSchema.safeParse(form.get('id'));
  if (!id.success) return { error: 'notFound' };
  try {
    await removeRole(space, token, id.data);
  } catch (error) {
    return failure(error);
  }
  refresh(space);
  return { done: 'removed', at: Date.now() };
}

/** Gives a team member another role. */
export async function assignRoleAction(_state: RoleState, form: FormData): Promise<RoleState> {
  const token = await signedIn();
  if (!token) return { error: 'csrf' };
  const space = spaceOf(form);
  const userId = UuidSchema.safeParse(form.get('userId'));
  const roleId = UuidSchema.safeParse(form.get('roleId'));
  if (!userId.success || !roleId.success) return { error: 'notFound' };
  try {
    await assignRole(space, token, userId.data, roleId.data);
  } catch (error) {
    return failure(error);
  }
  refresh(space);
  return { done: 'assigned', at: Date.now() };
}
