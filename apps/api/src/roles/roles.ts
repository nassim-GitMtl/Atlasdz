import { randomBytes } from 'node:crypto';
import {
  featuresOf,
  grantsFor,
  permissionsFor,
  type Role,
  type RoleSpace,
  type SaveRoleInput,
} from '@atlas/contracts';
import type { Pool, PoolClient } from 'pg';

export const ROLES = Symbol('atlas.roles');

/** The Atlas DZ team, or one shop's team. */
export type Team =
  { readonly space: 'staff' } | { readonly space: 'shop'; readonly sellerId: string };

export class RolesError extends Error {
  public constructor(public readonly code: 'NOT_FOUND' | 'TAKEN' | 'INVALID' | 'IN_USE' | 'LIMIT') {
    super(code);
  }
}

const MAX_ROLES = 20;
const SYSTEM = {
  staff: { full: 'PLATFORM_ADMIN', base: 'MARKETPLACE_STAFF', actor: 'staff' },
  shop: { full: 'SELLER_OWNER', base: 'SELLER_STAFF', actor: 'seller_user' },
} as const;

/** SQL: `r` is a custom role of the team ($1 = the seller id, or null for staff). */
const ownedRole = (team: Team) =>
  team.space === 'staff'
    ? `$1::uuid IS NULL AND r.actor_type = 'staff' AND r.seller_id IS NULL AND r.label IS NOT NULL AND NOT r.is_system`
    : `r.actor_type = 'seller_user' AND r.seller_id = $1::uuid AND NOT r.is_system`;
/** SQL: `a` is a live assignment in the team's scope. */
const inScope = (team: Team) =>
  team.space === 'staff'
    ? `$1::uuid IS NULL AND a.scope_type = 'GLOBAL' AND a.revoked_at IS NULL`
    : `a.scope_type = 'SELLER' AND a.scope_id = $1::uuid AND a.revoked_at IS NULL`;
const teamParams = (team: Team): unknown[] => (team.space === 'staff' ? [null] : [team.sellerId]);

/**
 * Custom roles (approved 2026-12-09): the administrator builds roles for the Atlas DZ team, a
 * shop owner for the shop's team. A role's « Voir » / « Modifier » switches become permission
 * codes (contracts `featuresOf`); the full role and the default team role are fixed. Members
 * hold one role; a change applies on their next request (permissions are read per request).
 */
export class RolesService {
  public constructor(private readonly pool: Pool) {}

  /** The full role, the default team role, then custom roles (oldest first). */
  public async list(team: Team): Promise<Role[]> {
    const system = SYSTEM[team.space];
    const { rows } = await this.pool.query<{
      id: string;
      code: string;
      label: string | null;
      codes: string[] | null;
      members: number;
      updated_at: Date | null;
    }>(
      `SELECT r.id, r.code, r.label, r.updated_at,
         (SELECT array_agg(p.code) FROM identity.role_permissions rp
          JOIN identity.permissions p ON p.id = rp.permission_id AND p.status = 'ACTIVE'
          WHERE rp.role_id = r.id AND rp.revoked_at IS NULL) AS codes,
         (SELECT count(DISTINCT a.user_id)::int FROM identity.user_role_assignments a
          JOIN identity.users u ON u.id = a.user_id AND u.status = 'ACTIVE'
          WHERE a.role_id = r.id AND ${inScope(team)}) AS members
       FROM identity.roles r
       WHERE r.status = 'ACTIVE'
         AND ((r.is_system AND r.code IN ('${system.full}', '${system.base}')) OR (${ownedRole(team)}))
       ORDER BY r.code = '${system.full}' DESC, r.code = '${system.base}' DESC, r.created_at, r.id`,
      teamParams(team),
    );
    return rows.map((row) => ({
      id: row.code === system.full ? null : row.id,
      name: row.label ?? row.code,
      kind: row.code === system.full ? 'FULL' : row.code === system.base ? 'DEFAULT' : 'CUSTOM',
      grants: grantsFor(team.space, row.codes ?? []),
      members: row.members,
      updatedAt: row.updated_at?.toISOString() ?? null,
    }));
  }

