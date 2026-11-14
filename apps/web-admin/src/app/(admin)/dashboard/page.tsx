'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { isPlatformRole } from '@avtomaktab/shared';
import { AreaLineChart, DonutChart, formatMonthLabel } from '@/components/charts/Charts';
import { formatLongDate, formatMoneyShort, formatNumber, TIME_ZONE } from '@/lib/format';
import { formatPersonName } from '@/lib/format-text';

interface DashboardOps {
  vehiclesActive: number;
  gpsOnline: number;
  practiceAreas: number;
  camerasOnline: number;
  camerasTotal: number;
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
  /** null — foydalanuvchida moliya / hisobot huquqi yo'q */
  monthlyRevenue: number | null;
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
  noSchedule?: number;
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
  openLeads: 0,
  todayPractical: 0,
  todayTheory: 0,
  polygonVisitsToday: 0,
  driveDistanceKmToday: 0,
  trackedLessonsToday: 0,
  alertsOpen: 0,
};

/* ---------------------------------------------------------------- icons */

const ICONS = {
  students: 'M22 10 12 5 2 10l10 5 10-5ZM6 12v5c3 2 9 2 12 0v-5',
  enroll: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M22 11h-6',
  money: 'M2 7h20v12H2zM2 11h20M6 15h4',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  car: 'M5 17h14M6 17l1.5-6h9L18 17M7 17v2M17 17v2M8 11l1-4h6l1 4',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14ZM20 17v4H6.5A2.5 2.5 0 0 1 4 18.5',
  flag: 'M4 22V4M4 4h12l-2 4 2 4H4',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  alert: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0ZM12 9v4M12 17h.01',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  camera: 'M23 7l-7 5 7 5V7ZM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
  gps: 'M12 22s7-7.75 7-13a7 7 0 1 0-14 0c0 5.25 7 13 7 13ZM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  groups: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  report: 'M3 3v18h18M7 15l4-4 3 3 6-6',
} as const;

