'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { RowActions } from '@/components/ui/RowActions';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { FormRow, Modal } from '@/components/ui/Modal';

type ServiceKind = 'FUEL' | 'MILEAGE' | 'REPAIR' | 'MAINTENANCE' | 'INSPECTION' | 'OTHER';
type FormKind = Exclude<ServiceKind, 'MILEAGE'>;

interface VehicleRow {
    id: string;
    plateNumber: string;
    brand?: string | null;
    model?: string | null;
    mileage?: number | null;
    fuelLevel?: number | null;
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
}

const KIND_LABELS: Record<ServiceKind, string> = {
    FUEL: 'Yoqilg‘i',
    MILEAGE: 'Kilometr',
    REPAIR: 'Ta’mir',
    MAINTENANCE: 'Texnik xizmat',
    INSPECTION: 'Tekshiruv',
    OTHER: 'Boshqa',
};

const FORM_KINDS: FormKind[] = ['FUEL', 'REPAIR', 'MAINTENANCE', 'INSPECTION', 'OTHER'];

const emptyForm = {
    vehicleId: '',
    kind: 'FUEL' as FormKind,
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

function nowLocal() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
}

function vehicleLabel(v: VehicleRow) {
    const name = [v.brand, v.model].filter(Boolean).join(' ');
    return name ? `${v.plateNumber} · ${name}` : v.plateNumber;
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
    const [totalCount, setTotalCount] = useState(0);
    const [form, setForm] = useState(emptyForm);
    const [open, setOpen] = useState(false);
    const [error, setError] = useState('');
    const [ok, setOk] = useState('');
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (initialVehicleId) setVehicleId(initialVehicleId);
    }, [initialVehicleId]);

    const selected = useMemo(
        () => vehicles.find((v) => v.id === vehicleId) ?? null,
        [vehicles, vehicleId],
    );
    const loadVehicles = useCallback(async () => {
        if (!orgId) return;
        const q = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
        const list = await api<VehicleRow[]>(`/organizations/${orgId}/vehicles${q}`);
        setVehicles(list);
        setVehicleId((current) => {
            if (current && list.some((v) => v.id === current)) return current;
            if (initialVehicleId && list.some((v) => v.id === initialVehicleId)) return initialVehicleId;
            return '';
        });
    }, [orgId, branchId, initialVehicleId]);

    const loadRecords = useCallback(async () => {
        if (!orgId) return;
        setLoading(true);
        setError('');
        try {
            const params = new URLSearchParams();
            if (vehicleId) params.set('vehicleId', vehicleId);
            params.set('limit', '200');
            const data = await api<{
                records: ServiceRecord[];
                summary: { totalCost: number; count: number };
            }>(`/organizations/${orgId}/vehicles/service-records?${params}`);
            setRecords(data.records);
            setTotalCost(data.summary.totalCost ?? 0);
            setTotalCount(data.summary.count ?? data.records.length);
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

    function openForm() {
        const id = vehicleId || vehicles[0]?.id || '';
        const car = vehicles.find((v) => v.id === id) ?? null;
        setForm({
            ...emptyForm,
            vehicleId: id,
            odometerKm: car?.mileage != null ? String(car.mileage) : '',
            fuelLevel: car?.fuelLevel != null ? String(car.fuelLevel) : '',
            performedAt: nowLocal(),
        });
        setOpen(true);
        setError('');
        setOk('');
    }

    function onFormVehicle(id: string) {
        const car = vehicles.find((v) => v.id === id);
        setForm((f) => ({
            ...f,
            vehicleId: id,
            odometerKm: car?.mileage != null ? String(car.mileage) : '',
            fuelLevel: car?.fuelLevel != null ? String(car.fuelLevel) : '',
        }));
    }

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        const targetId = form.vehicleId || vehicleId;
        if (!orgId || !targetId) return;
        setSaving(true);
        setError('');
        setOk('');
        try {
            await api(`/organizations/${orgId}/vehicles/${targetId}/service-records`, {
                method: 'POST',
                body: JSON.stringify({
                    kind: form.kind,
                    title: KIND_LABELS[form.kind],
                    description: form.description.trim() || undefined,
                    cost: form.cost ? Number(form.cost) : undefined,
                    liters: form.kind === 'FUEL' && form.liters ? Number(form.liters) : undefined,
                    odometerKm: form.odometerKm ? Number(form.odometerKm) : undefined,
                    fuelLevel: form.kind === 'FUEL' && form.fuelLevel !== '' ? Number(form.fuelLevel) : undefined,
                    performedAt: form.performedAt || undefined,
                }),
            });
            setOpen(false);
            setOk('Yozuv saqlandi');
            await loadVehicles();
            await loadRecords();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Saqlashda xatolik');
        } finally {
            setSaving(false);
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

    const formCar = vehicles.find((v) => v.id === form.vehicleId) ?? null;

    return (
        <div className="svc">
            <div className="svc-toolbar">
                <div>
                    <label className="field-label" htmlFor="svc-vehicle">Mashina</label>
                    <select
                        id="svc-vehicle"
                        className="select"
                        value={vehicleId}
                        onChange={(e) => setVehicleId(e.target.value)}
                    >
                        <option value="">Barcha mashinalar</option>
                        {vehicles.map((v) => (
                            <option key={v.id} value={v.id}>{vehicleLabel(v)}</option>
                        ))}
                    </select>
                </div>
                <button type="button" className="btn btn-primary" onClick={openForm} disabled={vehicles.length === 0}>
                    + Yozuv
                </button>
            </div>

            <div className="svc-kpis">
                <div className="pay-kpi">
                    <span>Jami xarajat</span>
                    <strong>{money(totalCost)}</strong>
                    <small>{loading ? '…' : `${totalCount} ta yozuv`}</small>
                </div>
                {selected ? (
                    <>
                        <div className="pay-kpi">
                            <span>Odometr</span>
                            <strong>{selected.mileage != null ? `${selected.mileage} km` : '—'}</strong>
                        </div>
                        <div className="pay-kpi">
                            <span>Bak</span>
                            <strong>{selected.fuelLevel != null ? `${selected.fuelLevel}%` : '—'}</strong>
                        </div>
                    </>
                ) : (
                    <div className="pay-kpi">
                        <span>Mashinalar</span>
                        <strong>{vehicles.length}</strong>
                    </div>
                )}
            </div>

            {error && <div className="alert alert-error">{error}</div>}
            {ok && <div className="fleet-vehicles__toast">{ok}</div>}

            <div className="pay-table-wrap">
                <table className="pay-table">
                    <thead>
                        <tr>
                            <th className="col-no">№</th>
                            <th>Sana</th>
                            {!selected && <th>Mashina</th>}
                            <th>Turi</th>
                            <th>Izoh</th>
                            <th>Km</th>
                            <th>Summa</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody>
                        {records.length === 0 && (
                            <tr>
                                <td colSpan={selected ? 7 : 8} style={{ color: 'var(--text-muted)' }}>
                                    {loading ? 'Yuklanmoqda…' : 'Yozuv yo‘q'}
                                </td>
                            </tr>
                        )}
                        {records.map((r, i) => (
                            <tr key={r.id}>
                                <td className="col-no">{i + 1}</td>
                                <td>{new Date(r.performedAt).toLocaleString('uz-UZ', { dateStyle: 'short', timeStyle: 'short' })}</td>
                                {!selected && <td>{r.vehicle?.plateNumber ?? '—'}</td>}
                                <td>
                                    <span className="exp-pill">{KIND_LABELS[r.kind] ?? r.kind}</span>
                                    {r.kind === 'FUEL' && (r.liters != null || r.fuelLevel != null) && (
                                        <div className="svc-sub">
                                            {r.liters != null ? `${r.liters} L` : ''}
                                            {r.liters != null && r.fuelLevel != null ? ' · ' : ''}
                                            {r.fuelLevel != null ? `bak ${r.fuelLevel}%` : ''}
                                        </div>
                                    )}
                                </td>
                                <td className="exp-title">{r.description || r.title}</td>
                                <td>{r.odometerKm != null ? r.odometerKm : '—'}</td>
                                <td>{r.cost != null && Number(r.cost) > 0 ? money(Number(r.cost)) : '—'}</td>
                                <td>
                                    <RowActions showEdit={false} onDelete={() => removeRecord(r.id)} confirmMessage="Yozuvni o‘chirishni tasdiqlaysizmi?" />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {open && (
                <Modal
                    title="Servis yozuvi"
                    subtitle={formCar ? vehicleLabel(formCar) : 'Mashina va turini tanlang'}
                    onClose={() => { if (!saving) setOpen(false); }}
                    closeDisabled={saving}
                    size="md"
                    footer={(
                        <>
                            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)} disabled={saving}>Yopish</button>
                            <button type="submit" form="svc-form" className="btn btn-primary" disabled={saving || !form.vehicleId}>
                                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                            </button>
                        </>
                    )}
                >
                    <form id="svc-form" className="svc-form" onSubmit={submit}>
                        {!vehicleId && (
                            <FormRow cols={2}>
                                <div>
                                    <label className="field-label">Mashina</label>
                                    <select className="select" value={form.vehicleId} onChange={(e) => onFormVehicle(e.target.value)}>
                                        {vehicles.map((v) => (
                                            <option key={v.id} value={v.id}>{vehicleLabel(v)}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="field-label">Turi</label>
                                    <select className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as FormKind })}>
                                        {FORM_KINDS.map((k) => (
                                            <option key={k} value={k}>{KIND_LABELS[k]}</option>
                                        ))}
                                    </select>
                                </div>
                            </FormRow>
                        )}
                        {vehicleId && (
                            <div>
                                <label className="field-label">Turi</label>
                                <select className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as FormKind })}>
                                    {FORM_KINDS.map((k) => (
                                        <option key={k} value={k}>{KIND_LABELS[k]}</option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <FormRow cols={2}>
                            <div>
                                <label className="field-label">Summa (so‘m)</label>
                                <MoneyInput value={form.cost} onChange={(cost) => setForm({ ...form, cost })} />
                            </div>
                            <div>
                                <label className="field-label">Odometr (km)</label>
                                <input className="input" type="number" min={0} value={form.odometerKm} onChange={(e) => setForm({ ...form, odometerKm: e.target.value })} />
                            </div>
                        </FormRow>
                        {form.kind === 'FUEL' && (
                            <FormRow cols={2}>
                                <div>
                                    <label className="field-label">Litr</label>
                                    <input className="input" type="number" min={0} step="0.1" value={form.liters} onChange={(e) => setForm({ ...form, liters: e.target.value })} />
                                </div>
                                <div>
                                    <label className="field-label">Bak %</label>
                                    <input className="input" type="number" min={0} max={100} value={form.fuelLevel} onChange={(e) => setForm({ ...form, fuelLevel: e.target.value })} />
                                </div>
                            </FormRow>
                        )}
                        <FormRow cols={2}>
                            <div>
                                <label className="field-label">Sana</label>
                                <input className="input" type="datetime-local" value={form.performedAt} onChange={(e) => setForm({ ...form, performedAt: e.target.value })} />
                            </div>
                            <div>
                                <label className="field-label">Izoh</label>
                                <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Nima qilindi" />
                            </div>
                        </FormRow>
                    </form>
                </Modal>
            )}
        </div>
    );
}
