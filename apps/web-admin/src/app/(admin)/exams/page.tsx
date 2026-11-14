'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { formatGroupName, formatPersonDisplay } from '@/lib/format-text';
import { localMonthStart, localToday } from '@/lib/csv';
import { Permission, hasPermission } from '@/lib/permissions';
import { formatDate as uzFormatDate } from '@/lib/format';

type ExamType = 'THEORY' | 'AREA' | 'ROAD';
type BoardExamType = 'THEORY' | 'AREA';
type ExamStatus = 'PLANNED' | 'ATTENDED' | 'PASSED' | 'FAILED' | 'NO_SHOW';

interface Group {
  id: string;
  name: string;
}

interface ExamRow {
  id: string;
  examType: ExamType;
  status: ExamStatus;
  score: number | null;
  passed: boolean;
  protocolNo: string | null;
  examinedAt: string;
  notes: string | null;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    middleName?: string | null;
    phone?: string | null;
    status: string;
  };
  group?: { id: string; name: string } | null;
}

interface Candidate {
  id: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  group?: { id: string; name: string } | null;
}

interface StudentBoardRow {
  studentId: string;
  student: ExamRow['student'];
  groupName: string;
  examinedAt: string;
  byType: Partial<Record<BoardExamType, ExamRow>>;
}

const EXAM_TYPES: Array<{ value: BoardExamType; label: string; short: string }> = [
  { value: 'THEORY', label: 'Nazariy', short: 'N' },
  { value: 'AREA', label: 'Amaliy', short: 'A' },
];

function boardExamType(type: ExamType): BoardExamType {
  return type === 'THEORY' ? 'THEORY' : 'AREA';
}

const STATUS_LABEL: Record<ExamStatus, string> = {
  PLANNED: 'Yozilgan',
  ATTENDED: 'Ketgan',
  PASSED: 'O‘tdi',
  FAILED: 'O‘tmadi',
  NO_SHOW: 'Kelmagan',
};

function statusClass(status: ExamStatus) {
  switch (status) {
    case 'PASSED':
      return 'badge badge-success';
    case 'FAILED':
    case 'NO_SHOW':
      return 'badge badge-danger';
    case 'ATTENDED':
      return 'badge badge-warning';
    default:
      return 'badge';
  }
}

function formatDate(iso: string) {
  if (!iso) return '—';
  return uzFormatDate(iso);
}

