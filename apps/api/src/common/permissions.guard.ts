import { Injectable, CanActivate, ExecutionContext, ForbiddenException, } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { Permission, hasPermission, isPlatformRole } from '@avtomaktab/shared';
import { ROLES_KEY, PERMISSIONS_KEY, IS_PUBLIC_KEY } from './decorators';
@Injectable()
export class PermissionsGuard implements CanActivate {
    constructor(private reflector: Reflector) { }
    canActivate(context: ExecutionContext): boolean {
        const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (isPublic)
            return true;
        const requiredPerms = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (!requiredPerms?.length && !requiredRoles?.length) {
            return true;
        }
        const { user } = context.switchToHttp().getRequest();
        if (!user)
            throw new ForbiddenException('Autentifikatsiya kerak');
        if (user.isAccessLocked) {
            throw new ForbiddenException('Hisobingiz bloklangan');
        }
        const effective: Permission[] = user.permissions ?? [];
        if (effective.includes(Permission.PLATFORM_ALL) || isPlatformRole(user.role))
            return true;

        const roleOk = !!requiredRoles?.length && requiredRoles.includes(user.role as UserRole);
        const permOk = !!requiredPerms?.length && hasPermission(effective, requiredPerms);

        // @Roles + @RequirePermissions birga: rol YOKI huquq yetarli
        if (requiredRoles?.length && requiredPerms?.length) {
            if (roleOk || permOk)
                return true;
            throw new ForbiddenException('Huquq yetarli emas');
        }
        if (requiredPerms?.length && !permOk) {
            throw new ForbiddenException('Huquq yetarli emas');
        }
        if (requiredRoles?.length && !roleOk) {
            throw new ForbiddenException('Rol yetarli emas');
        }
        return true;
    }
}
