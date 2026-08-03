import { Injectable } from '@nestjs/common';
import { UserRole, Permission, resolveEffectivePermissions } from '@avtomaktab/shared';
@Injectable()
export class PermissionsService {
    resolve(role: UserRole, customPermissions: string[] = [], lockedPermissions: string[] = []): Permission[] {
        return resolveEffectivePermissions(role, customPermissions, lockedPermissions);
    }
    parseJsonArray(value: unknown): string[] {
        if (Array.isArray(value))
            return value as string[];
        return [];
    }
}
