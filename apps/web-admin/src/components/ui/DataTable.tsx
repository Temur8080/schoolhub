import { ReactNode } from 'react';
import { formatLabel, formatPersonName } from '@/lib/format-text';
interface DataTableProps {
    children: ReactNode;
    toolbar?: ReactNode;
    footer?: ReactNode;
    fill?: boolean;
    compact?: boolean;
}
export function DataTable({ children, toolbar, footer, fill = true, compact = true }: DataTableProps) {
    return (<div className={`data-panel${fill ? ' data-panel--fill' : ''}${compact ? ' data-panel--compact' : ''}`}>
      {toolbar && <div className="data-panel-toolbar">{toolbar}</div>}
      <div className="table-wrap table-wrap--premium">
        <table className="table table--premium">{children}</table>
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
