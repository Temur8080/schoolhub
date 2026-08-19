'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { PageBody, PageShell } from '@/components/ui/DataTable';
import {
    PayrollSettingsForm,
    PayrollSettingsValues,
    payrollSettingsFromNumbers,
    payrollSettingsToPayload,
} from '@/components/PayrollSettingsForm';

export function OrgPayrollDefaultsPanel({ orgId }: { orgId: string }) {
    const user = getUser();
    const isDirector = user?.role === 'DIRECTOR';
    const [values, setValues] = useState<PayrollSettingsValues>(payrollSettingsFromNumbers({}));
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [applying, setApplying] = useState(false);
    const [error, setError] = useState('');
    const [ok, setOk] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const data = await api<{ payrollDefaults: Parameters<typeof payrollSettingsFromNumbers>[0] }>(
                `/organizations/${orgId}/settings`,
            );
            setValues(payrollSettingsFromNumbers(data.payrollDefaults));
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklash xatosi');
        } finally {
            setLoading(false);
        }
    }, [orgId]);

    useEffect(() => {
        void load();
    }, [load]);

    useEffect(() => {
        if (!ok) return;
        const t = window.setTimeout(() => setOk(''), 3500);
        return () => window.clearTimeout(t);
    }, [ok]);

    async function save(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        setError('');
        setOk('');
        const payload = payrollSettingsToPayload(values);
        try {
            await api(`/organizations/${orgId}/settings`, {
                method: 'PATCH',
                body: JSON.stringify({
                    defaultBaseSalary: payload.baseSalary,
                    defaultSalaryPeriod: payload.salaryPeriod,
                    defaultLatePenaltyPerMinute: payload.latePenaltyPerMinute,
                    defaultLateGraceMinutes: payload.lateGraceMinutes,
                    defaultMaxLatePenalty: payload.maxLatePenalty,
                    defaultOvertimeBonusPerMinute: payload.overtimeBonusPerMinute,
                    defaultOvertimeGraceMinutes: payload.overtimeGraceMinutes,
                    overtimeBonusEnabled: payload.overtimeBonusEnabled,
                }),
            });
            setOk('Standart ish haqqi sozlamalari saqlandi');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        } finally {
            setSaving(false);
        }
    }

    async function applyToAll() {
        if (!confirm('Standart sozlamalar barcha hodimlarga qo‘llansinmi? Mavjud shaxsiy sozlamalar ham almashtiriladi.')) {
            return;
        }
        setApplying(true);
        setError('');
        setOk('');
        try {
            const res = await api<{ updated: number }>(
                `/organizations/${orgId}/settings/apply-payroll-defaults`,
                { method: 'POST' },
            );
            setOk(`${res.updated} ta hodimga qo‘llandi`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        } finally {
            setApplying(false);
        }
    }

    if (loading) {
        return <p className="cell-muted">Yuklanmoqda...</p>;
    }

    return (
        <PageShell>
            <PageBody>
                <p className="cell-muted" style={{ marginBottom: 16 }}>
                    Yangi hodimlar uchun standart stavka va jarima qoidalari. Mavjud hodimlarni alohida
                    «Hodimlar» bo‘limida tahrirlashingiz mumkin.
                </p>

                {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
                {ok && <div className="alert alert-success" style={{ marginBottom: 12 }}>{ok}</div>}

                <PayrollSettingsForm
                    values={values}
                    onChange={setValues}
                    onSubmit={save}
                    saving={saving}
                    idPrefix="org-default"
                />

                {isDirector && (
                    <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={applying || saving}
                            onClick={() => void applyToAll()}
                        >
                            {applying ? 'Qo‘llanmoqda...' : 'Barcha hodimlarga qo‘llash'}
                        </button>
                    </div>
                )}
            </PageBody>
        </PageShell>
    );
}
