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
type TabId =
  | 'overview'
  | 'students'
  | 'finance'
  | 'walkins'
  | 'lessons'
  | 'practice'
  | 'gps'
  | 'instructors'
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
    practicalLessons: number;
    theoryLessons: number;
    polygonVisits: number;
    driveDistanceKm: number;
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
  walkIns: {
    summary: {
      totalAmount: number;
      paidCount: number;
      averageCheck: number;
      totalMinutes: number;
      totalLaps: number;
      pendingCount: number;
      pendingAmount: number;
      cancelledCount: number;
    };
    byMethod: Array<{ method: string; count: number; amount: number }>;
    byBilling: Array<{ mode: string; count: number; amount: number }>;
    byCategory: Array<{ category: string; count: number; amount: number }>;
    byInstructor: Array<{ name: string; count: number; amount: number; minutes: number }>;
    rows: Array<{
      id: string;
      receiptNumber: string;
      date: string;
      customerName: string;
      customerPhone: string | null;
      category: string;
      billingMode: string;
      durationMinutes: number;
      laps: number;
      amount: number;
      paymentMethod: string;
      status: string;
      instructorName: string;
      vehiclePlate: string | null;
    }>;
  };
  lessons: {
    summary: { practical: number; theory: number; total: number };
    rows: Array<{
      id: string;
      lessonType: string;
      title: string | null;
      startAt: string;
      endAt: string;
      instructorName: string | null;
      studentName: string | null;
      groupName: string | null;
      vehiclePlate: string | null;
    }>;
  };
  practice: {
    summary: {
      visits: number;
      dwellMinutes: number;
      inAreaDistanceKm: number;
      driveDistanceKm: number;
      trackedLessons: number;
      areasActive: number;
    };
    byArea: Array<{ name: string; visits: number; distanceKm: number; dwellMinutes: number }>;
    visits: Array<{
      id: string;
      areaName: string;
      enteredAt: string | null;
      exitedAt: string | null;
      dwellMinutes: number;
      distanceKm: number;
      vehiclePlate: string | null;
      instructorName: string | null;
      scheduleAt: string;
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
  instructors: Array<{
    firstName: string;
    lastName: string;
    schedules: number;
    attendancesMarked: number;
  }>;
  workload: {
    instructors: Array<{
      firstName: string;
      lastName: string;
      todayLessons: number;
      weekLessons: number;
      utilizationPct: number;
    }>;
    vehicles: Array<{ plateNumber: string; todayLessons: number }>;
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
  { id: 'walkins', label: 'Tashqi amaliy' },
  { id: 'lessons', label: 'Darslar' },
  { id: 'practice', label: 'Poligon' },
  { id: 'gps', label: 'GPS' },
  { id: 'instructors', label: 'Instruktorlar' },
  { id: 'crm', label: 'CRM' },
];

const WALK_IN_STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: 'To‘lov kutilmoqda',
  PAID: 'To‘langan',
  IN_PROGRESS: 'Jarayonda',
  COMPLETED: 'Yakunlangan',
  CANCELLED: 'Bekor qilingan',
};
const WALK_IN_BILLING_LABELS: Record<string, string> = { HOURLY: 'Soatbay', LAP: 'Krug bo‘yicha' };
const walkInStatus = (v: string) => WALK_IN_STATUS_LABELS[v] ?? v;
const walkInBilling = (v: string) => WALK_IN_BILLING_LABELS[v] ?? v;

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
          ['Ism', 'Familiya', 'Telefon', 'Holat', 'Guruh', 'Qabul sanasi'],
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
      case 'walkins':
        downloadCsv(
          `tashqi_amaliy_${stamp}`,
          ['Sana', 'Chek №', 'Mijoz', 'Telefon', 'Toifa', 'Hisoblash', 'Daqiqa', 'Krug', 'Summa', "To'lov turi", 'Holat', 'Instruktor', 'Mashina'],
          data.walkIns.rows.map((w) => [
            formatDateTime(w.date),
            w.receiptNumber,
            w.customerName,
            w.customerPhone,
            w.category,
            walkInBilling(w.billingMode),
            w.durationMinutes,
            w.laps,
            w.amount,
            statusLabel(w.paymentMethod),
            walkInStatus(w.status),
            w.instructorName,
            w.vehiclePlate,
          ]),
        );
        break;
      case 'lessons':
        downloadCsv(
          `darslar_${stamp}`,
          ['Boshlanish', 'Turi', 'Sarlavha', 'Instruktor', "O'quvchi", 'Guruh', 'Mashina'],
          data.lessons.rows.map((r) => [
            formatDateTime(r.startAt),
            statusLabel(r.lessonType),
            r.title,
            r.instructorName,
            r.studentName,
            r.groupName,
            r.vehiclePlate,
          ]),
        );
        break;
      case 'practice':
        downloadCsv(
          `poligon_${stamp}`,
          ['Poligon', 'Kirish', 'Chiqish', 'Daqiqa', 'Km', 'Mashina', 'Instruktor', 'Dars'],
          data.practice.visits.map((v) => [
            v.areaName,
            formatDateTime(v.enteredAt),
            formatDateTime(v.exitedAt),
            v.dwellMinutes,
            v.distanceKm,
            v.vehiclePlate,
            v.instructorName,
            formatDateTime(v.scheduleAt),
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
      case 'instructors':
        downloadCsv(
          `instruktorlar_${stamp}`,
          ['Instruktor', 'Darslar', 'Davomat', 'Bugun', 'Hafta', 'Yuklama %'],
          data.instructors.map((i) => {
            const wl = data.workload?.instructors.find(
              (w) => w.firstName === i.firstName && w.lastName === i.lastName,
            );
            return [
              `${i.firstName} ${i.lastName}`,
              i.schedules,
              i.attendancesMarked,
              wl?.todayLessons ?? 0,
              wl?.weekLessons ?? 0,
              wl?.utilizationPct ?? 0,
            ];
          }),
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
            ['Amaliy darslar', o.practicalLessons],
            ['Nazariy darslar', o.theoryLessons],
            ['Poligon kirish', o.polygonVisits],
            ['Yurilgan km', o.driveDistanceKm],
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
        description="Davr bo‘yicha tayyor hisobotlar — ko‘rish va CSV yuklab olish"
        actions={(
          <button type="button" className="btn btn-secondary btn-sm" onClick={exportCurrent} disabled={!data || loading}>
            CSV
          </button>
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
          <button type="button" className="btn btn-secondary" onClick={load} disabled={loading}>
            Yangilash
          </button>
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
              { label: 'Darslar', value: o.practicalLessons + o.theoryLessons, hint: `${o.practicalLessons} amaliy` },
              { label: 'Poligon', value: o.polygonVisits, hint: `${o.driveDistanceKm} km` },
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
              Har bir bo‘limda jadvalni ochib, yuqoridagi <b>CSV yuklab olish</b> tugmasi orqali Excelga eksport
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
              headers={['O‘quvchi', 'Telefon', 'Holat', 'Guruh', 'Sana']}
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

      {data && tab === 'walkins' && (
        <div className="rpt-stack">
          <section className="rpt-kpi-row rpt-kpi-row--4">
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Tushum</span>
              <strong className="rpt-kpi__value">{formatSom(data.walkIns.summary.totalAmount)} so&apos;m</strong>
              <span className="rpt-kpi__hint">{data.walkIns.summary.paidCount} ta chek</span>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">O‘rtacha chek</span>
              <strong className="rpt-kpi__value">{formatSom(data.walkIns.summary.averageCheck)} so&apos;m</strong>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Vaqt / krug</span>
              <strong className="rpt-kpi__value">
                {Math.round((data.walkIns.summary.totalMinutes / 60) * 10) / 10} soat
              </strong>
              <span className="rpt-kpi__hint">{data.walkIns.summary.totalLaps} krug</span>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">To‘lov kutilmoqda / bekor</span>
              <strong className="rpt-kpi__value">
                {data.walkIns.summary.pendingCount} / {data.walkIns.summary.cancelledCount}
              </strong>
              <span className="rpt-kpi__hint">{formatSom(data.walkIns.summary.pendingAmount)} so&apos;m kutilmoqda</span>
            </div>
          </section>
          <section className="rpt-grid rpt-grid--2">
            <div className="card rpt-panel">
              <div className="rpt-panel__head">
                <div>
                  <h2>To‘lov turi bo‘yicha</h2>
                  <p>Naqd va Click</p>
                </div>
              </div>
              <ReportTable
                empty="Davrda to‘langan chek yo‘q"
                headers={['Turi', 'Cheklar', 'Summa']}
                rows={data.walkIns.byMethod.map((m) => [statusLabel(m.method), m.count, `${formatSom(m.amount)} so'm`])}
              />
            </div>
            <div className="card rpt-panel">
              <div className="rpt-panel__head">
                <div>
                  <h2>Hisoblash turi bo‘yicha</h2>
                  <p>Soatbay va krug</p>
                </div>
              </div>
              <ReportTable
                empty="Davrda to‘langan chek yo‘q"
                headers={['Turi', 'Cheklar', 'Summa']}
                rows={data.walkIns.byBilling.map((b) => [walkInBilling(b.mode), b.count, `${formatSom(b.amount)} so'm`])}
              />
            </div>
          </section>
          <section className="rpt-grid rpt-grid--2">
            <div className="card rpt-panel">
              <div className="rpt-panel__head">
                <div>
                  <h2>Instruktorlar bo‘yicha</h2>
                  <p>Tashqi amaliy tushumi</p>
                </div>
              </div>
              <ReportTable
                empty="Ma’lumot yo‘q"
                headers={['Instruktor', 'Cheklar', 'Daqiqa', 'Summa']}
                rows={data.walkIns.byInstructor.map((i) => [i.name, i.count, i.minutes, `${formatSom(i.amount)} so'm`])}
              />
            </div>
            <div className="card rpt-panel">
              <div className="rpt-panel__head">
                <div>
                  <h2>Toifa bo‘yicha</h2>
                  <p>Haydovchilik toifalari</p>
                </div>
              </div>
              <ReportTable
                empty="Ma’lumot yo‘q"
                headers={['Toifa', 'Cheklar', 'Summa']}
                rows={data.walkIns.byCategory.map((c) => [c.category, c.count, `${formatSom(c.amount)} so'm`])}
              />
            </div>
          </section>
          <div className="card rpt-panel">
            <div className="rpt-panel__head">
              <div>
                <h2>Tashqi amaliy cheklari</h2>
                <p>Davr ichidagi barcha yozuvlar (bekor qilingan va to‘lov kutilayotganlar tushumga kirmaydi)</p>
              </div>
            </div>
            <ReportTable
              empty="Davrda tashqi amaliy yo‘q"
              headers={['Sana', 'Chek №', 'Mijoz', 'Toifa', 'Hisoblash', 'Summa', 'Turi', 'Holat', 'Instruktor', 'Mashina']}
              rows={data.walkIns.rows.map((w) => [
                formatDateTime(w.date),
                w.receiptNumber,
                w.customerName,
                w.category,
                w.billingMode === 'LAP' ? `${w.laps} krug` : `${w.durationMinutes} daq`,
                `${formatSom(w.amount)} so'm`,
                statusLabel(w.paymentMethod),
                walkInStatus(w.status),
                w.instructorName,
                w.vehiclePlate ?? '—',
              ])}
            />
          </div>
        </div>
      )}

      {data && tab === 'lessons' && (
        <div className="rpt-stack">
          <section className="rpt-kpi-row rpt-kpi-row--3">
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Jami</span>
              <strong className="rpt-kpi__value">{data.lessons.summary.total}</strong>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Amaliy</span>
              <strong className="rpt-kpi__value">{data.lessons.summary.practical}</strong>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Nazariy</span>
              <strong className="rpt-kpi__value">{data.lessons.summary.theory}</strong>
            </div>
          </section>
          <div className="card rpt-panel">
            <div className="rpt-panel__head">
              <div>
                <h2>Darslar jadvali</h2>
                <p>Davr ichidagi barcha mashg‘ulotlar</p>
              </div>
            </div>
            <ReportTable
              empty="Davrda dars yo‘q"
              headers={['Vaqt', 'Turi', 'Instruktor', 'O‘quvchi / guruh', 'Mashina']}
              rows={data.lessons.rows.map((r) => [
                formatDateTime(r.startAt),
                statusLabel(r.lessonType),
                r.instructorName ?? '—',
                r.studentName ?? r.groupName ?? '—',
                r.vehiclePlate ?? '—',
              ])}
            />
          </div>
        </div>
      )}

      {data && tab === 'practice' && (
        <div className="rpt-stack">
          <section className="rpt-kpi-row rpt-kpi-row--4">
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Kirishlar</span>
              <strong className="rpt-kpi__value">{data.practice.summary.visits}</strong>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Poligonda</span>
              <strong className="rpt-kpi__value">{data.practice.summary.inAreaDistanceKm} km</strong>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Yurilgan</span>
              <strong className="rpt-kpi__value">{data.practice.summary.driveDistanceKm} km</strong>
            </div>
            <div className="rpt-kpi">
              <span className="rpt-kpi__label">Vaqt</span>
              <strong className="rpt-kpi__value">{data.practice.summary.dwellMinutes} daq</strong>
            </div>
          </section>
          {data.practice.byArea.length > 0 && (
            <div className="card rpt-panel">
              <div className="rpt-panel__head">
                <h2>Poligonlar bo‘yicha</h2>
              </div>
              <ReportTable
                headers={['Poligon', 'Kirish', 'Km', 'Daqiqa']}
                rows={data.practice.byArea.map((a) => [a.name, a.visits, a.distanceKm, a.dwellMinutes])}
              />
            </div>
          )}
          <div className="card rpt-panel">
            <div className="rpt-panel__head">
              <div>
                <h2>Poligon kirishlari</h2>
                <p>{data.practice.visits.length} ta yozuv</p>
              </div>
            </div>
            <ReportTable
              empty="Davrda poligon kirishi yo‘q"
              headers={['Poligon', 'Kirish', 'Chiqish', 'Daq', 'Km', 'Mashina', 'Instruktor']}
              rows={data.practice.visits.map((v) => [
                v.areaName,
                formatDateTime(v.enteredAt),
                formatDateTime(v.exitedAt),
                v.dwellMinutes,
                v.distanceKm,
                v.vehiclePlate ?? '—',
                v.instructorName ?? '—',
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

      {data && tab === 'instructors' && (
        <div className="rpt-stack">
          <div className="card rpt-panel">
            <div className="rpt-panel__head">
              <div>
                <h2>Instruktor samaradorligi</h2>
                <p>Jami darslar va davomat + bugungi yuklama</p>
              </div>
            </div>
            <ReportTable
              empty="Instruktor yo‘q"
              headers={['Instruktor', 'Darslar', 'Davomat', 'Bugun', 'Hafta', 'Yuklama']}
              rows={data.instructors.map((i) => {
                const wl = data.workload?.instructors.find(
                  (w) => w.firstName === i.firstName && w.lastName === i.lastName,
                );
                return [
                  `${i.firstName} ${i.lastName}`,
                  i.schedules,
                  i.attendancesMarked,
                  wl?.todayLessons ?? 0,
                  wl?.weekLessons ?? 0,
                  `${wl?.utilizationPct ?? 0}%`,
                ];
              })}
            />
          </div>
          {data.workload && data.workload.vehicles.length > 0 && (
            <div className="card rpt-panel">
              <div className="rpt-panel__head">
                <h2>Mashinalar — bugun</h2>
              </div>
              <ReportTable
                headers={['Davlat raqami', 'Darslar']}
                rows={data.workload.vehicles.map((v) => [v.plateNumber, v.todayLessons])}
              />
            </div>
          )}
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
