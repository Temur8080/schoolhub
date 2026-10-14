'use client';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { getUser } from '@/lib/api';
import {
    addLicenseCategory,
    ensureLicenseCategoriesLoaded,
    getLicenseCategoriesSnapshot,
    includeLicenseCategoryLocally,
    subscribeLicenseCategories,
} from '@/lib/license-categories';

export function LicenseCategorySelect({
    value,
    onChange,
    id,
}: {
    value: string | null | undefined;
    onChange: (value: string) => void;
    id?: string;
}) {
    const orgId = getUser()?.organizationId;
    const listId = useId();
    const rootRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const categories = useSyncExternalStore(
        subscribeLicenseCategories,
        getLicenseCategoriesSnapshot,
        getLicenseCategoriesSnapshot,
    );
    const [open, setOpen] = useState(false);
    const [custom, setCustom] = useState('');
    const [adding, setAdding] = useState(false);
    const [error, setError] = useState('');
    const safeValue = value ?? '';

    useEffect(() => {
        if (!orgId) return;
        void ensureLicenseCategoriesLoaded(orgId);
    }, [orgId]);

    useEffect(() => {
        if (safeValue) includeLicenseCategoryLocally(safeValue);
    }, [safeValue]);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: PointerEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) {
                setOpen(false);
                setError('');
            }
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setOpen(false);
                setError('');
            }
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    const selected = categories.includes(safeValue) ? safeValue : (categories[0] ?? 'B');

    const pick = (category: string) => {
        onChange(category);
        setOpen(false);
        setError('');
        setCustom('');
    };

    const addCategory = async () => {
        if (!orgId || adding) return;
        const next = custom.trim().toUpperCase().replace(/\s+/g, '');
        if (!next) {
            setError('Toifa kiriting');
            inputRef.current?.focus();
            return;
        }
        setAdding(true);
        setError('');
        try {
            const res = await addLicenseCategory(orgId, next);
            onChange(res.category);
            setCustom('');
            setOpen(false);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Qo‘shilmadi');
        } finally {
            setAdding(false);
        }
    };

    return (
        <div className={`license-category-field${open ? ' is-open' : ''}`} ref={rootRef}>
            <button
                type="button"
                id={id}
                className="license-category-field__trigger"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => {
                    setOpen((v) => !v);
                    setError('');
                }}
            >
                <span>{selected}</span>
                <svg className="license-category-field__chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                    <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </button>

            {open && (
                <div className="license-category-field__panel" role="presentation">
                    <ul id={listId} className="license-category-field__list" role="listbox" aria-label="Toifa">
                        {categories.map((c) => (
                            <li key={c} role="option" aria-selected={c === selected}>
                                <button
                                    type="button"
                                    className={`license-category-field__option${c === selected ? ' is-selected' : ''}`}
                                    onClick={() => pick(c)}
                                >
                                    {c}
                                </button>
                            </li>
                        ))}
                    </ul>
                    <div className="license-category-field__add">
                        <input
                            ref={inputRef}
                            className="license-category-field__add-input"
                            placeholder="Yangi…"
                            value={custom}
                            maxLength={8}
                            aria-label="Yangi toifa"
                            onChange={(e) => {
                                setCustom(e.target.value);
                                if (error) setError('');
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void addCategory();
                                }
                                e.stopPropagation();
                            }}
                            onClick={(e) => e.stopPropagation()}
                        />
                        <button
                            type="button"
                            className="license-category-field__add-btn"
                            disabled={adding || !custom.trim()}
                            aria-label="Toifa qo‘shish"
                            onClick={() => void addCategory()}
                        >
                            {adding ? (
                                <span className="license-category-field__spinner" aria-hidden />
                            ) : (
                                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                                    <path d="M8 3.5v9M3.5 8h9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                                </svg>
                            )}
                        </button>
                    </div>
                    {error && <div className="license-category-field__error">{error}</div>}
                </div>
            )}
        </div>
    );
}
