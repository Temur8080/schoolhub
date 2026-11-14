export { Permission, PERMISSION_LABELS, ORG_PERMISSIONS, ROLE_LABELS, hasPermission, canManageSchedule, canManageWalkIn, canOrganizePracticalSchedule, isPlatformRole, roleImpliesPermission, DIRECTOR_ONLY_PERMISSIONS, DIRECTOR_ONLY_ROLES, ROLE_DEFAULT_PERMISSIONS, } from '@avtomaktab/shared';
import { Permission, STAFF_ROLES, ROLE_LABELS, hasPermission, isPlatformRole, roleImpliesPermission } from '@avtomaktab/shared';
export const STAFF_ROLE_OPTIONS = STAFF_ROLES.map((role) => ({
    value: role as string,
    label: ROLE_LABELS[role],
}));
export function canAccessNav(
    permissions: Permission[] | undefined,
    role: string,
    required?: Permission | Permission[],
    fallbackRoles?: string[],
): boolean {
    if (isPlatformRole(role))
        return false;
    if (!required) {
        return fallbackRoles?.length ? fallbackRoles.includes(role) : true;
    }
    // Server bilan bir xil qoida: rol ro'yxatda bo'lsa-yu, rol odatda shu huquq bilan boshqarilsa —
    // huquq talab qilinadi (olib qo'yilgan huquq menyuni ham yashirsin).
    if (fallbackRoles?.includes(role) && !roleImpliesPermission(role, required))
        return true;
    if (permissions?.length)
        return hasPermission(permissions, required);
    return false;
}

/** Mashina / yoqilg‘i / poligon CRUD — API bilan mos. */
export function canMutateFleet(role?: string | null, permissions?: Permission[]): boolean {
    if (!role) return false;
    if (isPlatformRole(role)) return true;
    if (role === 'DIRECTOR' || role === 'MODERATOR' || role === 'MECHANIC') return true;
    return hasPermission(permissions ?? [], Permission.VEHICLES_MANAGE);
}
