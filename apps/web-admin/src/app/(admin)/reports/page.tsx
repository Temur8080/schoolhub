'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { AreaLineChart, DonutChart, formatMonthLabel, formatSom, type ChartPoint } from '@/components/charts/Charts';
import { statusLabel } from '@/lib/status-labels';
import {
  downloadCsv,
  formatDate,
  formatDateTime,
  localMonthStart,
  localToday,
} from '@/lib/csv';
import { ProviderBadge } from '@/lib/payment-providers';
import { ToolbarDownloadButton } from '@/components/ui/ToolbarIcons';
type TabId =
  | 'overview'
  | 'students'
  | 'finance'
  | 'lessons'
  | 'gps'
  | 'teachers'
  | 'crm';

interface FullReport {
  period: { from: string; to: string };
  generatedAt: string;
  overview: {
    studentsTotal: number;
    studentsActive: number;
    enrollmentsInPeriod: number;
    revenueInPeriod: number;
    paymentsCount: number;
    lessonsHeld: number;
    attendanceRate: number | null;
    crmLeadsInPeriod: number;
  };
  students: {
    byStatus: Array<{ status: string; count: number }>;
    enrollments: Array<{
      id: string;
      firstName: string;
      lastName: string;
      phone: string;
      status: string;
      enrolledAt: string | null;
      groupName: string | null;
    }>;
  };
  finance: {
    summary: {
      totalAmount: number;
      count: number;
      byProvider: Array<{ provider: string; amount: number; count: number }>;
    };
    payments: Array<{
      id: string;
      amount: number;
      provider: string;
      status: string;
      paidAt: string | null;
      description: string | null;
      studentName: string;
      studentPhone: string;
    }>;
  };
  lessons: {
    summary: { total: number; present: number; late: number; absent: number; excused: number };
    rows: Array<{
      id: string;
      date: string;
      periodNumber: number;
      groupName: string;
      subjectName: string;
      topic: string | null;
      teacherName: string | null;
      present: number;
      absent: number;
    }>;
  };
  crm: {
    byStatus: Array<{ status: string; count: number }>;
    leads: Array<{
      id: string;
      firstName: string;
      lastName: string;
      phone: string;
      status: string;
      source: string | null;
      createdAt: string;
    }>;
  };
  enrollmentTrend: Array<{ month: string; enrollments: number }>;
  teachers: Array<{
    firstName: string;
    lastName: string;
    role: string;
    weeklyLessons: number;
    lessonsHeld30d: number;
    attendanceMarked30d: number;
  }>;
  workload: {
    teachers: Array<{
      firstName: string;
      lastName: string;
      todayLessons: number;
      weekLessons: number;
      utilizationPct: number;
    }>;
    vehicles: Array<{ plateNumber: string }>;
  } | null;
  gps: {
    date: string;
    period?: { from: string; to: string };
    summary: {
      activeStaff: number;
      totalDistanceKm: number;
      inVehicleDistanceKm: number;
      gpsOnline: number;
      vehiclesActive: number;
      alertsTotal: number;
      alertsOpen: number;
      speedingEvents: number;
      offRouteEvents: number;
      fuelVisits: number;
    };
    staff: Array<{
      id: string;
      firstName: string;
      lastName: string;
      role: string;
      distanceKm: number;
      inVehicleDistanceKm: number;
      maxSpeedKmh: number;
      avgSpeedKmh: number | null;
      inVehicleMinutes: number;
      speedingCount: number;
      offRouteCount: number;
      fuelVisitCount: number;
      inVehicleNow: boolean;
      activeDays?: number;
      routes: string[];
    }>;
  } | null;
}

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'Umumiy' },
  { id: 'students', label: "O'quvchilar" },
  { id: 'finance', label: 'Moliya' },
  { id: 'lessons', label: 'Darslar va davomat' },
  { id: 'teachers', label: 'O‘qituvchilar' },
  { id: 'gps', label: 'Avtobuslar (GPS)' },
  { id: 'crm', label: 'CRM' },
];

const STATUS_COLORS = ['#2563eb', '#059669', '#d97706', '#0d9488', '#0284c7', '#ea580c', '#64748b'];