function Icon({ name, size = 18 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/* -------------------------------------------------------------- helpers */

function greeting() {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', hourCycle: 'h23' }).format(new Date()),
  );
  if (hour < 11) return 'Xayrli tong';
  if (hour < 18) return 'Xayrli kun';
  return 'Xayrli kech';
}

function pctOf(part: number, whole: number) {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

function Skel({ w = 56 }: { w?: number }) {
  return <span className="skeleton" style={{ minWidth: w }}>0</span>;
}

type Tone = 'blue' | 'green' | 'violet' | 'amber' | 'teal' | 'rose' | 'slate';

function KpiCard({
  icon,
  tone,
  label,
  value,
  foot,
  href,
  loading,
}: {
  icon: keyof typeof ICONS;
  tone: Tone;
  label: string;
  value: ReactNode;
  foot: ReactNode;
  href: string;
  loading: boolean;
}) {
  return (
    <Link href={href} className={`dsh-kpi dsh-tone--${tone}`}>
      <div className="dsh-kpi__head">
        <span className="dsh-kpi__icon"><Icon name={icon} /></span>
        <span className="dsh-kpi__label">{label}</span>
      </div>
      <div className="dsh-kpi__value">{loading ? <Skel w={72} /> : value}</div>
      <div className="dsh-kpi__foot">{loading ? ' ' : foot}</div>
    </Link>
  );
}

function Delta({ value, suffix = 'o‘tgan oyga nisbatan' }: { value: number | null; suffix?: string }) {
  if (value == null) return <span className="dsh-muted">O‘tgan oy bilan solishtirib bo‘lmaydi</span>;
  const dir = value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
  return (
    <span className="dsh-delta-row">
      <span className={`dsh-delta dsh-delta--${dir}`}>
        {dir === 'up' ? '↑' : dir === 'down' ? '↓' : '→'} {Math.abs(value)}%
      </span>
      <span className="dsh-muted">{suffix}</span>
    </span>
  );
}

function TodayRow({
  icon,
  tone,
  label,
  value,
  sub,
  href,
}: {
  icon: keyof typeof ICONS;
  tone: Tone;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  href: string;
}) {
  return (
    <Link href={href} className={`dsh-today__row dsh-tone--${tone}`}>
      <span className="dsh-today__icon"><Icon name={icon} size={16} /></span>
      <span className="dsh-today__text">
        <span className="dsh-today__label">{label}</span>
        {sub ? <span className="dsh-today__sub">{sub}</span> : null}
      </span>
      <span className={`dsh-today__value${typeof value === 'string' && !/^[\d\s/]+$/.test(value) ? ' dsh-today__value--text' : ''}`}>{value}</span>
    </Link>
  );
}

function StatusCard({
  icon,
  tone,
  title,
  href,
  linkLabel,
  main,
  mainLabel,
  progress,
  progressLabel,
  extra,
  loading,
}: {
  icon: keyof typeof ICONS;
  tone: Tone;
  title: string;
  href: string;
  linkLabel: string;
  main: ReactNode;
  mainLabel: string;
  progress: number | null;
  progressLabel: ReactNode;
  extra?: ReactNode;
  loading: boolean;
}) {
  return (
    <section className={`dsh-card dsh-status dsh-tone--${tone}`}>
      <header className="dsh-status__head">
        <span className="dsh-status__icon"><Icon name={icon} /></span>
        <h2 className="dsh-card__title">{title}</h2>
        <Link href={href} className="dsh-link">{linkLabel} <Icon name="arrow" size={14} /></Link>
      </header>
      <div className="dsh-status__main">
        <strong>{loading ? <Skel /> : main}</strong>
        <span>{mainLabel}</span>
      </div>
      {progress != null && (
        <div className="dsh-progress" role="img" aria-label={`${progress}%`}>
          <span style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
      )}
      <div className="dsh-status__foot">{loading ? ' ' : progressLabel}</div>
      {extra && !loading ? <div className="dsh-status__extra">{extra}</div> : null}
    </section>
  );
}

/* ----------------------------------------------------------------- page */

export default function DashboardPage() {
  const [user, setUser] = useState<ReturnType<typeof getUser>>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [platformKpi, setPlatformKpi] = useState<PlatformKpi | null>(null);
  const [trend, setTrend] = useState<Trend[]>([]);
  const [workload, setWorkload] = useState<Workload | null>(null);
  const [attendance, setAttendance] = useState<AttendanceStats | null>(null);
  const [period, setPeriod] = useState<Period>('6');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setUser(getUser());
  }, []);

  const isPlatformAdmin = user?.role ? isPlatformRole(user.role) : false;

  useEffect(() => {
    if (!user) return;
    if (isPlatformAdmin) {
      setLoading(true);
      api<PlatformKpi>('/platform/kpi')
        .then(setPlatformKpi)
        .catch((e) => setError(e instanceof Error ? e.message : 'Yuklab bo‘lmadi'))
        .finally(() => setLoading(false));
      return;
    }
    if (!user.organizationId) return;
    const orgId = user.organizationId;
    setLoading(true);
    setError('');
    Promise.all([
      api<DashboardData>(`/organizations/${orgId}/reports/dashboard`),
      api<Trend[]>(`/organizations/${orgId}/reports/enrollment-trend?months=12`),
      api<Workload>(`/organizations/${orgId}/reports/workload`).catch(() => null),
      api<AttendanceDashboard>(`/organizations/${orgId}/staff-attendance/dashboard`).catch(() => null),
    ])
      .then(([dash, tr, wl, att]) => {
        setData(dash);
        setTrend(tr);
        setWorkload(wl);
        setAttendance(att?.stats ?? null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Ma’lumotlarni yuklab bo‘lmadi'))
      .finally(() => setLoading(false));
  }, [user, isPlatformAdmin]);

  // 12 oylik ma'lumot bir marta olinadi; davr tugmalari faqat ko'rinishni qisqartiradi.
  const shownTrend = useMemo(() => trend.slice(-Number(period)), [trend, period]);
  const trendPoints = useMemo(
    () => shownTrend.map((t) => ({ label: formatMonthLabel(t.month), value: t.enrollments })),
    [shownTrend],
  );
  const trendTotal = shownTrend.reduce((s, t) => s + t.enrollments, 0);
  const trendAvg = shownTrend.length ? Math.round(trendTotal / shownTrend.length) : 0;
  const trendBest = shownTrend.reduce<Trend | null>((b, t) => (!b || t.enrollments > b.enrollments ? t : b), null);

  // Shu oy va o'tgan oy (to'liq oylar emas, lekin taqqoslash uchun yetarli).
  const thisMonth = trend[trend.length - 1]?.enrollments ?? null;
  const prevMonth = trend[trend.length - 2]?.enrollments ?? null;
  const monthDelta =
    thisMonth != null && prevMonth != null && prevMonth > 0
      ? Math.round(((thisMonth - prevMonth) / prevMonth) * 100)
      : null;

  const firstName = user?.firstName ?? '';
  const today = formatLongDate(new Date());

  /* ---------- platform admin ---------- */
  if (isPlatformAdmin) {
    const p = platformKpi;
    const busy = loading && !p;
    return (
      <div className="dsh">
        <header className="dsh-head">
          <div>
            <p className="dsh-head__date">{today}</p>
            <h1 className="dsh-head__title">{greeting()}{firstName ? `, ${firstName}` : ''}</h1>
            <p className="dsh-head__sub">Platforma bo‘yicha umumiy ko‘rsatkichlar</p>
          </div>
          <div className="dsh-actions">
            <Link href="/platform/organizations" className="dsh-btn dsh-btn--primary"><Icon name="groups" size={16} /> Avtomaktablar</Link>
          </div>
        </header>
        {error && <div className="alert alert-error">{error}</div>}
        <section className="dsh-kpis">
          <KpiCard icon="groups" tone="blue" label="Avtomaktablar" value={formatNumber(p?.organizations ?? 0)} foot="ro‘yxatdan o‘tgan" href="/platform/organizations" loading={busy} />
          <KpiCard icon="students" tone="green" label="O‘quvchilar" value={formatNumber(p?.students ?? 0)} foot="barcha avtomaktablarda" href="/platform/organizations" loading={busy} />
          <KpiCard icon="book" tone="amber" label="Guruhlar" value={formatNumber(p?.groups ?? 0)} foot="faol guruhlar" href="/platform/organizations" loading={busy} />
          <KpiCard icon="money" tone="violet" label="Jami daromad" value={formatMoneyShort(p?.totalRevenue ?? 0, { currency: false })} foot="so‘m" href="/platform/organizations" loading={busy} />
        </section>
      </div>
    );
  }

  /* ---------- avtomaktab ---------- */
  const ops = data?.ops ?? EMPTY_OPS;
  const busy = loading && !data;
  const totalStudents = data?.totalStudents ?? 0;
  const studying = data?.activeStudents ?? 0;
  const otherStudents = Math.max(0, totalStudents - studying);
  const lessonsToday = ops.todayPractical + ops.todayTheory;

  const att = attendance;
  const attScheduled = att ? att.total - (att.noSchedule ?? 0) : 0;
  const attLabel = !att
    ? '—'
    : attScheduled <= 0
      ? 'Smena yo‘q'
      : `${att.atWork} / ${attScheduled}`;
  const attSub = !att
    ? 'Ma’lumot yo‘q'
    : attScheduled <= 0
      ? `${att.total} xodim · dam olish kuni`
      : [att.late ? `${att.late} kechikkan` : null, att.absent ? `${att.absent} kelmagan` : null].filter(Boolean).join(' · ') || 'Hammasi joyida';

  const instructors = (workload?.instructors ?? [])
    .slice()
    .sort((a, b) => b.weekLessons - a.weekLessons || b.todayLessons - a.todayLessons);
  const anyWorkload = instructors.some((i) => i.weekLessons > 0 || i.todayLessons > 0);

  return (
    <div className="dsh">
      {/* ---------- header ---------- */}
      <header className="dsh-head">
        <div>
          <p className="dsh-head__date">{today}</p>
          <h1 className="dsh-head__title">{greeting()}{firstName ? `, ${firstName}` : ''}</h1>
          <p className="dsh-head__sub">
            {busy
              ? 'Ma’lumotlar yuklanmoqda…'
              : lessonsToday > 0
                ? `Bugun ${lessonsToday} ta dars rejalashtirilgan`
                : 'Bugun rejalashtirilgan dars yo‘q'}
            {!busy && ops.alertsOpen > 0 ? ` · ${ops.alertsOpen} ta ochiq ogohlantirish` : ''}
          </p>
        </div>
        <div className="dsh-actions">
          <Link href="/students" className="dsh-btn dsh-btn--primary"><Icon name="plus" size={16} /> O‘quvchi</Link>
          <Link href="/payments" className="dsh-btn"><Icon name="money" size={16} /> To‘lovlar</Link>
          <Link href="/schedules" className="dsh-btn"><Icon name="calendar" size={16} /> Jadval</Link>
          <Link href="/reports" className="dsh-btn dsh-btn--ghost"><Icon name="report" size={16} /> Hisobotlar</Link>
        </div>
      </header>

      {error && (
        <div className="alert alert-error">
          {error}
        </div>
      )}

      {/* ---------- KPI ---------- */}
      <section className="dsh-kpis">
        <KpiCard
          icon="students"
          tone="blue"
          label="O‘quvchilar"
          value={formatNumber(totalStudents)}
          foot={<span className="dsh-muted">{formatNumber(studying)} ta o‘qimoqda · {formatNumber(otherStudents)} boshqa</span>}
          href="/students"
          loading={busy}
        />
        <KpiCard
          icon="enroll"
          tone="green"
          label="Yangi qabul · shu oy"
          value={formatNumber(data?.recentEnrollments ?? 0)}
          foot={<Delta value={monthDelta} />}
          href="/students"
          loading={busy}
        />
        {data && data.monthlyRevenue == null ? (
          <KpiCard
            icon="groups"
            tone="violet"
            label="Faol guruhlar"
            value={formatNumber(data.totalGroups)}
            foot={<span className="dsh-muted">Guruhlar va qayta tayyorlash</span>}
            href="/groups"
            loading={busy}
          />
        ) : (
          <KpiCard
            icon="money"
            tone="violet"
            label="Daromad · shu oy"
            value={<>{formatMoneyShort(data?.monthlyRevenue ?? 0, { currency: false })}<small> so‘m</small></>}
            foot={<span className="dsh-muted">To‘langan to‘lovlar bo‘yicha</span>}
            href="/payments"
            loading={busy}
          />
        )}
        <KpiCard
          icon="calendar"
          tone="amber"
          label="Bugungi darslar"
          value={formatNumber(lessonsToday)}
          foot={<span className="dsh-muted">{ops.todayPractical} amaliy · {ops.todayTheory} nazariy</span>}
          href="/schedules"
          loading={busy}
        />
      </section>

      {/* ---------- trend + today ---------- */}
      <section className="dsh-row dsh-row--main">
        <section className="dsh-card dsh-trend">
          <header className="dsh-card__head">
            <div>
              <h2 className="dsh-card__title">Qabul dinamikasi</h2>
              <p className="dsh-card__sub">Har oyda guruhlarga yozilgan o‘quvchilar</p>
            </div>
            <div className="dsh-seg" role="tablist" aria-label="Davr">
              {(['3', '6', '12'] as Period[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="tab"
                  aria-selected={period === p}
                  className={period === p ? 'is-active' : undefined}
                  onClick={() => setPeriod(p)}
                >
                  {p} oy
                </button>
              ))}
            </div>
          </header>
          <div className="dsh-trend__stats">
            <div>
              <span>Jami</span>
              <strong>{busy ? <Skel w={40} /> : formatNumber(trendTotal)}</strong>
            </div>
            <div>
              <span>Oylik o‘rtacha</span>
              <strong>{busy ? <Skel w={40} /> : formatNumber(trendAvg)}</strong>
            </div>
            <div>
              <span>Eng yuqori oy</span>
              <strong>
                {busy ? <Skel w={56} /> : trendBest && trendBest.enrollments > 0
                  ? `${formatMonthLabel(trendBest.month)} · ${trendBest.enrollments}`
                  : '—'}
              </strong>
            </div>
          </div>
          <div className="dsh-trend__chart">
            {busy ? <div className="dsh-chart-skel" /> : <AreaLineChart points={trendPoints} color="#2563eb" height={210} />}
          </div>
        </section>

        <section className="dsh-card dsh-today">
          <header className="dsh-card__head">
            <div>
              <h2 className="dsh-card__title">Bugun</h2>
              <p className="dsh-card__sub">Kunlik operatsion holat</p>
            </div>
          </header>
          <div className="dsh-today__list">
            <TodayRow icon="car" tone="amber" label="Amaliy darslar" value={busy ? <Skel w={24} /> : ops.todayPractical} sub={`${ops.trackedLessonsToday} ta trek yozilgan`} href="/schedules" />
            <TodayRow icon="book" tone="blue" label="Nazariy darslar" value={busy ? <Skel w={24} /> : ops.todayTheory} href="/schedules" />
            <TodayRow icon="flag" tone="teal" label="Poligon kirishlari" value={busy ? <Skel w={24} /> : ops.polygonVisitsToday} sub={`${formatNumber(ops.driveDistanceKmToday, 1)} km yurilgan`} href="/avtopark?tab=poligon" />
            <TodayRow icon="users" tone="green" label="Xodimlar ishda" value={busy ? <Skel w={24} /> : attLabel} sub={attSub} href="/staff-attendance" />
            <TodayRow icon="alert" tone={ops.alertsOpen > 0 ? 'rose' : 'slate'} label="Ochiq ogohlantirishlar" value={busy ? <Skel w={24} /> : ops.alertsOpen} sub="GPS: tezlik, geozona" href="/notifications" />
            <TodayRow icon="chat" tone="violet" label="Yangi arizalar (CRM)" value={busy ? <Skel w={24} /> : ops.openLeads} href="/crm" />
          </div>
        </section>
      </section>

      {/* ---------- system status ---------- */}
      <section className="dsh-row dsh-row--three">
        <StatusCard
          icon="gps"
          tone="teal"
          title="Avtopark"
          href="/avtopark"
          linkLabel="Ochish"
          main={formatNumber(ops.vehiclesActive)}
          mainLabel="faol mashina"
          progress={ops.vehiclesActive ? pctOf(ops.gpsOnline, ops.vehiclesActive) : null}
          progressLabel={<><b>{ops.gpsOnline}</b> tasida GPS jonli · {ops.practiceAreas} ta poligon</>}
          loading={busy}
        />
        <StatusCard
          icon="camera"
          tone="slate"
          title="Kameralar"
          href="/cameras"
          linkLabel="Monitoring"
          main={formatNumber(ops.camerasOnline)}
          mainLabel={`jonli · jami ${formatNumber(ops.camerasTotal)}`}
          progress={ops.camerasTotal ? pctOf(ops.camerasOnline, ops.camerasTotal) : null}
          progressLabel={
            ops.camerasTotal
              ? <><b>{pctOf(ops.camerasOnline, ops.camerasTotal)}%</b> kamera ishlayapti</>
              : 'Kamera ulanmagan'
          }
          loading={busy}
        />
        <StatusCard
          icon="groups"
          tone="violet"
          title="Guruhlar"
          href="/groups"
          linkLabel="Ro‘yxat"
          main={formatNumber(data?.totalGroups ?? 0)}
          mainLabel="faol guruh"
          progress={data && data.passRate > 0 ? data.passRate : null}
          progressLabel={
            data && data.passRate > 0
              ? <><b>{data.passRate}%</b> imtihondan o‘tish ko‘rsatkichi</>
              : 'Imtihon natijalari hali kiritilmagan'
          }
          loading={busy}
        />
      </section>

      {/* ---------- instructors + students ---------- */}
      <section className="dsh-row dsh-row--main">
        <section className="dsh-card dsh-instr">
          <header className="dsh-card__head">
            <div>
              <h2 className="dsh-card__title">Instruktorlar yuklamasi</h2>
              <p className="dsh-card__sub">Bugungi va haftalik amaliy darslar</p>
            </div>
            <Link href="/schedules" className="dsh-link">Jadval <Icon name="arrow" size={14} /></Link>
          </header>
          {busy ? (
            <div className="dsh-instr__skel">
              {Array.from({ length: 4 }, (_, i) => <div key={i} className="dsh-chart-skel" style={{ height: 36 }} />)}
            </div>
          ) : instructors.length === 0 ? (
            <div className="dsh-empty">Instruktorlar topilmadi</div>
          ) : (
            <>
              {!anyWorkload && (
                <p className="dsh-note">Bu hafta hali amaliy dars rejalashtirilmagan.</p>
              )}
              <ul className="dsh-instr__list">
                {instructors.slice(0, 8).map((i, idx) => {
                  const name = formatPersonName(`${i.lastName ?? ''} ${i.firstName ?? ''}`);
                  const initials = name.split(' ').map((w) => w[0]).slice(0, 2).join('');
                  const pct = Math.min(100, i.utilizationPct);
                  const tone = pct >= 80 ? 'busy' : pct >= 40 ? 'ok' : 'free';
                  return (
                    <li key={`${name}-${idx}`} className="dsh-instr__row">
                      <span className="dsh-avatar">{initials}</span>
                      <span className="dsh-instr__name">{name}</span>
                      <span className="dsh-instr__nums">
                        <b>{i.todayLessons}</b> bugun · <b>{i.weekLessons}</b> hafta
                      </span>
                      <span className={`dsh-instr__bar dsh-instr__bar--${tone}`}>
                        <span style={{ width: `${pct}%` }} />
                      </span>
                      <span className="dsh-instr__pct">{pct}%</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        <section className="dsh-card dsh-mix">
          <header className="dsh-card__head">
            <div>
              <h2 className="dsh-card__title">O‘quvchilar tarkibi</h2>
              <p className="dsh-card__sub">Holat bo‘yicha</p>
            </div>
            <Link href="/students" className="dsh-link">Ro‘yxat <Icon name="arrow" size={14} /></Link>
          </header>
          {busy ? (
            <div className="dsh-chart-skel" style={{ height: 168 }} />
          ) : (
            <DonutChart
              size={156}
              centerValue={formatNumber(totalStudents)}
              centerLabel="jami"
              slices={[
                { label: 'O‘qimoqda', value: studying, color: '#2563eb' },
                { label: 'Boshqa holat', value: otherStudents, color: '#cbd5e1' },
              ]}
            />
          )}
          <p className="dsh-mix__hint">
            “Boshqa holat” — ariza, tugatgan, to‘xtatilgan va chiqarilgan o‘quvchilar.
          </p>
        </section>
      </section>
    </div>
  );
}
