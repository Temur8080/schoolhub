export { Permission, PERMISSION_LABELS, ORG_PERMISSIONS, ROLE_LABELS, STAFF_ROLES, SCHEDULE_ORGANIZER_ROLES, hasPermission, canViewSchedule, canManageSchedule, canOrganizePracticalSchedule, isPlatformRole, } from '@avtomaktab/shared';
import { Permission, STAFF_ROLES, ROLE_LABELS, hasPermission, isPlatformRole } from '@avtomaktab/shared';
export const STAFF_ROLE_OPTIONS = STAFF_ROLES.map((role) => ({
    value: role as string,
    label: ROLE_LABELS[role],
}));
export function canAccessNav(permissions: Permission[] | undefined, role: string, required?: Permission | Permission[], fallbackRoles?: string[]): boolean {
    if (isPlatformRole(role))
        return false;
    if (!required) {
        return fallbackRoles?.length ? fallbackRoles.includes(role) : true;
    }
    if (fallbackRoles?.includes(role))
        return true;
    if (permissions?.length) {
        return hasPermission(permissions, required);
    }
    return fallbackRoles?.includes(role) ?? false;
}
