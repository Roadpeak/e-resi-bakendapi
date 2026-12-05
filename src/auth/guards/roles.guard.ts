import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../../common/decorators/roles.decorator.js';
import { pagesForRoute, type AdminAccess } from '../../admin/admin-access.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!required?.length) return true;
    const req = ctx.switchToHttp().getRequest<{ user?: { role: UserRole; adminAccess?: AdminAccess }; route?: { path?: string }; path?: string }>();
    const user = req.user;
    if (!user || !required.includes(user.role)) return false;

    // An admin team member only reaches the routes behind the pages they were given.
    const access = user.role === UserRole.ADMIN ? user.adminAccess : undefined;
    if (access && !access.full && required.includes(UserRole.ADMIN)) {
      const pages = pagesForRoute(req.route?.path ?? req.path ?? '');
      if (!pages || !(pages.includes('*') || pages.some((p) => access.pages.includes(p)))) {
        throw new ForbiddenException('Your admin role does not include this page');
      }
    }
    return true;
  }
}
