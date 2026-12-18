'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { RowActions } from '@/components/ui/RowActions';
import { DataTable } from '@/components/ui/DataTable';
import { FilterSelect, SearchInput, StatRow, Toolbar } from '@/components/ui/PageHeader';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { FormRow, Modal } from '@/components/ui/Modal';
import { formatDateTime, formatPlate } from '@/lib/format';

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
    fuelPrepaidLotId?: string | null;
    performedAt: string;
    vehicle?: VehicleRow;
}

interface FuelPrepaidBalance {
    purchasedM3: number;
    usedM3: number;
    remainingM3: number;
    unitPrice: number;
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
    usePrepaid: true,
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
    return name ? `${formatPlate(v.plateNumber)} · ${name}` : formatPlate(v.plateNumber);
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
    const [metanBalance, setMetanBalance] = useState<FuelPrepaidBalance | null>(null);
    const [svcQuery, setSvcQuery] = useState('');
    const [kindFilter, setKindFilter] = useState<ServiceKind | ''>('');

    useEffect(() => {
        if (initialVehicleId) setVehicleId(initialVehicleId);
    }, [initialVehicleId]);

    const selected = useMemo(
        () => vehicles.find((v) => v.id === vehicleId) ?? null,
        [vehicles, vehicleId],
    );
    const shownRecords = useMemo(() => {
        const q = svcQuery.trim().toLowerCase();
        return records.filter((r) => {
            if (kindFilter && r.kind !== kindFilter) return false;
            if (!q) return true;
            return [r.title, r.description, r.vehicle?.plateNumber, r.vehicle?.brand, r.vehicle?.model]
                .filter(Boolean).join(' ').toLowerCase().includes(q);
        });
    }, [records, svcQuery, kindFilter]);

    const estimatedPrepaidCost = useMemo(() => {
        if (!form.usePrepaid || form.kind !== 'FUEL' || !metanBalance) return null;
        const m3 = Number(form.liters);
        if (!Number.isFinite(m3) || m3 <= 0) return 0;
        return Math.round(m3 * (metanBalance.unitPrice || 0));
    }, [form.usePrepaid, form.kind, form.liters, metanBalance]);

    const loadMetanBalance = useCallback(async () => {
        if (!orgId) return;
        const q = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
        try {
            const bal = await api<FuelPrepaidBalance>(`/organizations/${orgId}/fuel-prepaid/balance${q}`);
            setMetanBalance(bal);
        } catch {
            setMetanBalance(null);
        }
    }, [orgId, branchId]);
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

    useEffect(() => {
        loadMetanBalance().catch(() => undefined);
    }, [loadMetanBalance]);

    function openForm() {
        const id = vehicleId || vehicles[0]?.id || '';
        const car = vehicles.find((v) => v.id === id) ?? null;
        const hasPrepaid = (metanBalance?.remainingM3 ?? 0) > 0;
        setForm({
            ...emptyForm,
            vehicleId: id,
            usePrepaid: hasPrepaid,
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
            const usePrepaid = form.kind === 'FUEL' && form.usePrepaid;
            await api(`/organizations/${orgId}/vehicles/${targetId}/service-records`, {
                method: 'POST',
                body: JSON.stringify({
                    kind: form.kind,
                    title: usePrepaid ? 'Metan (oldindan)' : KIND_LABELS[form.kind],
                    description: form.description.trim() || undefined,
                    cost: usePrepaid ? undefined : (form.cost ? Number(form.cost) : undefined),
                    liters: form.kind === 'FUEL' && form.liters ? Number(form.liters) : undefined,
                    odometerKm: form.odometerKm ? Number(form.odometerKm) : undefined,
                    fuelLevel: form.kind === 'FUEL' && form.fuelLevel !== '' ? Number(form.fuelLevel) : undefined,
                    performedAt: form.performedAt || undefined,
                    usePrepaid: usePrepaid || undefined,
                }),
            });
            setOpen(false);
            setOk('Yozuv saqlandi');
            await loadVehicles();
            await loadRecords();
            await loadMetanBalance();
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
            await loadMetanBalance();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'O‘chirishda xatolik');
        }
    }

