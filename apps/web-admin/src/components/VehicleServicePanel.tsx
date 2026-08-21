'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { RowActions } from '@/components/ui/RowActions';
import { IconDelete } from '@/components/ui/ToolbarIcons';

type ServiceKind = 'FUEL' | 'MILEAGE' | 'REPAIR' | 'MAINTENANCE' | 'INSPECTION' | 'OTHER';

interface FuelRefillStatus {
    enabled: boolean;
    intervalKm: number | null;
    baselineKm: number | null;
    drivenKm: number;
    remainingKm: number | null;
    due: boolean;
    notifiedAt: string | null;
    hasInstructor: boolean;
}

interface VehicleRow {
    id: string;
    plateNumber: string;
    brand?: string | null;
    model?: string | null;
    mileage?: number | null;
    fuelLevel?: number | null;
    status?: string;
    assignedInstructorId?: string | null;
    assignedInstructor?: { id: string; firstName: string; lastName: string } | null;
    fuelRefillIntervalKm?: number | null;
    fuelRefillBaselineKm?: number | null;
    fuelRefillDrivenM?: number | null;
    fuelRefillNotifiedAt?: string | null;
}

interface ServiceRecord {
    id: string;
    kind: ServiceKind;
    title: string;
    description?: string | null;
    cost?: number | string | null;
    liters?: number | null;
    odometerKm?: number | null;
    fuelLevel?: number | null;
    performedAt: string;
    vehicle?: VehicleRow;
    createdBy?: { firstName: string; lastName: string } | null;
}

const KIND_LABELS: Record<ServiceKind, string> = {
    FUEL: 'Yoqilg‘i',
    MILEAGE: 'Kilometr',
    REPAIR: 'Ta’mir',
    MAINTENANCE: 'Texnik xizmat',
    INSPECTION: 'Tekshiruv',
    OTHER: 'Boshqa',
};

const emptyForm = {
    kind: 'FUEL' as ServiceKind,
    title: '',
    description: '',
    cost: '',
    liters: '',
    odometerKm: '',
    fuelLevel: '',
    performedAt: '',
};

function money(n: number) {
    return new Intl.NumberFormat('uz-UZ').format(Math.round(n)) + ' so‘m';
}

function fuelStatusFromVehicle(v: VehicleRow | null): FuelRefillStatus | null {
    if (!v) return null;
    const intervalKm = v.fuelRefillIntervalKm ?? null;
    const drivenKm = Math.round(((v.fuelRefillDrivenM ?? 0) / 1000) * 10) / 10;
    const baseline = v.fuelRefillBaselineKm ?? null;
    const mileage = v.mileage ?? null;
    const odometerDelta = baseline != null && mileage != null ? Math.max(0, mileage - baseline) : 0;
    const progressKm = Math.max(drivenKm, odometerDelta);
    const remainingKm =
        intervalKm != null ? Math.max(0, Math.round((intervalKm - progressKm) * 10) / 10) : null;
    return {
        enabled: intervalKm != null && intervalKm > 0,
        intervalKm,
        baselineKm: baseline,
        drivenKm: progressKm,
        remainingKm,
        due: intervalKm != null && intervalKm > 0 && progressKm >= intervalKm,
        notifiedAt: v.fuelRefillNotifiedAt ?? null,
        hasInstructor: Boolean(v.assignedInstructorId ?? v.assignedInstructor?.id),
    };
}

