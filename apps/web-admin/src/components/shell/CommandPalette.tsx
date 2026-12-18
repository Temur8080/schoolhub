'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { api, type AuthUser } from '@/lib/api';
import { NAV_GROUPS, NavIcon, visibleItem } from './nav';
import { QUICK_ACTIONS } from './quick-actions';

type Entry = {
    id: string;
    group: string;
    label: string;
    hint?: string;
    href?: string;
    icon?: string;
    initials?: string;
    run?: () => void;
};

type StudentHit = { id: string; firstName?: string | null; lastName?: string | null; phone?: string | null; group?: { name?: string | null } | null };

function norm(s: string) {
    return s.toLowerCase().replace(/[‘’ʻʼ']/g, '').trim();
}

/** ⌘K — sahifalar, o'quvchilar va tezkor amallar bo'yicha qidiruv. */
export function CommandPalette({ user, open, onClose }: { user: AuthUser; open: boolean; onClose: () => void }) {
    const router = useRouter();
    const [q, setQ] = useState('');
    const [idx, setIdx] = useState(0);
    const [students, setStudents] = useState<StudentHit[]>([]);
    const [loading, setLoading] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (open) {
            setQ('');
            setIdx(0);
            setStudents([]);
            window.setTimeout(() => inputRef.current?.focus(), 10);
        }
    }, [open]);

    const pages = useMemo(() => {
        const out: Entry[] = [];
        for (const g of NAV_GROUPS) {
            for (const item of g.items) {
                const kids = (item.children ?? []).filter((c) => visibleItem(c, user));
                if (kids.length) {
                    for (const k of kids)
                        out.push({ id: `p:${k.href}`, group: 'Sahifalar', label: `${item.label} · ${k.label}`, hint: g.label, href: k.href, icon: item.href });
                }
                else if (!item.children?.length && visibleItem(item, user)) {
                    out.push({ id: `p:${item.href}`, group: 'Sahifalar', label: item.label, hint: g.label, href: item.href, icon: item.href });
                }
            }
        }
        out.push({ id: 'p:/notifications', group: 'Sahifalar', label: 'Bildirishnomalar', href: '/notifications', icon: '/notifications' });
        return out;
    }, [user]);

    const actions = useMemo<Entry[]>(() => QUICK_ACTIONS.filter((a) => visibleItem(a.nav, user)).map((a) => ({
        id: `a:${a.href}`,
        group: 'Tezkor amallar',
        label: a.label,
        hint: a.hint,
        href: a.href,
        icon: a.nav.href,
    })), [user]);

    // o'quvchilarni server orqali qidirish
    const canStudents = !!user.organizationId && pages.some((p) => p.href === '/students');
    useEffect(() => {
        if (!open || !canStudents || norm(q).length < 2) {
            setStudents([]);
            return;
        }
        let cancelled = false;
        setLoading(true);
        const t = window.setTimeout(() => {
            api<{ data: StudentHit[] }>(`/organizations/${user.organizationId}/students?q=${encodeURIComponent(q.trim())}&limit=6`)
                .then((r) => { if (!cancelled) setStudents(r.data ?? []); })
                .catch(() => { if (!cancelled) setStudents([]); })
                .finally(() => { if (!cancelled) setLoading(false); });
        }, 220);
        return () => {
            cancelled = true;
            window.clearTimeout(t);
        };
    }, [q, open, canStudents, user.organizationId]);

    const entries = useMemo(() => {
        const nq = norm(q);
        const match = (e: Entry) => !nq || norm(`${e.label} ${e.hint ?? ''}`).includes(nq);
        const studentEntries: Entry[] = students.map((s) => {
            const name = `${s.lastName ?? ''} ${s.firstName ?? ''}`.trim() || 'O‘quvchi';
            return {
                id: `s:${s.id}`,
                group: 'O‘quvchilar',
                label: name,
                hint: [s.group?.name, s.phone].filter(Boolean).join(' · '),
                href: `/students/${s.id}`,
                initials: name.split(/\s+/).map((w) => w.charAt(0)).slice(0, 2).join('').toUpperCase(),
            };
        });
        return [...studentEntries, ...pages.filter(match).slice(0, nq ? 8 : 6), ...actions.filter(match)];
    }, [q, pages, actions, students]);

    useEffect(() => { setIdx(0); }, [q, students.length]);

    useEffect(() => {
        listRef.current?.querySelector<HTMLElement>(`[data-idx="${idx}"]`)?.scrollIntoView({ block: 'nearest' });
    }, [idx]);

    function go(e: Entry | undefined) {
        if (!e)
            return;
        onClose();
        if (e.run)
            e.run();
        else if (e.href)
            router.push(e.href);
    }

    function onKey(ev: React.KeyboardEvent) {
        if (ev.key === 'ArrowDown') {
            ev.preventDefault();
            setIdx((i) => Math.min(entries.length - 1, i + 1));
        }
        else if (ev.key === 'ArrowUp') {
            ev.preventDefault();
            setIdx((i) => Math.max(0, i - 1));
        }
        else if (ev.key === 'Enter') {
            ev.preventDefault();
            go(entries[idx]);
        }
        else if (ev.key === 'Escape') {
            ev.preventDefault();
            onClose();
        }
    }

    if (!open || typeof document === 'undefined')
        return null;

    let lastGroup = '';
    return createPortal(<div className="cmdk-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cmdk" role="dialog" aria-label="Qidiruv" onKeyDown={onKey}>
        <div className="cmdk__search">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Sahifa, o‘quvchi yoki amalni qidiring…" aria-label="Qidiruv"/>
          {loading && <span className="cmdk__spin" aria-hidden/>}
          <kbd>Esc</kbd>
        </div>
        <div className="cmdk__list" ref={listRef} role="listbox">
          {entries.length === 0 && <div className="cmdk__empty">Hech narsa topilmadi</div>}
          {entries.map((e, i) => {
            const head = e.group !== lastGroup ? e.group : null;
            lastGroup = e.group;
            return (<div key={e.id}>
                {head && <div className="cmdk__group">{head}</div>}
                <button type="button" data-idx={i} role="option" aria-selected={i === idx} className={`cmdk__item${i === idx ? ' is-active' : ''}`} onMouseMove={() => setIdx(i)} onClick={() => go(e)}>
                  <span className="cmdk__icon">
                    {e.initials ? <span className="cmdk__avatar">{e.initials}</span> : e.icon ? <NavIcon href={e.icon}/> : null}
                  </span>
                  <span className="cmdk__label">{e.label}</span>
                  {e.hint && <span className="cmdk__hint">{e.hint}</span>}
                  <span className="cmdk__enter" aria-hidden>↵</span>
                </button>
              </div>);
          })}
        </div>
        <div className="cmdk__foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> tanlash</span>
          <span><kbd>↵</kbd> ochish</span>
          <span><kbd>⌘</kbd><kbd>K</kbd> qidiruv</span>
        </div>
      </div>
    </div>, document.body);
}