  public async create(team: Team, actorId: string, input: SaveRoleInput, correlationId: string) {
    const codes = this.codes(team.space, input);
    return this.tx(async (client) => {
      // Serializes role creation per team (the limit below).
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `atlas.roles.${team.space === 'staff' ? 'staff' : team.sellerId}`,
      ]);
      const count = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM identity.roles r WHERE r.status = 'ACTIVE' AND ${ownedRole(team)}`,
        teamParams(team),
      );
      if ((count.rows[0]?.n ?? 0) >= MAX_ROLES) throw new RolesError('LIMIT');
      const scope = team.space === 'staff' ? 'GLOBAL' : 'SELLER';
      const created = await this.unique(() =>
        client.query<{ id: string }>(
          `INSERT INTO identity.roles
             (code, actor_type, assignment_scope_type, status, is_system, description, label,
              seller_id, created_by, updated_at)
           VALUES ($1, $2, $3, 'ACTIVE', false, $4, $5, $6, $7, clock_timestamp())
           RETURNING id`,
          [
            `CUSTOM_${randomBytes(12).toString('hex').toUpperCase()}`,
            SYSTEM[team.space].actor,
            scope,
            `Custom role: ${input.name}`.slice(0, 500),
            input.name,
            team.space === 'shop' ? team.sellerId : null,
            actorId,
          ],
        ),
      );
      const id = created.rows[0]?.id;
      if (!id) throw new Error('Role was not created');
      await this.setCodes(client, id, codes, actorId);
      await this.audit(client, team, actorId, 'role.created', id, correlationId, {
        name: input.name,
        permissions: codes,
      });
      return { id };
    });
  }

  public async update(
    team: Team,
    actorId: string,
    roleId: string,
    input: SaveRoleInput,
    correlationId: string,
  ) {
    const codes = this.codes(team.space, input);
    await this.tx(async (client) => {
      await this.lockOwned(client, team, roleId);
      await this.unique(() =>
        client.query(
          `UPDATE identity.roles SET label = $2, description = $3, updated_at = clock_timestamp()
           WHERE id = $1`,
          [roleId, input.name, `Custom role: ${input.name}`.slice(0, 500)],
        ),
      );
      await this.setCodes(client, roleId, codes, actorId);
      await this.audit(client, team, actorId, 'role.updated', roleId, correlationId, {
        name: input.name,
        permissions: codes,
      });
    });
  }

  /** Retires a custom role nobody holds (it stays for the history). */
  public async remove(team: Team, actorId: string, roleId: string, correlationId: string) {
    await this.tx(async (client) => {
      await this.lockOwned(client, team, roleId);
      const held = await client.query(
        `SELECT 1 FROM identity.user_role_assignments WHERE role_id = $1 AND revoked_at IS NULL
         LIMIT 1`,
        [roleId],
      );
      if (held.rows.length > 0) throw new RolesError('IN_USE');
      await client.query(
        `UPDATE identity.roles SET status = 'DEPRECATED', deprecated_at = clock_timestamp(),
           updated_at = clock_timestamp()
         WHERE id = $1`,
        [roleId],
      );
      await this.audit(client, team, actorId, 'role.removed', roleId, correlationId, {});
    });
  }

  /**
   * Gives a team member (never the administrator or owner) the default team role or one of the
   * team's custom roles. Access changes on the member's next request.
   */
  public async assign(
    team: Team,
    actorId: string,
    memberId: string,
    roleId: string,
    correlationId: string,
  ) {
    const system = SYSTEM[team.space];
    await this.tx(async (client) => {
      const target = await client.query<{ id: string }>(
        `SELECT r.id FROM identity.roles r
         WHERE r.id = $2 AND r.status = 'ACTIVE'
           AND ((r.is_system AND r.code = '${system.base}') OR (${ownedRole(team)}))
         FOR SHARE`,
        [...teamParams(team), roleId],
      );
      if (target.rows.length !== 1) throw new RolesError('NOT_FOUND');
      // The member's live assignments in this team (an administrator/owner is never changed).
      const current = await client.query<{ id: string; role_id: string; code: string }>(
        `SELECT a.id, a.role_id, r.code FROM identity.user_role_assignments a
         JOIN identity.roles r ON r.id = a.role_id
         WHERE a.user_id = $2 AND a.actor_type = '${system.actor}' AND ${inScope(team)}
           AND ((r.is_system AND r.code IN ('${system.full}', '${system.base}'))
             OR (${ownedRole(team)}))
         FOR UPDATE OF a`,
        [...teamParams(team), memberId],
      );
      if (current.rows.length === 0 || current.rows.some((row) => row.code === system.full)) {
        throw new RolesError('NOT_FOUND');
      }
      if (current.rows.length === 1 && current.rows[0]?.role_id === roleId) return;
      await client.query(
        `UPDATE identity.user_role_assignments
         SET revoked_at = clock_timestamp(), revoked_by = $2, revoke_reason = 'Role changed'
         WHERE id = ANY($1::uuid[])`,
        [current.rows.map((row) => row.id), actorId],
      );
      await client.query(
        `INSERT INTO identity.user_role_assignments
           (user_id, role_id, actor_type, scope_type, scope_id, granted_by, granted_reason)
         SELECT $1, r.id, r.actor_type, r.assignment_scope_type, $3::uuid, $4, 'Role chosen by the team manager'
         FROM identity.roles r WHERE r.id = $2`,
        [memberId, roleId, team.space === 'shop' ? team.sellerId : null, actorId],
      );
      await this.audit(client, team, actorId, 'role.assigned', roleId, correlationId, {
        memberId,
      });
    });
  }

  /** The codes for the switches; at least one feature must be on. */
  private codes(space: RoleSpace, input: SaveRoleInput): string[] {
    const keys = new Set(featuresOf(space).map((feature) => feature.key));
    const unknown = Object.keys(input.grants).some((key) => !keys.has(key));
    const codes = permissionsFor(space, input.grants);
    if (unknown || codes.length === 0) throw new RolesError('INVALID');
    return codes;
  }

  private async lockOwned(client: PoolClient, team: Team, roleId: string) {
    const found = await client.query(
      `SELECT r.id FROM identity.roles r
       WHERE r.id = $2 AND r.status = 'ACTIVE' AND ${ownedRole(team)} FOR UPDATE`,
      [...teamParams(team), roleId],
    );
    if (found.rows.length !== 1) throw new RolesError('NOT_FOUND');
  }

  /** Makes the role's live grants exactly `codes` (old grants are revoked, kept for history). */
  private async setCodes(client: PoolClient, roleId: string, codes: string[], actorId: string) {
    const found = await client.query<{ id: string }>(
      `SELECT id FROM identity.permissions WHERE code = ANY($1::text[]) AND status = 'ACTIVE'`,
      [codes],
    );
    if (found.rows.length !== codes.length) throw new Error('Role permission codes are missing');
    const ids = found.rows.map((row) => row.id);
    await client.query(
      `UPDATE identity.role_permissions
       SET revoked_at = clock_timestamp(), revoked_by = $3, revoke_reason = 'Role changed'
       WHERE role_id = $1 AND revoked_at IS NULL AND NOT (permission_id = ANY($2::uuid[]))`,
      [roleId, ids, actorId],
    );
    await client.query(
      `INSERT INTO identity.role_permissions (role_id, permission_id, granted_by)
       SELECT $1, p, $3 FROM unnest($2::uuid[]) AS p
       WHERE NOT EXISTS (SELECT 1 FROM identity.role_permissions rp
         WHERE rp.role_id = $1 AND rp.permission_id = p AND rp.revoked_at IS NULL)`,
      [roleId, ids, actorId],
    );
  }

  private async audit(
    client: PoolClient,
    team: Team,
    actorId: string,
    action: string,
    roleId: string,
    correlationId: string,
    after: Record<string, unknown>,
  ) {
    await client.query(
      `INSERT INTO platform.audit_events
         (actor_type, actor_id, action, outcome, entity_type, entity_id, correlation_id, after_data)
       VALUES ($1, $2, $3, 'SUCCEEDED', 'role', $4, $5, $6)`,
      [
        SYSTEM[team.space].actor,
        actorId,
        action,
        roleId,
        correlationId,
        { ...after, ...(team.space === 'shop' ? { sellerId: team.sellerId } : {}) },
      ],
    );
  }

  private async unique<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new RolesError('TAKEN');
      throw error;
    }
  }

  private async tx<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
