'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatPlate } from '@/lib/format';
import { formatVehicleName } from '@/lib/format-text';
import { api, getUser } from '@/lib/api';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { RowActions } from '@/components/ui/RowActions';
import VehicleHistoryModal from '@/components/VehicleHistoryModal';
import { LicenseCategorySelect } from '@/components/LicenseCategorySelect';
import { canMutateFleet, type Permission } from '@/lib/permissions';
import { confirmDialog } from '@/components/ui/ConfirmDialog';

interface Instructor {
    id: string;
    firstName: string;
    lastName: string;
    phone?: string | null;
}
interface RouteOption {
    id: string;
    name: string;
}
interface AssignmentVehicle {
    id: string;
    plateNumber: string;
    brand?: string;
    model?: string;
    category?: string;
    studentCapacity?: number;
    defaultRouteId?: string | null;
    defaultRoute?: {
        id: string;
        name: string;
    } | null;
    assignedInstructor?: Instructor | null;
    gpsDevice?: {
        id?: string;
        imei?: string;
        lastLat?: number | null;
        lastLng?: number | null;
        lastSeenAt?: string | null;
        isActive?: boolean;
    } | null;
}
interface AssignmentsPayload {
    vehicles: AssignmentVehicle[];
    instructors: Instructor[];
    routes: RouteOption[];
    summary?: {
        total: number;
        withInstructor: number;
        withRoute: number;
        gpsOnline: number;
        gpsLinked: number;
        incomplete: number;
    };
}

type KpiFilter = 'all' | 'with-instructor' | 'with-route' | 'gps-online' | 'incomplete';

function vehicleTitle(v: AssignmentVehicle) {
    return formatVehicleName(v.brand, v.model) || 'Model ko‘rsatilmagan';
}

/** Dashboard bilan bir xil qoida: oxirgi 15 daqiqada signal bergan qurilma — jonli. */
const GPS_ONLINE_WINDOW_MS = 15 * 60 * 1000;

function gpsStatus(v: AssignmentVehicle): 'online' | 'offline' | 'none' {
    if (!v.gpsDevice) return 'none';
    if (v.gpsDevice.isActive === false || !v.gpsDevice.lastSeenAt) return 'offline';
    const seen = new Date(v.gpsDevice.lastSeenAt).getTime();
    return Number.isFinite(seen) && Date.now() - seen < GPS_ONLINE_WINDOW_MS ? 'online' : 'offline';
}

