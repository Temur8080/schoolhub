'use client';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { formatAttendanceDelta, checkInDeltaClass, checkOutDeltaClass, } from '@/lib/attendance-format';
interface HistoryCheck {
    id: string;
    time: string;
    delta: number | null;
    photoBase64: string | null;
}
interface HistoryDay {
    date: string;
    scheduleId: string;
    locationName: string;
    recordCount: number;
    isLate: boolean;
    checkIn: HistoryCheck | null;
    checkOut: HistoryCheck | null;
}
interface HistoryData {
    staff: {
        id: string;
        firstName: string;
        lastName: string;
        position?: string | null;
        profilePhotoBase64?: string | null;
    };
    month: string;
    totalRecords: number;
    days: HistoryDay[];
    fleetEvents?: FleetEvent[];
}
interface FleetEvent {
    id: string;
    eventType: string;
    message: string;
    createdAt: string;
    vehicle?: {
        plateNumber: string;
        brand?: string | null;
        model?: string | null;
    } | null;
    fuelLocationName?: string | null;
}
function fleetEventLabel(type: string) {
    if (type === 'OFF_ROUTE')
        return 'Marshrutdan chiqish';
    if (type === 'FUEL_VISIT')
        return 'Yoqilg\'i quyish';
    return type;
}
interface StaffAttendanceHistoryModalProps {
    orgId: string;
    staffId: string;
    staffName: string;
    showLocationInLabels?: boolean;
    onClose: () => void;
}
function currentMonthKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function monthOptions(count = 12) {
    const options: {
        value: string;
        label: string;
    }[] = [];
    const d = new Date();
    for (let i = 0; i < count; i += 1) {
        const y = d.getFullYear();
        const m = d.getMonth();
        const value = `${y}-${String(m + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('uz-UZ', { month: 'long', year: 'numeric' });
        options.push({ value, label: label.charAt(0).toUpperCase() + label.slice(1) });
        d.setMonth(d.getMonth() - 1);
    }
    return options;
}
function formatDayLabel(dateStr: string) {
    const d = new Date(`${dateStr}T12:00:00`);
    return d.toLocaleDateString('uz-UZ', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
}
function PhotoSlot({ label, photoBase64, }: {
    label: string;
    photoBase64: string | null;
}) {
    return (<div className="attendance-history-photo">
      <div className="attendance-history-photo__label">{label}</div>
      {photoBase64 ? (<img src={`data:image/jpeg;base64,${photoBase64}`} alt="" className="attendance-history-photo__img"/>) : (<div className="attendance-history-photo__empty">Surat yo&apos;q</div>)}
    </div>);
}
export default function StaffAttendanceHistoryModal({ orgId, staffId, staffName, showLocationInLabels = true, onClose, }: StaffAttendanceHistoryModalProps) {
    const [month, setMonth] = useState(currentMonthKey());
    const [data, setData] = useState<HistoryData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const months = useMemo(() => monthOptions(), []);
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
        setLoading(true);
        setError('');
        api<HistoryData>(`/organizations/${orgId}/staff-attendance/users/${staffId}/history?month=${month}`)
            .then(setData)
            .catch((e) => setError(e.message))
            .finally(() => setLoading(false));
    }, [orgId, staffId, month]);
    return (<div className="modal-overlay" onClick={onClose} role="presentation">
      <div className="modal-panel attendance-history-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="attendance-history-title">
        <div className="modal-header">
          <div className="attendance-history-modal__head">
            {data?.staff.profilePhotoBase64 ? (<img src={`data:image/jpeg;base64,${data.staff.profilePhotoBase64}`} alt="" className="attendance-history-modal__avatar"/>) : (<div className="attendance-history-modal__avatar attendance-history-modal__avatar--initial">
                {staffName.trim().charAt(0).toUpperCase()}
              </div>)}
            <h2 id="attendance-history-title" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
              Keldi / ketdi — {staffName}
            </h2>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onClose} aria-label="Yopish">
            ✕
          </button>
        </div>

        <div className="attendance-history-modal__filters">
          <label className="attendance-history-modal__period">
            <span className="attendance-history-modal__period-icon" aria-hidden>📅</span>
            <span className="attendance-history-modal__period-label">Davr</span>
            <select className="select attendance-history-modal__month" value={month} onChange={(e) => setMonth(e.target.value)}>
              {months.map((m) => (<option key={m.value} value={m.value}>{m.label}</option>))}
            </select>
          </label>
          <button type="button" className="btn btn-secondary btn-sm" disabled>
            Ruxsat berish
          </button>
        </div>

        <div className="attendance-history-modal__summary">
          Jami: <strong>{data?.totalRecords ?? 0}</strong> ta davomat qaydi
          {(data?.fleetEvents?.length ?? 0) > 0 && (<> · <strong>{data!.fleetEvents!.length}</strong> ta avtopark voqeasi</>)}
        </div>

        <div className="attendance-history-modal__body">
          {error && <div className="alert alert-error">{error}</div>}
          {loading ? (<p className="cell-muted">Yuklanmoqda...</p>) : !data?.days.length && !data?.fleetEvents?.length ? (<p className="cell-muted">Bu davrda qaydlar yo&apos;q</p>) : (<div className="attendance-history-list">
              {!!data?.fleetEvents?.length && (<section style={{ marginBottom: 20 }}>
                  <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
                    Avtopark voqealari
                  </h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {data.fleetEvents.map((ev) => (<article key={ev.id} className="attendance-history-day" style={{ borderLeft: ev.eventType === 'OFF_ROUTE' ? '4px solid #DC2626' : '4px solid #2563EB' }}>
                        <div className="attendance-history-day__head">
                          <h3 className="attendance-history-day__date" style={{ fontSize: 14 }}>
                            {fleetEventLabel(ev.eventType)}
                          </h3>
                          <span className="attendance-history-day__count">
                            {new Date(ev.createdAt).toLocaleString('uz-UZ')}
                          </span>
                        </div>
                        <p style={{ margin: '6px 0 0', fontSize: 13 }}>{ev.message}</p>
                        {ev.vehicle && (<p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>
                            Mashina: {ev.vehicle.plateNumber}
                          </p>)}
                      </article>))}
                  </div>
                </section>)}
              {data?.days.map((day) => (<article key={`${day.date}-${day.scheduleId}`} className="attendance-history-day">
                  <div className="attendance-history-day__head">
                    <h3 className="attendance-history-day__date">{formatDayLabel(day.date)}</h3>
                    <span className="attendance-history-day__count">{day.recordCount} ta qayd</span>
                  </div>

                  <div className="attendance-history-day__content">
                    <div className="attendance-history-day__photos">
                      <PhotoSlot label={showLocationInLabels
                    ? `KELDI (${day.locationName.toUpperCase()})`
                    : 'KELDI'} photoBase64={day.checkIn?.photoBase64 ?? null}/>
                      <PhotoSlot label={showLocationInLabels
                    ? `KETDI (${day.locationName.toUpperCase()})`
                    : 'KETDI'} photoBase64={day.checkOut?.photoBase64 ?? null}/>
                    </div>

                    <div className="attendance-history-day__meta">
                      <div className="attendance-history-day__times">
                        <span>
                          Keldi:{' '}
                          <strong className="attendance-kk__time attendance-times__in">
                            {day.checkIn
                    ? `${day.checkIn.time} `
                    : '--:--'}
                          </strong>
                          {day.checkIn && (<strong className={`attendance-delta ${checkInDeltaClass(day.checkIn.delta)}`}>
                              {formatAttendanceDelta(day.checkIn.delta)}
                            </strong>)}
                        </span>
                        <span>
                          Ketdi:{' '}
                          <strong className="attendance-kk__time">
                            {day.checkOut
                    ? `${day.checkOut.time} `
                    : '--:--'}
                          </strong>
                          {day.checkOut && (<strong className={`attendance-delta ${checkOutDeltaClass(day.checkOut.delta)}`}>
                              {formatAttendanceDelta(day.checkOut.delta)}
                            </strong>)}
                        </span>
                      </div>
                      <div className="attendance-history-day__late">
                        Kechikkan: <strong>{day.isLate ? 'Ha' : 'Yo\'q'}</strong>
                      </div>
                    </div>
                  </div>
                </article>))}
            </div>)}
        </div>

        <div className="attendance-history-modal__footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Yopish
          </button>
        </div>
      </div>
    </div>);
}