export default function ExamsPage() {
  const user = getUser();
  const orgId = user?.organizationId;
  const canManage = hasPermission(user?.permissions ?? [], Permission.STUDENTS_MANAGE);
  const { activeBranchId } = useBranchContext();

  const [groups, setGroups] = useState<Group[]>([]);
  const [rows, setRows] = useState<ExamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [from, setFrom] = useState(localMonthStart);
  const [to, setTo] = useState(localToday);
  const [filterGroupId, setFilterGroupId] = useState('');
  const [q, setQ] = useState('');

  const [sendOpen, setSendOpen] = useState(false);
  const [sendDate, setSendDate] = useState(localToday);
  const [sendGroupId, setSendGroupId] = useState('');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sendSms, setSendSms] = useState(true);
  const [sendLoading, setSendLoading] = useState(false);

  const [resultTarget, setResultTarget] = useState<ExamRow | null>(null);
  const [resultStatus, setResultStatus] = useState<ExamStatus>('PASSED');
  const [resultScore, setResultScore] = useState('');
  const [resultProtocol, setResultProtocol] = useState('');
  const [resultNotes, setResultNotes] = useState('');
  const [resultSaving, setResultSaving] = useState(false);

  const querySuffix = useMemo(() => {
    const p = new URLSearchParams();
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    if (filterGroupId) p.set('groupId', filterGroupId);
    if (activeBranchId) p.set('branchId', activeBranchId);
    if (q.trim()) p.set('q', q.trim());
    p.set('limit', '300');
    return p.toString();
  }, [from, to, filterGroupId, activeBranchId, q]);

  const load = useCallback(async () => {
    if (!orgId || !canManage) return;
    setLoading(true);
    setError('');
    try {
      const gParams = new URLSearchParams();
      if (activeBranchId) gParams.set('branchId', activeBranchId);
      gParams.set('kind', 'STANDARD');
      gParams.set('status', 'active');

      const [listRes, groupsRes] = await Promise.all([
        api<{ data: ExamRow[] }>(`/organizations/${orgId}/exams?${querySuffix}`),
        api<Group[]>(`/organizations/${orgId}/groups?${gParams}`).catch(() => [] as Group[]),
      ]);
      setRows(listRes.data ?? []);
      setGroups(Array.isArray(groupsRes) ? groupsRes : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yuklash xatosi');
    } finally {
      setLoading(false);
    }
  }, [orgId, canManage, querySuffix, activeBranchId]);

  useEffect(() => {
    void load();
  }, [load]);

  const board = useMemo(() => {
    const map = new Map<string, StudentBoardRow>();
    for (const row of rows) {
      const key = `${row.student.id}|${row.examinedAt.slice(0, 10)}`;
      let item = map.get(key);
      if (!item) {
        item = {
          studentId: row.student.id,
          student: row.student,
          groupName: formatGroupName(row.group?.name) || '—',
          examinedAt: row.examinedAt,
          byType: {},
        };
        map.set(key, item);
      }
      const slot = boardExamType(row.examType);
      // Eski ROAD yozuvlari Amaliy ustunida ko‘rinsin
      if (!item.byType[slot] || row.examType !== 'ROAD') {
        item.byType[slot] = row;
      }
    }
    return [...map.values()].sort(
      (a, b) => new Date(b.examinedAt).getTime() - new Date(a.examinedAt).getTime(),
    );
  }, [rows]);

  async function openSendModal() {
    if (!orgId) return;
    setSendOpen(true);
    setSelectedIds([]);
    setSendDate(localToday());
    setSendGroupId(filterGroupId);
    setSendSms(true);
    setSendLoading(true);
    try {
      const params = new URLSearchParams({ examType: 'THEORY' });
      if (filterGroupId) params.set('groupId', filterGroupId);
      if (activeBranchId) params.set('branchId', activeBranchId);
      const res = await api<{ data: Candidate[] }>(
        `/organizations/${orgId}/exams/candidates?${params.toString()}`,
      );
      setCandidates(res.data ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nomzodlar yuklanmadi');
      setCandidates([]);
    } finally {
      setSendLoading(false);
    }
  }

  async function reloadCandidates(groupId: string) {
    if (!orgId) return;
    setSendLoading(true);
    try {
      const params = new URLSearchParams({ examType: 'THEORY' });
      if (groupId) params.set('groupId', groupId);
      if (activeBranchId) params.set('branchId', activeBranchId);
      const res = await api<{ data: Candidate[] }>(
        `/organizations/${orgId}/exams/candidates?${params.toString()}`,
      );
      setCandidates(res.data ?? []);
      setSelectedIds([]);
    } catch {
      setCandidates([]);
    } finally {
      setSendLoading(false);
    }
  }

  async function confirmSchedule() {
    if (!orgId || !selectedIds.length) return;
    setSendLoading(true);
    setError('');
    try {
      const res = await api<{ students: number; smsSent: number; skippedNoPhone: number }>(
        `/organizations/${orgId}/exams/schedule`,
        {
          method: 'POST',
          body: JSON.stringify({
            studentIds: selectedIds,
            examinedAt: sendDate,
            groupId: sendGroupId || undefined,
            sendSms,
          }),
        },
      );
      setSendOpen(false);
      alert(
        `Yozildi: ${res.students ?? selectedIds.length} o‘quvchi` +
          (sendSms
            ? ` · SMS: ${res.smsSent ?? 0}` +
              (res.skippedNoPhone ? ` · Telefon yo‘q: ${res.skippedNoPhone}` : '')
            : ''),
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Saqlash xatosi');
    } finally {
      setSendLoading(false);
    }
  }

  function openResult(row: ExamRow) {
    setResultTarget(row);
    setResultStatus(
      row.status === 'PASSED' || row.status === 'FAILED' || row.status === 'NO_SHOW'
        ? row.status
        : 'PASSED',
    );
    setResultScore(row.score != null ? String(row.score) : '');
    setResultProtocol(row.protocolNo ?? '');
    setResultNotes(row.notes ?? '');
  }

  async function saveResult() {
    if (!orgId || !resultTarget) return;
    setResultSaving(true);
    setError('');
    try {
      await api(`/organizations/${orgId}/exams/${resultTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: resultStatus,
          score: resultScore === '' ? null : Number(resultScore),
          protocolNo: resultProtocol.trim() || null,
          notes: resultNotes.trim() || null,
          graduateIfComplete: true,
        }),
      });
      setResultTarget(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Natija saqlanmadi');
    } finally {
      setResultSaving(false);
    }
  }

  async function quickPass(row: ExamRow, status: ExamStatus) {
    if (!orgId) return;
    try {
      await api(`/organizations/${orgId}/exams/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, graduateIfComplete: true }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yangilash xatosi');
    }
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const hasActiveFilters = Boolean(
    q.trim() || filterGroupId || from !== localMonthStart() || to !== localToday(),
  );

  function clearFilters() {
    setQ('');
    setFilterGroupId('');
    setFrom(localMonthStart());
    setTo(localToday());
  }

  function selectAllCandidates() {
    setSelectedIds(candidates.map((c) => c.id));
  }

  if (!canManage) {
    return (
      <PageShell className="page-shell--groups">
        <PageBody>
          <div className="alert alert-error">Imtihonlar bo‘limiga ruxsat yo‘q</div>
        </PageBody>
      </PageShell>
    );
  }

  return (
    <PageShell className="page-shell--groups">
      <div className="attendance-top attendance-top--compact page-head">
        <div className="attendance-top__head">
          <div className="page-head__title">
            <h1 className="attendance-top__title">Imtihonlar</h1>
            <p className="page-desc">
              Nazariy va amaliy imtihon natijalari · {uzFormatDate(from)} — {uzFormatDate(to)}
            </p>
          </div>
          <div className="attendance-top__filters students-filters">
            <input
              type="date"
              className="input students-filter-select"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              aria-label="Dan"
            />
            <input
              type="date"
              className="input students-filter-select"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              aria-label="Gacha"
            />
            <select
              className="select students-filter-select"
              value={filterGroupId}
              onChange={(e) => setFilterGroupId(e.target.value)}
              aria-label="Guruh"
            >
              <option value="">Barcha guruhlar</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{formatGroupName(g.name)}</option>
              ))}
            </select>
            <input
              className="input students-filter-select"
              style={{ minWidth: 160 }}
              placeholder="Qidirish..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Qidirish"
            />
            {hasActiveFilters && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
                Tozalash
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void openSendModal()}>
              Imtihonga yozish
            </button>
          </div>
        </div>
      </div>

      <PageBody>
        {error && (
          <div className="alert alert-error" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}

        {loading ? (
          <div className="cell-muted">Yuklanmoqda...</div>
        ) : (
          <DataTable footer={`${board.length} yozuv`}>
            <thead>
              <tr>
                <th>O‘quvchi</th>
                <th>Guruh</th>
                <th>Kun</th>
                {EXAM_TYPES.map((t) => (
                  <th key={t.value}>{t.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!board.length && (
                <tr>
                  <td colSpan={5} className="empty empty--state">
                    Yozuv yo‘q. «Imtihonga yozish» bilan boshlang.
                  </td>
                </tr>
              )}
              {board.map((item) => (
                <tr key={`${item.studentId}-${item.examinedAt}`}>
                  <td>
                    <div className="cell-primary">{formatPersonDisplay(item.student)}</div>
                    {item.student.phone && <div className="cell-muted">{item.student.phone}</div>}
                  </td>
                  <td>{item.groupName}</td>
                  <td className="cell-muted">{formatDate(item.examinedAt)}</td>
                  {EXAM_TYPES.map((t) => {
                    const row = item.byType[t.value];
                    if (!row) {
                      return (
                        <td key={t.value} className="cell-muted">—</td>
                      );
                    }
                    return (
                      <td key={t.value}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
                          {row.status !== 'PLANNED' && (
                            <span className={statusClass(row.status)}>{STATUS_LABEL[row.status]}</span>
                          )}
                          {(row.status === 'PLANNED' || row.status === 'ATTENDED') && (
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                              <button type="button" className="btn btn-primary btn-sm" onClick={() => void quickPass(row, 'PASSED')}>
                                O‘tdi
                              </button>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void quickPass(row, 'FAILED')}>
                                O‘tmadi
                              </button>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => openResult(row)}>
                                Batafsil
                              </button>
                            </div>
                          )}
                          {(row.status === 'PASSED' || row.status === 'FAILED' || row.status === 'NO_SHOW') && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openResult(row)}>
                              Tahrirlash
                            </button>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </PageBody>

      {sendOpen && (
        <Modal
          title="Imtihonga yozish"
          subtitle="Guruh va o‘quvchilarni tanlang, kun belgilang. Kerak bo‘lsa SMS yuboriladi."
          size="lg"
          onClose={() => setSendOpen(false)}
          closeDisabled={sendLoading}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setSendOpen(false)} disabled={sendLoading}>
                Bekor
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={sendLoading || !selectedIds.length || !sendDate}
                onClick={() => void confirmSchedule()}
              >
                {sendLoading ? 'Saqlanmoqda...' : `Yozish${selectedIds.length ? ` (${selectedIds.length})` : ''}`}
              </button>
            </>
          )}
        >
          {error && <div className="alert alert-error">{error}</div>}
          <FormSection title="Asosiy">
            <FormRow>
              <div>
                <label className="field-label">Guruh</label>
                <select
                  className="select"
                  value={sendGroupId}
                  onChange={(e) => {
                    const g = e.target.value;
                    setSendGroupId(g);
                    void reloadCandidates(g);
                  }}
                >
                  <option value="">Barcha guruhlar</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>{formatGroupName(g.name)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">Imtihon kuni <span className="req">*</span></label>
                <input type="date" className="input" value={sendDate} onChange={(e) => setSendDate(e.target.value)} />
              </div>
            </FormRow>
            <label className="form-modal__check">
              <input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} />
              <span>SMS yuborish (imtihon eslatmasi)</span>
            </label>
          </FormSection>
          <FormSection
            title={`O‘quvchilar${selectedIds.length ? ` · ${selectedIds.length} ta` : ''}`}
            hint={!sendLoading && candidates.length ? 'Belgilangan o‘quvchilar uchun Nazariy va Amaliy yoziladi.' : undefined}
          >
            {candidates.length > 0 && (
              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={selectAllCandidates} disabled={sendLoading}>
                  Hammasini tanlash
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedIds([])} disabled={sendLoading || !selectedIds.length}>
                  Tozalash
                </button>
              </div>
            )}
            {sendLoading ? (
              <p className="form-modal__hint">Yuklanmoqda...</p>
            ) : !candidates.length ? (
              <p className="form-modal__hint">Nomzod yo‘q — guruhni tanlang yoki faol o‘quvchi qo‘shing.</p>
            ) : (
              <div className="form-modal__checks" style={{ maxHeight: 280, overflow: 'auto' }}>
                {candidates.map((c) => (
                  <label key={c.id} className="form-modal__check">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(c.id)}
                      onChange={() => toggleSelected(c.id)}
                    />
                    <span>
                      {formatPersonDisplay(c)}
                      {c.group?.name ? ` · ${c.group.name}` : ''}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </FormSection>
        </Modal>
      )}

      {resultTarget && (
        <Modal
          title="Imtihon natijasi"
          subtitle={`${formatPersonDisplay(resultTarget.student)} · ${EXAM_TYPES.find((t) => t.value === boardExamType(resultTarget.examType))?.label ?? resultTarget.examType}`}
          onClose={() => setResultTarget(null)}
          closeDisabled={resultSaving}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setResultTarget(null)} disabled={resultSaving}>
                Bekor
              </button>
              <button type="button" className="btn btn-primary" disabled={resultSaving} onClick={() => void saveResult()}>
                {resultSaving ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </>
          )}
        >
          {error && <div className="alert alert-error">{error}</div>}
          <FormSection title="Natija">
            <FormRow>
              <div>
                <label className="field-label">Holat <span className="req">*</span></label>
                <select className="select" value={resultStatus} onChange={(e) => setResultStatus(e.target.value as ExamStatus)}>
                  <option value="PASSED">O‘tdi</option>
                  <option value="FAILED">O‘tmadi</option>
                  <option value="NO_SHOW">Kelmagan</option>
                  <option value="ATTENDED">Ketgan (natija yo‘q)</option>
                  <option value="PLANNED">Yozilgan</option>
                </select>
              </div>
              <div>
                <label className="field-label">Ball (%)</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={100}
                  value={resultScore}
                  onChange={(e) => setResultScore(e.target.value)}
                  placeholder="Ixtiyoriy"
                />
              </div>
            </FormRow>
            <div>
              <label className="field-label">Protokol №</label>
              <input className="input" value={resultProtocol} onChange={(e) => setResultProtocol(e.target.value)} placeholder="Ixtiyoriy" />
            </div>
            <div>
              <label className="field-label">Izoh</label>
              <textarea className="input" rows={2} value={resultNotes} onChange={(e) => setResultNotes(e.target.value)} placeholder="Ixtiyoriy" />
            </div>
          </FormSection>
        </Modal>
      )}
    </PageShell>
  );
}
