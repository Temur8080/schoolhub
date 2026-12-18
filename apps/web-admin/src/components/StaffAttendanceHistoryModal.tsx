'use client';
import { createPortal } from 'react-dom';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { formatAttendanceDelta, checkInDeltaClass, checkOutDeltaClass, } from '@/lib/attendance-format';
import { formatPersonName } from '@/lib/format-text';
import { formatLongDate, formatMonthYear } from '@/lib/format';
import { CloseIcon } from '@/components/ui/Modal';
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
        const label = formatMonthYear(d);
        options.push({ value, label: label.charAt(0).toUpperCase() + label.slice(1) });
        d.setMonth(d.getMonth() - 1);
    }
    return options;
}
function formatDayLabel(dateStr: string) {
    const d = new Date(`${dateStr}T12:00:00`);
    return formatLongDate(d);
}
function PhotoSlot({ label, photoBase64, tone, onOpen, }: {
    label: string;
    photoBase64: string | null;
    tone: 'in' | 'out';
    onOpen?: () => void;
}) {
    const clickable = Boolean(photoBase64 && onOpen);
    return (<button type="button" className={`attendance-history-photo attendance-history-photo--${tone}${clickable ? ' is-clickable' : ''}`} onClick={clickable ? onOpen : undefined} disabled={!clickable} aria-label={clickable ? `${label} suratini yirik ochish` : `${label} surat yo‘q`}>
      {photoBase64 ? (<img src={`data:image/jpeg;base64,${photoBase64}`} alt="" className="attendance-history-photo__img"/>) : (<div className="attendance-history-photo__empty" aria-hidden>
          <span>?</span>
        </div>)}
      <span className="attendance-history-photo__badge">{label}</span>
    </button>);
}
export default function StaffAttendanceHistoryModal({ orgId, staffId, staffName, showLocationInLabels = true, onClose, }: StaffAttendanceHistoryModalProps) {
    const displayName = formatPersonName(staffName);
    const [month, setMonth] = useState(currentMonthKey());
    const [data, setData] = useState<HistoryData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [preview, setPreview] = useState<{
        src: string;
        label: string;
        meta?: string;
    } | null>(null);
    const months = useMemo(() => monthOptions(), []);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape')
                return;
            if (preview) {
                setPreview(null);
                return;
            }
            onClose();
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [onClose, preview]);
    useEffect(() => {
        setLoading(true);
        setError('');
        api<HistoryData>(`/organizations/${orgId}/staff-attendance/users/${staffId}/history?month=${month}`)
            .then(setData)
            .catch((e) => setError(e.message))
            .finally(() => setLoading(false));
    }, [orgId, staffId, month]);
    return (createPortal(<div className="modal-overlay" onClick={onClose} role="presentation">
      <div className="modal-panel attendance-history-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="attendance-history-title">
        <div className="modal-header">
          <div className="attendance-history-modal__head">
            {data?.staff.profilePhotoBase64 ? (<img src={`data:image/jpeg;base64,${data.staff.profilePhotoBase64}`} alt="" className="attendance-history-modal__avatar"/>) : (<div className="attendance-history-modal__avatar attendance-history-modal__avatar--initial">
                {displayName.trim().charAt(0).toUpperCase()}
              </div>)}
            <h2 id="attendance-history-title" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
              Keldi / ketdi — {displayName}
            </h2>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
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
        </div>

        <div className="attendance-history-modal__body">
          {error && <div className="alert alert-error">{error}</div>}
          {loading ? (<p className="cell-muted">Yuklanmoqda...</p>) : !data?.days.length ? (<p className="cell-muted">Bu davrda qaydlar yo&apos;q</p>) : (<div className="attendance-history-list">
              {data?.days.map((day, i) => (<article key={`${day.date}-${day.scheduleId}`} className="attendance-history-day">
                  <div className="attendance-history-day__head">
                    <h3 className="attendance-history-day__date"><span className="list-no">{i + 1}</span>{formatDayLabel(day.date)}</h3>
                    <span className="attendance-history-day__count">{day.recordCount} ta qayd</span>
                  </div>

                  <div className="attendance-history-day__content">
                    <div className="attendance-history-day__photos">
                      <PhotoSlot label="KELDI" tone="in" photoBase64={day.checkIn?.photoBase64 ?? null} onOpen={day.checkIn?.photoBase64
                ? () => setPreview({
                    src: `data:image/jpeg;base64,${day.checkIn!.photoBase64}`,
                    label: 'Keldi',
                    meta: [
                        formatDayLabel(day.date),
                        day.checkIn?.time,
                        day.locationName,
                    ].filter(Boolean).join(' · '),
                })
                : undefined}/>
                      <PhotoSlot label="KETDI" tone="out" photoBase64={day.checkOut?.photoBase64 ?? null} onOpen={day.checkOut?.photoBase64
                ? () => setPreview({
                    src: `data:image/jpeg;base64,${day.checkOut!.photoBase64}`,
                    label: 'Ketdi',
                    meta: [
                        formatDayLabel(day.date),
                        day.checkOut?.time,
                        day.locationName,
                    ].filter(Boolean).join(' · '),
                })
                : undefined}/>
                    </div>

                    <div className="attendance-history-day__meta">
                      <div className="attendance-history-day__times">
                        <span className="attendance-history-pill">
                          <span className="attendance-history-pill__label">Keldi</span>
                          <strong className="attendance-kk__time attendance-times__in">
                            {day.checkIn ? day.checkIn.time : '--:--'}
                          </strong>
                          {day.checkIn && (<strong className={`attendance-delta ${checkInDeltaClass(day.checkIn.delta)}`}>
                              {formatAttendanceDelta(day.checkIn.delta)}
                            </strong>)}
                        </span>
                        <span className="attendance-history-pill__dot" aria-hidden>·</span>
                        <span className="attendance-history-pill">
                          <span className="attendance-history-pill__label">Ketdi</span>
                          <strong className="attendance-kk__time attendance-times__out">
                            {day.checkOut ? day.checkOut.time : '--:--'}
                          </strong>
                          {day.checkOut && (<strong className={`attendance-delta ${checkOutDeltaClass(day.checkOut.delta)}`}>
                              {formatAttendanceDelta(day.checkOut.delta)}
                            </strong>)}
                        </span>
                        <span className="attendance-history-pill__dot" aria-hidden>·</span>
                        <span className="attendance-history-pill">
                          <span className="attendance-history-pill__label">Kechikkan</span>
                          <strong className={day.isLate ? 'attendance-times__late-yes' : 'attendance-times__late-no'}>
                            {day.isLate ? 'Ha' : "Yo'q"}
                          </strong>
                        </span>
                      </div>
                      {showLocationInLabels && day.locationName ? (<div className="attendance-history-day__location">
                          {day.locationName}
                        </div>) : null}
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

      {preview && (<div className="attendance-photo-lightbox" onClick={() => setPreview(null)} role="presentation">
          <div className="attendance-photo-lightbox__panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`${preview.label} surati`}>
            <div className="attendance-photo-lightbox__head">
              <div>
                <strong>{preview.label}</strong>
                {preview.meta ? <div className="attendance-photo-lightbox__meta">{preview.meta}</div> : null}
              </div>
              <button type="button" className="modal-close" onClick={() => setPreview(null)} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
            </div>
            <img src={preview.src} alt={preview.label} className="attendance-photo-lightbox__img"/>
          </div>
        </div>)}
    </div>, document.body));
}
