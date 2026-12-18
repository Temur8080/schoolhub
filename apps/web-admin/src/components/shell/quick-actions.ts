import { Permission } from '@/lib/permissions';
import type { NavItem } from './nav';

/** "+ Yangi" menyusi va ⌘K dagi tezkor amallar. `?new=1` sahifada yaratish oynasini ochadi. */
export const QUICK_ACTIONS: Array<{ label: string; hint: string; href: string; nav: NavItem }> = [
    {
        label: 'Yangi o‘quvchi',
        hint: 'Qabul',
        href: '/students?new=1',
        nav: { href: '/students', label: 'O‘quvchilar', permission: Permission.STUDENTS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR'], orgOnly: true },
    },
    {
        label: 'To‘lov qabul qilish',
        hint: 'Kassa',
        href: '/payments?new=1',
        nav: { href: '/payments', label: 'To‘lovlar', permission: Permission.PAYMENTS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'ACCOUNTANT'], orgOnly: true },
    },
    {
        label: 'Yangi ariza (lead)',
        hint: 'CRM',
        href: '/crm?new=1',
        nav: { href: '/crm', label: 'CRM', permission: Permission.CRM_MANAGE, roles: ['REGISTRAR', 'MODERATOR', 'MARKETOLOG'], orgOnly: true },
    },
    {
        label: 'Xarajat qo‘shish',
        hint: 'Moliya',
        href: '/expenses?new=1',
        nav: { href: '/expenses', label: 'Xarajatlar', permission: Permission.EXPENSES_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'ACCOUNTANT', 'MECHANIC', 'REGISTRAR'], orgOnly: true },
    },
    {
        label: 'Yangi xodim',
        hint: 'Xodimlar',
        href: '/staff?new=1',
        nav: { href: '/staff', label: 'Xodimlar', permission: Permission.STAFF_MANAGE, roles: ['DIRECTOR', 'MODERATOR'], orgOnly: true },
    },
];
