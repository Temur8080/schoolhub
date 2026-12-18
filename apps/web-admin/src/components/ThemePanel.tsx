'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { THEMES, useThemePrefs, type NavMode, type ThemeMode } from '@/lib/theme';

const MODES: Array<{ id: ThemeMode; label: string; d: string }> = [
    { id: 'light', label: 'Yorug‘', d: 'M12 4V2M12 22v-2M4.93 4.93 3.51 3.51M20.49 20.49l-1.42-1.42M4 12H2M22 12h-2M4.93 19.07l-1.42 1.42M20.49 3.51l-1.42 1.42M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z' },
    { id: 'dark', label: 'Qorong‘i', d: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z' },
    { id: 'system', label: 'Tizim', d: 'M3 4h18v12H3zM8 20h8M12 16v4' },
];
const NAVS: Array<{ id: NavMode; label: string; d: string }> = [
    { id: 'open', label: 'Ochiq', d: 'M3 4h18v16H3zM9 4v16' },
    { id: 'collapsed', label: 'Yig‘ilgan', d: 'M3 4h18v16H3zM7 4v16' },
    { id: 'dock', label: 'Dock', d: 'M3 4h18v16H3zM7 16h10' },
];

function Icon({ d, size = 15 }: { d: string; size?: number }) {
    return (<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d}/>
    </svg>);
}

export const PALETTE_ICON = 'M12 22a10 10 0 1 1 10-10c0 2.76-2.24 4-4.5 4H15a2 2 0 0 0-1.5 3.32A1.6 1.6 0 0 1 12 22ZM7.5 11.5h.01M10.5 7.5h.01M15.5 7.5h.01';

/** Tema tugmasi + ochiladigan panel (10 tema, yorug'/qorong'i, menyu ko'rinishi). */
export function ThemeButton({ className, placement = 'auto' }: { className?: string; placement?: 'auto' | 'up' }) {
    const prefs = useThemePrefs();
    const [open, setOpen] = useState(false);
    const btnRef = useRef<HTMLButtonElement>(null);
    const popRef = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

    useLayoutEffect(() => {
        if (!open || !btnRef.current)
            return;
        const place = () => {
            const r = btnRef.current!.getBoundingClientRect();
            const w = Math.min(340, window.innerWidth - 24);
            const h = popRef.current?.offsetHeight ?? 520;
            let left = r.right + 12;
            let top = r.bottom - h;
            if (placement === 'up' || left + w > window.innerWidth - 12) {
                left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), window.innerWidth - w - 12);
                top = r.top - h - 12;
            }
            top = Math.max(12, Math.min(top, window.innerHeight - h - 12));
            setPos({ left, top });
        };
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [open, placement]);

    useEffect(() => {
        if (!open)
            return;
        const onDown = (e: MouseEvent) => {
            const t = e.target as Node;
            if (popRef.current?.contains(t) || btnRef.current?.contains(t))
                return;
            setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    return (<>
      <button ref={btnRef} type="button" className={className ?? 'sb-theme-btn'} aria-label="Ko‘rinish va tema" title="Ko‘rinish" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}>
        <Icon d={PALETTE_ICON} size={17}/>
      </button>
      {open && typeof document !== 'undefined' && createPortal(<div ref={popRef} className="theme-pop" role="dialog" aria-label="Ko‘rinish sozlamalari" style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}>
          <div className="theme-pop__section">
            <div className="theme-pop__title">Tema</div>
            <div className="theme-pop__grid">
              {THEMES.map((t) => (<button key={t.id} type="button" className={`theme-swatch${prefs.theme === t.id ? ' is-active' : ''}`} onClick={() => prefs.setTheme(t.id)} aria-pressed={prefs.theme === t.id}>
                  <span className="theme-swatch__dot" style={{ background: t.swatch }}/>
                  <span className="theme-swatch__text">
                    <span className="theme-swatch__name">{t.name}</span>
                    <span className="theme-swatch__hint">{t.hint}</span>
                  </span>
                </button>))}
            </div>
          </div>
          <div className="theme-pop__section">
            <div className="theme-pop__title">Rejim</div>
            <div className="seg" role="group" aria-label="Rejim">
              {MODES.map((m) => (<button key={m.id} type="button" className={`seg__btn${prefs.mode === m.id ? ' is-active' : ''}`} onClick={() => prefs.setMode(m.id)} aria-pressed={prefs.mode === m.id}>
                  <Icon d={m.d}/>{m.label}
                </button>))}
            </div>
          </div>
          <div className="theme-pop__section">
            <div className="theme-pop__title">Menyu</div>
            <div className="seg" role="group" aria-label="Menyu ko‘rinishi">
              {NAVS.map((n) => (<button key={n.id} type="button" className={`seg__btn${prefs.nav === n.id ? ' is-active' : ''}`} onClick={() => { prefs.setNav(n.id); window.dispatchEvent(new CustomEvent('nav-mode', { detail: n.id })); }} aria-pressed={prefs.nav === n.id}>
                  <Icon d={n.d}/>{n.label}
                </button>))}
            </div>
          </div>
        </div>, document.body)}
    </>);
}
