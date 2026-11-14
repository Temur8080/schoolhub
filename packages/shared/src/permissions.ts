import { UserRole } from './index';
export enum Permission {
    PLATFORM_ALL = 'PLATFORM_ALL',
    GEO_MANAGE = 'GEO_MANAGE',
    ORG_MANAGE = 'ORG_MANAGE',
    STAFF_MANAGE = 'STAFF_MANAGE',
    STUDENTS_MANAGE = 'STUDENTS_MANAGE',
    GROUPS_MANAGE = 'GROUPS_MANAGE',
    SCHEDULE_MANAGE = 'SCHEDULE_MANAGE',
    SCHEDULE_VIEW = 'SCHEDULE_VIEW',
    WALK_IN_MANAGE = 'WALK_IN_MANAGE',
    PAYMENTS_MANAGE = 'PAYMENTS_MANAGE',
    EXPENSES_MANAGE = 'EXPENSES_MANAGE',
    CRM_MANAGE = 'CRM_MANAGE',
    FLEET_MANAGE = 'FLEET_MANAGE',
    REPORTS_VIEW = 'REPORTS_VIEW',
    LMS_MANAGE = 'LMS_MANAGE',
    VEHICLES_MANAGE = 'VEHICLES_MANAGE',
    NOTIFICATIONS_SEND = 'NOTIFICATIONS_SEND',
    CAMERAS_VIEW = 'CAMERAS_VIEW'
}
export const ALL_PERMISSIONS = Object.values(Permission);
const PLATFORM_PERMISSIONS: Permission[] = [
    Permission.PLATFORM_ALL,
    Permission.GEO_MANAGE,
    Permission.ORG_MANAGE,
];
export const ORG_PERMISSIONS: Permission[] = ALL_PERMISSIONS.filter((p) => !PLATFORM_PERMISSIONS.includes(p));
export const SCHEDULE_ORGANIZER_ROLES: UserRole[] = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.REGISTRAR,
    UserRole.GROUP_LEADER,
    UserRole.MECHANIC,
    UserRole.PRACTICE_DESK,
];
export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, Permission[]> = {
    [UserRole.SUPER_ADMIN]: ALL_PERMISSIONS,
    [UserRole.SUPPORT]: [Permission.PLATFORM_ALL, Permission.ORG_MANAGE, Permission.REPORTS_VIEW],
    [UserRole.DIRECTOR]: [...ORG_PERMISSIONS],
    [UserRole.MODERATOR]: [
        Permission.STAFF_MANAGE,
        Permission.FLEET_MANAGE,
        Permission.VEHICLES_MANAGE,
        Permission.CRM_MANAGE,
        Permission.SCHEDULE_MANAGE,
        Permission.SCHEDULE_VIEW,
        Permission.WALK_IN_MANAGE,
        Permission.REPORTS_VIEW,
        Permission.STUDENTS_MANAGE,
        Permission.GROUPS_MANAGE,
        Permission.PAYMENTS_MANAGE,
        Permission.EXPENSES_MANAGE,
        Permission.CAMERAS_VIEW,
    ],
    [UserRole.REGISTRAR]: [
        Permission.STUDENTS_MANAGE,
        Permission.GROUPS_MANAGE,
        Permission.CRM_MANAGE,
        Permission.SCHEDULE_MANAGE,
        Permission.SCHEDULE_VIEW,
        Permission.FLEET_MANAGE,
        Permission.PAYMENTS_MANAGE,
        Permission.EXPENSES_MANAGE,
        Permission.REPORTS_VIEW,
    ],
    [UserRole.GROUP_LEADER]: [
        Permission.STUDENTS_MANAGE,
        Permission.GROUPS_MANAGE,
        Permission.SCHEDULE_MANAGE,
        Permission.SCHEDULE_VIEW,
        Permission.FLEET_MANAGE,
    ],
    [UserRole.INSTRUCTOR]: [
        Permission.SCHEDULE_VIEW,
        Permission.FLEET_MANAGE,
        Permission.STUDENTS_MANAGE,
        Permission.GROUPS_MANAGE,
    ],
    [UserRole.ACCOUNTANT]: [
        Permission.PAYMENTS_MANAGE,
        Permission.EXPENSES_MANAGE,
        Permission.REPORTS_VIEW,
        Permission.SCHEDULE_VIEW,
    ],
    [UserRole.THEORY_TEACHER]: [
        Permission.LMS_MANAGE,
        Permission.SCHEDULE_VIEW,
        Permission.STUDENTS_MANAGE,
    ],
    [UserRole.MECHANIC]: [
        Permission.VEHICLES_MANAGE,
        Permission.FLEET_MANAGE,
        Permission.EXPENSES_MANAGE,
        Permission.REPORTS_VIEW,
        Permission.SCHEDULE_VIEW,
        Permission.SCHEDULE_MANAGE,
        Permission.WALK_IN_MANAGE,
    ],
    [UserRole.MARKETOLOG]: [
        Permission.CRM_MANAGE,
        Permission.NOTIFICATIONS_SEND,
        Permission.REPORTS_VIEW,
        Permission.STUDENTS_MANAGE,
        Permission.SCHEDULE_VIEW,
    ],
    [UserRole.PRACTICE_DESK]: [
        Permission.SCHEDULE_VIEW,
        Permission.SCHEDULE_MANAGE,
        Permission.WALK_IN_MANAGE,
    ],
    [UserRole.STUDENT]: [],
    [UserRole.PARENT]: [],
};
export const PERMISSION_LABELS: Record<Permission, string> = {
    [Permission.PLATFORM_ALL]: 'Platforma (to\'liq)',
    [Permission.GEO_MANAGE]: 'Viloyat va tumanlar',
    [Permission.ORG_MANAGE]: 'Tashkilotlar va direktorlar',
    [Permission.STAFF_MANAGE]: 'Xodimlar',
    [Permission.STUDENTS_MANAGE]: 'O\'quvchilar',
    [Permission.GROUPS_MANAGE]: 'Guruhlar',
    [Permission.SCHEDULE_MANAGE]: 'Jadval (tashkil etish)',
    [Permission.SCHEDULE_VIEW]: 'Jadval (ko‘rish)',
    [Permission.WALK_IN_MANAGE]: 'Tashqi amaliy',
    [Permission.PAYMENTS_MANAGE]: 'To\'lovlar',
    [Permission.EXPENSES_MANAGE]: 'Xarajatlar',
    [Permission.CRM_MANAGE]: 'CRM / Arizalar',
    [Permission.FLEET_MANAGE]: 'GPS va marshrutlar',
    [Permission.REPORTS_VIEW]: 'Hisobotlar',
    [Permission.LMS_MANAGE]: 'LMS / Nazariya',
    [Permission.VEHICLES_MANAGE]: 'Avtomobillar',
    [Permission.NOTIFICATIONS_SEND]: 'Bildirishnomalar',
    [Permission.CAMERAS_VIEW]: 'Kuzatuv kameralari',
};
export const ROLE_LABELS: Record<UserRole, string> = {
    [UserRole.SUPER_ADMIN]: 'Platforma administratori',
    [UserRole.SUPPORT]: 'Texnik yordam',
    [UserRole.DIRECTOR]: 'Direktor',
    [UserRole.MODERATOR]: 'Moderator',
    [UserRole.REGISTRAR]: 'Registrator',
    [UserRole.GROUP_LEADER]: 'Guruh rahbari',
    [UserRole.ACCOUNTANT]: 'Buxgalter',
    [UserRole.THEORY_TEACHER]: 'Nazariy o‘qituvchi',
    [UserRole.INSTRUCTOR]: 'Instruktor',
    [UserRole.MECHANIC]: 'Mexanik',
    [UserRole.MARKETOLOG]: 'Marketolog',
    [UserRole.PRACTICE_DESK]: 'Poligon operatori',
    [UserRole.STUDENT]: 'O‘quvchi',
    [UserRole.PARENT]: 'Ota-ona',
};
export const STAFF_ROLES: UserRole[] = [
    UserRole.MODERATOR,
    UserRole.REGISTRAR,
    UserRole.GROUP_LEADER,
    UserRole.ACCOUNTANT,
    UserRole.THEORY_TEACHER,
    UserRole.INSTRUCTOR,
    UserRole.MECHANIC,
    UserRole.MARKETOLOG,
    UserRole.PRACTICE_DESK,
];
/**
 * Amaldagi huquqlar.
 *
 * - `explicit = true` (xodim huquqlari tahrirlangan): xodim ro'yxati — yagona manba.
 *   Rol standartidagi huquqni olib qo'yish shu yo'l bilan ishlaydi.
 * - `explicit = false` (eski yozuvlar / hech qachon tahrirlanmagan): rol standarti + qo'shimcha ro'yxat.
 *   Mavjud xodimlarning huquqlari migratsiyadan keyin o'zgarmasligi uchun.
 * - Tashkilot darajasida bloklangan huquqlar har doim chiqarib tashlanadi (direktor uchun ham).
 */
