'use client';
import { createPortal } from 'react-dom';
import { ReactNode, useEffect, useId, useRef } from 'react';

const SIZE_WIDTH = {
    sm: 440,
    md: 540,
    lg: 720,
    xl: 960,
} as const;

const FOCUSABLE = 'input:not([type="hidden"]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled]):not([readonly])';

export function CloseIcon() {
    return (<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M6 6l12 12M18 6 6 18"/>
    </svg>);
}

/**
 * Umumiy oyna (qo'shish / tahrirlash / ko'rish).
 * - Sarlavha va pastki tugmalar joyida turadi, faqat tana aylanadi.
 * - Esc yopadi; ochilganda birinchi maydonga fokus (kompyuterda); yopilganda fokus qaytadi.
 * - Telefonda pastdan chiqadigan to'liq kenglikdagi oyna.
 */
export function Modal({
    title,
    subtitle,
    onClose,
    children,
    footer,
    maxWidth,
    size = 'md',
    closeDisabled,
    tone,
    autoFocus = true,
}: {
    title: string;
    subtitle?: string;
    onClose: () => void;
    children: ReactNode;
    footer?: ReactNode;
    maxWidth?: number;
    size?: keyof typeof SIZE_WIDTH;
    closeDisabled?: boolean;
    /** "danger" — o'chirish kabi xavfli amallar uchun qizil sarlavha chizig'i. */
    tone?: 'danger';
    autoFocus?: boolean;
}) {
    const titleId = useId();
    const panelRef = useRef<HTMLDivElement>(null);
    const width = maxWidth ?? SIZE_WIDTH[size];
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    const disabledRef = useRef(closeDisabled);
    disabledRef.current = closeDisabled;

    useEffect(() => {
        const previouslyFocused = document.activeElement as HTMLElement | null;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !disabledRef.current) {
                // Ichma-ich oynalarda faqat eng ustidagisi yopilsin.
                const panels = document.querySelectorAll('.modal-overlay');
                if (panels[panels.length - 1]?.contains(panelRef.current)) {
                    e.preventDefault();
                    closeRef.current();
                }
            }
            if (e.key === 'Tab' && panelRef.current) {
                const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
                    .filter((el) => el.offsetParent !== null);
                if (!items.length)
                    return;
                const first = items[0];
                const last = items[items.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                }
                else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };
        document.addEventListener('keydown', onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        let raf = 0;
        if (autoFocus && window.matchMedia('(min-width: 721px)').matches) {
            raf = window.requestAnimationFrame(() => {
                const body = panelRef.current?.querySelector('.form-modal__body');
                const target = body?.querySelector<HTMLElement>(FOCUSABLE);
                if (target && !panelRef.current?.contains(document.activeElement))
                    target.focus({ preventScroll: true });
                else if (!target)
                    panelRef.current?.focus({ preventScroll: true });
            });
        }
        return () => {
            window.cancelAnimationFrame(raf);
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = prev;
            if (previouslyFocused && document.contains(previouslyFocused))
                previouslyFocused.focus({ preventScroll: true });
        };
    }, [autoFocus]);

    return (createPortal(
        <div
            className="modal-overlay"
            onMouseDown={(e) => {
                // Faqat fonning o'zi bosilganda yopiladi (matn belgilash paytida tasodifan yopilmasin).
                if (e.target === e.currentTarget && !closeDisabled)
                    onClose();
            }}
            role="presentation"
        >
            <div
                ref={panelRef}
                tabIndex={-1}
                className={`modal-panel form-modal form-modal--${size}${tone ? ` form-modal--${tone}` : ''}`}
                style={{ maxWidth: width }}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
            >
                <div className="modal-header">
                    <div className="modal-header__text">
                        <h2 id={titleId}>{title}</h2>
                        {subtitle ? <p className="form-modal__sub">{subtitle}</p> : null}
                    </div>
                    <button
                        type="button"
                        className="modal-close"
                        onClick={onClose}
                        disabled={closeDisabled}
                        aria-label="Yopish"
                        title="Yopish (Esc)"
                    >
                        <CloseIcon />
                    </button>
                </div>
                <div className="form-modal__body">{children}</div>
                {footer ? <div className="form-modal__footer">{footer}</div> : null}
            </div>
        </div>, document.body));
}

export function FormSection({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
    return (
        <section className="form-modal__section">
            {title ? <h3 className="form-modal__section-title">{title}</h3> : null}
            {hint ? <p className="form-modal__hint">{hint}</p> : null}
            {children}
        </section>
    );
}

export function FormRow({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 }) {
    return (
        <div className={cols === 3 ? 'form-modal__row form-modal__row--3' : 'form-modal__row'}>
            {children}
        </div>
    );
}
