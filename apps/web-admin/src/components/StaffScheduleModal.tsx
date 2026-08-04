'use client';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { shouldShowBranchColumn, soleBranchName } from '@/lib/branch-ui';
import { HAZORASP_CENTER } from '@avtomaktab/shared';
const LocationPickerMap = dynamic(() => import('@/components/LocationPickerMap'), { ssr: false });
interface WorkSchedule {
    id: string;
    userId: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    locationName: string;
    locationLat: number;
    locationLng: number;
    radiusMeters: number;
}
interface StaffScheduleModalProps {
    orgId: string;
    staffId: string;
    staffName: string;
    onClose: () => void;
}
type DayRow = {
    dayOfWeek: number;
    label: string;
    enabled: boolean;
    startTime: string;
    endTime: string;
    scheduleId?: string;
};
const WEEK_DAYS: {
    dayOfWeek: number;
    label: string;
}[] = [
    { dayOfWeek: 1, label: 'Dush' },
    { dayOfWeek: 2, label: 'Sesh' },
    { dayOfWeek: 3, label: 'Chor' },
    { dayOfWeek: 4, label: 'Pay' },
    { dayOfWeek: 5, label: 'Jum' },
    { dayOfWeek: 6, label: 'Shan' },
    { dayOfWeek: 0, label: 'Yak' },
];
function toTimeInput(value: string) {
    const parts = value.split(':');
    const h = parts[0]?.padStart(2, '0') ?? '09';
    const m = parts[1]?.padStart(2, '0') ?? '00';
    return `${h}:${m}`;
}
function defaultDays(): DayRow[] {
    return WEEK_DAYS.map((d) => ({
        ...d,
        enabled: d.dayOfWeek >= 1 && d.dayOfWeek <= 5,
        startTime: '09:00',
        endTime: '18:00',
    }));
}
export default function StaffScheduleModal({ orgId, staffId, staffName, onClose, }: StaffScheduleModalProps) {
    const [days, setDays] = useState<DayRow[]>(defaultDays);
    const [locationName, setLocationName] = useState('');
    const [branches, setBranches] = useState<Array<{
        id: string;
        name: string;
    }>>([]);
    const [locationLat, setLocationLat] = useState<number>(HAZORASP_CENTER.lat);
    const [locationLng, setLocationLng] = useState<number>(HAZORASP_CENTER.lng);
    const [radiusMeters, setRadiusMeters] = useState(10);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState<'all' | 'self' | null>(null);
    const [error, setError] = useState('');
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape')
                onClose();
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [onClose]);
    useEffect(() => {
        api<Array<{
            id: string;
            name: string;
        }>>(`/organizations/${orgId}/branches`)
            .then(setBranches)
            .catch(console.error);
    }, [orgId]);
    const showLocationNameField = shouldShowBranchColumn(branches);
    const defaultLocationName = soleBranchName(branches) || 'Ish joyi';
    useEffect(() => {
        setLoading(true);
        setError('');
        Promise.all([
            api<WorkSchedule[]>(`/organizations/${orgId}/staff-work-schedules?userId=${staffId}`),
            api<{
                locationName: string;
                locationLat: number;
                locationLng: number;
                radiusMeters: number;
            } | null>(`/organizations/${orgId}/staff-work-schedules/office-location`).catch(() => null),
        ])
            .then(([rows, orgOffice]) => {
            const byDay = new Map(rows.map((r) => [r.dayOfWeek, r]));
            setDays(WEEK_DAYS.map((d) => {
                const row = byDay.get(d.dayOfWeek);
                if (!row) {
                    return { ...d, enabled: false, startTime: '09:00', endTime: '18:00' };
                }
                return {
                    ...d,
                    enabled: true,
                    startTime: toTimeInput(row.startTime),
                    endTime: toTimeInput(row.endTime),
                    scheduleId: row.id,
                };
            }));
            const first = rows[0];
            if (first) {
                setLocationName(first.locationName);
                setLocationLat(first.locationLat);
                setLocationLng(first.locationLng);
                setRadiusMeters(first.radiusMeters);
            }
            else if (orgOffice) {
                setLocationName(orgOffice.locationName || defaultLocationName);
                setLocationLat(orgOffice.locationLat);
                setLocationLng(orgOffice.locationLng);
                setRadiusMeters(orgOffice.radiusMeters);
            }
            else if (!showLocationNameField) {
                setLocationName(defaultLocationName);
            }
        })
            .catch((e) => setError(e.message))
            .finally(() => setLoading(false));
    }, [orgId, staffId, showLocationNameField, defaultLocationName]);
    function resolvedLocationName() {
        const trimmed = locationName.trim();
        if (trimmed)
            return trimmed;
        return defaultLocationName;
    }
    function updateDay(index: number, patch: Partial<DayRow>) {
        setDays((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
    }
    async function saveStaffDays() {
        for (const day of days) {
            if (day.enabled) {
                const body = {
                    userId: staffId,
                    dayOfWeek: day.dayOfWeek,
                    startTime: day.startTime,
                    endTime: day.endTime,
                    locationName: resolvedLocationName(),
                    locationLat,
                    locationLng,
                    radiusMeters,
                };
                if (day.scheduleId) {
                    await api(`/organizations/${orgId}/staff-work-schedules/${day.scheduleId}`, {
                        method: 'PATCH',
                        body: JSON.stringify({
                            dayOfWeek: day.dayOfWeek,
                            startTime: day.startTime,
                            endTime: day.endTime,
                            locationName: resolvedLocationName(),
                            locationLat,
                            locationLng,
                            radiusMeters,
                        }),
                    });
                }
                else {
                    await api(`/organizations/${orgId}/staff-work-schedules`, {
                        method: 'POST',
                        body: JSON.stringify(body),
                    });
                }
            }
            else if (day.scheduleId) {
                await api(`/organizations/${orgId}/staff-work-schedules/${day.scheduleId}`, {
                    method: 'DELETE',
                });
            }
        }
    }
    async function handleSave(scope: 'all' | 'self') {
        setSaving(scope);
        setError('');
        try {
            await saveStaffDays();
            if (scope === 'all') {
                await api(`/organizations/${orgId}/staff-work-schedules/apply-office-location`, {
                    method: 'POST',
                    body: JSON.stringify({
                        locationName: resolvedLocationName(),
                        locationLat,
                        locationLng,
                        radiusMeters,
                    }),
                });
            }
            onClose();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlashda xatolik');
        }
        finally {
            setSaving(null);
        }
    }
    return (<div className="modal-overlay" onClick={onClose} role="presentation">
      <div className="modal-panel work-schedule-modal work-schedule-modal--wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="work-schedule-title">
        <div className="modal-header">
          <div className="work-schedule-modal__title-row">
            <span className="work-schedule-modal__clock" aria-hidden>🕐</span>
            <div>
              <h2 id="work-schedule-title" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                Ish grafigi
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                {staffName}
              </p>
            </div>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onClose}>✕</button>
        </div>

        <div className="work-schedule-modal__body">
          {error && <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>}

          {loading ? (<p className="cell-muted">Yuklanmoqda...</p>) : (<div className="work-schedule-modal__grid">
              <section>
                <h3 className="work-schedule-modal__section-title">Ish jadvali</h3>
                <div className="work-schedule-week">
                  {days.map((day, index) => (<div key={day.dayOfWeek} className={`work-schedule-row${day.enabled ? ' is-on' : ''}`}>
                      <label className="work-schedule-row__day">
                        <input type="checkbox" checked={day.enabled} onChange={(e) => updateDay(index, { enabled: e.target.checked })}/>
                        <span>{day.label}</span>
                      </label>
                      <div className="work-schedule-row__times">
                        <label className="work-schedule-time">
                          <span className="work-schedule-time__label">Dan:</span>
                          <input type="time" className="work-schedule-time__input" value={day.startTime} disabled={!day.enabled} onChange={(e) => updateDay(index, { startTime: e.target.value })}/>
                        </label>
                        <label className="work-schedule-time">
                          <span className="work-schedule-time__label">Gacha:</span>
                          <input type="time" className="work-schedule-time__input" value={day.endTime} disabled={!day.enabled} onChange={(e) => updateDay(index, { endTime: e.target.value })}/>
                        </label>
                      </div>
                    </div>))}
                </div>
              </section>

              <section>
                <h3 className="work-schedule-modal__section-title">Ish joyi va xarita</h3>
                <p className="work-schedule-modal__hint">
                  «Saqlash» manzilni barcha hodimlarga qo‘llaydi. Alohida joy kerak bo‘lsa — «Faqat shu hodimga».
                </p>
                <div className="work-schedule-location-fields">
                  {showLocationNameField && (<div>
                      <label className="field-label">Joy nomi</label>
                      <input className="input" value={locationName} onChange={(e) => setLocationName(e.target.value)} placeholder="Masalan: Filial markazi"/>
                    </div>)}
                  <div>
                    <label className="field-label">Radius (m)</label>
                    <input className="input" type="number" min={5} max={100} value={radiusMeters} onChange={(e) => setRadiusMeters(Number(e.target.value) || 10)}/>
                  </div>
                </div>

                <LocationPickerMap lat={locationLat} lng={locationLng} radiusMeters={radiusMeters} showSearch height={640} onChange={(la, ln) => {
                setLocationLat(la);
                setLocationLng(ln);
            }} onPlaceSelect={(name) => {
                if (showLocationNameField)
                    setLocationName(name);
            }}/>
              </section>
            </div>)}
        </div>

        <div className="work-schedule-modal__footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={!!saving}>
            Bekor qilish
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => handleSave('self')} disabled={!!saving || loading} title="Faqat shu hodimning manzili va grafigi saqlanadi">
            {saving === 'self' ? 'Saqlanmoqda...' : 'Faqat shu hodimga'}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => handleSave('all')} disabled={!!saving || loading} title="Manzil barcha hodimlar grafikiga qo‘llanadi">
            {saving === 'all' ? 'Saqlanmoqda...' : 'Saqlash'}
          </button>
        </div>
      </div>
    </div>);
}