export default function FleetVehiclesPanel({
    branchId = '',
    createBranchId = '',
}: {
    branchId?: string;
    createBranchId?: string;
}) {
    const user = getUser();
    const orgId = user?.organizationId;
    const canMutate = canMutateFleet(user?.role, user?.permissions as Permission[] | undefined);
    const [data, setData] = useState<AssignmentsPayload | null>(null);
    const [error, setError] = useState('');
    const [okMsg, setOkMsg] = useState('');
    const [saving, setSaving] = useState<string | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    const [gpsVehicle, setGpsVehicle] = useState<AssignmentVehicle | null>(null);
    const [historyVehicle, setHistoryVehicle] = useState<AssignmentVehicle | null>(null);
    const [gpsForm, setGpsForm] = useState({ imei: '', provider: 'Teltonika' });
    const [gpsSaving, setGpsSaving] = useState(false);
    const [bulkRouteId, setBulkRouteId] = useState('');
    const [bulkAssigning, setBulkAssigning] = useState(false);
    const [query, setQuery] = useState('');
    const [kpiFilter, setKpiFilter] = useState<KpiFilter>('all');
    const [form, setForm] = useState({
        plateNumber: '',
        brand: '',
        model: '',
        category: 'B',
        studentCapacity: 3,
        instructorId: '',
        routeId: '',
    });

    const flashOk = (msg: string) => {
        setOkMsg(msg);
        window.setTimeout(() => setOkMsg(''), 2800);
    };

    const load = useCallback(() => {
        if (!orgId) return;
        const q = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
        api<AssignmentsPayload>(`/organizations/${orgId}/telematics/assignments${q}`)
            .then(setData)
            .catch((e) => setError(e.message));
    }, [orgId, branchId]);

    useEffect(() => {
        load();
    }, [load]);

    const instructorVehicleMap = useMemo(() => {
        const map = new Map<string, string>();
        for (const v of data?.vehicles ?? []) {
            if (v.assignedInstructor?.id) {
                map.set(v.assignedInstructor.id, v.plateNumber);
            }
        }
        return map;
    }, [data?.vehicles]);

    const summary = useMemo(() => {
        const vehicles = data?.vehicles ?? [];
        if (data?.summary) return data.summary;
        return {
            total: vehicles.length,
            withInstructor: vehicles.filter((v) => v.assignedInstructor).length,
            withRoute: vehicles.filter((v) => v.defaultRouteId).length,
            gpsOnline: vehicles.filter((v) => gpsStatus(v) === 'online').length,
            gpsLinked: vehicles.filter((v) => v.gpsDevice).length,
            incomplete: vehicles.filter((v) => !v.assignedInstructor || !v.defaultRouteId).length,
        };
    }, [data]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (data?.vehicles ?? []).filter((v) => {
            if (kpiFilter === 'with-instructor' && !v.assignedInstructor) return false;
            if (kpiFilter === 'with-route' && !v.defaultRouteId) return false;
            if (kpiFilter === 'gps-online' && gpsStatus(v) !== 'online') return false;
            if (kpiFilter === 'incomplete' && v.assignedInstructor && v.defaultRouteId) return false;
            if (!q) return true;
            const hay = [
                v.plateNumber,
                v.brand,
                v.model,
                v.assignedInstructor?.firstName,
                v.assignedInstructor?.lastName,
                v.defaultRoute?.name,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return hay.includes(q);
        });
    }, [data?.vehicles, kpiFilter, query]);

    const selectKpi = (key: KpiFilter) => {
        setKpiFilter((prev) => (prev === key ? 'all' : key === 'all' ? 'all' : key));
    };

    const resetForm = () => {
        setEditingId(null);
        setForm({
            plateNumber: '',
            brand: '',
            model: '',
            category: 'B',
            studentCapacity: 3,
            instructorId: '',
            routeId: '',
        });
    };

    const openCreate = () => {
        setError('');
        resetForm();
        setShowForm(true);
    };

    const openEdit = (v: AssignmentVehicle) => {
        setEditingId(v.id);
        setForm({
            plateNumber: v.plateNumber,
            brand: v.brand ?? '',
            model: v.model ?? '',
            category: v.category ?? 'B',
            studentCapacity: v.studentCapacity ?? 3,
            instructorId: v.assignedInstructor?.id ?? '',
            routeId: v.defaultRouteId ?? '',
        });
        setError('');
        setShowForm(true);
    };

    const patchVehicleLocal = (vehicleId: string, patch: Partial<AssignmentVehicle>) => {
        setData((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                vehicles: prev.vehicles.map((v) => {
                    if (v.id !== vehicleId) {
                        if (patch.assignedInstructor?.id &&
                            v.assignedInstructor?.id === patch.assignedInstructor.id) {
                            return { ...v, assignedInstructor: null };
                        }
                        return v;
                    }
                    return { ...v, ...patch };
                }),
            };
        });
    };

    const createVehicle = async () => {
        if (!orgId || !form.plateNumber.trim()) {
            setError('Davlat raqami majburiy');
            return;
        }
        setCreating(true);
        setError('');
        try {
            const body = {
                plateNumber: form.plateNumber.trim().toUpperCase(),
                category: form.category,
                brand: form.brand.trim() || undefined,
                model: form.model.trim() || undefined,
                studentCapacity: form.studentCapacity,
                assignedInstructorId: form.instructorId || null,
                defaultRouteId: form.routeId || null,
            };
            if (editingId) {
                await api(`/organizations/${orgId}/vehicles/${editingId}`, {
                    method: 'PATCH',
                    body: JSON.stringify(body),
                });
                flashOk('Mashina yangilandi');
            } else {
                await api(`/organizations/${orgId}/vehicles`, {
                    method: 'POST',
                    body: JSON.stringify({
                        ...body,
                        assignedInstructorId: form.instructorId || undefined,
                        defaultRouteId: form.routeId || undefined,
                        branchId: createBranchId || branchId || undefined,
                    }),
                });
                flashOk('Mashina qo‘shildi');
            }
            setShowForm(false);
            resetForm();
            load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Mashina saqlanmadi');
        } finally {
            setCreating(false);
        }
    };

    const deleteVehicle = async (vehicleId: string) => {
        if (!orgId) return;
        const plate = data?.vehicles.find((v) => v.id === vehicleId)?.plateNumber;
        if (!await confirmDialog(`${plate ?? 'Mashina'}ni o‘chirishni tasdiqlaysizmi?`)) return;
        setError('');
        try {
            await api(`/organizations/${orgId}/vehicles/${vehicleId}`, { method: 'DELETE' });
            setData((prev) => {
                if (!prev) return prev;
                const vehicles = prev.vehicles.filter((v) => v.id !== vehicleId);
                if (!prev.summary) return { ...prev, vehicles };
                return {
                    ...prev,
                    vehicles,
                    summary: {
                        total: Math.max(0, prev.summary.total - 1),
                        withInstructor: prev.summary.withInstructor,
                        withRoute: prev.summary.withRoute,
                        gpsOnline: prev.summary.gpsOnline,
                        gpsLinked: prev.summary.gpsLinked,
                        incomplete: prev.summary.incomplete,
                    },
                };
            });
            flashOk('Mashina o‘chirildi');
            load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'O‘chirilmadi');
        }
    };

    const assignInstructor = async (vehicleId: string, instructorId: string) => {
        if (!orgId) return;
        const currentPlate = instructorId ? instructorVehicleMap.get(instructorId) : undefined;
        const vehicle = data?.vehicles.find((v) => v.id === vehicleId);
        if (currentPlate && currentPlate !== vehicle?.plateNumber) {
            const ok = await confirmDialog(
                `Bu xodim hozir ${currentPlate} ga biriktirilgan. ${vehicle?.plateNumber} ga ko‘chirishni tasdiqlaysizmi?`,
            );
            if (!ok) return;
        }
        setSaving(`${vehicleId}:instructor`);
        setError('');
        try {
            const updated = await api<AssignmentVehicle>(
                `/organizations/${orgId}/telematics/vehicles/${vehicleId}/instructor`,
                {
                    method: 'PATCH',
                    body: JSON.stringify({ instructorId: instructorId || null }),
                },
            );
            patchVehicleLocal(vehicleId, {
                assignedInstructor: updated.assignedInstructor ?? null,
            });
            flashOk(instructorId ? 'Xodim biriktirildi' : 'Xodim biriktiruvi olib tashlandi');
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
            load();
        } finally {
            setSaving(null);
        }
    };

    const assignRoute = async (vehicleId: string, routeId: string) => {
        if (!orgId) return;
        setSaving(`${vehicleId}:route`);
        setError('');
        try {
            const updated = await api<AssignmentVehicle>(
                `/organizations/${orgId}/telematics/vehicles/${vehicleId}/route`,
                {
                    method: 'PATCH',
                    body: JSON.stringify({ routeId: routeId || null }),
                },
            );
            patchVehicleLocal(vehicleId, {
                defaultRouteId: updated.defaultRouteId ?? (routeId || null),
                defaultRoute: updated.defaultRoute ?? null,
            });
            flashOk(routeId ? 'Marshrut biriktirildi' : 'Marshrut olib tashlandi');
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
            load();
        } finally {
            setSaving(null);
        }
    };

    const assignRouteToAll = async () => {
        if (!orgId || !bulkRouteId) return;
        const route = data?.routes.find((r) => r.id === bulkRouteId);
        const ok = await confirmDialog(
            `"${route?.name ?? 'Marshrut'}" ni barcha faol mashinalarga biriktirishni tasdiqlaysizmi?`,
        );
        if (!ok) return;
        setBulkAssigning(true);
        setError('');
        try {
            const result = await api<{ updatedCount: number }>(
                `/organizations/${orgId}/telematics/routes/${bulkRouteId}/assign-all`,
                { method: 'POST' },
            );
            flashOk(`${result.updatedCount} ta mashinaga marshrut biriktirildi`);
            load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Biriktirishda xatolik');
        } finally {
            setBulkAssigning(false);
        }
    };

    const registerGps = async () => {
        if (!orgId || !gpsVehicle || !gpsForm.imei.trim()) {
            setError('IMEI majburiy');
            return;
        }
        setGpsSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/telematics/devices`, {
                method: 'POST',
                body: JSON.stringify({
                    vehicleId: gpsVehicle.id,
                    imei: gpsForm.imei.trim(),
                    provider: gpsForm.provider.trim() || undefined,
                }),
            });
            setGpsVehicle(null);
            setGpsForm({ imei: '', provider: 'Teltonika' });
            flashOk('GPS ulandi');
            load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'GPS ulanmadi');
        } finally {
            setGpsSaving(false);
        }
    };

    return (
        <div className="fleet-vehicles">
            {error && <div className="alert-error">{error}</div>}
            {okMsg && <div className="fleet-vehicles__toast">{okMsg}</div>}

            <div className="fleet-vehicles__kpis">
                <button
                    type="button"
                    className={`fleet-vehicles__kpi${kpiFilter === 'all' ? ' is-active' : ''}`}
                    onClick={() => selectKpi('all')}
                >
                    <span className="fleet-vehicles__kpi-label">Jami</span>
                    <strong>{summary.total}</strong>
                </button>
                <button
                    type="button"
                    className={`fleet-vehicles__kpi${kpiFilter === 'with-instructor' ? ' is-active' : ''}`}
                    onClick={() => selectKpi('with-instructor')}
                >
                    <span className="fleet-vehicles__kpi-label">Xodim biriktirilgan</span>
                    <strong style={{ color: '#2563EB' }}>{summary.withInstructor}</strong>
                </button>
                <button
                    type="button"
                    className={`fleet-vehicles__kpi${kpiFilter === 'with-route' ? ' is-active' : ''}`}
                    onClick={() => selectKpi('with-route')}
                >
                    <span className="fleet-vehicles__kpi-label">Marshrut</span>
                    <strong style={{ color: '#7C3AED' }}>{summary.withRoute}</strong>
                </button>
                <button
                    type="button"
                    className={`fleet-vehicles__kpi${kpiFilter === 'gps-online' ? ' is-active' : ''}`}
                    onClick={() => selectKpi('gps-online')}
                >
                    <span className="fleet-vehicles__kpi-label">GPS jonli</span>
                    <strong style={{ color: '#16A34A' }}>{summary.gpsOnline}</strong>
                </button>
                <button
                    type="button"
                    className={`fleet-vehicles__kpi fleet-vehicles__kpi--warn${kpiFilter === 'incomplete' ? ' is-active' : ''}`}
                    onClick={() => selectKpi('incomplete')}
                >
                    <span className="fleet-vehicles__kpi-label">To‘liq emas</span>
                    <strong style={{ color: summary.incomplete ? '#D97706' : '#16A34A' }}>
                        {summary.incomplete}
                    </strong>
                </button>
            </div>

            <div className="data-panel data-panel--fill data-panel--compact">
                <div className="data-panel-toolbar fleet-vehicles__toolbar">
                    <input
                        className="input fleet-vehicles__search"
                        placeholder="Qidirish: raqam, xodim, marshrut..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                    <select
                        className="select fleet-vehicles__bulk-select"
                        value={bulkRouteId}
                        onChange={(e) => setBulkRouteId(e.target.value)}
                        aria-label="Ommaviy marshrut"
                    >
                        <option value="">Marshrutni hammaga...</option>
                        {(data?.routes ?? []).map((r) => (
                            <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                    </select>
                    <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={!bulkRouteId || bulkAssigning}
                        onClick={assignRouteToAll}
                    >
                        {bulkAssigning ? '...' : 'Hammaga'}
                    </button>
                    {canMutate && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
                            Mashina qo‘shish
                        </button>
                    )}
                </div>

                <div className="table-wrap table-wrap--premium">
                    <table className="table table--premium fleet-vehicles__table">
                        <thead>
                            <tr>
                                <th className="col-no">№</th>
                                <th>Mashina</th>
                                <th>Holat</th>
                                <th>Xodim</th>
                                <th>Marshrut</th>
                                <th>GPS</th>
                                <th className="col-actions">Amallar</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="empty empty--state">
                                        {summary.total === 0
                                            ? 'Mashina yo‘q. “+” tugmasini bosing.'
                                            : 'Filter yoki qidiruv bo‘yicha natija yo‘q.'}
                                    </td>
                                </tr>
                            ) : (
                                filtered.map((v, i) => {
                                    const gps = gpsStatus(v);
                                    const ready = !!v.assignedInstructor && !!v.defaultRouteId;
                                    const busySaving = saving?.startsWith(v.id);
                                    return (
                                        <tr key={v.id} className={!ready ? 'fleet-vehicles__row--warn' : undefined}>
                                            <td className="col-no">{i + 1}</td>
                                            <td>
                                                <div className="fleet-vehicles__plate">
                                                    <span className="fleet-vehicles__plate-badge">{formatPlate(v.plateNumber)}</span>
                                                    <div>
                                                        <div className="cell-primary">{vehicleTitle(v)}</div>
                                                        <div className="cell-muted">
                                                            {v.category ?? 'B'} · {v.studentCapacity ?? 3} o‘quvchi
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td>
                                                <span className={`fleet-vehicles__status ${ready ? 'is-ready' : 'is-incomplete'}`}>
                                                    {ready ? 'Tayyor' : 'To‘liq emas'}
                                                </span>
                                            </td>
                                            <td>
                                                <select
                                                    className="select fleet-vehicles__select"
                                                    disabled={busySaving}
                                                    title={v.assignedInstructor ? `${v.assignedInstructor.firstName} ${v.assignedInstructor.lastName}` : 'Xodim tanlanmagan'}
                                                    value={v.assignedInstructor?.id ?? ''}
                                                    onChange={(e) => assignInstructor(v.id, e.target.value)}
                                                >
                                                    <option value="">Xodim tanlanmagan</option>
                                                    {(data?.instructors ?? []).map((i) => {
                                                        const otherPlate = instructorVehicleMap.get(i.id);
                                                        const taken = otherPlate && otherPlate !== v.plateNumber;
                                                        return (
                                                            <option key={i.id} value={i.id}>
                                                                {i.firstName} {i.lastName}
                                                                {taken ? ` · ${otherPlate}` : ''}
                                                            </option>
                                                        );
                                                    })}
                                                </select>
                                            </td>
                                            <td>
                                                <select
                                                    className="select fleet-vehicles__select"
                                                    disabled={busySaving}
                                                    value={v.defaultRouteId ?? ''}
                                                    title={v.defaultRoute?.name ?? 'Marshrut tanlanmagan'}
                                                    onChange={(e) => assignRoute(v.id, e.target.value)}
                                                >
                                                    <option value="">Marshrut tanlanmagan</option>
                                                    {(data?.routes ?? []).map((r) => (
                                                        <option key={r.id} value={r.id}>{r.name}</option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td>
                                                {gps === 'online' && (
                                                    <span className="fleet-vehicles__gps is-online" title={v.gpsDevice?.imei ?? ''}>
                                                        Jonli
                                                    </span>
                                                )}
                                                {gps === 'offline' && (
                                                    <span className="fleet-vehicles__gps is-offline" title={v.gpsDevice?.imei ?? ''}>
                                                        Offline
                                                    </span>
                                                )}
                                                {gps === 'none' && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => {
                                                            setError('');
                                                            setGpsVehicle(v);
                                                            setGpsForm({ imei: '', provider: 'Teltonika' });
                                                        }}
                                                    >
                                                        GPS ulash
                                                    </button>
                                                )}
                                            </td>
                                            <td className="col-actions">
                                                <RowActions
                                                    showService
                                                    serviceHref={`/avtopark?tab=servis&vehicleId=${encodeURIComponent(v.id)}`}
                                                    showHistory
                                                    onHistory={() => setHistoryVehicle(v)}
                                                    onEdit={canMutate ? () => openEdit(v) : undefined}
                                                    onDelete={canMutate ? () => deleteVehicle(v.id) : undefined}
                                                />
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
                <div className="data-panel-footer">
                    Ko‘rsatilmoqda: {filtered.length} / {summary.total}
                    {summary.incomplete > 0 && (
                        <> · <strong>{summary.incomplete}</strong> ta mashinada xodim yoki marshrut yo‘q</>
                    )}
                </div>
            </div>

            {showForm && (
                <Modal
                    title={editingId ? 'Mashinani tahrirlash' : 'Yangi mashina'}
                    subtitle={editingId ? form.plateNumber : 'Raqam, toifa va biriktirish.'}
                    onClose={() => { setShowForm(false); resetForm(); }}
                    footer={(
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={createVehicle}
                            disabled={creating}
                        >
                            {creating ? 'Saqlanmoqda...' : editingId ? 'Saqlash' : 'Qo‘shish'}
                        </button>
                    )}
                >
                    <FormSection title="Asosiy">
                        <div>
                            <label className="field-label">Davlat raqami <span className="req">*</span></label>
                            <input
                                className="input"
                                placeholder="01A123BC"
                                value={form.plateNumber}
                                onChange={(e) => setForm((f) => ({ ...f, plateNumber: e.target.value }))}
                            />
                        </div>
                        <FormRow>
                            <div>
                                <label className="field-label">Marka</label>
                                <input
                                    className="input"
                                    placeholder="Chevrolet"
                                    value={form.brand}
                                    onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value }))}
                                />
                            </div>
                            <div>
                                <label className="field-label">Model</label>
                                <input
                                    className="input"
                                    placeholder="Cobalt"
                                    value={form.model}
                                    onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
                                />
                            </div>
                        </FormRow>
                        <FormRow>
                            <div>
                                <label className="field-label">Kategoriya</label>
                                <LicenseCategorySelect
                                    value={form.category}
                                    onChange={(category) => setForm((f) => ({ ...f, category }))}
                                />
                            </div>
                            <div>
                                <label className="field-label">O‘quvchi sig‘imi</label>
                                <input
                                    className="input"
                                    type="number"
                                    min={1}
                                    max={8}
                                    value={form.studentCapacity}
                                    onChange={(e) => setForm((f) => ({
                                        ...f,
                                        studentCapacity: Number(e.target.value),
                                    }))}
                                />
                            </div>
                        </FormRow>
                    </FormSection>
                    <FormSection title="Biriktirish" hint="Bir xodim faqat bitta mashinaga birikadi — boshqa mashinadan avtomatik yechiladi.">
                        <div>
                            <label className="field-label">Xodimga biriktirish</label>
                            <select
                                className="select"
                                value={form.instructorId}
                                onChange={(e) => setForm((f) => ({ ...f, instructorId: e.target.value }))}
                            >
                                <option value="">Tanlanmagan</option>
                                {(data?.instructors ?? []).map((i) => {
                                    const otherPlate = instructorVehicleMap.get(i.id);
                                    const taken = otherPlate && otherPlate !== form.plateNumber;
                                    return (
                                        <option key={i.id} value={i.id}>
                                            {i.firstName} {i.lastName}
                                            {taken ? ` · ${otherPlate}` : ''}
                                        </option>
                                    );
                                })}
                            </select>
                        </div>
                        <div>
                            <label className="field-label">Marshrut</label>
                            <select
                                className="select"
                                value={form.routeId}
                                onChange={(e) => setForm((f) => ({ ...f, routeId: e.target.value }))}
                            >
                                <option value="">Tanlanmagan</option>
                                {(data?.routes ?? []).map((r) => (
                                    <option key={r.id} value={r.id}>{r.name}</option>
                                ))}
                            </select>
                        </div>
                    </FormSection>
                </Modal>
            )}
            {gpsVehicle && (
                <Modal
                    title={`GPS ulash — ${gpsVehicle.plateNumber}`}
                    subtitle="IMEI va provayder."
                    onClose={() => setGpsVehicle(null)}
                    size="sm"
                    footer={(
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={registerGps}
                            disabled={gpsSaving}
                        >
                            {gpsSaving ? 'Ulanmoqda...' : 'Ulash'}
                        </button>
                    )}
                >
                    <FormSection title="Qurilma">
                        <div>
                            <label className="field-label">IMEI <span className="req">*</span></label>
                            <input
                                className="input"
                                placeholder="867686060012345"
                                value={gpsForm.imei}
                                onChange={(e) => setGpsForm((f) => ({ ...f, imei: e.target.value }))}
                            />
                        </div>
                        <div>
                            <label className="field-label">Provayder</label>
                            <input
                                className="input"
                                placeholder="Teltonika"
                                value={gpsForm.provider}
                                onChange={(e) => setGpsForm((f) => ({ ...f, provider: e.target.value }))}
                            />
                        </div>
                    </FormSection>
                </Modal>
            )}

            {historyVehicle && orgId && (
                <VehicleHistoryModal
                    orgId={orgId}
                    vehicleId={historyVehicle.id}
                    plateNumber={historyVehicle.plateNumber}
                    onClose={() => setHistoryVehicle(null)}
                />
            )}
        </div>
    );
}
