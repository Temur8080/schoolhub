'use client';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { isPlatformRole } from '@avtomaktab/shared';
import {
  AreaLineChart,
  BarChart,
  DonutChart,
  HorizontalBars,
  Sparkline,
  formatMonthLabel,
  formatSom,
  type ChartPoint,
} from '@/components/charts/Charts';

interface DashboardOps {
  vehiclesActive: number;
  gpsOnline: number;
  practiceAreas: number;
  camerasOnline: number;
  camerasTotal: number;
  openRequests: number;
  openLeads: number;
  todayPractical: number;
  todayTheory: number;
  polygonVisitsToday: number;
  driveDistanceKmToday: number;
  trackedLessonsToday: number;
  alertsOpen: number;
}

interface DashboardData {
  totalStudents: number;
  activeStudents: number;
  totalGroups: number;
  monthlyRevenue: number;
  recentEnrollments: number;
  passRate: number;
  ops?: DashboardOps;
}

interface PlatformKpi {
  organizations: number;
  students: number;
  groups: number;
  totalRevenue: number;
}

interface Trend {
  month: string;
  enrollments: number;
}

interface Workload {
  instructors: Array<{
    firstName: string;
    lastName: string;
    todayLessons: number;
    weekLessons: number;
    utilizationPct: number;
  }>;
  vehicles: Array<{
    plateNumber: string;
    todayLessons: number;
  }>;
}

interface AttendanceStats {
  total: number;
  atWork: number;
  late: number;
  left: number;
  absent: number;
}

interface AttendanceDashboard {
  date: string;
  stats: AttendanceStats;
}

type Period = '3' | '6' | '12';

const EMPTY_OPS: DashboardOps = {
  vehiclesActive: 0,
  gpsOnline: 0,
  practiceAreas: 0,
  camerasOnline: 0,
  camerasTotal: 0,
  openRequests: 0,
  openLeads: 0,
  todayPractical: 0,
  todayTheory: 0,
  polygonVisitsToday: 0,
  driveDistanceKmToday: 0,
  trackedLessonsToday: 0,
  alertsOpen: 0,
};

