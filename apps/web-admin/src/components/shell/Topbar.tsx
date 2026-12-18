'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, clearAuth, refreshUserProfile, type AuthUser } from '@/lib/api';
import { ThemeButton } from '@/components/ThemePanel';
import { NAV_GROUPS, NavIcon, navHrefPath, visibleItem } from './nav';
import { QUICK_ACTIONS } from './quick-actions';
import { CommandPalette } from './CommandPalette';

type Crumb = { label: string; href?: string };

const EXTRA_TITLES: Record<string, string> = {
    '/notifications': 'Bildirishnomalar',
    '/camera-rooms': 'Kamera xonalari',
    '/platform': 'Platforma',
};

function crumbsFor(pathname: string, orgName: string): Crumb[] {
    for (const g of NAV_GROUPS) {
        for (const item of g.items) {
            for (const k of item.children ?? []) {
                const p = navHrefPath(k.href);
                if (pathname === p || pathname.startsWith(p + '/'))
                    return [{ label: orgName, href: '/dashboard' }, { label: item.label }, { label: k.label, href: k.href }, ...(pathname !== p ? [{ label: 'Tafsilot' }] : [])];
            }
            const p = navHrefPath(item.href);
            if (pathname === p || pathname.startsWith(p + '/'))
                return [{ label: orgName, href: '/dashboard' }, ...(g.label !== 'Boshqaruv' ? [{ label: g.label }] : []), { label: item.label, href: item.href }, ...(pathname !== p ? [{ label: 'Tafsilot' }] : [])];
        }
    }
    const extra = Object.keys(EXTRA_TITLES).find((k) => pathname === k || pathname.startsWith(k + '/'));
    return [{ label: orgName, href: '/dashboard' }, { label: extra ? EXTRA_TITLES[extra] : 'Sahifa' }];
}

type Notif = { id: string; title: string; body: string; readAt?: string | null; createdAt: string; payload?: { href?: string } | null };

// Avatarni 256px gacha kichraytirib, JPEG base64 (prefikssiz) qiladi: har /auth/me javobida keladi, yengil bo'lsin
async function toJpegBase64(file: File): Promise<string> {
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error('Rasm faylini o‘qib bo‘lmadi'); });
    const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

function timeAgo(iso: string) {
    const d = (Date.now() - new Date(iso).getTime()) / 1000;
    if (d < 60)
        return 'hozir';
    if (d < 3600)
        return `${Math.floor(d / 60)} daq oldin`;
    if (d < 86400)
        return `${Math.floor(d / 3600)} soat oldin`;
    return `${Math.floor(d / 86400)} kun oldin`;
}

