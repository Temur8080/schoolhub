'use client';
import { canAccessNav, Permission } from '@/lib/permissions';
import { isPlatformRole } from '@schoolhub/shared';
import type { AuthUser } from '@/lib/api';

export type NavItem = {
    href: string;
    label: string;
    permission?: Permission | Permission[];
    roles?: string[];
    orgOnly?: boolean;
    children?: NavItem[];
};
export const ORG_ROUTES = [
    '/staff',
    '/staff-attendance',
    '/payroll',
    '/students',
    '/groups',
    '/timetable',
    '/attendance',
    '/academics',
    '/fleet',
    '/avtopark',
    '/cameras',
    '/rooms',
    '/crm',
    '/payments',
    '/expenses',
    '/reports',
    '/branches',
    '/settings',
    '/notifications',
];
const FLEET_NAV_PERMS: Permission[] = [Permission.FLEET_MANAGE, Permission.STAFF_MANAGE, Permission.VEHICLES_MANAGE];
const FLEET_NAV_ROLES = ['DIRECTOR', 'MODERATOR', 'DRIVER', 'MECHANIC', 'CLASS_TEACHER', 'REGISTRAR'];
const PAYROLL_NAV_PERMS: Permission[] = [Permission.STAFF_MANAGE, Permission.PAYMENTS_MANAGE];
const PAYROLL_NAV_ROLES = ['DIRECTOR', 'MODERATOR', 'ACCOUNTANT'];
const SETTINGS_NAV_ROLES = ['DIRECTOR', 'MODERATOR', 'DRIVER', 'TEACHER', 'CLASS_TEACHER'];
const STAFF_NAV_ROLES = ['DIRECTOR', 'MODERATOR'];
export const NAV_GROUPS: Array<{
    label: string;
    items: NavItem[];
}> = [
    {
        label: 'Boshqaruv',
        items: [
            { href: '/dashboard', label: 'Dashboard' },
            {
                href: '/staff',
                label: 'Xodimlar',
                permission: PAYROLL_NAV_PERMS,
                roles: [...STAFF_NAV_ROLES, ...PAYROLL_NAV_ROLES],
                orgOnly: true,
                children: [
                    { href: '/staff', label: "Ro'yxat", permission: Permission.STAFF_MANAGE, roles: STAFF_NAV_ROLES, orgOnly: true },
                    { href: '/staff-attendance', label: 'Keldi / Ketdi', permission: Permission.STAFF_MANAGE, roles: STAFF_NAV_ROLES, orgOnly: true },
                    { href: '/payroll', label: 'Ish haqqi', permission: PAYROLL_NAV_PERMS, roles: PAYROLL_NAV_ROLES, orgOnly: true },
                ],
            },
        ],
    },
    {
        label: "O'quv jarayoni",
        items: [
            { href: '/academics', label: 'O‘quv jarayoni', permission: [Permission.GROUPS_MANAGE, Permission.SCHEDULE_MANAGE], roles: ['DIRECTOR', 'MODERATOR', 'HEAD_TEACHER'], orgOnly: true },
            { href: '/rooms', label: 'Xonalar', permission: [Permission.GROUPS_MANAGE, Permission.SCHEDULE_MANAGE], roles: ['DIRECTOR', 'MODERATOR', 'HEAD_TEACHER'], orgOnly: true },
            { href: '/groups', label: 'Sinflar', permission: Permission.GROUPS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'CLASS_TEACHER', 'HEAD_TEACHER'], orgOnly: true },
            { href: '/students', label: "O'quvchilar", permission: Permission.STUDENTS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'CLASS_TEACHER', 'TEACHER', 'HEAD_TEACHER', 'MARKETOLOG'], orgOnly: true },
            { href: '/timetable', label: 'Dars jadvali', permission: [Permission.SCHEDULE_MANAGE, Permission.SCHEDULE_VIEW], roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'DRIVER', 'TEACHER', 'CLASS_TEACHER', 'MECHANIC', 'ACCOUNTANT', 'MARKETOLOG', 'HEAD_TEACHER'], orgOnly: true },
            { href: '/attendance', label: 'Jurnal', permission: [Permission.SCHEDULE_MANAGE, Permission.SCHEDULE_VIEW, Permission.STUDENTS_MANAGE], roles: ['DIRECTOR', 'MODERATOR', 'HEAD_TEACHER', 'CLASS_TEACHER', 'TEACHER', 'REGISTRAR', 'ACCOUNTANT'], orgOnly: true },
        ],
    },
    {
        label: 'Kuzatuv',
        items: [
            { href: '/cameras', label: 'Kameralar', permission: Permission.CAMERAS_VIEW, roles: ['DIRECTOR', 'MODERATOR'], orgOnly: true },
            {
                href: '/fleet',
                label: 'Xarita',
                permission: FLEET_NAV_PERMS,
                roles: FLEET_NAV_ROLES,
                orgOnly: true,
            },
            {
                href: '/avtopark',
                label: 'Avtobuslar',
                permission: FLEET_NAV_PERMS,
                roles: FLEET_NAV_ROLES,
                orgOnly: true,
            },
        ],
    },
    {
        label: 'Savdo',
        items: [
            { href: '/crm', label: 'CRM', permission: Permission.CRM_MANAGE, roles: ['REGISTRAR', 'MODERATOR', 'MARKETOLOG'], orgOnly: true },
            { href: '/payments', label: "To'lovlar", permission: Permission.PAYMENTS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'ACCOUNTANT'], orgOnly: true },
            { href: '/expenses', label: 'Xarajatlar', permission: Permission.EXPENSES_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'ACCOUNTANT', 'MECHANIC', 'REGISTRAR'], orgOnly: true },
        ],
    },
    {
        label: 'Analitika',
        items: [
            { href: '/reports', label: 'Hisobotlar', permission: Permission.REPORTS_VIEW, roles: ['ACCOUNTANT', 'MODERATOR', 'MECHANIC', 'MARKETOLOG', 'HEAD_TEACHER'], orgOnly: true },
        ],
    },
    {
        label: 'Tashkilot',
        items: [
            {
                href: '/settings',
                label: 'Sozlamalar',
                roles: SETTINGS_NAV_ROLES,
                orgOnly: true,
            },
        ],
    },
    {
        label: 'Tashkilotlar',
        items: [
            {
                href: '/platform/organizations',
                label: "Ro'yxat",
                permission: [Permission.PLATFORM_ALL, Permission.ORG_MANAGE],
                roles: ['SUPER_ADMIN', 'SUPPORT'],
            },
            {
                href: '/platform/settings',
                label: 'Sozlamalar',
                permission: [Permission.PLATFORM_ALL],
                roles: ['SUPER_ADMIN'],
            },
        ],
    },
];
export function visibleItem(item: NavItem, user: AuthUser) {
    if (isPlatformRole(user.role)) {
        if (item.orgOnly)
            return false;
        return item.href === '/dashboard' || item.href.startsWith('/platform');
    }
    if (item.href === '/dashboard')
        return true;
    return canAccessNav(user.permissions, user.role, item.permission, item.roles);
}
export function navHrefPath(href: string) {
    return href.split('?')[0] || href;
}
export function isNavHrefActive(href: string, pathname: string, search: string) {
    const [path, query = ''] = href.split('?');
    if (pathname !== path)
        return false;
    const want = new URLSearchParams(query);
    const have = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    const wantTab = want.get('tab');
    const haveTab = have.get('tab');
    if (!wantTab)
        return !haveTab || haveTab === 'xarita';
    if (wantTab === 'xarita')
        return !haveTab || haveTab === 'xarita';
    return haveTab === wantTab;
}
/** Menyu ikonkalari (24x24, stroke). */
export const NAV_ICON_PATHS: Record<string, string> = {
    '/dashboard': 'M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z',
    '/staff': 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
    '/groups': 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87',
    '/students': 'M22 10 12 5 2 10l10 5 10-5ZM6 12v5c3 2 9 2 12 0v-5',
    '/timetable': 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
    '/attendance': 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
    '/academics': 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z',
    '/cameras': 'M23 7l-7 5 7 5V7ZM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
    '/rooms': 'M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M10 12h.01',
    '/fleet': 'M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4ZM8 2v16M16 6v16',
    '/avtopark': 'M5 17h14M6 17l1.5-6h9L18 17M7 17v2M17 17v2M7.5 14h.01M16.5 14h.01M8 11l1-4h6l1 4',
    '/crm': 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
    '/payments': 'M2 7h20v12H2zM2 11h20M6 15h4',
    '/expenses': 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
    '/reports': 'M3 3v18h18M7 15l4-4 3 3 6-6',
    '/settings': 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.82 1.17V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-2.82-1.17l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15H4.5a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.17-2.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6V4.5a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 2.82 1.17l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9v.1a2 2 0 1 1 0 4h-.09Z',
    '/platform/organizations': 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6',
    '/platform/settings': 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
};
export function NavIcon({ href }: {
    href: string;
}) {
    const d = NAV_ICON_PATHS[navHrefPath(href)];
    if (!d)
        return null;
    return (<svg className="sb-item__icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d}/>
    </svg>);
}