function todayLabel() {
  try {
    return new Intl.DateTimeFormat('uz-UZ', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toLocaleDateString();
  }
}

export default function DashboardPage() {
  const user = getUser();
  const [data, setData] = useState<DashboardData | null>(null);
  const [platformKpi, setPlatformKpi] = useState<PlatformKpi | null>(null);
  const [trend, setTrend] = useState<Trend[]>([]);
  const [workload, setWorkload] = useState<Workload | null>(null);
  const [attendance, setAttendance] = useState<AttendanceStats | null>(null);
  const [period, setPeriod] = useState<Period>('6');
  const [loading, setLoading] = useState(true);
  const isPlatformAdmin = user?.role ? isPlatformRole(user.role) : false;

  useEffect(() => {
    if (isPlatformAdmin) {
      setLoading(true);
      api<PlatformKpi>('/platform/kpi')
        .then(setPlatformKpi)
        .catch(console.error)
        .finally(() => setLoading(false));
      return;
    }
    if (!user?.organizationId) return;
    const orgId = user.organizationId;
    setLoading(true);
    Promise.all([
      api<DashboardData>(`/organizations/${orgId}/reports/dashboard`),
      api<Trend[]>(`/organizations/${orgId}/reports/enrollment-trend?months=${period}`),
      api<Workload>(`/organizations/${orgId}/reports/workload`),
      api<AttendanceDashboard>(`/organizations/${orgId}/staff-attendance/dashboard`).catch(() => null),
    ])
      .then(([dash, tr, wl, att]) => {
        setData(dash);
        setTrend(tr);
        setWorkload(wl);
        setAttendance(att?.stats ?? null);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [user?.organizationId, isPlatformAdmin, period]);

  const trendPoints: ChartPoint[] = useMemo(
    () => trend.map((t) => ({ label: formatMonthLabel(t.month), value: t.enrollments })),
    [trend],
  );
  const sparkValues = useMemo(
    () => (trendPoints.length ? trendPoints.map((p) => p.value) : [0, 0, 0, 0]),
    [trendPoints],
  );
  const totalEnrollments = trend.reduce((s, t) => s + t.enrollments, 0);
  const prevHalf = trend.slice(0, Math.floor(trend.length / 2));
  const nextHalf = trend.slice(Math.floor(trend.length / 2));
  const prevSum = prevHalf.reduce((s, t) => s + t.enrollments, 0);
  const nextSum = nextHalf.reduce((s, t) => s + t.enrollments, 0);
  const growthPct = prevSum > 0 ? Math.round(((nextSum - prevSum) / prevSum) * 100) : nextSum > 0 ? 100 : 0;

  if (isPlatformAdmin) {
    const cards = platformKpi
      ? [
          { label: 'Avtomaktablar', value: platformKpi.organizations, color: '#2563EB', spark: [2, 3, 3, 4, 5, platformKpi.organizations] },
          { label: "O'quvchilar", value: platformKpi.students, color: '#059669', spark: sparkValues },
          { label: 'Guruhlar', value: platformKpi.groups, color: '#d97706', spark: [1, 2, 2, 3, 4, platformKpi.groups] },
          {
            label: 'Jami daromad',
            value: `${formatSom(platformKpi.totalRevenue)} so'm`,
            color: '#0284c7',
            spark: [10, 14, 18, 22, 28, 35],
          },
        ]
      : [];
    return (
      <div className="page-shell page-shell--flow dash-page">
        <PageHeader title={`Salom, ${user?.firstName ?? ''}`} description="Platforma ko'rsatkichlari" />
        <div className="dash-kpi-row">
          {cards.map((c) => (
            <div key={c.label} className="dash-kpi" style={{ '--kpi-accent': c.color } as CSSProperties}>
              <div className="dash-kpi__top">
                <span className="dash-kpi__label">{c.label}</span>
                <Sparkline values={c.spark} color={c.color} />
              </div>
              <div className="dash-kpi__value" style={{ color: c.color }}>
                {c.value}
              </div>
            </div>
          ))}
          {loading && !platformKpi && <div className="empty">Yuklanmoqda...</div>}
        </div>
      </div>
    );
  }

  const ops = data?.ops ?? EMPTY_OPS;
  const inactive = Math.max(0, (data?.totalStudents ?? 0) - (data?.activeStudents ?? 0));
  const instructorBars =
    workload?.instructors.slice(0, 6).map((i) => ({
      label: `${i.firstName} ${i.lastName?.[0] ?? ''}`.trim(),
      value: i.todayLessons,
      hint: `${i.todayLessons} / ${i.weekLessons}`,
    })) ?? [];
  const vehiclePoints: ChartPoint[] =
    workload?.vehicles.slice(0, 8).map((v) => ({
      label: v.plateNumber.slice(-4) || v.plateNumber,
      value: v.todayLessons,
    })) ?? [];

  const kpiCards = [
    {
      label: "O'quvchilar",
      value: data?.totalStudents ?? '—',
      hint: `${data?.activeStudents ?? 0} faol`,
      color: '#2563eb',
      spark: sparkValues,
    },
    {
      label: 'Guruhlar',
      value: data?.totalGroups ?? '—',
      hint: 'Faol guruhlar',
      color: '#059669',
      spark: [2, 3, 3, 4, 5, data?.totalGroups ?? 0],
    },
    {
      label: 'Oylik daromad',
      value: data ? `${formatSom(data.monthlyRevenue)}` : '—',
      hint: "so'm · joriy oy",
      color: '#0284c7',
      spark: sparkValues.map((v, i) => v + i * 2),
    },
    {
      label: "Test o'tish",
      value: data ? `${data.passRate}%` : '—',
      hint: "O'rtacha natija",
      color: '#d97706',
      spark: [40, 55, 48, 62, 70, data?.passRate ?? 0],
    },
    {
      label: 'Avtopark',
      value: ops.vehiclesActive,
      hint: `${ops.gpsOnline} GPS onlayn`,
      color: '#0d9488',
      spark: [1, 2, 2, 3, ops.vehiclesActive, ops.gpsOnline],
    },
    {
      label: 'Bugungi darslar',
      value: ops.todayPractical + ops.todayTheory,
      hint: `${ops.todayPractical} amaliy · ${ops.todayTheory} nazariy`,
      color: '#ea580c',
      spark: [ops.todayTheory, ops.todayPractical, ops.todayPractical + 1],
    },
  ];

  return (
    <div className="page-shell page-shell--flow dash-page">
      <section className="dash-hero">
        <div className="dash-hero__copy">
          <p className="dash-hero__eyebrow">{todayLabel()}</p>
          <h1 className="dash-hero__title">Salom, {user?.firstName ?? 'rahbar'}</h1>
          <p className="dash-hero__sub">
            Bugungi amaliy darslar, poligon, GPS, CRM va so&apos;rovlar — bitta boshqaruv panelida.
          </p>
        </div>
        <div className="dash-hero__stats">
          <div>
            <span>Yangi qabul</span>
            <strong>{data?.recentEnrollments ?? 0}</strong>
          </div>
          <div>
            <span>Trend</span>
            <strong className={growthPct >= 0 ? 'is-up' : 'is-down'}>
              {growthPct >= 0 ? '↑' : '↓'} {Math.abs(growthPct)}%
            </strong>
          </div>
          <div>
            <span>Ochiq ishlar</span>
            <strong>{ops.openRequests + ops.openLeads + ops.alertsOpen}</strong>
          </div>
        </div>
      </section>

      {loading && !data && <div className="empty">Yuklanmoqda...</div>}

      <section className="dash-kpi-row dash-kpi-row--six">
        {kpiCards.map((c) => (
          <div key={c.label} className="dash-kpi" style={{ '--kpi-accent': c.color } as CSSProperties}>
            <div className="dash-kpi__top">
              <span className="dash-kpi__label">{c.label}</span>
              <Sparkline values={c.spark} color={c.color} />
            </div>
            <div className="dash-kpi__value">{c.value}</div>
            <p className="dash-kpi__hint">{c.hint}</p>
          </div>
        ))}
      </section>

      <section className="dash-grid dash-grid--ops">
        <Link href="/avtopark?tab=poligon" className="card dash-ops dash-ops--teal">
          <div className="dash-ops__head">
            <span className="dash-ops__tag">Poligon</span>
            <span className="dash-ops__link">Avtopark →</span>
          </div>
          <h2 className="dash-ops__title">Amaliy kuzatuv</h2>
          <p className="dash-ops__sub">Bugungi poligon kirishlari va yurilgan masofa</p>
          <div className="dash-ops__metrics">
            <div>
              <strong>{ops.polygonVisitsToday}</strong>
              <span>kirish</span>
            </div>
            <div>
              <strong>{ops.driveDistanceKmToday}</strong>
              <span>km</span>
            </div>
            <div>
              <strong>{ops.practiceAreas}</strong>
              <span>poligon</span>
            </div>
            <div>
              <strong>{ops.trackedLessonsToday}</strong>
              <span>trek</span>
            </div>
          </div>
        </Link>

        <Link href="/fleet" className="card dash-ops dash-ops--sky">
          <div className="dash-ops__head">
            <span className="dash-ops__tag">GPS</span>
            <span className="dash-ops__link">Xarita →</span>
          </div>
          <h2 className="dash-ops__title">Avtopark holati</h2>
          <p className="dash-ops__sub">Onlayn qurilmalar va ochiq ogohlantirishlar</p>
          <div className="dash-ops__metrics">
            <div>
              <strong>{ops.gpsOnline}</strong>
              <span>GPS</span>
            </div>
            <div>
              <strong>{ops.vehiclesActive}</strong>
              <span>mashina</span>
            </div>
            <div>
              <strong>{ops.alertsOpen}</strong>
              <span>alert</span>
            </div>
            <div>
              <strong>{ops.todayPractical}</strong>
              <span>amaliy</span>
            </div>
          </div>
        </Link>

        <div className="card dash-ops dash-ops--amber">
          <div className="dash-ops__head">
            <span className="dash-ops__tag">CRM & so&apos;rov</span>
            <Link href="/crm" className="dash-ops__link">
              Ochish →
            </Link>
          </div>
          <h2 className="dash-ops__title">Mijoz oqimi</h2>
          <p className="dash-ops__sub">Yangi lidlar va ochiq o&apos;quvchi so&apos;rovlari</p>
          <div className="dash-ops__metrics dash-ops__metrics--2">
            <div>
              <strong>{ops.openLeads}</strong>
              <span>CRM lid</span>
            </div>
            <div>
              <strong>{ops.openRequests}</strong>
              <span>so&apos;rov</span>
            </div>
          </div>
          <div className="dash-ops__actions">
            <Link href="/crm" className="dash-ops__pill">
              CRM
            </Link>
            <Link href="/student-requests" className="dash-ops__pill">
              So&apos;rovlar
            </Link>
          </div>
        </div>

        <Link href="/cameras" className="card dash-ops dash-ops--slate">
          <div className="dash-ops__head">
            <span className="dash-ops__tag">Kameralar</span>
            <span className="dash-ops__link">Monitoring →</span>
          </div>
          <h2 className="dash-ops__title">Xavfsizlik</h2>
          <p className="dash-ops__sub">Onlayn kameralar va agent holati</p>
          <div className="dash-ops__metrics dash-ops__metrics--2">
            <div>
              <strong>{ops.camerasOnline}</strong>
              <span>onlayn</span>
            </div>
            <div>
              <strong>{ops.camerasTotal}</strong>
              <span>jami</span>
            </div>
          </div>
        </Link>
      </section>

      <section className="dash-grid dash-grid--hero">
        <div className="card dash-panel dash-panel--overview">
          <div className="dash-panel__head">
            <div>
              <h2 className="dash-panel__title">Qabul dinamikasi</h2>
              <p className="dash-panel__sub">Oxirgi {period} oy — oylik qabul</p>
            </div>
            <div className="dash-period">
              {(['3', '6', '12'] as Period[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={period === p ? 'is-active' : undefined}
                  onClick={() => setPeriod(p)}
                >
                  {p} oy
                </button>
              ))}
            </div>
          </div>

          <div className="dash-overview-stats">
            <div>
              <span className="dash-overview-stats__label">Oylik daromad</span>
              <strong>{formatSom(data?.monthlyRevenue ?? 0)} so&apos;m</strong>
            </div>
            <div>
              <span className="dash-overview-stats__label">Yangi qabul</span>
              <strong>{data?.recentEnrollments ?? 0}</strong>
            </div>
            <div>
              <span className="dash-overview-stats__label">Trend</span>
              <strong className={growthPct >= 0 ? 'is-up' : 'is-down'}>
                {growthPct >= 0 ? '↑' : '↓'} {Math.abs(growthPct)}%
              </strong>
            </div>
          </div>

          <AreaLineChart points={trendPoints} color="#2563eb" height={120} />
          <div className="dash-overview-foot">
            <span>
              Jami qabul ({period} oy): <b>{totalEnrollments}</b>
            </span>
            <span className="dash-pill dash-pill--blue">Oylik qabul</span>
          </div>
        </div>

        <div className="card dash-panel">
          <div className="dash-panel__head">
            <div>
              <h2 className="dash-panel__title">Hodimlar davomati</h2>
              <p className="dash-panel__sub">Bugungi holat</p>
            </div>
            <Link href="/staff-attendance" className="dash-panel__action">
              Batafsil
            </Link>
          </div>
          {attendance ? (
            <DonutChart
              centerValue={String(attendance.atWork)}
              centerLabel="ishda"
              slices={[
                { label: 'Ishda', value: attendance.atWork, color: '#10b981' },
                { label: 'Kechikkan', value: attendance.late, color: '#f59e0b' },
                { label: 'Ketgan', value: attendance.left, color: '#0ea5e9' },
                { label: "Yo'q", value: attendance.absent, color: '#ef4444' },
              ]}
            />
          ) : (
            <div className="empty" style={{ padding: 24 }}>
              Davomat ma&apos;lumoti yo&apos;q
            </div>
          )}
        </div>
      </section>

      <section className="dash-grid dash-grid--bottom">
        <div className="card dash-panel">
          <div className="dash-panel__head">
            <div>
              <h2 className="dash-panel__title">O&apos;quvchilar</h2>
              <p className="dash-panel__sub">Faol / boshqa holat</p>
            </div>
            <Link href="/students" className="dash-panel__action">
              Ro&apos;yxat
            </Link>
          </div>
          <DonutChart
            centerValue={String(data?.totalStudents ?? 0)}
            centerLabel="jami"
            slices={[
              { label: 'Faol', value: data?.activeStudents ?? 0, color: '#10b981' },
              {
                label: 'Boshqa',
                value: inactive || (data?.totalStudents ? 0 : 1),
                color: '#f59e0b',
              },
            ]}
          />
        </div>

        <div className="card dash-panel">
          <div className="dash-panel__head">
            <div>
              <h2 className="dash-panel__title">Instruktor yuklamasi</h2>
              <p className="dash-panel__sub">Bugun / hafta</p>
            </div>
            <Link href="/schedules" className="dash-panel__action">
              Jadval
            </Link>
          </div>
          {instructorBars.length > 0 ? (
            <HorizontalBars items={instructorBars} color="#2563eb" />
          ) : (
            <div className="empty" style={{ padding: 24 }}>
              Instruktor yuklamasi yo&apos;q
            </div>
          )}
        </div>

        <div className="card dash-panel">
          <div className="dash-panel__head">
            <div>
              <h2 className="dash-panel__title">Mashinalar</h2>
              <p className="dash-panel__sub">Bugungi darslar</p>
            </div>
            <Link href="/fleet" className="dash-panel__action">
              Avtopark
            </Link>
          </div>
          {vehiclePoints.length > 0 ? (
            <BarChart points={vehiclePoints} color="#0ea5e9" height={200} />
          ) : (
            <div className="empty" style={{ padding: 24 }}>
              Mashina ma&apos;lumoti yo&apos;q
            </div>
          )}
        </div>
      </section>

      {workload && workload.instructors.length > 0 && (
        <section className="card dash-panel dash-table-panel">
          <div className="dash-panel__head">
            <div>
              <h2 className="dash-panel__title">Instruktorlar — batafsil</h2>
              <p className="dash-panel__sub">Bugungi va haftalik yuklama</p>
            </div>
            <Link href="/staff" className="dash-panel__action">
              Xodimlar
            </Link>
          </div>
          <div className="dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Instruktor</th>
                  <th>Bugun</th>
                  <th>Hafta</th>
                  <th>Yuklama</th>
                  <th>Holat</th>
                </tr>
              </thead>
              <tbody>
                {workload.instructors.slice(0, 8).map((i, idx) => {
                  const status =
                    i.utilizationPct >= 80
                      ? { label: 'Band', tone: 'danger' }
                      : i.utilizationPct >= 40
                        ? { label: 'Faol', tone: 'success' }
                        : { label: "Bo'sh", tone: 'info' };
                  return (
                    <tr key={`${i.firstName}-${i.lastName}-${idx}`}>
                      <td>{idx + 1}</td>
                      <td>
                        <strong>
                          {i.firstName} {i.lastName}
                        </strong>
                      </td>
                      <td>{i.todayLessons}</td>
                      <td>{i.weekLessons}</td>
                      <td>
                        <div className="dash-mini-progress">
                          <div style={{ width: `${Math.min(100, i.utilizationPct)}%` }} />
                        </div>
                        <span className="dash-mini-pct">{i.utilizationPct}%</span>
                      </td>
                      <td>
                        <span className={`dash-badge dash-badge--${status.tone}`}>{status.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
