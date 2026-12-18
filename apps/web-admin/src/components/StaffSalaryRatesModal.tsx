'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';
import { PERIOD_OPTIONS, SalaryPeriod } from '@/components/PayrollSettingsForm';
import { IconDelete, IconPlus } from '@/components/ui/ToolbarIcons';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { formatPersonDisplay, byPersonName } from '@/lib/format-text';

type PositionRow = {
    position: string;
    amount: string;
    period: SalaryPeriod;
};

type StaffOverrideRow = {
    staffId: string;
    name: string;
    position: string;
    baseAmount: number | null;
    basePeriod: SalaryPeriod | null;
    value: string;
    period: SalaryPeriod;
};

type SalaryRatesResponse = {
    positions: Array<{ position: string; amount: number; period: SalaryPeriod }>;
    staff: Array<{
        staffId: string;
        firstName: string;
        lastName: string;
        position: string;
        baseAmount: number | null;
        basePeriod: SalaryPeriod | null;
        hasCustomSalaryRate: boolean;
        overrideAmount: number | null;
        overridePeriod: SalaryPeriod | null;
    }>;
};

function money(v: number | null | undefined) {
    if (v == null || !Number.isFinite(v)) return '—';
    return `${Math.round(v).toLocaleString('ru-RU')} so‘m`;
}

function knownPeriod(p: SalaryPeriod | null | undefined): SalaryPeriod {
    return PERIOD_OPTIONS.some((x) => x.value === p) ? (p as SalaryPeriod) : 'MONTH';
}

function periodShort(p: SalaryPeriod | null | undefined) {
    if (!p) return '';
    return PERIOD_OPTIONS.find((x) => x.value === p)?.label.toLowerCase() ?? p.toLowerCase();
}

function IconRotate({ size = 14 }: { size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
        </svg>
    );
}