    const formCar = vehicles.find((v) => v.id === form.vehicleId) ?? null;

    return (
        <div className="svc">
            {error && <div className="alert alert-error">{error}</div>}
            {ok && <div className="alert alert-success" role="status">{ok}</div>}

            <StatRow
                stats={[
                    { label: 'Jami xarajat', value: money(totalCost), hint: loading ? '…' : `${totalCount} ta yozuv`, tone: 'primary' },
                    {
                        label: 'Metan qoldiq',
                        value: metanBalance
                            ? <>{Number(metanBalance.remainingM3).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}<small>m³</small></>
                            : '—',
                        hint: metanBalance
                            ? `${Number(metanBalance.usedM3).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} / ${Number(metanBalance.purchasedM3).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} m³ ishlatildi`
                            : 'Oldindan to‘lov yo‘q',
                        tone: 'success',
                    },
                    ...(selected
                        ? [
                            { label: 'Odometr', value: selected.mileage != null ? <>{selected.mileage}<small>km</small></> : '—', hint: vehicleLabel(selected), tone: 'info' as const },
                            { label: 'Bak', value: selected.fuelLevel != null ? `${selected.fuelLevel}%` : '—', hint: 'yoqilg‘i darajasi', tone: (selected.fuelLevel != null && selected.fuelLevel < 20 ? 'warning' : 'neutral') as 'warning' | 'neutral' },
                        ]
                        : [{ label: 'Avtobuslar', value: vehicles.length, hint: 'servis yuritiladi', tone: 'info' as const }]),
                ]}
            />

            <DataTable
                toolbar={(
                    <Toolbar
                        end={(
                            <>
                                {(svcQuery || kindFilter || vehicleId) && (
                                    <button type="button" className="tb__clear" onClick={() => { setSvcQuery(''); setKindFilter(''); setVehicleId(''); }}>
                                        Filtrlarni tozalash
                                    </button>
                                )}
                                <button type="button" className="btn btn-primary btn-sm" onClick={openForm} disabled={vehicles.length === 0}>
                                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14"/></svg>
                                    <span>Yozuv qo‘shish</span>
                                </button>
                            </>
                        )}
                    >
                        <SearchInput value={svcQuery} onChange={setSvcQuery} placeholder="Izoh yoki raqam…" />
                        <FilterSelect label="Avtobus" value={vehicleId} onChange={setVehicleId}>
                            <option value="">Barchasi</option>
                            {vehicles.map((v) => (
                                <option key={v.id} value={v.id}>{vehicleLabel(v)}</option>
                            ))}
                        </FilterSelect>
                        <FilterSelect label="Turi" value={kindFilter} onChange={(v) => setKindFilter(v as ServiceKind | '')}>
                            <option value="">Barchasi</option>
                            {(Object.keys(KIND_LABELS) as ServiceKind[]).map((k) => (
                                <option key={k} value={k}>{KIND_LABELS[k]}</option>
                            ))}
                        </FilterSelect>
                    </Toolbar>
                )}
                footer={(
                    <div className="pager">
                        <span className="pager__info">
                            {shownRecords.length} ta ko‘rsatilmoqda · jami {totalCount} ta yozuv · {money(totalCost)}
                        </span>
                    </div>
                )}
            >
                    <thead>
                        <tr>
                            <th className="col-no">№</th>
                            <th>Sana</th>
                            {!selected && <th>Avtobus</th>}
                            <th>Turi</th>
                            <th>Izoh</th>
                            <th>Km</th>
                            <th>Summa</th>
                            <th className="col-actions" />
                        </tr>
                    </thead>
                    <tbody>
                        {shownRecords.length === 0 && (
                            <tr>
                                <td colSpan={selected ? 7 : 8} className="empty empty--state">
                                    {loading ? 'Yuklanmoqda…' : records.length === 0 ? 'Hali servis yozuvi yo‘q. «Yozuv qo‘shish» tugmasini bosing.' : 'Filtrga mos yozuv topilmadi'}
                                </td>
                            </tr>
                        )}
                        {shownRecords.map((r, i) => (
                            <tr key={r.id}>
                                <td className="col-no">{i + 1}</td>
                                <td>{formatDateTime(r.performedAt)}</td>
                                {!selected && <td><span className="fleet-vehicles__plate-badge">{r.vehicle?.plateNumber ? formatPlate(r.vehicle.plateNumber) : '—'}</span></td>}
                                <td>
                                    <span className={`chip${r.kind === 'FUEL' ? ' chip--success' : r.kind === 'REPAIR' ? ' chip--danger' : r.kind === 'MAINTENANCE' || r.kind === 'INSPECTION' ? ' chip--primary' : ''}`}>{KIND_LABELS[r.kind] ?? r.kind}</span>
                                    {r.kind === 'FUEL' && (r.liters != null || r.fuelLevel != null) && (
                                        <div className="svc-sub">
                                            {r.liters != null
                                                ? (r.fuelPrepaidLotId ? `${r.liters} m³` : `${r.liters} L`)
                                                : ''}
                                            {r.liters != null && r.fuelLevel != null ? ' · ' : ''}
                                            {r.fuelLevel != null ? `bak ${r.fuelLevel}%` : ''}
                                            {r.fuelPrepaidLotId ? ' · oldindan' : ''}
                                        </div>
                                    )}
                                </td>
                                <td className="exp-title">{r.description || r.title}</td>
                                <td>{r.odometerKm != null ? r.odometerKm : '—'}</td>
                                <td className="cell-primary">{r.cost != null && Number(r.cost) > 0 ? money(Number(r.cost)) : '—'}</td>
                                <td className="col-actions">
                                    <RowActions showEdit={false} onDelete={() => removeRecord(r.id)} confirmMessage="Yozuvni o‘chirishni tasdiqlaysizmi?" />
                                </td>
                            </tr>
                        ))}
                    </tbody>
            </DataTable>

            {open && (
                <Modal
                    title="Servis yozuvi"
                    subtitle={formCar ? vehicleLabel(formCar) : 'Avtobus va turini tanlang'}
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
                                    <label className="field-label">Avtobus</label>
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
                        {form.kind === 'FUEL' && (
                            <label className="svc-prepaid-toggle" style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                                <input
                                    type="checkbox"
                                    checked={form.usePrepaid}
                                    onChange={(e) => setForm({ ...form, usePrepaid: e.target.checked, cost: e.target.checked ? '' : form.cost })}
                                    disabled={(metanBalance?.remainingM3 ?? 0) <= 0 && !form.usePrepaid}
                                />
                                <span>
                                    Oldindan to‘langan metandan
                                    {metanBalance ? ` (qoldiq ${Number(metanBalance.remainingM3).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} m³)` : ''}
                                </span>
                            </label>
                        )}
                        <FormRow cols={2}>
                            <div>
                                <label className="field-label">Summa (so‘m)</label>
                                {form.kind === 'FUEL' && form.usePrepaid ? (
                                    <input
                                        className="input"
                                        value={estimatedPrepaidCost != null ? money(estimatedPrepaidCost) : '—'}
                                        readOnly
                                        disabled
                                    />
                                ) : (
                                    <MoneyInput value={form.cost} onChange={(cost) => setForm({ ...form, cost })} />
                                )}
                            </div>
                            <div>
                                <label className="field-label">Odometr (km)</label>
                                <input className="input" type="number" min={0} value={form.odometerKm} onChange={(e) => setForm({ ...form, odometerKm: e.target.value })} />
                            </div>
                        </FormRow>
                        {form.kind === 'FUEL' && (
                            <FormRow cols={2}>
                                <div>
                                    <label className="field-label">{form.usePrepaid ? 'Metan (m³)' : 'Litr'}</label>
                                    <input className="input" type="number" min={0} step="0.1" value={form.liters} onChange={(e) => setForm({ ...form, liters: e.target.value })} required={form.usePrepaid} />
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
