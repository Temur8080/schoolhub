'use client';
import { ReactNode, useEffect, useRef } from 'react';
import { formatLabel, formatPersonName } from '@/lib/format-text';
interface DataTableProps {
    children: ReactNode;
    toolbar?: ReactNode;
    footer?: ReactNode;
    fill?: boolean;
    compact?: boolean;
    /** Telefonda (≤720px) har bir qatorni kartochka qilib ko'rsatish. Standart: yoqilgan. */
    mobileCards?: boolean;
}
/**
 * Telefon ko'rinishi uchun har bir katakka ustun nomini (`data-label`) yozadi,
 * shunda CSS jadvalni kartochkalarga aylantira oladi. Sahifalarni alohida
 * o'zgartirish shart emas: sarlavhalar <thead> dan avtomatik olinadi.
 */
function useMobileCardLabels(tableRef: React.RefObject<HTMLTableElement | null>, enabled: boolean) {
    useEffect(() => {
        const table = tableRef.current;
        if (!enabled || !table)
            return;
        const apply = () => {
            const headRow = table.tHead?.rows[0];
            if (!headRow)
                return;
            const labels: string[] = [];
            for (const th of Array.from(headRow.cells)) {
                const text = (th.textContent ?? '').replace(/\s+/g, ' ').trim();
                const span = th.colSpan || 1;
                for (let i = 0; i < span; i += 1)
                    labels.push(text);
            }
            const titleIdx = labels.findIndex((l, i) => l && l !== '№' && !headRow.cells[i]?.classList.contains('col-no'));
            for (const body of Array.from(table.tBodies)) {
                for (const row of Array.from(body.rows)) {
                    let col = 0;
                    for (const cell of Array.from(row.cells)) {
                        if (cell.classList.contains('empty')) {
                            col += cell.colSpan || 1;
                            continue;
                        }
                        const label = labels[col] ?? '';
                        if (label && cell.getAttribute('data-label') !== label)
                            cell.setAttribute('data-label', label);
                        if (col === titleIdx)
                            cell.classList.add('card-title');
                        col += cell.colSpan || 1;
                    }
                }
            }
        };
        apply();
        const observer = new MutationObserver(() => apply());
        observer.observe(table, { childList: true, subtree: true });
        return () => observer.disconnect();
    }, [tableRef, enabled]);
}
export function DataTable({ children, toolbar, footer, fill = true, compact = true, mobileCards = true }: DataTableProps) {
    const tableRef = useRef<HTMLTableElement>(null);
    useMobileCardLabels(tableRef, mobileCards);
    return (<div className={`data-panel${fill ? ' data-panel--fill' : ''}${compact ? ' data-panel--compact' : ''}`}>
      {toolbar && <div className="data-panel-toolbar">{toolbar}</div>}
      <div className="table-wrap table-wrap--premium">
        <table ref={tableRef} className={`table table--premium${mobileCards ? ' table--cards' : ''}`}>{children}</table>
      </div>
      {footer && <div className="data-panel-footer">{footer}</div>}
    </div>);
}
export function PageShell({ children, className }: {
    children: ReactNode;
    className?: string;
}) {
    return <div className={`page-shell${className ? ` ${className}` : ''}`}>{children}</div>;
}
export function PageBody({ children }: {
    children: ReactNode;
}) {
    return <div className="page-body">{children}</div>;
}
export function PersonCell({ name, sub, photoBase64, }: {
    name: string;
    sub?: string;
    photoBase64?: string | null;
}) {
    const displayName = formatPersonName(name);
    const displaySub = sub ? formatLabel(sub) : undefined;
    const initial = displayName.trim().charAt(0).toUpperCase() || '?';
    return (<div className="cell-person">
      <div className="cell-avatar">
        {photoBase64 ? (<img src={`data:image/jpeg;base64,${photoBase64}`} alt="" className="cell-avatar__img"/>) : (initial)}
      </div>
      <div>
        <div className="cell-primary">{displayName}</div>
        {displaySub && <div className="cell-muted">{displaySub}</div>}
      </div>
    </div>);
}
/** Davlat raqami — bitta formatda, doim bir qatorda. */
export function PlateBadge({ plate }: {
    plate: string | null | undefined;
}) {
    if (!plate)
        return <span className="cell-muted">—</span>;
    return <span className="plate">{formatPlateText(plate)}</span>;
}
function formatPlateText(raw: string) {
    const s = raw.toUpperCase().replace(/[\s-]+/g, '');
    let m = s.match(/^(\d{2})(\d{3})([A-Z]{3})$/);
    if (m)
        return `${m[1]} ${m[2]} ${m[3]}`;
    m = s.match(/^(\d{2})([A-Z])(\d{3})([A-Z]{2})$/);
    if (m)
        return `${m[1]} ${m[2]} ${m[3]} ${m[4]}`;
    m = s.match(/^(\d{2})(\d{3,4})([A-Z]{2})$/);
    if (m)
        return `${m[1]} ${m[2]} ${m[3]}`;
    return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}
/** Bo'sh holat: ikonka, sarlavha, izoh va ixtiyoriy tugma. */
export function EmptyState({ title, text, action }: {
    title: string;
    text?: string;
    action?: ReactNode;
}) {
    return (<div className="empty-state ui-empty">
      <div className="ui-empty__icon" aria-hidden/>
      <div className="empty-state-title">{title}</div>
      {text && <p className="empty-state-desc">{text}</p>}
      {action && <div className="ui-empty__action">{action}</div>}
    </div>);
}
