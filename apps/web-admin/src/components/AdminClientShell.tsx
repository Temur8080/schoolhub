'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, clearAuth, getToken, getUser, refreshUserProfile, AuthUser } from '@/lib/api';
import { canAccessNav, Permission } from '@/lib/permissions';
import { ROLE_LABELS, isPlatformRole } from '@avtomaktab/shared';
import { Spinner } from '@/components/ui/Spinner';
import { APP_BRAND } from '@/lib/brand';
import { BranchProvider, useBranchContext } from '@/lib/branch-context';
import { ensureLicenseCategoriesLoaded } from '@/lib/license-categories';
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
const FLEET_NAV_ROLES = ['DIRECTOR', 'MODERATOR', 'INSTRUCTOR', 'MECHANIC', 'GROUP_LEADER', 'REGISTRAR'];
const PAYROLL_NAV_PERMS: Permission[] = [Permission.STAFF_MANAGE, Permission.PAYMENTS_MANAGE];
const PAYROLL_NAV_ROLES = ['DIRECTOR', 'MODERATOR', 'ACCOUNTANT'];
const SETTINGS_NAV_ROLES = ['DIRECTOR', 'MODERATOR', 'INSTRUCTOR', 'THEORY_TEACHER', 'GROUP_LEADER'];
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
                label: 'Hodimlar',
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
            { href: '/group-intake', label: 'Guruh yig‘ish', permission: Permission.GROUPS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR'], orgOnly: true },
            { href: '/retraining', label: 'Qayta tayyorlash', permission: Permission.GROUPS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR'], orgOnly: true },
            { href: '/groups', label: 'Guruhlar', permission: Permission.GROUPS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'GROUP_LEADER', 'INSTRUCTOR'], orgOnly: true },
            { href: '/students', label: "O'quvchilar", permission: Permission.STUDENTS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'GROUP_LEADER', 'THEORY_TEACHER', 'INSTRUCTOR', 'MECHANIC', 'MARKETOLOG'], orgOnly: true },
            { href: '/schedules', label: 'Jadval', permission: [Permission.SCHEDULE_MANAGE, Permission.SCHEDULE_VIEW], roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'INSTRUCTOR', 'THEORY_TEACHER', 'GROUP_LEADER', 'MECHANIC', 'ACCOUNTANT', 'MARKETOLOG'], orgOnly: true },
            { href: '/exams', label: 'Imtihonlar', permission: Permission.STUDENTS_MANAGE, roles: ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'GROUP_LEADER'], orgOnly: true },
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
            { href: '/reports', label: 'Hisobotlar', permission: Permission.REPORTS_VIEW, roles: ['ACCOUNTANT', 'MODERATOR', 'MECHANIC', 'MARKETOLOG'], orgOnly: true },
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
function navigateTo(href: string, router: ReturnType<typeof useRouter>) {
    if (typeof window === 'undefined')
        return;
    const next = new URL(href, window.location.origin);
    const cur = window.location.pathname + window.location.search;
    const target = next.pathname + next.search;
    if (cur === target)
        return;
    router.push(target);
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
    const canSeeNotifications = !isPlatformRole(user.role);
    const canPollUnread = canSeeNotifications;
    useEffect(() => {
        setSidebarOpen(false);
        setSearch(typeof window !== 'undefined' ? window.location.search : '');
        const id = window.requestAnimationFrame(() => {
            const active = document.querySelector('.sidebar-nav a.nav-link.active') as HTMLElement | null;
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
    return (<div className={`app-shell${sidebarOpen ? ' sidebar-open' : ''}`}>
          <button type="button" className="sidebar-backdrop" aria-label="Menyuni yopish" tabIndex={-1} onClick={() => setSidebarOpen(false)}/>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <img src={APP_BRAND.logoSrc} alt={APP_BRAND.name}/>
          </div>
          <div>
            <div className="brand-title">{APP_BRAND.name}</div>
            <div className="brand-sub">{APP_BRAND.domain}</div>
          </div>
          <button type="button" className="sidebar-close" aria-label="Yopish" onClick={() => setSidebarOpen(false)}>
            ×
          </button>
        </div>

        <GlobalBranchSelect />

        <nav className="sidebar-nav" aria-label="Asosiy menyu">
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
            return (<div key={group.label} className="nav-group">
                <div className="nav-label">{group.label}</div>
                {items.map((item) => {
                    const children = (item.children ?? []).filter((c) => visibleItem(c, user));
                    if (children.length > 0) {
                        const childActive = children.some((c) => isNavHrefActive(c.href, pathname, search) || pathname === navHrefPath(c.href) || pathname.startsWith(navHrefPath(c.href) + '/'));
                        const open = openMenus[item.href] === true || (openMenus[item.href] !== false && childActive);
                        const firstHref = children[0]?.href ?? item.href;
                        return (<div key={item.href} className={`nav-sub${open ? ' is-open' : ''}`}>
                      <div className={`nav-link nav-link--parent${childActive ? ' active' : ''}`}>
                        <a
                          href={firstHref}
                          className="nav-link__label"
                          onClick={(e) => {
                            e.preventDefault();
                            setOpenMenus((m) => ({ ...m, [item.href]: true }));
                            setSidebarOpen(false);
                            navigateTo(firstHref, router);
                          }}
                        >
                          {item.label}
                        </a>
                        <button
                          type="button"
                          className="nav-link__chevron-btn"
                          aria-label={open ? 'Yopish' : 'Ochish'}
                          aria-expanded={open}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setOpenMenus((m) => ({ ...m, [item.href]: !open }));
                          }}
                        >
                          <span className="nav-link__chevron" aria-hidden>▾</span>
                        </button>
                      </div>
                      {open && (<div className="nav-sub__items">
                          {children.map((child) => (<a
                              key={child.href}
                              href={child.href}
                              className={`nav-link nav-link--child${isNavHrefActive(child.href, pathname, search) || pathname === navHrefPath(child.href) || pathname.startsWith(navHrefPath(child.href) + '/') ? ' active' : ''}`}
                              onClick={(e) => {
                                e.preventDefault();
                                setSidebarOpen(false);
                                navigateTo(child.href, router);
                              }}
                            >
                              <span className="nav-link__label">{child.label}</span>
                            </a>))}
                        </div>)}
                    </div>);
                    }
                    return (<a
                    key={item.href}
                    href={item.href}
                    className={`nav-link${pathname === item.href || pathname.startsWith(item.href + '/') ? ' active' : ''}`}
                    onClick={(e) => {
                      e.preventDefault();
                      setSidebarOpen(false);
                      navigateTo(item.href, router);
                    }}
                  >
                    <span className="nav-link__label">{item.label}</span>
                  </a>);
                })}
              </div>);
        })}
        </nav>

        <div className="user-panel">
          <div className="user-panel__row">
            <div className="user-panel__info">
              <div className="user-name">{user.firstName} {user.lastName}</div>
              <div className="user-role">
                {user.position ?? ROLE_LABELS[user.role as keyof typeof ROLE_LABELS] ?? user.role}
              </div>
            </div>
            {canSeeNotifications && (<Link
              href="/notifications"
              className={`notif-bell${pathname === '/notifications' || pathname.startsWith('/notifications/') ? ' is-active' : ''}`}
              aria-label={unreadCount > 0
                ? `Bildirishnomalar, ${unreadCount} o‘qilmagan`
                : 'Bildirishnomalar'}
              title="Bildirishnomalar"
              onClick={() => setSidebarOpen(false)}
            >
                <svg className="notif-bell__icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                  <path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm8-3H4v-1.5l1.5-1.5V11a6.5 6.5 0 0 1 5-6.32V4a1.5 1.5 0 0 1 3 0v.68A6.5 6.5 0 0 1 18.5 11v4.5L20 17.5V19Z"/>
                </svg>
                {unreadCount > 0 && (<span className="notif-bell__badge">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>)}
              </Link>)}
          </div>
          <button type="button" className="btn-ghost" onClick={() => { clearAuth(); router.push('/login'); }}>
            Chiqish
          </button>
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
    const [user, setUser] = useState<AuthUser | null>(() => getUser());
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
    </BranchProvider>);
}
