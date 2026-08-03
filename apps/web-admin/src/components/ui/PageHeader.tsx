import { ReactNode } from 'react';
import { statusLabel } from '@/lib/status-labels';
export function PageHeader({ title, description, actions, }: {
    title: string;
    description?: string;
    actions?: ReactNode;
}) {
    return (<div className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-desc">{description}</p>}
      </div>
      {actions}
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
