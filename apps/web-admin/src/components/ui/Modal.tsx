'use client';
import { ReactNode, useEffect, useId } from 'react';

const SIZE_WIDTH = {
    sm: 440,
    md: 520,
    lg: 720,
    xl: 960,
} as const;

export function Modal({
    title,
    subtitle,
    onClose,
    children,
    footer,
    maxWidth,
    size = 'md',
    closeDisabled,
}: {
    title: string;
    subtitle?: string;
    onClose: () => void;
    children: ReactNode;
    footer?: ReactNode;
    maxWidth?: number;
    size?: keyof typeof SIZE_WIDTH;
    closeDisabled?: boolean;
}) {
    const titleId = useId();
    const width = maxWidth ?? SIZE_WIDTH[size];

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !closeDisabled)
                onClose();
        };
        document.addEventListener('keydown', onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = prev;
        };
    }, [onClose, closeDisabled]);

    return (
        <div className="modal-overlay" onClick={() => { if (!closeDisabled) onClose(); }} role="presentation">
            <div
                className={`modal-panel form-modal form-modal--${size}`}
                style={{ maxWidth: width }}
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
            >
                <div className="modal-header">
                    <div>
                        <h2 id={titleId}>{title}</h2>
                        {subtitle ? <p className="form-modal__sub">{subtitle}</p> : null}
                    </div>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={onClose}
                        disabled={closeDisabled}
                        aria-label="Yopish"
                    >
                        ✕
                    </button>
                </div>
                <div className="form-modal__body">{children}</div>
                {footer ? <div className="form-modal__footer">{footer}</div> : null}
            </div>
        </div>
    );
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