export function resolveEffectivePermissions(role: UserRole, customPermissions: string[] = [], lockedPermissions: string[] = [], explicit = false): Permission[] {
    let base: Permission[];
    const custom = customPermissions.filter((p): p is Permission => ALL_PERMISSIONS.includes(p as Permission));
    if (role === UserRole.SUPER_ADMIN) {
        base = ALL_PERMISSIONS;
    }
    else if (role === UserRole.DIRECTOR) {
        base = ROLE_DEFAULT_PERMISSIONS[UserRole.DIRECTOR] ?? [];
    }
    else {
        const defaults = ROLE_DEFAULT_PERMISSIONS[role] ?? [];
        if (explicit) {
            // Tashkilot xodimiga platforma huquqi berilmaydi
            base = role === UserRole.SUPPORT ? custom : custom.filter((p) => ORG_PERMISSIONS.includes(p));
        }
        else if (custom.length > 0) {
            base = Array.from(new Set([...defaults, ...custom]));
        }
        else {
            base = defaults;
        }
    }
    const locked = new Set(lockedPermissions);
    return base.filter((p) => !locked.has(p));
}
/**
 * Rol standarti shu huquq(lar)dan birini o'z ichiga oladimi.
 * Guard va menyu uchun: agar rol odatda shu huquq bilan boshqarilsa — rolning o'zi
 * yetarli emas, huquq talab qilinadi (aks holda huquqni olib qo'yish ishlamaydi).
 */