export default function ReportsPage() {
  const user = getUser();
  const [from, setFrom] = useState(localMonthStart);
  const [to, setTo] = useState(localToday);
  const [tab, setTab] = useState<TabId>('overview');
  const [data, setData] = useState<FullReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!user?.organizationId) return;
    setLoading(true);
    setError(null);
    const q = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
    api<FullReport>(`/organizations/${user.organizationId}/reports/full?${q}`)
      .then(setData)
      .catch((e) => {
        console.error(e);
        setError(e instanceof Error ? e.message : 'Hisobot yuklanmadi');
      })
      .finally(() => setLoading(false));
  }, [user?.organizationId, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const trendPoints: ChartPoint[] = useMemo(
    () => (data?.enrollmentTrend ?? []).map((t) => ({ label: formatMonthLabel(t.month), value: t.enrollments })),
    [data],
  );

  const studentSlices = useMemo(
    () =>
      (data?.students.byStatus ?? []).map((s, i) => ({
        label: statusLabel(s.status),
        value: s.count,
        color: STATUS_COLORS[i % STATUS_COLORS.length],
      })),
    [data],
  );

  function exportCurrent() {
    if (!data) return;
    const stamp = `${data.period.from}_${data.period.to}`;
    switch (tab) {
      case 'students':
        downloadCsv(
          `oquvchilar_${stamp}`,
          ['Ism', 'Familiya', 'Telefon', 'Holat', 'Sinf', 'Qabul sanasi'],
          data.students.enrollments.map((s) => [
            s.firstName,
            s.lastName,
            s.phone,
            statusLabel(s.status),
            s.groupName,
            formatDate(s.enrolledAt),
          ]),
        );
        break;
      case 'finance':
        downloadCsv(
          `tolovlar_${stamp}`,
          ["Sana", "O'quvchi", 'Telefon', 'Summa', "To'lov turi", 'Holat', 'Izoh'],
          data.finance.payments.map((p) => [
            formatDateTime(p.paidAt),
            p.studentName,
            p.studentPhone,
            p.amount,
            statusLabel(p.provider),
            statusLabel(p.status),
            p.description,
          ]),
        );
        break;
      case 'lessons':
        downloadCsv(
          `darslar_${stamp}`,
          ['Sana', 'Dars', 'Sinf', 'Fan', 'Mavzu', "O'qituvchi", 'Keldi', 'Kelmadi'],
          data.lessons.rows.map((r) => [
            formatDate(r.date),
            r.periodNumber,
            r.groupName,
            r.subjectName,
            r.topic,
            r.teacherName,
            r.present,
            r.absent,
          ]),
        );
        break;
      case 'gps':
        downloadCsv(
          `gps_${data.period.from}_${data.period.to}`,
          ['Xodim', 'Rol', 'Kunlar', 'Km', 'Avto km', 'Max', "O'rtacha", 'Daqiqa', 'Tezlik', 'Marshrut', 'Yoqilgi'],
          (data.gps?.staff ?? []).map((s) => [
            `${s.firstName} ${s.lastName}`,
            statusLabel(s.role),
            s.activeDays ?? '',
            s.distanceKm,
            s.inVehicleDistanceKm,
            s.maxSpeedKmh,
            s.avgSpeedKmh ?? '',
            s.inVehicleMinutes,
            s.speedingCount,
            s.offRouteCount,
            s.fuelVisitCount,
          ]),
        );
        break;
      case 'teachers':
        downloadCsv(
          `oqituvchilar_${stamp}`,
          ["O'qituvchi", 'Haftalik soat', "O'tilgan darslar (30 kun)", 'Davomat belgilangan (30 kun)'],
          data.teachers.map((t) => [
            `${t.lastName} ${t.firstName}`,
            t.weeklyLessons,
            t.lessonsHeld30d,
            t.attendanceMarked30d,
          ]),
        );
        break;
      case 'crm':
        downloadCsv(
          `crm_${stamp}`,
          ['Ism', 'Familiya', 'Telefon', 'Holat', 'Manba', 'Sana'],
          data.crm.leads.map((l) => [
            l.firstName,
            l.lastName,
            l.phone,
            statusLabel(l.status),
            l.source,
            formatDateTime(l.createdAt),
          ]),
        );
        break;
      default: {
        const o = data.overview;
        downloadCsv(
          `umumiy_${stamp}`,
          ["Ko'rsatkich", 'Qiymat'],
          [
            ["O'quvchilar jami", o.studentsTotal],
            ['O‘qimoqda (yozilgan + faol)', o.studentsActive],
            ['Davr qabuli', o.enrollmentsInPeriod],
            ['Daromad', o.revenueInPeriod],
            ["To'lovlar", o.paymentsCount],
            ["O'tilgan darslar", o.lessonsHeld],
            ['Davomat %', o.attendanceRate ?? ''],
            ['CRM lidlar', o.crmLeadsInPeriod],
          ],
        );
      }
    }
  }

  const o = data?.overview;

  return (
    <div className="page-shell page-shell--flow rpt-page">
      <PageHeader
        title="Hisobotlar"
        actions={(
          <ToolbarDownloadButton label="CSV yuklab olish" onClick={exportCurrent} disabled={!data || loading} />
        )}
      />

      <section className="rpt-toolbar card">
        <div className="rpt-toolbar__filters">
          <label>
            <span>Dan</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            <span>Gacha</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        {data && (
          <p className="rpt-toolbar__meta">
            Davr: <b>{data.period.from}</b> — <b>{data.period.to}</b>
            <span>·</span>
            Yangilangan: {formatDateTime(data.generatedAt)}
          </p>
        )}
      </section>

      <nav className="rpt-tabs" aria-label="Hisobot turlari">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`rpt-tabs__btn${tab === t.id ? ' is-active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {loading && !data && <div className="empty empty--state">Hisobotlar yuklanmoqda…</div>}
      {error && <div className="empty empty--state" style={{ color: 'var(--danger)' }}>{error}</div>}

      {data && tab === 'overview' && o && (
        <div className="rpt-stack">
          <section className="rpt-kpi-row">
            {[
              { label: "O'quvchilar", value: o.studentsTotal, hint: `${o.studentsActive} ta o‘qimoqda` },
              { label: 'Qabul (davr)', value: o.enrollmentsInPeriod, hint: 'Yangi o‘quvchilar' },
              { label: 'Daromad', value: `${formatSom(o.revenueInPeriod)}`, hint: `${o.paymentsCount} to‘lov` },
              { label: 'Darslar', value: o.lessonsHeld, hint: 'Davomat belgilangan' },
              { label: 'Davomat', value: o.attendanceRate == null ? '—' : `${o.attendanceRate}%`, hint: 'Sababli hisobga olinmaydi' },
              { label: 'CRM', value: o.crmLeadsInPeriod, hint: 'Davrdagi lidlar' },
            ].map((k) => (
              <div key={k.label} className="rpt-kpi">
                <span className="rpt-kpi__label">{k.label}</span>
                <strong className="rpt-kpi__value">{k.value}</strong>
                <span className="rpt-kpi__hint">{k.hint}</span>
              </div>
            ))}
          </section>

          <section className="rpt-grid rpt-grid--2">
            <div className="card rpt-panel">
              <div className="rpt-panel__head">
                <h2>Qabul trendi</h2>
                <p>Oxirgi 12 oy</p>
              </div>
              <AreaLineChart points={trendPoints} color="#2563eb" height={160} />
            </div>
            <div className="card rpt-panel">
              <div className="rpt-panel__head">
                <h2>O‘quvchilar holati</h2>
                <p>Joriy baza</p>
              </div>
              {studentSlices.length > 0 ? (
                <DonutChart
                  centerValue={String(o.studentsTotal)}
                  centerLabel="jami"
                  slices={studentSlices}
                />
              ) : (
                <div className="empty empty--state">Ma&apos;lumot yo&apos;q</div>
              )}
            </div>
          </section>

          <section className="rpt-export-hint card">
            <p>
              Har bir bo‘limda jadvalni ochib, yuqoridagi <b>yuklab olish</b> belgisi orqali Excelga eksport
              qilishingiz mumkin.
            </p>
            <div className="rpt-export-hint__actions">
              {TABS.filter((t) => t.id !== 'overview').map((t) => (
                <button key={t.id} type="button" className="btn btn-secondary" onClick={() => setTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {data && tab === 'students' && (
        <div className="rpt-stack">
          <section className="rpt-kpi-row rpt-kpi-row--3">
            {data.students.byStatus.map((s) => (
              <div key={s.status} className="rpt-kpi">
                <span className="rpt-kpi__label">{statusLabel(s.status)}</span>
                <strong className="rpt-kpi__value">{s.count}</strong>
              </div>
            ))}
          </section>
          <div className="card rpt-panel">
            <div className="rpt-panel__head">
              <div>
                <h2>Davr ichidagi qabullar</h2>
                <p>{data.students.enrollments.length} ta yozuv</p>
              </div>
            </div>
            <ReportTable
              empty="Davrda yangi qabul yo‘q"
              headers={['O‘quvchi', 'Telefon', 'Holat', 'Sinf', 'Sana']}
              rows={data.students.enrollments.map((s) => [
                `${s.firstName} ${s.lastName}`,
                s.phone,
                statusLabel(s.status),
                s.groupName ?? '—',
                formatDate(s.enrolledAt),
              ])}
            />
          </div>
        </div>
      )}

      {data && tab === 'finance' && (
        <div className="rpt-stack">
          <section className="rpt-kpi-row rpt-kpi-row--4">
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Jami daromad</span>
              <strong className="rpt-kpi__value">{formatSom(data.finance.summary.totalAmount)} so&apos;m</strong>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">To‘lovlar</span>
              <strong className="rpt-kpi__value">{data.finance.summary.count}</strong>
            </div>
            {data.finance.summary.byProvider.slice(0, 2).map((p) => (
              <div key={p.provider} className="rpt-kpi">
                <span className="rpt-kpi__label">
                  <ProviderBadge provider={p.provider} />
                </span>
                <strong className="rpt-kpi__value">{formatSom(p.amount)}</strong>
                <span className="rpt-kpi__hint">{p.count} ta</span>
              </div>
            ))}
          </section>
          <div className="card rpt-panel">
            <div className="rpt-panel__head">
              <div>
                <h2>To‘lovlar ro‘yxati</h2>
                <p>Faqat yakunlangan to‘lovlar</p>
              </div>
            </div>
            <ReportTable
              empty="Davrda to‘lov yo‘q"
              headers={['Sana', 'O‘quvchi', 'Summa', 'Turi', 'Izoh']}
              rows={data.finance.payments.map((p) => [
                formatDateTime(p.paidAt),
                p.studentName,
                `${formatSom(p.amount)} so'm`,
                statusLabel(p.provider),
                p.description ?? '—',
              ])}
            />
          </div>
        </div>
      )}

      {data && tab === 'lessons' && (
        <div className="rpt-stack">
          <section className="rpt-kpi-row">
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Darslar</span>
              <strong className="rpt-kpi__value">{data.lessons.summary.total}</strong>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Keldi</span>
              <strong className="rpt-kpi__value">{data.lessons.summary.present}</strong>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Kechikdi</span>
              <strong className="rpt-kpi__value">{data.lessons.summary.late}</strong>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Kelmadi</span>
              <strong className="rpt-kpi__value">{data.lessons.summary.absent}</strong>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Sababli</span>
              <strong className="rpt-kpi__value">{data.lessons.summary.excused}</strong>
            </div>
          </section>
          <div className="card rpt-panel">
            <div className="rpt-panel__head">
              <div>
                <h2>O‘tilgan darslar</h2>
                <p>Davomat belgilangan darslar (sinf jurnali — «Davomat» sahifasida)</p>
              </div>
            </div>
            <ReportTable
              empty="Davrda davomat belgilangan dars yo‘q"
              headers={['Sana', 'Dars', 'Sinf', 'Fan', 'O‘qituvchi', 'Keldi', 'Kelmadi']}
              rows={data.lessons.rows.map((r) => [
                formatDate(r.date),
                `${r.periodNumber}-dars`,
                r.groupName,
                r.topic ? `${r.subjectName} · ${r.topic}` : r.subjectName,
                r.teacherName ?? '—',
                r.present,
                r.absent,
              ])}
            />
          </div>
        </div>
      )}

      {data && tab === 'gps' && (
        <div className="rpt-stack">
          {data.gps ? (
            <>
              <section className="rpt-kpi-row">
                {[
                  { label: 'Masofa', value: `${data.gps.summary.totalDistanceKm} km` },
                  { label: 'Avtomobilda', value: `${data.gps.summary.inVehicleDistanceKm} km` },
                  { label: 'GPS online', value: `${data.gps.summary.gpsOnline}/${data.gps.summary.vehiclesActive}` },
                  { label: 'Faol xodim', value: data.gps.summary.activeStaff },
                  { label: 'Ogohlantirish', value: `${data.gps.summary.alertsOpen}/${data.gps.summary.alertsTotal}` },
                  { label: 'Tezlik / marshrut', value: `${data.gps.summary.speedingEvents} / ${data.gps.summary.offRouteEvents}` },
                ].map((k) => (
                  <div key={k.label} className="rpt-kpi">
                    <span className="rpt-kpi__label">{k.label}</span>
                    <strong className="rpt-kpi__value">{k.value}</strong>
                    <span className="rpt-kpi__hint">
                      {data.gps!.period
                        ? `${data.gps!.period.from} — ${data.gps!.period.to}`
                        : `${data.gps!.date} kuni`}
                    </span>
                  </div>
                ))}
              </section>
              <div className="card rpt-panel">
                <div className="rpt-panel__head">
                  <div>
                    <h2>Xodim harakati</h2>
                    <p>
                      GPS faollik (
                      {data.gps.period
                        ? `${data.gps.period.from} — ${data.gps.period.to}`
                        : data.gps.date}
                      )
                    </p>
                  </div>
                </div>
                <ReportTable
                  empty="Tanlangan davrda GPS harakati yo‘q"
                  headers={['Xodim', 'Kun', 'Km', 'Avto km', 'Max', 'Hodisalar']}
                  rows={data.gps.staff.map((s) => [
                    `${s.firstName} ${s.lastName}`,
                    s.activeDays ?? '—',
                    s.distanceKm,
                    s.inVehicleDistanceKm,
                    `${s.maxSpeedKmh} km/s`,
                    `T${s.speedingCount} · M${s.offRouteCount} · Y${s.fuelVisitCount}`,
                  ])}
                />
              </div>
            </>
          ) : (
            <div className="empty empty--state">GPS ma&apos;lumoti yo&apos;q</div>
          )}
        </div>
      )}

      {data && tab === 'teachers' && (
        <div className="rpt-stack">
          <div className="card rpt-panel">
            <div className="rpt-panel__head">
              <div>
                <h2>O‘qituvchilar yuklamasi</h2>
                <p>Haftalik jadval soati, so‘nggi 30 kunda o‘tilgan darslar va belgilangan davomat</p>
              </div>
            </div>
            <ReportTable
              empty="O‘qituvchi yo‘q"
              headers={['O‘qituvchi', 'Haftalik soat', 'Bugun', 'Yuklama', 'O‘tilgan (30 kun)', 'Davomat (30 kun)']}
              rows={data.teachers.map((t) => {
                const wl = data.workload?.teachers.find(
                  (w) => w.firstName === t.firstName && w.lastName === t.lastName,
                );
                return [
                  `${t.lastName} ${t.firstName}`,
                  t.weeklyLessons,
                  wl?.todayLessons ?? 0,
                  `${wl?.utilizationPct ?? 0}%`,
                  t.lessonsHeld30d,
                  t.attendanceMarked30d,
                ];
              })}
            />
          </div>
        </div>
      )}

      {data && tab === 'crm' && (
        <div className="rpt-stack">
          <section className="rpt-kpi-row rpt-kpi-row--4">
            {data.crm.byStatus.map((s) => (
              <div key={s.status} className="rpt-kpi">
                <span className="rpt-kpi__label">{statusLabel(s.status)}</span>
                <strong className="rpt-kpi__value">{s.count}</strong>
              </div>
            ))}
          </section>
          <div className="card rpt-panel">
            <div className="rpt-panel__head">
              <div>
                <h2>Davr ichidagi lidlar</h2>
                <p>{data.crm.leads.length} ta</p>
              </div>
            </div>
            <ReportTable
              empty="Davrda lid yo‘q"
              headers={['Ism', 'Telefon', 'Holat', 'Manba', 'Sana']}
              rows={data.crm.leads.map((l) => [
                `${l.firstName} ${l.lastName}`,
                l.phone,
                statusLabel(l.status),
                l.source ?? '—',
                formatDateTime(l.createdAt),
              ])}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function ReportTable({
  headers,
  rows,
  empty,
}: {
  headers: string[];
  rows: Array<Array<string | number>>;
  empty?: string;
}) {
  if (rows.length === 0) {
    return <div className="empty empty--state" style={{ padding: 20 }}>{empty ?? 'Maʼlumot yoʻq'}</div>;
  }
  return (
    <div className="rpt-table-wrap">
      <table className="rpt-table">
        <thead>
          <tr>
            <th className="col-no">№</th>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              <td className="col-no">{i + 1}</td>
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