export default function VehicleServicePanel({
    branchId = '',
    initialVehicleId = '',
}: {
    branchId?: string;
    initialVehicleId?: string;
}) {
    const orgId = getUser()?.organizationId;
    const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
    const [vehicleId, setVehicleId] = useState(initialVehicleId);
    const [records, setRecords] = useState<ServiceRecord[]>([]);
    const [totalCost, setTotalCost] = useState(0);
    const [form, setForm] = useState(emptyForm);
    const [intervalInput, setIntervalInput] = useState('');
    const [error, setError] = useState('');
    const [ok, setOk] = useState('');
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [savingFuel, setSavingFuel] = useState(false);

    useEffect(() => {
        if (initialVehicleId) setVehicleId(initialVehicleId);
    }, [initialVehicleId]);

    const selected = useMemo(
        () => vehicles.find((v) => v.id === vehicleId) ?? null,
        [vehicles, vehicleId],
    );
    const fuelStatus = useMemo(() => fuelStatusFromVehicle(selected), [selected]);

    useEffect(() => {
        setIntervalInput(
            selected?.fuelRefillIntervalKm != null ? String(selected.fuelRefillIntervalKm) : '',
        );
    }, [selected?.id, selected?.fuelRefillIntervalKm]);

    const loadVehicles = useCallback(async () => {
        if (!orgId) return;
        const q = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
        const list = await api<VehicleRow[]>(`/organizations/${orgId}/vehicles${q}`);
        setVehicles(list);
        setVehicleId((current) => {
            if (current && list.some((v) => v.id === current)) return current;
            if (initialVehicleId && list.some((v) => v.id === initialVehicleId)) return initialVehicleId;
            return list[0]?.id ?? '';
        });
    }, [orgId, branchId, initialVehicleId]);

    const loadRecords = useCallback(async () => {
        if (!orgId) return;
        setLoading(true);
        setError('');
        try {
            const params = new URLSearchParams();
            if (vehicleId) params.set('vehicleId', vehicleId);
            params.set('limit', '80');
            const data = await api<{
                records: ServiceRecord[];
                summary: { totalCost: number; count: number };
            }>(`/organizations/${orgId}/vehicles/service-records?${params}`);
            setRecords(data.records);
            setTotalCost(data.summary.totalCost ?? 0);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklashda xatolik');
        } finally {
            setLoading(false);
        }
    }, [orgId, vehicleId]);

    useEffect(() => {
        loadVehicles().catch((e) => setError(e instanceof Error ? e.message : 'Xatolik'));
    }, [loadVehicles]);

    useEffect(() => {
        loadRecords().catch(() => undefined);
    }, [loadRecords]);

    useEffect(() => {
        if (!selected) return;
        setForm((f) => ({
            ...f,
            odometerKm: selected.mileage != null ? String(selected.mileage) : f.odometerKm,
            fuelLevel: selected.fuelLevel != null ? String(selected.fuelLevel) : f.fuelLevel,
        }));
    }, [selected?.id]);

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (!orgId || !vehicleId) return;
        setSaving(true);
        setError('');
        setOk('');
        try {
            const title =
                form.title.trim() ||
                KIND_LABELS[form.kind];
            await api(`/organizations/${orgId}/vehicles/${vehicleId}/service-records`, {
                method: 'POST',
                body: JSON.stringify({
                    kind: form.kind,
                    title,
                    description: form.description.trim() || undefined,
                    cost: form.cost ? Number(form.cost) : undefined,
                    liters: form.liters ? Number(form.liters) : undefined,
                    odometerKm: form.odometerKm ? Number(form.odometerKm) : undefined,
                    fuelLevel: form.fuelLevel !== '' ? Number(form.fuelLevel) : undefined,
                    performedAt: form.performedAt || undefined,
                }),
            });
            setForm((f) => ({ ...emptyForm, kind: f.kind }));
            setOk('Yozuv saqlandi');
            await loadVehicles();
            await loadRecords();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Saqlashda xatolik');
        } finally {
            setSaving(false);
        }
    }

    async function saveFuelSettings(e: React.FormEvent) {
        e.preventDefault();
        if (!orgId || !vehicleId) return;
        setSavingFuel(true);
        setError('');
        setOk('');
        try {
            const trimmed = intervalInput.trim();
            const intervalKm = trimmed === '' ? null : Number(trimmed);
            if (intervalKm != null && (!Number.isFinite(intervalKm) || intervalKm < 0)) {
                throw new Error('Interval noto‘g‘ri');
            }
            const updated = await api<VehicleRow & { fuelRefill?: FuelRefillStatus }>(
                `/organizations/${orgId}/vehicles/${vehicleId}/fuel-refill-settings`,
                {
                    method: 'PATCH',
                    body: JSON.stringify({ intervalKm }),
                },
            );
            setVehicles((list) => list.map((v) => (v.id === vehicleId ? { ...v, ...updated } : v)));
            setOk(
                intervalKm
                    ? `Yoqilg‘i: har ${intervalKm} km. Instruktorga xabar yuboriladi.`
                    : 'Yoqilg‘i oralig‘i o‘chirildi',
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Sozlama saqlanmadi');
        } finally {
            setSavingFuel(false);
        }
    }

    async function clearFuelSettings() {
        if (!orgId || !vehicleId) return;
        setSavingFuel(true);
        setError('');
        try {
            const updated = await api<VehicleRow>(
                `/organizations/${orgId}/vehicles/${vehicleId}/fuel-refill-settings`,
                { method: 'PATCH', body: JSON.stringify({ intervalKm: null }) },
            );
            setIntervalInput('');
            setVehicles((list) => list.map((v) => (v.id === vehicleId ? { ...v, ...updated } : v)));
            setOk('Yoqilg‘i oralig‘i o‘chirildi');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'O‘chirilmadi');
        } finally {
            setSavingFuel(false);
        }
    }

    async function removeRecord(id: string) {
        if (!orgId) return;
        try {
            await api(`/organizations/${orgId}/vehicles/service-records/${id}`, { method: 'DELETE' });
            await loadRecords();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'O‘chirishda xatolik');
        }
    }

    async function setStatus(status: string) {
        if (!orgId || !vehicleId) return;
        try {
            await api(`/organizations/${orgId}/vehicles/${vehicleId}`, {
                method: 'PATCH',
                body: JSON.stringify({ status }),
            });
            setOk(`Holat: ${status}`);
            await loadVehicles();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Holat yangilanmadi');
        }
    }

    return (
        <div style={{ display: 'grid', gap: 16 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end' }}>
                <div style={{ minWidth: 220, flex: 1 }}>
                    <label className="field-label">Mashina</label>
                    <select className="select" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                        {vehicles.length === 0 && <option value="">Mashina yo‘q</option>}
                        {vehicles.map((v) => (
                            <option key={v.id} value={v.id}>
                                {v.plateNumber} {[v.brand, v.model].filter(Boolean).join(' ')}
                            </option>
                        ))}
                    </select>
                </div>
                {selected && (
                    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, color: 'var(--text-muted)' }}>
                        <span>Km: <b style={{ color: 'var(--text)' }}>{selected.mileage ?? '—'}</b></span>
                        <span>Yoqilg‘i: <b style={{ color: 'var(--text)' }}>{selected.fuelLevel != null ? `${selected.fuelLevel}%` : '—'}</b></span>
                        <span>Holat: <b style={{ color: 'var(--text)' }}>{selected.status ?? '—'}</b></span>
                        <span>Jami xarajat: <b style={{ color: 'var(--text)' }}>{money(totalCost)}</b></span>
                    </div>
                )}
            </div>

            {selected && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus('ACTIVE')}>Faol</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus('MAINTENANCE')}>Ta’mirda</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus('INACTIVE')}>Nofaol</button>
                </div>
            )}

            {error && <div className="alert alert-error">{error}</div>}
            {ok && <div className="fleet-vehicles__toast">{ok}</div>}

            {selected && (
                <form
                    onSubmit={saveFuelSettings}
                    style={{
                        display: 'grid',
                        gap: 10,
                        padding: 14,
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        background: fuelStatus?.due ? '#fff7ed' : 'var(--surface-2)',
                    }}
                >
                    <div style={{ fontWeight: 700, fontSize: 14 }}>Yoqilg‘i quyish sozlamasi</div>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                        Mashina tanlanadi va necha km yurgandan keyin yoqilg‘i shahobchasiga borish kerakligi
                        belgilangan instruktorga xabarnoma keladi.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8, alignItems: 'end' }}>
                        <div>
                            <label className="field-label">Har necha km</label>
                            <input
                                className="input"
                                type="number"
                                min={0}
                                max={50000}
                                placeholder="masalan: 300"
                                value={intervalInput}
                                onChange={(e) => setIntervalInput(e.target.value)}
                            />
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button type="submit" className="btn btn-primary" disabled={savingFuel || !vehicleId}>
                                {savingFuel ? 'Saqlanmoqda...' : 'Sozlamani saqlash'}
                            </button>
                            <button
                                type="button"
                                className="icon-btn icon-btn-delete"
                                disabled={savingFuel || !fuelStatus?.enabled}
                                title="Sozlamani o‘chirish"
                                aria-label="Sozlamani o‘chirish"
                                onClick={() => void clearFuelSettings()}
                            >
                                <IconDelete />
                            </button>
                        </div>
                    </div>
                    {fuelStatus?.enabled && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 13 }}>
                            <span>
                                Yurgan: <b>{fuelStatus.drivenKm} km</b>
                                {fuelStatus.intervalKm != null ? ` / ${fuelStatus.intervalKm} km` : ''}
                            </span>
                            <span>
                                Qolgan: <b>{fuelStatus.remainingKm ?? '—'} km</b>
                            </span>
                            <span style={{ color: fuelStatus.due ? '#c2410c' : 'var(--text-muted)' }}>
                                {fuelStatus.due
                                    ? fuelStatus.notifiedAt
                                        ? 'Limit yetdi · instruktorga xabar yuborilgan'
                                        : 'Limit yetdi · xabar kutilmoqda'
                                    : 'Hali muddat yetmagan'}
                            </span>
                            {!fuelStatus.hasInstructor && (
                                <span style={{ color: '#b91c1c' }}>
                                    Instruktor biriktirilmagan — xabar yuborilmaydi
                                </span>
                            )}
                        </div>
                    )}
                </form>
            )}

            <form onSubmit={submit} style={{ display: 'grid', gap: 10, padding: 14, border: '1px solid var(--border)', borderRadius: 12, background: 'var(--surface-2)' }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Yangi yozuv</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                    <div>
                        <label className="field-label">Turi</label>
                        <select className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as ServiceKind })}>
                            {(Object.keys(KIND_LABELS) as ServiceKind[]).map((k) => (
                                <option key={k} value={k}>{KIND_LABELS[k]}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="field-label">Sarlavha</label>
                        <input className="input" placeholder={KIND_LABELS[form.kind]} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}/>
                    </div>
                    <div>
                        <label className="field-label">Xarajat (so‘m)</label>
                        <input className="input" type="number" min={0} value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })}/>
                    </div>
                    <div>
                        <label className="field-label">Litr</label>
                        <input className="input" type="number" min={0} step="0.1" value={form.liters} onChange={(e) => setForm({ ...form, liters: e.target.value })} disabled={form.kind !== 'FUEL'}/>
                    </div>
                    <div>
                        <label className="field-label">Odometr (km)</label>
                        <input className="input" type="number" min={0} value={form.odometerKm} onChange={(e) => setForm({ ...form, odometerKm: e.target.value })}/>
                    </div>
                    <div>
                        <label className="field-label">Bak %</label>
                        <input className="input" type="number" min={0} max={100} value={form.fuelLevel} onChange={(e) => setForm({ ...form, fuelLevel: e.target.value })}/>
                    </div>
                    <div>
                        <label className="field-label">Sana</label>
                        <input className="input" type="datetime-local" value={form.performedAt} onChange={(e) => setForm({ ...form, performedAt: e.target.value })}/>
                    </div>
                </div>
                <div>
                    <label className="field-label">Izoh / kamchilik</label>
                    <input className="input" placeholder="Masalan: tormoz kolonkalari almashtirildi" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}/>
                </div>
                <button type="submit" className="btn btn-primary" disabled={saving || !vehicleId}>
                    {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
            </form>

            <div>
                <div style={{ fontWeight: 700, marginBottom: 8 }}>Tarix {loading ? '…' : `(${records.length})`}</div>
                <div style={{ display: 'grid', gap: 8 }}>
                    {records.length === 0 && !loading && (
                        <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Hali yozuv yo‘q</div>
                    )}
                    {records.map((r) => (
                        <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--surface)' }}>
                            <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 650, fontSize: 14 }}>
                                    {KIND_LABELS[r.kind] ?? r.kind}: {r.title}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                                    {new Date(r.performedAt).toLocaleString('uz-UZ')}
                                    {r.odometerKm != null ? ` · ${r.odometerKm} km` : ''}
                                    {r.liters != null ? ` · ${r.liters} L` : ''}
                                    {r.fuelLevel != null ? ` · bak ${r.fuelLevel}%` : ''}
                                    {r.cost != null && Number(r.cost) > 0 ? ` · ${money(Number(r.cost))}` : ''}
                                </div>
                                {r.description && <div style={{ fontSize: 13, marginTop: 4 }}>{r.description}</div>}
                            </div>
                            <RowActions showEdit={false} onDelete={() => removeRecord(r.id)} confirmMessage="Yozuvni o‘chirishni tasdiqlaysizmi?" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
