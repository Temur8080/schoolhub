import { Injectable, CanActivate, ExecutionContext, ForbiddenException, } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { Permission, hasPermission, isPlatformRole, roleImpliesPermission } from '@avtomaktab/shared';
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
        // Tashkilot uchun platforma bloklagan funksiya — hech kimga (direktorga ham) ochilmaydi.
        const orgLocked = !!requiredPerms?.length &&
            requiredPerms.every((p) => (user.lockedPermissions ?? []).includes(p));

        // @Roles + @RequirePermissions birga:
        //  - huquq bo'lsa — o'tadi;
        //  - rol ro'yxatda bo'lsa-yu, lekin bu rol odatda shu huquq bilan boshqarilsa (rol standartida bor) —
        //    huquq talab qilinadi. Aks holda xodimdan huquqni olib qo'yish hech narsa o'zgartirmas edi.
        //  - rol standartida bu huquq bo'lmasa (masalan instruktorga maxsus ruxsat) — eski xatti-harakat: rol yetarli.
        if (requiredRoles?.length && requiredPerms?.length) {
            if (orgLocked)
                throw new ForbiddenException('Bu funksiya tashkilotingiz uchun o‘chirilgan');
            if (permOk)
                return true;
            if (roleOk && !roleImpliesPermission(user.role, requiredPerms))
                return true;
            throw new ForbiddenException('Huquq yetarli emas');
        }
        if (orgLocked)
            throw new ForbiddenException('Bu funksiya tashkilotingiz uchun o‘chirilgan');
        if (requiredPerms?.length && !permOk) {
            throw new ForbiddenException('Huquq yetarli emas');
        }
        if (requiredRoles?.length && !roleOk) {
            throw new ForbiddenException('Rol yetarli emas');
        }
        return true;
    }
}
