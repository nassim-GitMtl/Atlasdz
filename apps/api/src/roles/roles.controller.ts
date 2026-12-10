import {
  AssignRoleInputSchema,
  featuresOf,
  RoleSchema,
  SafeApplicationError,
  SaveRoleInputSchema,
  UuidSchema,
} from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import {
  AuthenticatedOnly,
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { RateLimited } from '../rate-limit/index.js';
import { ROLES, RolesError, RolesService, type Team } from './roles.js';

type Request = AuthenticatedRequest & CorrelatedRequest;
const GLOBAL = { scope: { type: 'GLOBAL' as const }, minimumAssurance: 'MFA' as const };

function mapped(error: unknown): never {
  if (error instanceof RolesError) {
    if (error.code === 'NOT_FOUND') throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const path = error.code === 'INVALID' ? 'grants' : error.code === 'IN_USE' ? 'role' : 'name';
    throw new SafeApplicationError('VALIDATION_FAILED', {
      fields: [{ path, reason: error.code }],
    });
  }
  throw error;
}
const id = (value: string) => {
  if (!UuidSchema.safeParse(value).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
  return value;
};
const saveInput = (body: unknown) => {
  const input = SaveRoleInputSchema.safeParse(body);
  if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
  return input.data;
};
const roleInput = (body: unknown) => {
  const input = AssignRoleInputSchema.safeParse(body);
  if (!input.success) throw new SafeApplicationError('VALIDATION_FAILED');
  return input.data.roleId;
};

/** Shared routes: the team comes from the signed-in administrator or shop owner. */
abstract class RolesRoutes {
  protected constructor(protected readonly roles: RolesService) {}
  protected abstract team(req: Request): { team: Team; userId: string };

  @Get()
  public async list(@Req() req: Request) {
    const { team } = this.team(req);
    const roles = await this.roles.list(team);
    return {
      features: featuresOf(team.space).map((feature) => ({
        key: feature.key,
        editable: feature.edit.length > 0,
      })),
      items: roles.map((role) => RoleSchema.parse(role)),
    };
  }

  @Post()
  @HttpCode(201)
  public async create(@Req() req: Request, @Body() body: unknown) {
    const { team, userId } = this.team(req);
    return this.roles.create(team, userId, saveInput(body), req.correlationId).catch(mapped);
  }

  @Post(':roleId')
  @HttpCode(200)
  public async update(@Req() req: Request, @Param('roleId') roleId: string, @Body() body: unknown) {
    const { team, userId } = this.team(req);
    await this.roles
      .update(team, userId, id(roleId), saveInput(body), req.correlationId)
      .catch(mapped);
    return { status: 'SAVED' };
  }

  @Post(':roleId/remove')
  @HttpCode(200)
  public async remove(@Req() req: Request, @Param('roleId') roleId: string) {
    const { team, userId } = this.team(req);
    await this.roles.remove(team, userId, id(roleId), req.correlationId).catch(mapped);
    return { status: 'REMOVED' };
  }

  @Post('members/:userId')
  @HttpCode(200)
  public async assign(
    @Req() req: Request,
    @Param('userId') memberId: string,
    @Body() body: unknown,
  ) {
    const { team, userId } = this.team(req);
    if (id(memberId) === userId) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    await this.roles
      .assign(team, userId, memberId, id(roleInput(body)), req.correlationId)
      .catch(mapped);
    return { status: 'ASSIGNED' };
  }
}

/** Admin › Rôles: the administrator's roles for the Atlas DZ team. */
@Controller('api/v1/admin/roles')
@RequirePermission('staff.manage', GLOBAL)
@RateLimited('authenticated', 'admin.roles')
export class AdminRolesController extends RolesRoutes {
  public constructor(@Inject(ROLES) roles: RolesService) {
    super(roles);
  }
  protected team(req: Request) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'staff') throw new SafeApplicationError('FORBIDDEN');
    return { team: { space: 'staff' } as const, userId: p.userId };
  }
}

/** Seller Center › Équipe › Rôles: the owner's roles for the shop's team. */
@Controller('api/v1/seller/roles')
@RequirePermission('seller.team.manage', { minimumAssurance: 'MFA' })
@RateLimited('authenticated', 'sellers.roles')
export class SellerRolesController extends RolesRoutes {
  public constructor(@Inject(ROLES) roles: RolesService) {
    super(roles);
  }
  protected team(req: Request) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
      throw new SafeApplicationError('FORBIDDEN');
    return { team: { space: 'shop', sellerId: p.scope.id } as const, userId: p.userId };
  }
}

/** The signed-in account's permission codes, for menus (each call is still checked). */
@Controller('api/v1/access')
export class AccessController {
  @Get()
  @AuthenticatedOnly()
  @RateLimited('authenticated', 'access.read')
  public read(@Req() req: Request) {
    const p = getRequestPrincipal(req);
    return {
      actorType: p.actorType,
      permissions: [...new Set(p.permissionGrants.map((grant) => grant.permission))].sort(),
    };
  }
}
