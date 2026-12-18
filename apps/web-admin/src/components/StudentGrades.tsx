'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatPersonDisplay } from '@/lib/format-text';

type GradeKind = 'DAILY' | 'CONTROL';
interface SubjectGrades {
  subject: { id: string; name: string; color?: string | null };
  teacher?: { id: string; firstName: string; lastName: string } | null;
  /** Aralash o‘qish: shu fanni boshqa sinf bilan o‘qiydi */
  withGroup?: { id: string; name: string } | null;
  average: number | null;
  grades: Array<{ lessonId: string; date: string; periodNumber: number; topic?: string | null; value: number; kind: GradeKind }>;
  finals: Record<string, number>;
}
interface GradesData {
  year: { id: string; name: string };
  terms: Array<{ number: number; name: string }>;
  average: number | null;
  subjects: SubjectGrades[];
}

const COLOR: Record<number, string> = { 5: '#166534', 4: '#1d4ed8', 3: '#b45309', 2: '#b91c1c' };

function Chip({ value, kind }: { value: number; kind?: GradeKind }) {
  return (
    <span
      title={kind === 'CONTROL' ? 'Nazorat ishi' : undefined}
      style={{ display: 'inline-block', minWidth: 20, padding: '0 5px', borderRadius: 6, fontWeight: 800, textAlign: 'center', color: COLOR[value], border: kind === 'CONTROL' ? `1.5px solid ${COLOR[value]}` : '1.5px solid transparent' }}
    >
      {value}
    </span>
  );
}

/** O‘quvchi baholari: fan bo‘yicha dars baholari, o‘rtacha, chorak va yillik (joriy o‘quv yili). */
export function StudentGrades({ studentId }: { studentId: string }) {
  const [data, setData] = useState<GradesData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    api<GradesData>(`/grades/student/${studentId}`)
      .then((res) => { if (!cancelled) setData(res); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Yuklanmadi'); });
    return () => { cancelled = true; };
  }, [studentId]);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <p className="cell-muted">Yuklanmoqda…</p>;

  return (
    <>
      <div className="page-head__stats" style={{ marginBottom: 16 }}>
        <div className="page-head__stat">
          <strong>{data.average ?? '—'}</strong>
          <span>O‘rtacha baho · {data.year.name}</span>
        </div>
      </div>
      {data.subjects.length === 0 ? (
        <p className="sc-empty">Sinfga fan biriktirilmagan</p>
      ) : (
        <div className="table-wrap">
          <table className="table table--premium">
            <thead>
              <tr>
                <th>Fan</th>
                <th>Baholar</th>
                <th style={{ textAlign: 'center' }}>O‘rt.</th>
                {data.terms.map((t) => <th key={t.number} style={{ textAlign: 'center' }}>{t.number}-ch.</th>)}
                <th style={{ textAlign: 'center' }}>Yillik</th>
              </tr>
            </thead>
            <tbody>
              {data.subjects.map((row) => (
                <tr key={row.subject.id}>
                  <td>
                    <div className="cell-primary">{row.subject.name}</div>
                    {row.teacher && <div className="cell-muted">{formatPersonDisplay(row.teacher)}</div>}
                    {row.withGroup && <div style={{ fontSize: 11, color: 'color-mix(in srgb, #6d28d9 var(--ink-k), #fff)', fontWeight: 600 }}>{row.withGroup.name} bilan o‘qiydi</div>}
                  </td>
                  <td>
                    {row.grades.length === 0 ? <span className="cell-muted">—</span> : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                        {row.grades.slice(0, 30).map((g) => (
                          <span key={g.lessonId} title={`${g.date.split('-').reverse().join('.')}, ${g.periodNumber}-dars${g.topic ? ` · ${g.topic}` : ''}`}>
                            <Chip value={g.value} kind={g.kind} />
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td style={{ textAlign: 'center', fontWeight: 700 }}>{row.average ?? '—'}</td>
                  {data.terms.map((t) => (
                    <td key={t.number} style={{ textAlign: 'center' }}>{row.finals[t.number] ? <Chip value={row.finals[t.number]} /> : <span className="cell-muted">—</span>}</td>
                  ))}
                  <td style={{ textAlign: 'center' }}>{row.finals[0] ? <Chip value={row.finals[0]} /> : <span className="cell-muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
