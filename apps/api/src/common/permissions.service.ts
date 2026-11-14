import { Injectable } from '@nestjs/common';
import { UserRole, Permission, resolveEffectivePermissions } from '@avtomaktab/shared';
@Injectable()
export class PermissionsService {
    resolve(role: UserRole, customPermissions: string[] = [], lockedPermissions: string[] = [], explicit = false): Permission[] {
        return resolveEffectivePermissions(role, customPermissions, lockedPermissions, explicit);
    }
    /** Foydalanuvchi yozuvidan (tashkilot bloklari bilan) amaldagi huquqlar. */
    effectiveOf(user: {
        role: string;
        permissions?: unknown;
        permissionsExplicit?: boolean | null;
        organization?: { lockedPermissions?: unknown } | null;
    }): Permission[] {
        return this.resolve(user.role as UserRole, this.parseJsonArray(user.permissions), this.parseJsonArray(user.organization?.lockedPermissions), user.permissionsExplicit === true);
    }
    parseJsonArray(value: unknown): string[] {
        if (Array.isArray(value))
            return value as string[];
        return [];
    }
}
