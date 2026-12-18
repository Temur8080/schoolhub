'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, clearAuth, getToken, getUser, refreshUserProfile, AuthUser } from '@/lib/api';
import { isPlatformRole } from '@schoolhub/shared';
import { Spinner } from '@/components/ui/Spinner';
import { APP_BRAND } from '@/lib/brand';
import { BranchProvider, useBranchContext } from '@/lib/branch-context';
import { ConfirmHost } from '@/components/ui/ConfirmDialog';
import { ThemeButton } from '@/components/ThemePanel';
import { Topbar } from '@/components/shell/Topbar';
import { NAV_GROUPS, ORG_ROUTES, NavIcon, visibleItem, navHrefPath, isNavHrefActive } from '@/components/shell/nav';
import { useThemePrefs, type NavMode } from '@/lib/theme';
import { replayMotion } from '@/components/ui/CountUp';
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
    const prefs = useThemePrefs();
    const [nav, setNavLocal] = useState<NavMode>('open');
    useEffect(() => { setNavLocal(prefs.nav); }, [prefs.nav]);
    useEffect(() => {
        const onNav = (e: Event) => setNavLocal((e as CustomEvent<NavMode>).detail);
        window.addEventListener('nav-mode', onNav);
        return () => window.removeEventListener('nav-mode', onNav);
    }, []);
    const collapsed = nav === 'collapsed';
    function toggleCollapsed() {
        const next: NavMode = collapsed ? 'open' : 'collapsed';
        prefs.setNav(next);
        setNavLocal(next);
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
    const fullName = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
    const orgName = user.organizationName || APP_BRAND.domain;
    const notifActive = pathname === '/notifications' || pathname.startsWith('/notifications/');
    const navItems = NAV_GROUPS.flatMap((g) => g.items).filter((item) => {
        const kids = (item.children ?? []).filter((c) => visibleItem(c, user));
        if (kids.length > 0)
            return true;
        if (item.children?.length)
            return false;
        return visibleItem(item, user);
    });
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
      </aside>
      <main className="main">
        <Topbar user={user} orgName={orgName} unreadCount={unreadCount} canSeeNotifications={canSeeNotifications} onMenu={() => setSidebarOpen(true)}/>
        <div className="main-inner">{children}</div>
      </main>
      {nav === 'dock' && (<nav className="nav-dock" aria-label="Asosiy menyu (dock)">
          <Link href="/dashboard" prefetch={false} className="nav-dock__brand" title={APP_BRAND.name}>
            <img src={APP_BRAND.logoSrc} alt=""/>
          </Link>
          <span className="nav-dock__sep" aria-hidden/>
          <div className="nav-dock__scroll">
            {navItems.map((item) => {
                const kids = (item.children ?? []).filter((c) => visibleItem(c, user));
                const href = kids[0]?.href ?? item.href;
                const active = kids.length ? kids.some((c) => isActive(c.href)) : isActive(item.href);
                return (<Link key={item.href} href={href} prefetch={false} title={item.label} className={`nav-dock__item${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
                  <NavIcon href={item.href}/>
                  <span className="nav-dock__label">{item.label}</span>
                </Link>);
            })}
          </div>
          <span className="nav-dock__sep" aria-hidden/>
          {canSeeNotifications && (<Link href="/notifications" prefetch={false} title="Bildirishnomalar" className={`nav-dock__item nav-dock__item--icon${notifActive ? ' is-active' : ''}`}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/>
              </svg>
              {unreadCount > 0 && <span className="sb-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
            </Link>)}
          <ThemeButton className="nav-dock__item nav-dock__item--icon" placement="up"/>
          <button type="button" className="nav-dock__item nav-dock__item--icon" title={`${fullName} · Chiqish`} aria-label="Chiqish" onClick={() => { clearAuth(); router.push('/login'); }}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
            </svg>
          </button>
        </nav>)}
    </div>);
}
export function AdminClientShell({ children }: {
    children: React.ReactNode;
}) {
    const pathname = usePathname();
    const router = useRouter();
    // Serverda localStorage yo'q: birinchi render har doim skeleton, foydalanuvchi effektda o'qiladi (hydration #418).
    const [user, setUser] = useState<AuthUser | null>(null);
    // Har qanday tab / segment / bosiladigan karta almashganda chiziq va grafiklar qayta yuradi
    useEffect(() => {
        const TAB = '[role="tab"], .tabs2__tab, .fin-seg__btn, .seg__btn, .sch-tab, .salary-tab, .salary-calc-seg__btn, .stat.is-clickable';
        const onClick = (e: MouseEvent) => {
            const t = (e.target as Element | null)?.closest?.(TAB);
            if (t && t.getAttribute('aria-selected') !== 'true' && !t.classList.contains('is-active')) replayMotion();
        };
        document.addEventListener('click', onClick, true);
        return () => document.removeEventListener('click', onClick, true);
    }, []);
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