export function StaffSalaryRatesModal({
    orgId,
    branchId,
    positionHints,
    onClose,
    onSaved,
}: {
    orgId: string;
    branchId?: string | null;
    positionHints?: string[];
    onClose: () => void;
    onSaved?: () => void;
}) {
    const [tab, setTab] = useState<'role' | 'employee'>('role');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [positions, setPositions] = useState<PositionRow[]>([
        { position: '', amount: '', period: 'MONTH' },
    ]);
    const [staffRows, setStaffRows] = useState<StaffOverrideRow[]>([]);

    const hints = useMemo(() => {
        const set = new Set<string>();
        for (const h of positionHints ?? []) {
            const v = h.trim();
            if (v) set.add(v);
        }
        for (const p of positions) {
            const v = p.position.trim();
            if (v) set.add(v);
        }
        for (const s of staffRows) {
            const v = s.position.trim();
            if (v) set.add(v);
        }
        return [...set].sort((a, b) => a.localeCompare(b, 'uz'));
    }, [positionHints, positions, staffRows]);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const params = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
            const data = await api<SalaryRatesResponse>(
                `/organizations/${orgId}/salary-rates${params}`,
            );
            const posRows =
                data.positions.length > 0
                    ? data.positions.map((p) => ({
                          position: p.position,
                          amount: p.amount ? String(p.amount) : '',
                          period: p.period ?? 'MONTH',
                      }))
                    : [{ position: '', amount: '', period: 'MONTH' as SalaryPeriod }];
            setPositions(posRows);
            setStaffRows(
                [...(data.staff ?? [])].sort(byPersonName).map((s) => ({
                    staffId: s.staffId,
                    name: formatPersonDisplay(s),
                    position: s.position || '—',
                    baseAmount: s.baseAmount,
                    basePeriod: s.basePeriod,
                    value:
                        s.hasCustomSalaryRate && s.overrideAmount != null
                            ? String(s.overrideAmount)
                            : '',
                    period: knownPeriod(s.overridePeriod ?? s.basePeriod ?? 'MONTH'),
                })),
            );
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklash xatosi');
        } finally {
            setLoading(false);
        }
    }, [orgId, branchId]);

    useEffect(() => {
        void load();
    }, [load]);

    const draftRateByPosition = useMemo(() => {
        const map = new Map<string, { amount: number; period: SalaryPeriod }>();
        for (const row of positions) {
            const key = row.position.trim().toLowerCase();
            if (!key) continue;
            map.set(key, {
                amount: Number(row.amount) || 0,
                period: row.period,
            });
        }
        return map;
    }, [positions]);

    async function save() {
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/salary-rates`, {
                method: 'PUT',
                body: JSON.stringify({
                    positions: positions
                        .map((p) => ({
                            position: p.position.trim(),
                            amount: Number(p.amount) || 0,
                            period: p.period,
                        }))
                        .filter((p) => p.position),
                    staffOverrides: staffRows.map((s) => {
                        const raw = s.value.trim();
                        if (!raw) {
                            return { staffId: s.staffId, amount: null };
                        }
                        return {
                            staffId: s.staffId,
                            amount: Number(raw) || 0,
                            period: s.period,
                        };
                    }),
                }),
            });
            onSaved?.();
            onClose();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlash xatosi');
        } finally {
            setSaving(false);
        }
    }

    return (
        <Modal
            title="Lavozim va ish haqqi"
            onClose={() => {
                if (!saving) onClose();
            }}
            closeDisabled={saving}
            size="lg"
            maxWidth={640}
            footer={(
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={saving}
                        onClick={onClose}
                    >
                        Bekor qilish
                    </button>
                    <button
                        type="button"
                        className="btn btn-primary"
                        disabled={saving || loading}
                        onClick={() => void save()}
                    >
                        {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                    </button>
                </div>
            )}
        >
            <datalist id="salary-position-hints">
                {hints.map((h) => (
                    <option key={h} value={h} />
                ))}
            </datalist>

            <div className="salary-modal-layout">
                <div className="salary-tabs" role="tablist" aria-label="Ish haqqi turlari">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'role'}
                        className={`salary-tab${tab === 'role' ? ' is-active' : ''}`}
                        disabled={saving}
                        onClick={() => setTab('role')}
                    >
                        Lavozim
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'employee'}
                        className={`salary-tab${tab === 'employee' ? ' is-active' : ''}`}
                        disabled={saving}
                        onClick={() => setTab('employee')}
                    >
                        Xodim
                    </button>
                </div>

                {error && <div className="alert alert-error" style={{ marginTop: 12 }}>{error}</div>}

                {loading ? (
                    <p className="cell-muted" style={{ marginTop: 16 }}>Yuklanmoqda...</p>
                ) : tab === 'role' ? (
                    <div className="salary-tab-panel" role="tabpanel">
                        <div className="salary-role-header">
                            <span>Lavozim</span>
                            <span>Davr</span>
                            <span>Summa (so‘m)</span>
                            <span aria-hidden="true" />
                        </div>
                        <div className="salary-role-rows">
                            {positions.map((row, index) => (
                                <div className="salary-role-row" key={index}>
                                    <div style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
                                    <span className="list-no">{index + 1}</span>
                                    <input
                                        className="input salary-input"
                                        style={{ flex: 1, minWidth: 0 }}
                                        list="salary-position-hints"
                                        autoComplete="off"
                                        placeholder="Masalan: O‘qituvchi"
                                        value={row.position}
                                        disabled={saving}
                                        onChange={(e) =>
                                            setPositions((prev) =>
                                                prev.map((r, i) =>
                                                    i === index ? { ...r, position: e.target.value } : r,
                                                ),
                                            )
                                        }
                                    />
                                    </div>
                                    <select
                                        className="input salary-input"
                                        value={row.period}
                                        disabled={saving}
                                        aria-label="Davr"
                                        onChange={(e) =>
                                            setPositions((prev) =>
                                                prev.map((r, i) =>
                                                    i === index
                                                        ? { ...r, period: e.target.value as SalaryPeriod }
                                                        : r,
                                                ),
                                            )
                                        }
                                    >
                                        {PERIOD_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label.toLowerCase()}
                                            </option>
                                        ))}
                                    </select>
                                    <MoneyInput
                                        className="input salary-input"
                                        placeholder="0"
                                        value={row.amount}
                                        disabled={saving}
                                        onChange={(amount) =>
                                            setPositions((prev) =>
                                                prev.map((r, i) =>
                                                    i === index ? { ...r, amount } : r,
                                                ),
                                            )
                                        }
                                    />
                                    <button
                                        type="button"
                                        className="salary-row-remove"
                                        aria-label="Qatorni o‘chirish"
                                        disabled={saving}
                                        onClick={() =>
                                            setPositions((prev) => {
                                                const next = prev.filter((_, i) => i !== index);
                                                return next.length
                                                    ? next
                                                    : [{ position: '', amount: '', period: 'MONTH' }];
                                            })
                                        }
                                    >
                                        <IconDelete size={14} />
                                    </button>
                                </div>
                            ))}
                        </div>
                        <button
                            type="button"
                            className="salary-add-row-btn"
                            disabled={saving}
                            onClick={() =>
                                setPositions((prev) => {
                                    if (prev.some((r) => !r.position.trim())) return prev;
                                    return [...prev, { position: '', amount: '', period: 'MONTH' }];
                                })
                            }
                        >
                            <IconPlus size={14} />
                            <span>Lavozim qatori qo‘shish</span>
                        </button>
                    </div>
                ) : (
                    <div className="salary-tab-panel" role="tabpanel">
                        <div className="salary-emp-header">
                            <span>Xodim</span>
                            <span>Davr</span>
                            <span>Maxsus summa</span>
                            <span aria-hidden="true" />
                        </div>
                        <div className="salary-emp-list">
                            {staffRows.map((row, i) => {
                                const draftBase = draftRateByPosition.get(row.position.trim().toLowerCase());
                                const baseAmount = draftBase?.amount ?? row.baseAmount;
                                const basePeriod = draftBase?.period ?? row.basePeriod;
                                const hasOverride = row.value.trim() !== '';
                                return (
                                    <div
                                        key={row.staffId}
                                        className={`salary-emp-row${hasOverride ? ' salary-emp-row--override' : ''}`}
                                    >
                                        <div className="salary-emp-info">
                                            <div className="salary-emp-name">
                                                <span className="list-no">{i + 1}</span>
                                                <span className="salary-emp-name__text">{row.name}</span>
                                                {hasOverride && <span className="salary-badge">maxsus</span>}
                                            </div>
                                            <div className="salary-emp-meta">
                                                {row.position}
                                                {' · '}
                                                {baseAmount
                                                    ? <>lavozim: {money(baseAmount)}{basePeriod ? ` / ${periodShort(basePeriod)}` : ''}</>
                                                    : <span className="salary-emp-meta__warn">lavozim stavkasi yo‘q</span>}
                                            </div>
                                        </div>
                                        <select
                                            className="input salary-input"
                                            value={knownPeriod(row.period)}
                                            disabled={saving}
                                            aria-label="Davr"
                                            onChange={(e) =>
                                                setStaffRows((prev) =>
                                                    prev.map((r) =>
                                                        r.staffId === row.staffId
                                                            ? { ...r, period: knownPeriod(e.target.value as SalaryPeriod) }
                                                            : r,
                                                    ),
                                                )
                                            }
                                        >
                                            {PERIOD_OPTIONS.map((opt) => (
                                                <option key={opt.value} value={opt.value}>
                                                    {opt.label.toLowerCase()}
                                                </option>
                                            ))}
                                        </select>
                                        <MoneyInput
                                            className="input salary-input"
                                            placeholder="Bo‘sh — lavozim bo‘yicha"
                                            value={row.value}
                                            disabled={saving}
                                            onChange={(value) => {
                                                setStaffRows((prev) =>
                                                    prev.map((r) =>
                                                        r.staffId === row.staffId
                                                            ? { ...r, value, period: knownPeriod(r.period) }
                                                            : r,
                                                    ),
                                                );
                                            }}
                                        />
                                        <button
                                            type="button"
                                            className="salary-override-clear"
                                            disabled={saving || !hasOverride}
                                            aria-label="Maxsus stavkani tozalash"
                                            title="Lavozim bo‘yicha"
                                            onClick={() =>
                                                setStaffRows((prev) =>
                                                    prev.map((r) =>
                                                        r.staffId === row.staffId
                                                            ? { ...r, value: '', period: knownPeriod(basePeriod ?? 'MONTH') }
                                                            : r,
                                                    ),
                                                )
                                            }
                                        >
                                            <IconRotate />
                                        </button>
                                    </div>
                                );
                            })}
                            {!staffRows.length && (
                                <p className="cell-muted" style={{ padding: '12px 0' }}>
                                    Xodimlar topilmadi
                                </p>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
}
