'use client';
import { useEffect, useRef, useState } from 'react';

export type ConfirmOptions = {
    title?: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    /** Standart: matnda "o'chir" yoki "bekor" bo'lsa — xavfli (qizil). */
    danger?: boolean;
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

let push: ((p: Pending) => void) | null = null;

const DANGER_RE = /o[‘'`ʻ’]?chir|bekor qil|butunlay|qaytarib bo[‘'`ʻ’]?lmaydi/i;

/**
 * Brauzerning `confirm()` oynasi o'rniga. `if (!(await confirmDialog('...'))) return;`
 * ConfirmHost ilovada o'rnatilmagan bo'lsa — oddiy confirm() ga qaytadi.
 */
export function confirmDialog(input: string | ConfirmOptions): Promise<boolean> {
    const opts: ConfirmOptions = typeof input === 'string' ? { message: input } : input;
    if (!push)
        return Promise.resolve(typeof window !== 'undefined' ? window.confirm(opts.message) : false);
    return new Promise((resolve) => push?.({ ...opts, resolve }));
}

export function ConfirmHost() {
    const [queue, setQueue] = useState<Pending[]>([]);
    const okRef = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        push = (p) => setQueue((q) => [...q, p]);
        return () => {
            push = null;
        };
    }, []);
    const current = queue[0];
    useEffect(() => {
        if (!current)
            return;
        const prevFocus = document.activeElement as HTMLElement | null;
        const raf = window.requestAnimationFrame(() => okRef.current?.focus());
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                close(false);
            }
        };
        document.addEventListener('keydown', onKey, true);
        return () => {
            window.cancelAnimationFrame(raf);
            document.removeEventListener('keydown', onKey, true);
            prevFocus?.focus?.({ preventScroll: true });
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [current]);
    function close(ok: boolean) {
        if (!current)
            return;
        current.resolve(ok);
        setQueue((q) => q.slice(1));
    }
    if (!current)
        return null;
    const danger = current.danger ?? DANGER_RE.test(current.message);
    const title = current.title ?? (danger ? 'Ishonchingiz komilmi?' : 'Tasdiqlang');
    const paragraphs = current.message.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    return (<div className="modal-overlay confirm-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget)
        close(false); }}>
      <div className={`modal-panel confirm-dialog${danger ? ' confirm-dialog--danger' : ''}`} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-msg">
        <div className="confirm-dialog__icon" aria-hidden>
          {danger ? (<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/></svg>) : (<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>)}
        </div>
        <h2 id="confirm-title" className="confirm-dialog__title">{title}</h2>
        <div id="confirm-msg" className="confirm-dialog__msg">
          {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
        </div>
        <div className="confirm-dialog__actions">
          <button type="button" className="btn btn-secondary" onClick={() => close(false)}>
            {current.cancelLabel ?? 'Bekor qilish'}
          </button>
          <button ref={okRef} type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)}>
            {current.confirmLabel ?? (danger ? 'Ha, davom etish' : 'Tasdiqlash')}
          </button>
        </div>
      </div>
    </div>);
}
