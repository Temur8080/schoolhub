'use client';
import Link from 'next/link';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
function IconEdit() {
    return (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
    </svg>);
}
function IconDelete() {
    return (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <polyline points="3 6 5 6 21 6"/>
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
      <line x1="10" y1="11" x2="10" y2="17"/>
      <line x1="14" y1="11" x2="14" y2="17"/>
    </svg>);
}
function IconSchedule() {
    return (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="12" cy="12" r="10"/>
      <polyline points="12 6 12 12 16 14"/>
    </svg>);
}
function IconMonitor() {
    return (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="12" cy="12" r="3"/>
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>
    </svg>);
}
function IconHistory() {
    return (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M3 3v5h5"/>
      <path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/>
      <path d="M12 7v5l3 3"/>
    </svg>);
}
function IconPayment() {
    return (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="2" y="5" width="20" height="14" rx="2"/>
      <path d="M2 10h20"/>
      <path d="M6 15h4"/>
    </svg>);
}
function IconService() {
    return (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
    </svg>);
}
interface RowActionsProps {
    onEdit?: () => void;
    onDelete?: () => void | Promise<void>;
    onSchedule?: () => void;
    onMonitor?: () => void;
    onHistory?: () => void;
    onService?: () => void;
    onPayment?: () => void;
    editHref?: string;
    serviceHref?: string;
    editTitle?: string;
    deleteTitle?: string;
    scheduleTitle?: string;
    monitorTitle?: string;
    historyTitle?: string;
    serviceTitle?: string;
    paymentTitle?: string;
    showEdit?: boolean;
    showDelete?: boolean;
    showSchedule?: boolean;
    showMonitor?: boolean;
    showHistory?: boolean;
    showService?: boolean;
    showPayment?: boolean;
    confirmMessage?: string;
}
export function RowActions({ onEdit, onDelete, onSchedule, onMonitor, onHistory, onService, onPayment, editHref, serviceHref, editTitle = 'Tahrirlash', deleteTitle = "O'chirish", scheduleTitle = 'Ish jadvali', monitorTitle = 'Kuzatish', historyTitle = 'Tarix', serviceTitle = 'Servis / Nazorat', paymentTitle = "To'lov", showEdit = true, showDelete = true, showSchedule = false, showMonitor = false, showHistory = false, showService = false, showPayment = false, confirmMessage = "O'chirishni tasdiqlaysizmi?", }: RowActionsProps) {
    const handleDelete = async () => {
        if (!onDelete)
            return;
        if (!await confirmDialog(confirmMessage))
            return;
        await onDelete();
    };
    if (!showEdit && !showDelete && !showSchedule && !showMonitor && !showHistory && !showService && !showPayment)
        return null;
    return (<div className="row-actions" onClick={(e) => e.stopPropagation()}>
      {showPayment && onPayment && (<button type="button" className="icon-btn icon-btn-schedule" title={paymentTitle} aria-label={paymentTitle} onClick={onPayment}>
          <IconPayment />
        </button>)}
      {showService && (serviceHref ? (<Link href={serviceHref} className="icon-btn icon-btn-schedule" title={serviceTitle} aria-label={serviceTitle}>
          <IconService />
        </Link>) : onService ? (<button type="button" className="icon-btn icon-btn-schedule" title={serviceTitle} aria-label={serviceTitle} onClick={onService}>
          <IconService />
        </button>) : null)}
      {showHistory && onHistory && (<button type="button" className="icon-btn icon-btn-schedule" title={historyTitle} aria-label={historyTitle} onClick={onHistory}>
          <IconHistory />
        </button>)}
      {showMonitor && onMonitor && (<button type="button" className="icon-btn icon-btn-schedule" title={monitorTitle} aria-label={monitorTitle} onClick={onMonitor}>
          <IconMonitor />
        </button>)}
      {showSchedule && onSchedule && (<button type="button" className="icon-btn icon-btn-schedule" title={scheduleTitle} aria-label={scheduleTitle} onClick={onSchedule}>
          <IconSchedule />
        </button>)}
      {showEdit && (editHref ? (<Link href={editHref} className="icon-btn icon-btn-edit" title={editTitle} aria-label={editTitle}>
          <IconEdit />
        </Link>) : onEdit ? (<button type="button" className="icon-btn icon-btn-edit" title={editTitle} aria-label={editTitle} onClick={onEdit}>
          <IconEdit />
        </button>) : null)}
      {showDelete && onDelete && (<button type="button" className="icon-btn icon-btn-delete" title={deleteTitle} aria-label={deleteTitle} onClick={handleDelete}>
          <IconDelete />
        </button>)}
    </div>);
}