export function roleImpliesPermission(role: UserRole | string, required: Permission | Permission[]): boolean {
    const defaults = ROLE_DEFAULT_PERMISSIONS[role as UserRole] ?? [];
    const list = Array.isArray(required) ? required : [required];
    return list.some((p) => defaults.includes(p));
}
/** Huquqni faqat direktor (yoki platforma) bera oladi. */
export const DIRECTOR_ONLY_PERMISSIONS: Permission[] = [Permission.STAFF_MANAGE];
/** Faqat direktor tayinlay oladigan rollar. */
export const DIRECTOR_ONLY_ROLES: UserRole[] = [UserRole.MODERATOR];
export function hasPermission(effective: Permission[], required: Permission | Permission[]): boolean {
    if (effective.includes(Permission.PLATFORM_ALL))
        return true;
    const list = Array.isArray(required) ? required : [required];
    return list.some((p) => effective.includes(p));
}
export function canViewSchedule(effective: Permission[] = []): boolean {
    return hasPermission(effective, [Permission.SCHEDULE_VIEW, Permission.SCHEDULE_MANAGE]);
}
export function canManageSchedule(effective: Permission[] = []): boolean {
    return hasPermission(effective, Permission.SCHEDULE_MANAGE);
}
/** Tashqi (walk-in) amaliy — alohida huquq; guruh rahbarida default yo‘q. */
export function canManageWalkIn(
    role: UserRole | string | undefined,
    effective: Permission[] = [],
): boolean {
    if (role === UserRole.SUPER_ADMIN || role === UserRole.DIRECTOR)
        return true;
    return hasPermission(effective, Permission.WALK_IN_MANAGE);
}
/** Mexanik avtopark masʼuli — amaliy mashg‘ulotni mashina bilan belgilaydi. */
export function canOrganizePracticalSchedule(
    role: UserRole | string | undefined,
    effective: Permission[] = [],
): boolean {
    if (role === UserRole.MECHANIC ||
        role === UserRole.DIRECTOR ||
        role === UserRole.MODERATOR ||
        role === UserRole.PRACTICE_DESK ||
        role === UserRole.SUPER_ADMIN) {
        return true;
    }
    return canManageSchedule(effective);
}
