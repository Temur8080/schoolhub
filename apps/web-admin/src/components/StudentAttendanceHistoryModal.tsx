'use client';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { formatPersonDisplay } from '@/lib/format-text';
import { Modal } from '@/components/ui/Modal';
import { statusLabel } from '@/lib/status-labels';
import { localMonthValue, monthRange } from '@/lib/csv';
import { formatDateTime, formatMonthYear } from '@/lib/format';

type LessonTypeFilter = '' | 'THEORY' | 'PRACTICAL';

interface HistoryItem {
  id: string;
  status: string;
  markedAt: string | null;
  notes?: string | null;
  scheduleId?: string | null;
  bookingId?: string | null;
  lessonType: string;
  title?: string | null;
  startAt: string;
  endAt: string;
  location?: string | null;
  group?: { id: string; name: string } | null;
  instructor?: { id: string; firstName: string; lastName: string } | null;
}

interface HistoryData {
  student: { id: string; firstName: string; lastName: string; middleName?: string | null };
  summary: {
    total: number;
    present: number;
    absent: number;
    theoryTotal: number;
    theoryPresent: number;
    practicalTotal: number;
    practicalPresent: number;
  };
  items: HistoryItem[];
}

interface Props {
  studentId: string;
  studentName: string;
  onClose: () => void;
}

function formatWhen(iso: string) {
  const d = new Date(iso);
  return formatDateTime(d);
}

/** Dars tarixi (modal va o‘quvchi kartasi «Davomat» tabi uchun umumiy). */
export function StudentAttendanceHistory({ studentId }: { studentId: string }) {
  const [month, setMonth] = useState(localMonthValue);
  const [lessonType, setLessonType] = useState<LessonTypeFilter>('');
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
    const params = new URLSearchParams({
      from: new Date(`${range.from}T00:00:00`).toISOString(),
      to: new Date(`${range.to}T23:59:59`).toISOString(),
    });
    if (lessonType) params.set('lessonType', lessonType);
    api<HistoryData>(`/attendance/student/${studentId}/history?${params}`)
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
  }, [studentId, month, lessonType]);

  const summary = data?.summary;

  return (
    <>
      <div className="students-filters" style={{ marginBottom: 16 }}>
        <select className="select" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Oy">
          {months.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
        <select
          className="select"
          value={lessonType}
          onChange={(e) => setLessonType(e.target.value as LessonTypeFilter)}
          aria-label="Dars turi"
        >
          <option value="">Barcha darslar</option>
          <option value="THEORY">Nazariy</option>
          <option value="PRACTICAL">Amaliy</option>
        </select>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading && <p className="cell-muted">Yuklanmoqda…</p>}

      {!loading && summary && (
        <div className="page-head__stats" style={{ marginBottom: 16 }}>
          <div className="page-head__stat">
            <strong>{summary.total}</strong>
            <span>Jami · {summary.present} qatnashgan</span>
          </div>
          <div className="page-head__stat">
            <strong>{summary.theoryPresent}/{summary.theoryTotal}</strong>
            <span>Nazariy</span>
          </div>
          <div className="page-head__stat">
            <strong>{summary.practicalPresent}/{summary.practicalTotal}</strong>
            <span>Amaliy</span>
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
                <th>Tur</th>
                <th>Dars</th>
                <th>Instruktor</th>
                <th>Holat</th>
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty empty--state">Bu davrda dars yo‘q</td>
                </tr>
              ) : (
                data.items.map((row, i) => (
                  <tr key={row.id}>
                    <td className="col-no">{i + 1}</td>
                    <td>{formatWhen(row.startAt)}</td>
                    <td>{row.lessonType === 'THEORY' ? 'Nazariy' : 'Amaliy'}</td>
                    <td>
                      <div className="cell-primary">{row.title || row.group?.name || '—'}</div>
                      {row.location ? <div className="cell-muted">{row.location}</div> : null}
                    </td>
                    <td className="cell-muted">
                      {row.instructor ? formatPersonDisplay(row.instructor) : '—'}
                    </td>
                    <td>{statusLabel(row.status)}</td>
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
    <Modal
      title="Dars tarixi"
      subtitle={studentName}
      onClose={onClose}
      size="xl"
    >
      <StudentAttendanceHistory studentId={studentId} />
    </Modal>
  );
}
