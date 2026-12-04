'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, clearAuth, getToken, getUser, refreshUserProfile, AuthUser } from '@/lib/api';
import { canAccessNav, Permission } from '@/lib/permissions';
import { ROLE_LABELS, isPlatformRole } from '@schoolhub/shared';
import { Spinner } from '@/components/ui/Spinner';
import { APP_BRAND } from '@/lib/brand';
import { BranchProvider, useBranchContext } from '@/lib/branch-context';
import { ensureLicenseCategoriesLoaded } from '@/lib/license-categories';
import { ConfirmHost } from '@/components/ui/ConfirmDialog';
type NavItem = {
    href: string;
    label: string;
    permission?: Permission | Permission[];
    roles?: string[];
    orgOnly?: boolean;
    children?: NavItem[];
};
const ORG_ROUTES = [
    '/staff',
    '/staff-attendance',
    '/payroll',
    '/students',
    '/groups',
    '/group-intake',
    '/retraining',
    '/schedules',
    '/timetable',
    '/academics',
    '/exams',
    '/fleet',
    '/avtopark',
    '/cameras',
    '/camera-rooms',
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
const NAV_GROUPS: Array<{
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
            { href: '/groups', label: 'Sinflar', permission: Permission.GROUPS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'CLASS_TEACHER', 'HEAD_TEACHER'], orgOnly: true },
            { href: '/students', label: "O'quvchilar", permission: Permission.STUDENTS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'CLASS_TEACHER', 'TEACHER', 'HEAD_TEACHER', 'MARKETOLOG'], orgOnly: true },
            { href: '/timetable', label: 'Dars jadvali', permission: [Permission.SCHEDULE_MANAGE, Permission.SCHEDULE_VIEW], roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'DRIVER', 'TEACHER', 'CLASS_TEACHER', 'MECHANIC', 'ACCOUNTANT', 'MARKETOLOG', 'HEAD_TEACHER'], orgOnly: true },
            { href: '/exams', label: 'Imtihonlar', permission: Permission.STUDENTS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'CLASS_TEACHER', 'HEAD_TEACHER'], orgOnly: true },
        ],
    },
    {
        label: 'Kuzatuv',
        items: [
            { href: '/cameras', label: 'Kameralar', permission: Permission.CAMERAS_VIEW, roles: ['DIRECTOR', 'MODERATOR'], orgOnly: true },
            { href: '/camera-rooms', label: 'Xonalar', permission: Permission.CAMERAS_VIEW, roles: ['DIRECTOR', 'MODERATOR'], orgOnly: true },
            {
                href: '/fleet',
                label: 'Xarita',
                permission: FLEET_NAV_PERMS,
                roles: FLEET_NAV_ROLES,
                orgOnly: true,
            },
            {
                href: '/avtopark',
                label: 'Avtopark',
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
function visibleItem(item: NavItem, user: AuthUser) {
    if (isPlatformRole(user.role)) {
        if (item.orgOnly)
            return false;
        return item.href === '/dashboard' || item.href.startsWith('/platform');
    }
    if (item.href === '/dashboard')
        return true;
    return canAccessNav(user.permissions, user.role, item.permission, item.roles);
}
function navHrefPath(href: string) {
    return href.split('?')[0] || href;
}
function isNavHrefActive(href: string, pathname: string, search: string) {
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
const NAV_ICON_PATHS: Record<string, string> = {
    '/dashboard': 'M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z',
    '/staff': 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
    '/group-intake': 'M12 5v14M5 12h14',
    '/retraining': 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
    '/groups': 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87',
    '/students': 'M22 10 12 5 2 10l10 5 10-5ZM6 12v5c3 2 9 2 12 0v-5',
    '/schedules': 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
    '/timetable': 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
    '/academics': 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z',
    '/exams': 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
    '/cameras': 'M23 7l-7 5 7 5V7ZM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
    '/camera-rooms': 'M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M10 12h.01',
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
function NavIcon({ href }: {
    href: string;
}) {
    const d = NAV_ICON_PATHS[navHrefPath(href)];
    if (!d)
        return null;
    return (<svg className="sb-item__icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d}/>
    </svg>);
}
function GlobalBranchSelect() {
    const { branches, activeBranchId, setActiveBranchId, showGlobalSelector, loading } = useBranchContext();
    if (!showGlobalSelector)
        return null;
    return (<div className="sidebar-branch">
      <div className="sidebar-branch__control">
        <svg className="sidebar-branch__icon" viewBox="0 0 24 24" width="15" height="15" aria-hidden>
          <path fill="currentColor" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5Z"/>
        </svg>
        <select className="sidebar-branch__select" value={activeBranchId} onChange={(e) => setActiveBranchId(e.target.value)} aria-label="Filial" disabled={loading && branches.length === 0}>
          <option value="">Barcha filiallar</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.isActive === false ? `${b.name} · nofaol` : b.name}
            </option>
          ))}
        </select>
        <span className="sidebar-branch__chevron" aria-hidden/>
      </div>
    </div>);
}
function AdminShell({ user, children }: {
    user: AuthUser;
    children: React.ReactNode;
}) {
    const pathname = usePathname();
    const router = useRouter();
    const [search, setSearch] = useState('');
    const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({});
    const [unreadCount, setUnreadCount] = useState(0);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    useEffect(() => {
        try {
            setCollapsed(window.localStorage.getItem('sidebar-collapsed') === '1');
        }
        catch {
        }
    }, []);
    function toggleCollapsed() {
        setCollapsed((c) => {
            const next = !c;
            try {
                window.localStorage.setItem('sidebar-collapsed', next ? '1' : '0');
            }
            catch {
            }
            return next;
        });
    }
    const canSeeNotifications = !isPlatformRole(user.role);
    // Qo'lda yozilgan oynalar ham Esc bilan yopilsin: eng ustidagi oynaning "Yopish" tugmasini bosamiz.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented)
                return;
            const overlays = document.querySelectorAll<HTMLElement>('.modal-overlay');
            const top = overlays[overlays.length - 1];
            const btn = top?.querySelector<HTMLButtonElement>('[aria-label="Yopish"]:not(:disabled)');
            if (btn) {
                e.preventDefault();
                btn.click();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
    const canPollUnread = canSeeNotifications;
    useEffect(() => {
        setSidebarOpen(false);
        setSearch(typeof window !== 'undefined' ? window.location.search : '');
        const id = window.requestAnimationFrame(() => {
            const active = document.querySelector('.sidebar-nav .sb-item.is-active') as HTMLElement | null;
            active?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
        return () => window.cancelAnimationFrame(id);
    }, [pathname]);
    useEffect(() => {
        if (user.organizationId) {
            void ensureLicenseCategoriesLoaded(user.organizationId);
        }
    }, [user.organizationId]);
    useEffect(() => {
        if (!canPollUnread)
            return;
        let cancelled = false;
        async function fetchUnread() {
            try {
                const res = await api<{
                    count: number;
                }>('/app/notifications/unread-count');
                if (!cancelled)
                    setUnreadCount(res.count ?? 0);
            }
            catch {
            }
        }
        fetchUnread();
        const id = window.setInterval(fetchUnread, 45000);
        const onFocus = () => fetchUnread();
        const onChanged = () => fetchUnread();
        window.addEventListener('focus', onFocus);
        window.addEventListener('notifications:changed', onChanged);
        return () => {
            cancelled = true;
            window.clearInterval(id);
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('notifications:changed', onChanged);
        };
    }, [canPollUnread]);
    const isActive = (href: string) => isNavHrefActive(href, pathname, search) || pathname === navHrefPath(href) || pathname.startsWith(navHrefPath(href) + '/');
    const roleLabel = user.position ?? ROLE_LABELS[user.role as keyof typeof ROLE_LABELS] ?? user.role;
    const fullName = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
    const initials = fullName.split(/\s+/).map((w) => w.charAt(0)).slice(0, 2).join('').toUpperCase() || '?';
    const orgName = user.organizationName || APP_BRAND.domain;
    const notifActive = pathname === '/notifications' || pathname.startsWith('/notifications/');
    return (<div className={`app-shell${sidebarOpen ? ' sidebar-open' : ''}${collapsed ? ' app-shell--collapsed' : ''}`}>
      <button type="button" className="sidebar-backdrop" aria-label="Menyuni yopish" tabIndex={-1} onClick={() => setSidebarOpen(false)}/>
      <aside className="sidebar sb" aria-label="Yon menyu">
        <div className="sb-brand">
          <Link href="/dashboard" prefetch={false} className="sb-brand__link" title={APP_BRAND.name}>
            <span className="sb-brand__logo">
              <img src={APP_BRAND.logoSrc} alt=""/>
            </span>
            <span className="sb-brand__text">
              <span className="sb-brand__name">{APP_BRAND.name}</span>
              <span className="sb-brand__org" title={orgName}>{orgName}</span>
            </span>
          </Link>
          <button type="button" className="sb-collapse" onClick={toggleCollapsed} aria-label={collapsed ? 'Menyuni kengaytirish' : 'Menyuni yig‘ish'} title={collapsed ? 'Kengaytirish' : 'Yig‘ish'}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3" y="4" width="18" height="16" rx="3"/>
              <path d="M9 4v16"/>
              <path d={collapsed ? 'M13 10l2 2-2 2' : 'M16 10l-2 2 2 2'}/>
            </svg>
          </button>
          <button type="button" className="sb-close sidebar-close" aria-label="Yopish" onClick={() => setSidebarOpen(false)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18"/>
            </svg>
          </button>
        </div>

        <div className="sb-branch-wrap">
          <GlobalBranchSelect />
        </div>

        <nav className="sidebar-nav sb-nav" aria-label="Asosiy menyu">
          {NAV_GROUPS.map((group) => {
            const items = group.items.filter((item) => {
                const kids = (item.children ?? []).filter((c) => visibleItem(c, user));
                if (kids.length > 0)
                    return true;
                if (item.children?.length)
                    return false;
                return visibleItem(item, user);
            });
            if (!items.length)
                return null;
            return (<div key={group.label} className="sb-group">
                <div className="sb-group__label"><span>{group.label}</span></div>
                {items.map((item) => {
                    const children = (item.children ?? []).filter((c) => visibleItem(c, user));
                    if (children.length > 0) {
                        const childActive = children.some((c) => isActive(c.href));
                        const open = !collapsed && (openMenus[item.href] === true || (openMenus[item.href] !== false && childActive));
                        const firstHref = children[0]?.href ?? item.href;
                        return (<div key={item.href} className={`sb-parent${open ? ' is-open' : ''}`}>
                      <div className={`sb-item sb-item--parent${childActive ? ' is-active is-active-parent' : ''}`}>
                        <Link
                          prefetch={false}
                          href={firstHref}
                          className="sb-item__main"
                          title={collapsed ? item.label : undefined}
                          onClick={() => {
                            setOpenMenus((m) => ({ ...m, [item.href]: true }));
                            setSidebarOpen(false);
                          }}
                        >
                          <NavIcon href={item.href}/>
                          <span className="sb-item__label">{item.label}</span>
                        </Link>
                        <button
                          type="button"
                          className="sb-item__chevron"
                          aria-label={open ? 'Yopish' : 'Ochish'}
                          aria-expanded={open}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setOpenMenus((m) => ({ ...m, [item.href]: !open }));
                          }}
                        >
                          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6"/></svg>
                        </button>
                      </div>
                      {open && (<div className="sb-sub">
                          {children.map((child) => (<Link
                              prefetch={false}
                              key={child.href}
                              href={child.href}
                              className={`sb-sub__item${isActive(child.href) ? ' is-active' : ''}`}
                              onClick={() => setSidebarOpen(false)}
                            >
                              {child.label}
                            </Link>))}
                        </div>)}
                    </div>);
                    }
                    const active = pathname === item.href || pathname.startsWith(item.href + '/');
                    return (<Link
                    prefetch={false}
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    className={`sb-item${active ? ' is-active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setSidebarOpen(false)}
                  >
                    <NavIcon href={item.href}/>
                    <span className="sb-item__label">{item.label}</span>
                  </Link>);
                })}
              </div>);
        })}
        </nav>

        <div className="sb-footer">
          {canSeeNotifications && (<Link
              prefetch={false}
              href="/notifications"
              className={`sb-item sb-item--notif${notifActive ? ' is-active' : ''}`}
              title={collapsed ? 'Bildirishnomalar' : undefined}
              aria-label={unreadCount > 0 ? `Bildirishnomalar, ${unreadCount} o‘qilmagan` : 'Bildirishnomalar'}
              onClick={() => setSidebarOpen(false)}
            >
              <svg className="sb-item__icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/>
              </svg>
              <span className="sb-item__label">Bildirishnomalar</span>
              {unreadCount > 0 && (<span className="sb-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>)}
            </Link>)}

          <div className="sb-user">
            <span className="sb-user__avatar" aria-hidden>{initials}</span>
            <span className="sb-user__info">
              <span className="sb-user__name" title={fullName}>{fullName || 'Foydalanuvchi'}</span>
              <span className="sb-user__role">{roleLabel}</span>
            </span>
            <button type="button" className="sb-user__logout" title="Chiqish" aria-label="Chiqish" onClick={() => { clearAuth(); router.push('/login'); }}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
              </svg>
            </button>
          </div>
        </div>
      </aside>
      <main className="main">
        <div className="main-topbar">
          <button type="button" className="sidebar-toggle" aria-label="Menyu" onClick={() => setSidebarOpen(true)}>
            <span />
            <span />
            <span />
          </button>
          <div className="main-topbar__title">{APP_BRAND.name}</div>
          {canSeeNotifications && (<Link prefetch={false} href="/notifications" className="main-topbar__bell" aria-label="Bildirishnomalar">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/>
              </svg>
              {unreadCount > 0 && <span className="sb-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
            </Link>)}
        </div>
        <div className="main-inner">{children}</div>
      </main>
    </div>);
}
export function AdminClientShell({ children }: {
    children: React.ReactNode;
}) {
    const pathname = usePathname();
    const router = useRouter();
    // Serverda localStorage yo'q: birinchi render har doim skeleton, foydalanuvchi effektda o'qiladi (hydration #418).
    const [user, setUser] = useState<AuthUser | null>(null);
    useEffect(() => {
        if (!getToken()) {
            setUser(null);
            router.replace('/login');
            return;
        }
        const cached = getUser();
        if (cached)
            setUser(cached);
        refreshUserProfile()
            .then((u) => {
            if (!u) {
                router.replace('/login');
                return;
            }
            setUser(u);
        })
            .catch(() => {
            if (!getToken()) {
                router.replace('/login');
                return;
            }
            setUser(getUser());
        });
    }, [router]);
    // Huquqlar o'zgarsa menyu sahifani yangilamasdan moslashsin
    const hasUser = !!user;
    useEffect(() => {
        if (!hasUser)
            return;
        let cancelled = false;
        const tick = () => {
            if (document.visibilityState === 'hidden' || !getToken())
                return;
            refreshUserProfile()
                .then((u) => {
                if (!u || cancelled)
                    return;
                setUser((prev) => (prev && JSON.stringify(prev) === JSON.stringify(u) ? prev : u));
            })
                .catch(() => { });
        };
        const id = window.setInterval(tick, 60000);
        window.addEventListener('focus', tick);
        return () => {
            cancelled = true;
            window.clearInterval(id);
            window.removeEventListener('focus', tick);
        };
    }, [hasUser]);
    useEffect(() => {
        if (!user || !isPlatformRole(user.role))
            return;
        if (pathname === '/platform' || pathname.startsWith('/platform/'))
            return;
        if (ORG_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`))) {
            router.replace('/dashboard');
        }
    }, [user, pathname, router]);
    if (!user) {
        return (<div className="app-shell">
        <aside className="sidebar sidebar-skeleton" aria-hidden/>
        <main className="main">
          <div className="main-inner loading-shell">
            <Spinner size={36} label="Yuklanmoqda..."/>
          </div>
        </main>
      </div>);
    }
    return (<BranchProvider>
      <AdminShell user={user}>{children}</AdminShell>
      <ConfirmHost />
    </BranchProvider>);
}
