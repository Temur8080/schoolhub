'use client';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';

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

interface FleetHistoryData {
  staff: {
    id: string;
    firstName: string;
    lastName: string;
    profilePhotoBase64?: string | null;
  };
  month: string;
  fleetEvents?: FleetEvent[];
}

function currentMonthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthOptions(count = 12) {
  const options: { value: string; label: string }[] = [];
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

function fleetEventLabel(type: string) {
  if (type === 'OFF_ROUTE') return 'Marshrutdan chiqish';
  if (type === 'FUEL_VISIT') return 'Yoqilg\'i quyish';
  return type;
}

export default function StaffFleetHistoryModal({
  orgId,
  staffId,
  staffName,
  onClose,
}: {
  orgId: string;
  staffId: string;
  staffName: string;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(currentMonthKey());
  const [data, setData] = useState<FleetHistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const months = useMemo(() => monthOptions(), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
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
    api<FleetHistoryData>(`/organizations/${orgId}/staff-attendance/users/${staffId}/history?month=${month}`)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [orgId, staffId, month]);

  const events = data?.fleetEvents ?? [];

  return (
    <div className="modal-overlay" onClick={onClose} role="presentation">
      <div
        className="modal-panel attendance-history-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fleet-history-title"
      >
        <div className="modal-header">
          <div className="attendance-history-modal__head">
            {data?.staff.profilePhotoBase64 ? (
              <img
                src={`data:image/jpeg;base64,${data.staff.profilePhotoBase64}`}
                alt=""
                className="attendance-history-modal__avatar"
              />
            ) : (
              <div className="attendance-history-modal__avatar attendance-history-modal__avatar--initial">
                {staffName.trim().charAt(0).toUpperCase()}
              </div>
            )}
            <h2 id="fleet-history-title" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
              Avtopark tarixi — {staffName}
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
              {months.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="attendance-history-modal__summary">
          Jami: <strong>{events.length}</strong> ta avtopark voqeasi
        </div>

        <div className="attendance-history-modal__body">
          {error && <div className="alert alert-error">{error}</div>}
          {loading ? (
            <p className="cell-muted">Yuklanmoqda...</p>
          ) : !events.length ? (
            <p className="cell-muted">Bu davrda avtopark voqealari yo&apos;q</p>
          ) : (
            <div className="attendance-history-list">
              {events.map((ev) => (
                <article
                  key={ev.id}
                  className="attendance-history-day"
                  style={{ borderLeft: ev.eventType === 'OFF_ROUTE' ? '4px solid #DC2626' : '4px solid #2563EB' }}
                >
                  <div className="attendance-history-day__head">
                    <h3 className="attendance-history-day__date" style={{ fontSize: 14 }}>
                      {fleetEventLabel(ev.eventType)}
                    </h3>
                    <span className="attendance-history-day__count">
                      {new Date(ev.createdAt).toLocaleString('uz-UZ')}
                    </span>
                  </div>
                  <p style={{ margin: '6px 0 0', fontSize: 13 }}>{ev.message}</p>
                  {ev.vehicle && (
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>
                      Mashina: {ev.vehicle.plateNumber}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="attendance-history-modal__footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Yopish
          </button>
        </div>
      </div>
    </div>
  );
}
