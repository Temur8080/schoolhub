import { ReactNode } from 'react';
import { statusLabel } from '@/lib/status-labels';
export function PageHeader({ title, description, actions, children, }: {
    title: string;
    description?: string;
    actions?: ReactNode;
    children?: ReactNode;
}) {
    return (<div className="attendance-top attendance-top--compact page-head">
      <div className="attendance-top__head">
        <div className="page-head__title">
          <h1 className="attendance-top__title">{title}</h1>
          {description && <p className="page-desc">{description}</p>}
        </div>
        {actions && <div className="attendance-top__filters students-filters">{actions}</div>}
      </div>
      {children && <div className="page-head__extra">{children}</div>}
    </div>);
}
export function StatusBadge({ status }: {
    status: string;
}) {
    const colorMap: Record<string, string> = {
        ACTIVE: 'badge-green',
        ENROLLED: 'badge-blue',
        LEAD: 'badge-amber',
        GRADUATED: 'badge-purple',
        COMPLETED: 'badge-green',
        PENDING: 'badge-amber',
        FAILED: 'badge-red',
        REFUNDED: 'badge-gray',
        DROPPED: 'badge-gray',
        SUSPENDED: 'badge-amber',
        CANCELLED: 'badge-gray',
        CONFIRMED: 'badge-green',
    };
    return (<span className={`badge ${colorMap[status] ?? 'badge-gray'}`}>
      {statusLabel(status)}
    </span>);
}
