import { Injectable, CanActivate, ExecutionContext, ForbiddenException, } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { Permission, hasPermission, isPlatformRole } from '@avtomaktab/shared';
import { ROLES_KEY, PERMISSIONS_KEY, IS_PUBLIC_KEY } from './decorators';
@Injectable()
export class RolesGuard implements CanActivate {
    constructor(private reflector: Reflector) { }
    canActivate(context: ExecutionContext): boolean {
        const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (isPublic)
            return true;
        const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (!requiredRoles?.length)
            return true;
        const { user } = context.switchToHttp().getRequest();
        if (!user)
            throw new ForbiddenException('Authentication required');
        if (isPlatformRole(user.role)) {
            return true;
        }
        if (requiredRoles.includes(user.role)) {
            // @RequirePermissions ham bo'lsa, yakuniy qarorni PermissionsGuard qiladi
            return true;
        }
        // Custom permissions can grant access even when role is not in @Roles list
        const requiredPerms = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (requiredPerms?.length && hasPermission((user.permissions ?? []) as Permission[], requiredPerms)) {
            return true;
        }
        throw new ForbiddenException('Huquq yetarli emas');
    }
}
