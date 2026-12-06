'use client';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { formatPersonDisplay } from '@/lib/format-text';
import { Modal } from '@/components/ui/Modal';
import { localMonthValue, monthRange } from '@/lib/csv';
import { formatMonthYear } from '@/lib/format';

type Status = 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED';

interface HistoryItem {
  id: string;
  status: Status;
  notes?: string | null;
  date: string;
  periodNumber: number;
  topic?: string | null;
  subject: { id: string; name: string; color?: string | null };
  teacher?: { id: string; firstName: string; lastName: string } | null;
  group?: { id: string; name: string } | null;
}

interface HistoryData {
  student: { id: string; firstName: string; lastName: string; middleName?: string | null };
  summary: { total: number; present: number; late: number; absent: number; excused: number; rate: number | null };
  items: HistoryItem[];
}

interface Props {
  studentId: string;
  studentName: string;
  onClose: () => void;
}

const STATUS: Record<Status, { label: string; className: string }> = {
  PRESENT: { label: 'Keldi', className: 'badge badge-green' },
  LATE: { label: 'Kechikdi', className: 'badge badge-amber' },
  ABSENT: { label: 'Kelmadi', className: 'badge badge-red' },
  EXCUSED: { label: 'Sababli', className: 'badge badge-blue' },
};

/** Dars davomati (modal va o‘quvchi kartasi «Davomat» tabi uchun umumiy). */
export function StudentAttendanceHistory({ studentId }: { studentId: string }) {
  const [month, setMonth] = useState(localMonthValue);
  const [onlyMissed, setOnlyMissed] = useState(false);
  const [data, setData] = useState<HistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const months = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    const d = new Date();
    for (let i = 0; i < 12; i += 1) {
      const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = formatMonthYear(d);
      opts.push({ value, label: label.charAt(0).toUpperCase() + label.slice(1) });
      d.setMonth(d.getMonth() - 1);
    }
    return opts;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const range = monthRange(month);
    api<HistoryData>(`/attendance/student/${studentId}/history?from=${range.from}&to=${range.to}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Yuklanmadi');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId, month]);

  const summary = data?.summary;
  const items = (data?.items ?? []).filter((r) => !onlyMissed || r.status !== 'PRESENT');

  return (
    <>
      <div className="students-filters" style={{ marginBottom: 16 }}>
        <select className="select" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Oy">
          {months.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={onlyMissed} onChange={(e) => setOnlyMissed(e.target.checked)} />
          Faqat kelmagan / kechikkan
        </label>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading && <p className="cell-muted">Yuklanmoqda…</p>}

      {!loading && summary && (
        <div className="page-head__stats" style={{ marginBottom: 16 }}>
          <div className="page-head__stat">
            <strong>{summary.rate ?? '—'}{summary.rate != null ? '%' : ''}</strong>
            <span>Qatnashish · {summary.total} dars</span>
          </div>
          <div className="page-head__stat">
            <strong>{summary.absent}</strong>
            <span>Kelmagan</span>
          </div>
          <div className="page-head__stat">
            <strong>{summary.late}</strong>
            <span>Kechikkan</span>
          </div>
          <div className="page-head__stat">
            <strong>{summary.excused}</strong>
            <span>Sababli</span>
          </div>
        </div>
      )}

      {!loading && data && (
        <div className="table-wrap">
          <table className="table table--premium">
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Sana</th>
                <th>Fan</th>
                <th>O‘qituvchi</th>
                <th>Holat</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="empty empty--state">Bu davrda belgilangan dars yo‘q</td>
                </tr>
              ) : (
                items.map((row, i) => (
                  <tr key={row.id}>
                    <td className="col-no">{i + 1}</td>
                    <td>
                      {row.date.split('-').reverse().join('.')}
                      <div className="cell-muted">{row.periodNumber}-dars</div>
                    </td>
                    <td>
                      <div className="cell-primary">{row.subject.name}</div>
                      {row.topic ? <div className="cell-muted">{row.topic}</div> : null}
                    </td>
                    <td className="cell-muted">{row.teacher ? formatPersonDisplay(row.teacher) : '—'}</td>
                    <td>
                      <span className={STATUS[row.status].className}>{STATUS[row.status].label}</span>
                      {row.notes ? <div className="cell-muted">{row.notes}</div> : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function StudentAttendanceHistoryModal({ studentId, studentName, onClose }: Props) {
  return (
    <Modal title="Davomat" subtitle={studentName} onClose={onClose} size="xl">
      <StudentAttendanceHistory studentId={studentId} />
    </Modal>
  );
}
