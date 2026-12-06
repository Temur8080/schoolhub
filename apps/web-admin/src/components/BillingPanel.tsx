'use client';
import { formatMonthUz } from '@/lib/csv';
import { formatDate, formatMoney } from '@/lib/format';

export type InvoiceStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'CANCELLED';

export interface InvoiceRow {
  id: string;
  period: string;
  baseAmount: number;
  discountAmount: number;
  discountReason?: string | null;
  amount: number;
  paidAmount: number;
  remaining: number;
  status: InvoiceStatus;
  dueDate: string;
  overdue: boolean;
  note?: string | null;
  student?: { id: string; firstName: string; lastName: string; phone?: string | null };
  group?: { id: string; name: string } | null;
}

interface ClassRow {
  groupId: string;
  name: string;
  monthlyFee: number | null;
  students: number;
  invoices: number;
  billed: number;
  paid: number;
  debt: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
}

interface Overview {
  period: string;
  totals: { invoices: number; billed: number; paid: number; debt: number; paidCount: number; partialCount: number; unpaidCount: number };
  classes: ClassRow[];
  allDebt: number;
  allDebtInvoices: number;
}

interface Settings {
  siblingDiscountPercent: number;
  invoiceDueDay: number;
  billingAutoGenerate: boolean;
}

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  UNPAID: 'To‘lanmagan',
  PARTIAL: 'Qisman',
  PAID: 'To‘langan',
  CANCELLED: 'Bekor qilingan',
};

export function InvoiceStatusBadge({ status, overdue }: { status: InvoiceStatus; overdue?: boolean }) {
  const cls = status === 'PAID' ? 'badge-green' : status === 'PARTIAL' ? 'badge-amber' : status === 'CANCELLED' ? 'badge-gray' : 'badge-red';
  return (
    <span className={`badge ${cls}`}>
      {INVOICE_STATUS_LABEL[status]}
      {overdue ? ' · muddati o‘tgan' : ''}
    </span>
  );
}

export function StudentInvoicesTable({ invoices }: { invoices: InvoiceRow[] }) {
  if (!invoices.length) return <div className="empty empty--state" style={{ padding: 16 }}>Oylik hisoblar yo‘q</div>;
  return (
    <div className="pay-table-wrap">
      <table className="pay-table">
        <thead>
          <tr>
            <th>Oy</th>
            <th>Summa</th>
            <th>To‘langan</th>
            <th>Qoldiq</th>
            <th>Muddat</th>
            <th>Holat</th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((inv) => (
            <tr key={inv.id}>
              <td>{formatMonthUz(inv.period)}</td>
              <td>
                {formatMoney(inv.amount)}
                {inv.discountAmount > 0 ? <div className="billing-muted" style={{ fontSize: 12 }}>−{formatMoney(inv.discountAmount)} {inv.discountReason ?? 'chegirma'}</div> : null}
              </td>
              <td>{formatMoney(inv.paidAmount)}</td>
              <td>{formatMoney(inv.remaining)}</td>
              <td>{formatDate(inv.dueDate)}</td>
              <td><InvoiceStatusBadge status={inv.status} overdue={inv.overdue} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
