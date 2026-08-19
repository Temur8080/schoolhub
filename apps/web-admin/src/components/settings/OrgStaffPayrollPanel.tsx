'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { StaffPayrollPanel } from '@/components/StaffPayrollPanel';
import { ROLE_LABELS } from '@/lib/permissions';
import { PERIOD_OPTIONS, SalaryPeriod } from '@/components/PayrollSettingsForm';

type StaffPayrollRow = {
    staffId: string;
    firstName: string;
    lastName: string;
    phone: string;
    role: string;
    position?: string | null;
    profilePhotoBase64?: string | null;
    branchName?: string | null;
    baseSalary: number;
    salaryPeriod: SalaryPeriod;
    latePenaltyPerMinute: number;
    lateGraceMinutes: number;
    maxLatePenalty: number;
    overtimeBonusPerMinute: number;
    overtimeGraceMinutes: number;
};

function money(v: number) {
    return `${Math.round(v).toLocaleString('uz-UZ')} so‘m`;
}

export function OrgStaffPayrollPanel({ orgId }: { orgId: string }) {
    const { activeBranchId, showBranchColumn } = useBranchContext();
    const now = useMemo(() => new Date(), []);
    const [rows, setRows] = useState<StaffPayrollRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [selected, setSelected] = useState<StaffPayrollRow | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const params = new URLSearchParams({
                year: String(now.getFullYear()),
                month: String(now.getMonth() + 1),
            });
            if (activeBranchId) params.set('branchId', activeBranchId);
            const data = await api<{ rows: StaffPayrollRow[] }>(
                `/organizations/${orgId}/payroll?${params.toString()}`,
            );
            setRows(data.rows ?? []);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklash xatosi');
        } finally {
            setLoading(false);
        }
    }, [orgId, activeBranchId, now]);

    useEffect(() => {
        void load();
    }, [load]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return rows;
        return rows.filter((r) => {
            const name = `${r.firstName} ${r.lastName}`.toLowerCase();
            return name.includes(q) || r.phone.includes(q) || (r.position ?? '').toLowerCase().includes(q);
        });
    }, [rows, search]);

    return (
        <PageShell>
            <PageBody>
                <p className="cell-muted" style={{ marginBottom: 16 }}>
                    Har bir hodim uchun alohida stavka, jarima va overtime qoidalarini sozlang.
                </p>

                {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

                <div style={{ marginBottom: 12, maxWidth: 320 }}>
                    <input
                        className="input"
                        placeholder="Qidirish..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>

                <DataTable footer={loading ? 'Yuklanmoqda...' : `${filtered.length} ta hodim`}>
                    <thead>
                        <tr>
                            <th>Hodim</th>
                            {showBranchColumn && <th>Filial</th>}
                            <th>Stavka</th>
                            <th>Davr</th>
                            <th>Jarima/daq</th>
                            <th>Grace</th>
                            <th className="col-actions">Amallar</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.map((r) => (
                            <tr key={r.staffId}>
                                <td>
                                    <PersonCell
                                        name={`${r.firstName} ${r.lastName}`}
                                        sub={ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role}
                                        photoBase64={r.profilePhotoBase64}
                                    />
                                </td>
                                {showBranchColumn && <td>{r.branchName ?? '—'}</td>}
                                <td>{money(r.baseSalary)}</td>
                                <td>{PERIOD_OPTIONS.find((p) => p.value === r.salaryPeriod)?.label ?? r.salaryPeriod}</td>
                                <td>{money(r.latePenaltyPerMinute)}</td>
                                <td>{r.lateGraceMinutes} daq</td>
                                <td className="col-actions">
                                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(r)}>
                                        Sozlash
                                    </button>
                                </td>
                            </tr>
                        ))}
                        {!loading && !filtered.length && (
                            <tr><td colSpan={showBranchColumn ? 7 : 6} className="empty">Hodimlar topilmadi</td></tr>
                        )}
                    </tbody>
                </DataTable>
            </PageBody>

            {selected && (
                <Modal
                    title={`${selected.firstName} ${selected.lastName} — ish haqqi`}
                    onClose={() => setSelected(null)}
                    maxWidth={920}
                >
                    <StaffPayrollPanel orgId={orgId} staffId={selected.staffId} />
                </Modal>
            )}
        </PageShell>
    );
}
