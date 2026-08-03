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
};
const ORG_ROUTES = [
    '/staff',
    '/staff-attendance',
    '/students',
    '/student-requests',
    '/groups',
    '/schedules',
    '/fleet',
    '/cameras',
    '/camera-rooms',
    '/crm',
    '/payments',
    '/reports',
    '/branches',
    '/notifications',
];
const NAV_GROUPS: Array<{
    label: string;
    items: NavItem[];
}> = [
    {
        label: 'Boshqaruv',
        items: [
            { href: '/dashboard', label: 'Dashboard' },
            { href: '/staff', label: 'Hodimlar', permission: Permission.STAFF_MANAGE, roles: ['DIRECTOR'], orgOnly: true },
            { href: '/staff-attendance', label: 'Keldi / Ketdi', permission: Permission.STAFF_MANAGE, roles: ['DIRECTOR'], orgOnly: true },
        ],
    },
    {
        label: "O'quv jarayoni",
        items: [
            { href: '/groups', label: 'Guruhlar', permission: Permission.GROUPS_MANAGE, roles: ['REGISTRAR', 'GROUP_LEADER'], orgOnly: true },
            { href: '/students', label: "O'quvchilar", permission: Permission.STUDENTS_MANAGE, roles: ['REGISTRAR', 'THEORY_TEACHER', 'GROUP_LEADER'], orgOnly: true },
            { href: '/student-requests', label: "So'rovlar", permission: Permission.STUDENTS_MANAGE, roles: ['REGISTRAR', 'GROUP_LEADER', 'MODERATOR'], orgOnly: true },
            { href: '/schedules', label: 'Jadval', permission: Permission.SCHEDULE_MANAGE, roles: ['REGISTRAR', 'INSTRUCTOR', 'THEORY_TEACHER', 'GROUP_LEADER'], orgOnly: true },
        ],
    },
    {
        label: 'Kuzatuv',
        items: [
            { href: '/cameras', label: 'Kameralar', permission: Permission.CAMERAS_VIEW, roles: ['DIRECTOR', 'MODERATOR'], orgOnly: true },
            { href: '/camera-rooms', label: 'Xonalar', permission: Permission.CAMERAS_VIEW, roles: ['DIRECTOR', 'MODERATOR'], orgOnly: true },
            {
                href: '/fleet',
                label: 'Jonli xarita',
                permission: [Permission.FLEET_MANAGE, Permission.STAFF_MANAGE, Permission.VEHICLES_MANAGE],
                roles: ['DIRECTOR', 'MODERATOR', 'INSTRUCTOR'],
                orgOnly: true,
            },
        ],
    },
    {
        label: 'Savdo',
        items: [
            { href: '/crm', label: 'CRM', permission: Permission.CRM_MANAGE, roles: ['REGISTRAR', 'MODERATOR'], orgOnly: true },
            { href: '/payments', label: "To'lovlar", permission: Permission.PAYMENTS_MANAGE, roles: ['ACCOUNTANT'], orgOnly: true },
        ],
    },
    {
        label: 'Analitika',
        items: [
            { href: '/reports', label: 'Hisobotlar', permission: Permission.REPORTS_VIEW, roles: ['ACCOUNTANT', 'MODERATOR'], orgOnly: true },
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
    const [unreadCount, setUnreadCount] = useState(0);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const canSeeNotifications = !isPlatformRole(user.role);
    const canPollUnread = canSeeNotifications;
    useEffect(() => {
        setSidebarOpen(false);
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
    }, [canPollUnread, pathname]);
    return (<div className={`app-shell${sidebarOpen ? ' sidebar-open' : ''}`}>
      <button type="button" className="sidebar-backdrop" aria-label="Menyuni yopish" onClick={() => setSidebarOpen(false)}/>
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
            const items = group.items.filter((item) => visibleItem(item, user));
            if (!items.length)
                return null;
            return (<div key={group.label} className="nav-group">
                <div className="nav-label">{group.label}</div>
                {items.map((item) => (<Link key={item.href} href={item.href} className={`nav-link${pathname === item.href || pathname.startsWith(item.href + '/') ? ' active' : ''}`}>
                    <span className="nav-link__label">{item.label}</span>
                  </Link>))}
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
            {canSeeNotifications && (<Link href="/notifications" className={`notif-bell${pathname === '/notifications' || pathname.startsWith('/notifications/') ? ' is-active' : ''}`} aria-label={unreadCount > 0
                ? `Bildirishnomalar, ${unreadCount} o‘qilmagan`
                : 'Bildirishnomalar'} title="Bildirishnomalar">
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
export default function AdminLayout({ children }: {
    children: React.ReactNode;
}) {
    const pathname = usePathname();
    const router = useRouter();
    const [user, setUser] = useState<AuthUser | null>(null);
    useEffect(() => {
        if (!getToken()) {
            router.replace('/login');
            return;
        }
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