function useOutside(open: boolean, close: () => void, refs: Array<React.RefObject<HTMLElement | null>>) {
    useEffect(() => {
        if (!open)
            return;
        const onDown = (e: MouseEvent) => {
            if (refs.some((r) => r.current?.contains(e.target as Node)))
                return;
            close();
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open, close, refs]);
}

export function Topbar({ user, orgName, unreadCount, canSeeNotifications, onMenu, onUnreadChange }: {
    user: AuthUser;
    orgName: string;
    unreadCount: number;
    canSeeNotifications: boolean;
    onMenu: () => void;
    onUnreadChange?: () => void;
}) {
    const pathname = usePathname();
    const router = useRouter();
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [menu, setMenu] = useState<'' | 'new' | 'notif' | 'user'>('');
    const [notifs, setNotifs] = useState<Notif[] | null>(null);
    const [photo, setPhoto] = useState<string | null | undefined>(undefined);
    const [photoBusy, setPhotoBusy] = useState(false);
    const [photoError, setPhotoError] = useState('');
    const newRef = useRef<HTMLDivElement>(null);
    const notifRef = useRef<HTMLDivElement>(null);
    const userRef = useRef<HTMLDivElement>(null);
    const [isMac, setIsMac] = useState(true);
    useOutside(!!menu, () => setMenu(''), [newRef, notifRef, userRef]);

    useEffect(() => {
        setIsMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
        const onKey = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setPaletteOpen((o) => !o);
            }
            else if (e.key === '/' && !typing) {
                e.preventDefault();
                setPaletteOpen(true);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    useEffect(() => { setMenu(''); }, [pathname]);

    useEffect(() => {
        if (menu !== 'notif')
            return;
        let cancelled = false;
        api<Notif[]>('/app/notifications?limit=6')
            .then((r) => { if (!cancelled) setNotifs(r); })
            .catch(() => { if (!cancelled) setNotifs([]); });
        return () => { cancelled = true; };
    }, [menu]);

    async function openNotif(n: Notif) {
        setMenu('');
        if (!n.readAt) {
            try {
                await api(`/app/notifications/${n.id}/read`, { method: 'PATCH' });
                window.dispatchEvent(new Event('notifications:changed'));
                onUnreadChange?.();
            }
            catch {
            }
        }
        router.push(n.payload?.href || '/notifications');
    }

    const crumbs = crumbsFor(pathname, orgName);
    const quick = QUICK_ACTIONS.filter((a) => visibleItem(a.nav, user));
    const fullName = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || 'Foydalanuvchi';
    const initials = fullName.split(/\s+/).map((w) => w.charAt(0)).slice(0, 2).join('').toUpperCase();
    const avatar = photo !== undefined ? photo : (user.avatarBase64 ?? user.profilePhotoBase64);
    const avatarSrc = avatar ? `data:image/jpeg;base64,${avatar}` : null;

    async function uploadPhoto(file: File) {
        setPhotoBusy(true);
        setPhotoError('');
        try {
            const base64 = await toJpegBase64(file);
            await api('/auth/me/avatar', { method: 'PATCH', body: JSON.stringify({ avatarBase64: base64 }) });
            setPhoto(base64);
            void refreshUserProfile().catch(() => undefined);
        }
        catch (e) {
            setPhotoError(e instanceof Error ? e.message : 'Rasm yuklanmadi');
        }
        finally {
            setPhotoBusy(false);
        }
    }

    return (<>
      <header className="topbar">
        <button type="button" className="topbar__menu" aria-label="Menyu" onClick={onMenu}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 7h16M4 12h16M4 17h10"/></svg>
        </button>

        <nav className="topbar__crumbs" aria-label="Joylashuv">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            return (<span key={i} className={`crumb${last ? ' is-current' : ''}`}>
                {c.href && !last ? <Link href={c.href} prefetch={false}>{c.label}</Link> : <span aria-current={last ? 'page' : undefined}>{c.label}</span>}
                {!last && <svg className="crumb__sep" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="m9 6 6 6-6 6"/></svg>}
              </span>);
          })}
        </nav>

        <button type="button" className="topbar__search" onClick={() => setPaletteOpen(true)} aria-label="Qidiruv">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <span className="topbar__search-text">O‘quvchi, sahifa yoki amalni qidiring…</span>
          <kbd>{isMac ? '⌘' : 'Ctrl'}</kbd><kbd>K</kbd>
        </button>

        <div className="topbar__actions">
          {quick.length > 0 && (<div className="topbar__pop" ref={newRef}>
              <button type="button" className="topbar__new" aria-expanded={menu === 'new'} onClick={() => setMenu(menu === 'new' ? '' : 'new')}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14"/></svg>
                <span>Yangi</span>
              </button>
              {menu === 'new' && (<div className="dropdown dropdown--right" role="menu">
                  <div className="dropdown__title">Tezkor yaratish</div>
                  {quick.map((a) => (<Link key={a.href} href={a.href} prefetch={false} className="dropdown__item" role="menuitem">
                      <span className="dropdown__icon"><NavIcon href={a.nav.href}/></span>
                      <span className="dropdown__text"><strong>{a.label}</strong><small>{a.hint}</small></span>
                    </Link>))}
                </div>)}
            </div>)}

          {canSeeNotifications && (<div className="topbar__pop" ref={notifRef}>
              <button type="button" className="topbar__icon topbar__icon--notif" aria-label={unreadCount ? `Bildirishnomalar, ${unreadCount} ta yangi` : 'Bildirishnomalar'} aria-expanded={menu === 'notif'} onClick={() => setMenu(menu === 'notif' ? '' : 'notif')}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                {unreadCount > 0 && <span className="topbar__dot">{unreadCount > 99 ? '99+' : unreadCount}</span>}
              </button>
              {menu === 'notif' && (<div className="dropdown dropdown--right dropdown--wide" role="menu">
                  <div className="dropdown__head">
                    <div className="dropdown__title">Bildirishnomalar</div>
                    {unreadCount > 0 && <span className="chip chip--primary">{unreadCount} yangi</span>}
                  </div>
                  {notifs === null && <div className="dropdown__empty">Yuklanmoqda…</div>}
                  {notifs?.length === 0 && <div className="dropdown__empty">Hozircha bildirishnoma yo‘q</div>}
                  {notifs?.map((n) => (<button key={n.id} type="button" className={`notif-row${n.readAt ? '' : ' is-unread'}`} onClick={() => openNotif(n)}>
                      <span className="notif-row__dot" aria-hidden/>
                      <span className="notif-row__body">
                        <strong>{n.title}</strong>
                        <small>{n.body}</small>
                      </span>
                      <time>{timeAgo(n.createdAt)}</time>
                    </button>))}
                  <Link href="/notifications" prefetch={false} className="dropdown__foot">Barchasini ko‘rish →</Link>
                </div>)}
            </div>)}

          <ThemeButton className="topbar__icon topbar__icon--theme" placement="up"/>

          <div className="topbar__pop" ref={userRef}>
            <button type="button" className="topbar__avatar" aria-label="Profil" aria-expanded={menu === 'user'} onClick={() => setMenu(menu === 'user' ? '' : 'user')}>
              {avatarSrc ? <img src={avatarSrc} alt=""/> : (initials || '?')}
            </button>
            {menu === 'user' && (<div className="dropdown dropdown--right" role="menu">
                <div className="dropdown__profile">
                  <span className="topbar__avatar topbar__avatar--lg">{avatarSrc ? <img src={avatarSrc} alt=""/> : (initials || '?')}</span>
                  <span className="dropdown__text"><strong>{fullName}</strong><small>{orgName}</small></span>
                </div>
                <label className="dropdown__item" role="menuitem" aria-disabled={photoBusy}>
                    <input type="file" accept="image/*" hidden disabled={photoBusy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void uploadPhoto(f); }}/>
                    <span className="dropdown__icon">
                      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
                    </span>
                    <span className="dropdown__text"><strong>{photoBusy ? 'Yuklanmoqda…' : avatarSrc ? 'Rasmni almashtirish' : 'Rasm yuklash'}</strong>{photoError && <small className="topbar__photo-error">{photoError}</small>}</span>
                  </label>
                <button type="button" className="dropdown__item dropdown__item--danger" role="menuitem" onClick={() => { clearAuth(); router.push('/login'); }}>
                  <span className="dropdown__icon">
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>
                  </span>
                  <span className="dropdown__text"><strong>Chiqish</strong></span>
                </button>
              </div>)}
          </div>
        </div>
      </header>
      <CommandPalette user={user} open={paletteOpen} onClose={() => setPaletteOpen(false)}/>
    </>);
}
