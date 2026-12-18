'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { isPlatformRole } from '@schoolhub/shared';
import { AreaLineChart, formatMonthLabel } from '@/components/charts/Charts';
import { formatLongDate, formatMoneyShort, formatNumber, TIME_ZONE, UZ_MONTHS } from '@/lib/format';
import { formatPersonName } from '@/lib/format-text';
import { PageHeader, Panel, StatRow } from '@/components/ui/PageHeader';
import { providerLabel } from '@/lib/payment-providers';
import './dashboard2.css';

/* ================================================================ types */

interface DashboardOps {
  vehiclesActive: number;
  gpsOnline: number;
  camerasOnline: number;
  camerasTotal: number;
  openLeads: number;
  lessonsToday: number;
  presentToday: number;
  absentToday: number;
  attendanceRateToday: number | null;
  alertsOpen: number;
}

interface DashboardData {
  totalStudents: number;
  activeStudents: number;
  totalGroups: number;
  monthlyRevenue: number | null;
  recentEnrollments: number;
  ops?: DashboardOps;
}

interface Overview {
  revenueTrend: Array<{ month: string; amount: number; count: number }>;
  revenuePrevMonthSamePeriod: number;
  debt: { total: number; debtors: number };
  pendingPayments: number;
  todayLessons: Array<{ id: string; periodNumber: number; startTime: string | null; endTime: string | null; groupName: string; subjectName: string; teacherName: string | null; roomName: string | null }>;
  recentPayments: Array<{ id: string; amount: number; provider: string | null; paidAt: string | null; studentName: string | null }>;
  attention: {
    overdueGroups: number;
    camerasNeedAuth: number;
    staffWithoutRate: number;
    gpsOffline: number;
    gpsTotal: number;
    studentsNoGroup: number;
    pendingPayments: number;
  };
}

interface Pipeline {
  leads: number;
  enrolled: number;
  active: number;
  graduated: number;
  leadsTotal: number;
  leadsConverted: number;
  conversionRate: number | null;
}

interface Trend { month: string; enrollments: number }

interface Workload {
  teachers: Array<{ firstName: string; lastName: string; todayLessons: number; weekLessons: number; utilizationPct: number }>;
}

interface AttendanceStats { total: number; atWork: number; late: number; left: number; absent: number; noSchedule?: number }

interface PlatformKpi { organizations: number; students: number; groups: number; totalRevenue: number }

/* ============================================================== helpers */

function nowParts() {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', minute: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function greeting(h: number) {
  if (h < 11) return 'Xayrli tong';
  if (h < 18) return 'Xayrli kun';
  return 'Xayrli kech';
}

function Ico({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

const I = {
  plus: 'M12 5v14M5 12h14',
  money: 'M2 7h20v12H2zM2 11h20M6 15h4',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  report: 'M3 3v18h18M7 15l4-4 3 3 6-6',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  group: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87',
  camera: 'M23 7l-7 5 7 5V7ZM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
  wallet: 'M20 12V8H6a2 2 0 0 1 0-4h12v4M4 6v12a2 2 0 0 0 2 2h14v-4M18 12a2 2 0 0 0 0 4h4v-4Z',
  gps: 'M12 22s7-7.75 7-13a7 7 0 1 0-14 0c0 5.25 7 13 7 13ZM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  student: 'M22 10 12 5 2 10l10 5 10-5ZM6 12v5c3 2 9 2 12 0v-5',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  alert: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0ZM12 9v4M12 17h.01',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  check: 'M20 6 9 17l-5-5',
};

/* ============================================================ pipeline */

/** Video'dagi "voronka": bosqichlar va ular orasida silliq tasma. */
function PipelineFunnel({ stages }: { stages: Array<{ label: string; value: number; sub: string; href: string }> }) {
  const max = Math.max(1, ...stages.map((s) => s.value));
  const W = 1000;
  const H = 150;
  const col = W / stages.length;
  const half = (v: number) => Math.max(6, (v / max) * (H / 2 - 6));
  let top = `M 0 ${H / 2 - half(stages[0].value)}`;
  let bottom = '';
  stages.forEach((s, i) => {
    const x0 = i * col;
    const x1 = (i + 1) * col;
    const h0 = half(s.value);
    const h1 = half(stages[Math.min(i + 1, stages.length - 1)].value);
    const flat = x0 + col * 0.55;
    top += ` L ${flat} ${H / 2 - h0} C ${flat + col * 0.25} ${H / 2 - h0}, ${x1 - col * 0.2} ${H / 2 - h1}, ${x1} ${H / 2 - h1}`;
  });
  for (let i = stages.length - 1; i >= 0; i--) {
    const x0 = i * col;
    const x1 = (i + 1) * col;
    const h0 = half(stages[i].value);
    const h1 = half(stages[Math.min(i + 1, stages.length - 1)].value);
    const flat = x0 + col * 0.55;
    bottom += `${i === stages.length - 1 ? ` L ${x1} ${H / 2 + h1}` : ''} C ${x1 - col * 0.2} ${H / 2 + h1}, ${flat + col * 0.25} ${H / 2 + h0}, ${flat} ${H / 2 + h0} L ${x0} ${H / 2 + h0}`;
  }
  const path = `${top}${bottom} Z`;
  return (
    <div className="d2-funnel">
      <div className="d2-funnel__stages" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
        {stages.map((s, i) => (
          <Link key={s.label} href={s.href} prefetch={false} className="d2-funnel__stage">
            <span className="d2-funnel__label">{s.label}</span>
            <span className="d2-funnel__value">{formatNumber(s.value)}</span>
            <span className="d2-funnel__sub">{s.sub}</span>
            {i > 0 && <span className="d2-funnel__divider" aria-hidden />}
          </Link>
        ))}
      </div>
      <svg key={path} className="d2-funnel__band" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="d2-band" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="var(--p)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--p2)" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        {stages.slice(1).map((_, i) => (
          <line key={i} x1={(i + 1) * col} x2={(i + 1) * col} y1="0" y2={H} className="d2-funnel__grid" />
        ))}
        <path d={path} fill="url(#d2-band)" />
      </svg>
    </div>
  );
}

/* ============================================================ calendar */

function MiniCalendar({ y, m, d, marks }: { y: number; m: number; d: number; marks?: Set<number> }) {
  const first = new Date(y, m - 1, 1);
  const days = new Date(y, m, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // dushanbadan
  const cells: Array<number | null> = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return (
    <div className="d2-cal">
      <div className="d2-cal__head">{cap(UZ_MONTHS[m - 1])} {y}</div>
      <div className="d2-cal__grid">
        {['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'].map((w) => <span key={w} className="d2-cal__dow">{w}</span>)}
        {cells.map((c, i) => (
          <span key={i} className={`d2-cal__day${c === d ? ' is-today' : ''}${c && c < d ? ' is-past' : ''}${c && marks?.has(c) ? ' is-mark' : ''}${i % 7 >= 5 ? ' is-weekend' : ''}`}>
            {c ?? ''}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ================================================================ page */

function Skel({ w = 60, h }: { w?: number; h?: number }) {
  return <span className="skeleton" style={{ display: 'inline-block', width: w, height: h ?? '1em', borderRadius: 8 }} />;
}

type Attention = { key: string; icon: string; tone: 'danger' | 'warning' | 'primary' | 'info'; title: string; sub: string; count: number; href: string; cta: string };

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<ReturnType<typeof getUser>>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);
  const [trend, setTrend] = useState<Trend[]>([]);
  const [workload, setWorkload] = useState<Workload | null>(null);
  const [attendance, setAttendance] = useState<AttendanceStats | null>(null);
  const [platformKpi, setPlatformKpi] = useState<PlatformKpi | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now] = useState(nowParts);

  useEffect(() => { setUser(getUser()); }, []);
  const isPlatformAdmin = user?.role ? isPlatformRole(user.role) : false;

  useEffect(() => {
    if (!user) return;
    if (isPlatformAdmin) {
      api<PlatformKpi>('/platform/kpi')
        .then(setPlatformKpi)
        .catch((e) => setError(e instanceof Error ? e.message : 'Yuklab bo‘lmadi'))
        .finally(() => setLoading(false));
      return;
    }
    if (!user.organizationId) return;
    const o = user.organizationId;
    setLoading(true);
    Promise.all([
      api<DashboardData>(`/organizations/${o}/reports/dashboard`),
      api<Overview>(`/organizations/${o}/reports/dashboard/overview`).catch(() => null),
      api<Pipeline>(`/organizations/${o}/crm/pipeline`).catch(() => null),
      api<Trend[]>(`/organizations/${o}/reports/enrollment-trend?months=12`).catch(() => []),
      api<Workload>(`/organizations/${o}/reports/workload`).catch(() => null),
      api<{ stats: AttendanceStats }>(`/organizations/${o}/staff-attendance/dashboard`).catch(() => null),
    ])
      .then(([dash, ov, pl, tr, wl, att]) => {
        setData(dash);
        setOverview(ov);
        setPipeline(pl);
        setTrend(tr ?? []);
        setWorkload(wl);
        setAttendance(att?.stats ?? null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Ma’lumotlarni yuklab bo‘lmadi'))
      .finally(() => setLoading(false));
  }, [user, isPlatformAdmin]);

  const firstName = user?.firstName ?? '';
  const today = formatLongDate(new Date());

  /* ---------- platforma ---------- */
  if (isPlatformAdmin) {
    const p = platformKpi;
    return (
      <div className="page-shell page-shell--flow d2">
        <PageHeader
          eyebrow={today}
          title={`${greeting(now.h)}${firstName ? `, ${firstName}` : ''}`}
          description="Platforma bo‘yicha umumiy ko‘rsatkichlar"
          actions={<Link href="/platform/organizations" className="btn btn-primary"><Ico d={I.group} /><span>Maktablar</span></Link>}
          stats={[
            { label: 'Maktablar', value: p ? formatNumber(p.organizations) : <Skel />, tone: 'primary' },
            { label: 'O‘quvchilar', value: p ? formatNumber(p.students) : <Skel />, tone: 'success' },
            { label: 'Sinflar', value: p ? formatNumber(p.groups) : <Skel />, tone: 'warning' },
            { label: 'Jami daromad', value: p ? <>{formatMoneyShort(p.totalRevenue, { currency: false })}<small>so‘m</small></> : <Skel />, tone: 'violet' },
          ]}
        />
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    );
  }

  return <SchoolDashboard {...{ data, overview, pipeline, trend, workload, attendance, loading, error, firstName, today, now, router }} />;
}

function SchoolDashboard({ data, overview, pipeline, trend, workload, attendance, loading, error, firstName, today, now, router }: {
  data: DashboardData | null;
  overview: Overview | null;
  pipeline: Pipeline | null;
  trend: Trend[];
  workload: Workload | null;
  attendance: AttendanceStats | null;
  loading: boolean;
  error: string;
  firstName: string;
  today: string;
  now: ReturnType<typeof nowParts>;
  router: ReturnType<typeof useRouter>;
}) {
  const busy = loading && !data;
  const ops = data?.ops;
  const [ask, setAsk] = useState('');

  /* ---- pipeline bosqichlari ---- */
  const stages = useMemo(() => {
    const total = data?.totalStudents ?? 0;
    const active = pipeline?.active ?? data?.activeStudents ?? 0;
    const enrolled = pipeline?.enrolled ?? Math.max(0, total - active);
    const leads = pipeline?.leads ?? ops?.openLeads ?? 0;
    const graduated = pipeline?.graduated ?? 0;
    const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');
    return [
      { label: 'Arizalar', value: leads, sub: pipeline?.conversionRate != null ? `${pipeline.conversionRate}% konversiya` : 'ochiq arizalar', href: '/crm' },
      { label: 'Qabul qilingan', value: enrolled, sub: 'sinfga yozilgan', href: '/students' },
      { label: 'O‘qimoqda', value: active, sub: `${pct(active, total)} jami o‘quvchidan`, href: '/students' },
      { label: 'Bitirgan', value: graduated, sub: 'bitiruvchilar', href: '/students' },
    ];
  }, [data, pipeline, ops]);

  /* ---- moliya ---- */
  const rev = overview?.revenueTrend ?? [];
  const thisRev = rev[rev.length - 1]?.amount ?? data?.monthlyRevenue ?? 0;
  const prevSame = overview?.revenuePrevMonthSamePeriod ?? 0;
  const debtTotal = overview?.debt.total ?? 0;
  const goal = Math.max(thisRev + debtTotal, 1);
  const goalPct = Math.min(100, Math.round((thisRev / goal) * 100));
  const daysInMonth = new Date(now.y, now.m, 0).getDate();
  const expectedPct = Math.round((now.d / daysInMonth) * 100);
  const forecast = now.d > 0 ? Math.round((thisRev / now.d) * daysInMonth) : thisRev;
  const ahead = goalPct >= expectedPct;
  const delta = prevSame > 0 ? Math.round(((thisRev - prevSame) / prevSame) * 100) : null;

  /* ---- e'tibor talab qiladi ---- */
  const attention: Attention[] = useMemo(() => {
    const a = overview?.attention;
    const list: Attention[] = [];
    if (overview && overview.debt.debtors > 0) list.push({ key: 'debt', icon: I.wallet, tone: 'danger', title: `${formatNumber(overview.debt.debtors)} ta qarzdor o‘quvchi`, sub: `Jami qarz ${formatMoneyShort(overview.debt.total)}`, count: overview.debt.debtors, href: '/payments?tab=debtors', cta: 'Ko‘rish' });
    if (a?.pendingPayments) list.push({ key: 'pending', icon: I.money, tone: 'warning', title: `${a.pendingPayments} ta to‘lov tasdiq kutmoqda`, sub: 'Kassa / onlayn to‘lovlar', count: a.pendingPayments, href: '/payments', cta: 'Tasdiqlash' });
    if (ops?.openLeads) list.push({ key: 'leads', icon: I.chat, tone: 'primary', title: `${ops.openLeads} ta yangi ariza`, sub: 'CRM: javob kutilmoqda', count: ops.openLeads, href: '/crm', cta: 'Javob berish' });
    if (a?.studentsNoGroup) list.push({ key: 'nogroup', icon: I.student, tone: 'warning', title: `${a.studentsNoGroup} ta o‘quvchi sinfsiz`, sub: 'Sinfga biriktirish kerak', count: a.studentsNoGroup, href: '/students', cta: 'Biriktirish' });
    if (ops?.alertsOpen) list.push({ key: 'alerts', icon: I.alert, tone: 'danger', title: `${ops.alertsOpen} ta ochiq ogohlantirish`, sub: 'GPS: tezlik, geozona', count: ops.alertsOpen, href: '/notifications', cta: 'Ko‘rish' });
    if (a?.overdueGroups) list.push({ key: 'groups', icon: I.group, tone: 'info', title: `${a.overdueGroups} ta sinf muddati o‘tgan`, sub: 'Yakunlash yoki uzaytirish', count: a.overdueGroups, href: '/groups', cta: 'Ochish' });
    if (a?.staffWithoutRate) list.push({ key: 'rate', icon: I.user, tone: 'info', title: `${a.staffWithoutRate} ta xodimga stavka kiritilmagan`, sub: 'Ish haqi hisoblanmaydi', count: a.staffWithoutRate, href: '/payroll', cta: 'Kiritish' });
    if (a?.camerasNeedAuth) list.push({ key: 'cam', icon: I.camera, tone: 'warning', title: `${a.camerasNeedAuth} ta kamera parolsiz`, sub: 'Ulanish ma’lumotlari kerak', count: a.camerasNeedAuth, href: '/cameras', cta: 'Sozlash' });
    if (a?.gpsOffline) list.push({ key: 'gps', icon: I.gps, tone: 'warning', title: `${a.gpsOffline} / ${a.gpsTotal} GPS oflayn`, sub: '15 daqiqadan beri signal yo‘q', count: a.gpsOffline, href: '/fleet', cta: 'Xarita' });
    return list;
  }, [overview, ops]);

  /* ---- davomat / yuklama ---- */
  const attScheduled = attendance ? attendance.total - (attendance.noSchedule ?? 0) : 0;
  const teachers = (workload?.teachers ?? []).slice().sort((a, b) => b.weekLessons - a.weekLessons).slice(0, 6);
  const trendPoints = trend.slice(-6).map((t) => ({ label: formatMonthLabel(t.month), value: t.enrollments }));

  const lessons = overview?.todayLessons ?? [];
  const nowMin = now.h * 60 + now.min;
  const toMin = (t: string | null) => (t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : -1);

  const headline = busy
    ? 'Ma’lumotlar yuklanmoqda…'
    : overview
      ? (ahead ? `${cap(UZ_MONTHS[now.m - 1])} tushumi rejadan oldinda` : `${cap(UZ_MONTHS[now.m - 1])} tushumi rejadan biroz ortda`)
      : `Bugun ${ops?.lessonsToday ?? 0} ta dars`;

  const suggestions = [
    { label: 'Qarzdorlar ro‘yxati', href: '/payments?tab=debtors' },
    { label: 'Bugungi davomat', href: '/attendance?view=day' },
    { label: 'Xodimlar keldi-ketdi', href: '/staff-attendance' },
    { label: 'Oylik hisobot', href: '/reports' },
  ];

  return (
    <div className="page-shell page-shell--flow d2">
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
        <defs>
          <linearGradient id="d2-line-grad" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="var(--line-a)" />
            <stop offset="100%" stopColor="var(--line-b)" />
          </linearGradient>
        </defs>
      </svg>
      <PageHeader
        eyebrow={today}
        title={<>{greeting(now.h)}{firstName ? `, ${firstName}` : ''}. <span className="d2-headline">{headline}</span></>}
        description={busy ? ' ' : `${attention.length ? `${attention.length} ta masala qaroringizni kutmoqda` : 'Hammasi joyida'} · bugun ${ops?.lessonsToday ?? 0} ta dars${ops?.attendanceRateToday != null ? ` · davomat ${ops.attendanceRateToday}%` : ''}`}
        actions={(
          <>
            <Link href="/students?new=1" className="btn btn-primary"><Ico d={I.plus} /><span>O‘quvchi</span></Link>
            <Link href="/payments?new=1" className="btn btn-secondary"><Ico d={I.money} /><span>To‘lov</span></Link>
            <Link href="/reports" className="btn btn-secondary"><Ico d={I.report} /><span>Hisobot</span></Link>
          </>
        )}
      />

      {error && <div className="alert alert-error">{error}</div>}

      {/* ---------- O'quvchi oqimi ---------- */}
      <Panel
        className="d2-pipeline"
        title="O‘quvchi oqimi"
        sub="Arizadan bitiruvgacha — bosqichlar bo‘yicha"
        actions={<Link href="/crm" className="btn btn-ghost btn-sm"><span>CRM</span><Ico d={I.arrow} size={14} /></Link>}
      >
        {busy ? <div className="d2-skel-block" /> : <PipelineFunnel stages={stages} />}
      </Panel>

      {/* ---------- Tezkor so'rov ---------- */}
      <form
        className="d2-ask"
        onSubmit={(e) => {
          e.preventDefault();
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true }));
        }}
      >
        <span className="d2-ask__icon"><Ico d={I.spark} size={18} /></span>
        <input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Nima kerak? Masalan: “qarzdorlar”, “5-A sinf”, “Karimov”" onFocus={(e) => { e.currentTarget.blur(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true })); }} aria-label="Tezkor qidiruv" />
        <div className="d2-ask__chips">
          {suggestions.map((s) => (
            <button key={s.href} type="button" className="d2-chip" onClick={() => router.push(s.href)}>{s.label}</button>
          ))}
        </div>
      </form>

      {/* ---------- Moliya + kalendar ---------- */}
      <div className="d2-grid">
        <Panel
          className="d2-goal"
          title={`${cap(UZ_MONTHS[now.m - 1])} tushumi`}
          sub={`${now.d}-${UZ_MONTHS[now.m - 1].toLowerCase()} holatiga`}
          actions={<Link href="/payments" className="btn btn-ghost btn-sm"><span>To‘lovlar</span><Ico d={I.arrow} size={14} /></Link>}
        >
          {busy ? <Skel w={220} h={40} /> : (
            <>
              <div className="d2-goal__top">
                <div className="d2-goal__value">{formatMoneyShort(thisRev, { currency: false })}<small> so‘m</small></div>
                {delta != null && <span className={`chip ${delta >= 0 ? 'chip--success' : 'chip--danger'}`}>{delta >= 0 ? '↑' : '↓'} {Math.abs(delta)}% o‘tgan oyga</span>}
              </div>
              <div className="d2-goal__meta">
                Kutilgan jami {formatMoneyShort(goal, { currency: false })} so‘m · {goalPct}% yig‘ildi · oy {expectedPct}% o‘tdi
              </div>
              <div className="d2-progress" role="progressbar" aria-valuenow={goalPct} aria-valuemin={0} aria-valuemax={100}>
                <span className="d2-progress__fill" style={{ width: `${goalPct}%` }} />
                <span className="d2-progress__mark" style={{ left: `${expectedPct}%` }} title="Kutilgan holat" />
              </div>
              <div className="d2-progress__legend">
                <span>Bugungacha kutilgan</span>
                <span>Qarz qoldig‘i {formatMoneyShort(debtTotal, { currency: false })}</span>
              </div>
              <div className="d2-goal__foot">
                <div>
                  <span>Oy oxirigacha prognoz</span>
                  <strong>{formatMoneyShort(forecast, { currency: false })} so‘m</strong>
                </div>
                <div>
                  <span>Qarzdorlar</span>
                  <strong>{formatNumber(overview?.debt.debtors ?? 0)} ta</strong>
                </div>
                <div>
                  <span>Tasdiq kutmoqda</span>
                  <strong>{formatNumber(overview?.pendingPayments ?? 0)} ta</strong>
                </div>
              </div>
              {rev.length > 1 && (
                <div className="d2-bars" aria-label="Oylik tushum">
                  {(() => {
                    const mx = Math.max(1, ...rev.map((r) => r.amount));
                    return rev.map((r, i) => (
                      <div key={r.month} className={`d2-bars__col${i === rev.length - 1 ? ' is-current' : ''}`} title={`${formatMonthLabel(r.month)}: ${formatMoneyShort(r.amount)}`}>
                        <span className="d2-bars__bar" style={{ height: `${Math.max(4, (r.amount / mx) * 100)}%` }} />
                        <span className="d2-bars__label">{formatMonthLabel(r.month)}</span>
                      </div>
                    ));
                  })()}
                </div>
              )}
            </>
          )}
        </Panel>

        <Panel className="d2-calendar" title="Kalendar" sub={`Bugun ${lessons.length || ops?.lessonsToday || 0} ta dars`}>
          <MiniCalendar y={now.y} m={now.m} d={now.d} />
          <div className="d2-today">
            <div className="d2-today__row">
              <span className="d2-today__dot d2-today__dot--success" />
              <span>Xodimlar ishda</span>
              <strong>{attendance ? (attScheduled > 0 ? `${attendance.atWork} / ${attScheduled}` : 'Smena yo‘q') : '—'}</strong>
            </div>
            <div className="d2-today__row">
              <span className="d2-today__dot d2-today__dot--warning" />
              <span>Kechikkan</span>
              <strong>{attendance?.late ?? 0}</strong>
            </div>
            <div className="d2-today__row">
              <span className="d2-today__dot d2-today__dot--primary" />
              <span>O‘quvchi davomati</span>
              <strong>{ops?.attendanceRateToday != null ? `${ops.attendanceRateToday}%` : '—'}</strong>
            </div>
          </div>
        </Panel>
      </div>

      {/* ---------- Qaroringizni kutmoqda ---------- */}
      <Panel
        title="Qaroringizni kutmoqda"
        sub={attention.length ? `${attention.length} ta masala` : 'Hozircha hech narsa yo‘q'}
        flush
      >
        {busy ? <div className="d2-skel-block" style={{ margin: '0 18px 18px' }} /> : attention.length === 0 ? (
          <div className="d2-allgood"><span><Ico d={I.check} size={20} /></span>Hammasi joyida — e’tibor talab qiladigan masala yo‘q.</div>
        ) : (
          <div className="d2-decisions">
            {attention.map((a) => (
              <Link key={a.key} href={a.href} prefetch={false} className={`d2-decision d2-decision--${a.tone}`}>
                <span className="d2-decision__icon"><Ico d={a.icon} size={17} /></span>
                <span className="d2-decision__text">
                  <strong>{a.title}</strong>
                  <small>{a.sub}</small>
                </span>
                <span className="d2-decision__cta">{a.cta} <Ico d={I.arrow} size={14} /></span>
              </Link>
            ))}
          </div>
        )}
      </Panel>

      {/* ---------- Bugungi darslar + oxirgi to'lovlar ---------- */}
      <div className="grid-2">
        <Panel title="Bugungi darslar" sub={lessons.length ? `${lessons.length} ta dars` : 'Jadvalda dars yo‘q'} actions={<Link href="/timetable" className="btn btn-ghost btn-sm"><span>Jadval</span><Ico d={I.arrow} size={14} /></Link>} flush>
          {lessons.length === 0 ? <div className="d2-empty">{busy ? 'Yuklanmoqda…' : 'Bugun dars rejalashtirilmagan'}</div> : (
            <ol className="d2-timeline">
              {lessons.map((l) => {
                const s = toMin(l.startTime);
                const e = toMin(l.endTime);
                const state = s >= 0 && e >= 0 ? (nowMin >= e ? 'done' : nowMin >= s ? 'live' : 'next') : 'next';
                return (
                  <li key={l.id} className={`d2-lesson is-${state}`}>
                    <span className="d2-lesson__time">{l.startTime ?? `${l.periodNumber}-dars`}<small>{l.endTime ?? ''}</small></span>
                    <span className="d2-lesson__rail" aria-hidden />
                    <span className="d2-lesson__body">
                      <strong>{l.subjectName} <em>{l.groupName}</em></strong>
                      <small>{[l.teacherName ? formatPersonName(l.teacherName) : 'O‘qituvchisiz', l.roomName].filter(Boolean).join(' · ')}</small>
                    </span>
                    {state === 'live' && <span className="chip chip--success">Hozir</span>}
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>

        <Panel title="Oxirgi to‘lovlar" sub="Tasdiqlangan tushumlar" actions={<Link href="/payments" className="btn btn-ghost btn-sm"><span>Barchasi</span><Ico d={I.arrow} size={14} /></Link>} flush>
          {(overview?.recentPayments ?? []).length === 0 ? <div className="d2-empty">{busy ? 'Yuklanmoqda…' : overview ? 'To‘lovlar yo‘q' : 'Moliya ma’lumotini ko‘rish huquqi yo‘q'}</div> : (
            <ul className="d2-list">
              {overview!.recentPayments.map((p) => {
                const name = p.studentName ? formatPersonName(p.studentName) : 'O‘quvchi';
                return (
                  <li key={p.id} className="d2-list__row">
                    <span className="d2-avatar">{name.split(/\s+/).map((w) => w.charAt(0)).slice(0, 2).join('')}</span>
                    <span className="d2-list__text">
                      <strong>{name}</strong>
                      <small>{p.provider ? providerLabel(p.provider) : 'To‘lov'}{p.paidAt ? ` · ${new Date(p.paidAt).toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit' })}` : ''}</small>
                    </span>
                    <span className="d2-list__amount">+{formatMoneyShort(p.amount, { currency: false })}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      {/* ---------- Qabul dinamikasi + yuklama ---------- */}
      <div className="grid-main-side d2-pair">
        <Panel title="Qabul dinamikasi" sub="Oxirgi 6 oyda sinflarga yozilganlar">
          <StatRow stats={[
            { label: 'Jami', value: busy ? <Skel /> : formatNumber(trend.slice(-6).reduce((s, t) => s + t.enrollments, 0)), tone: 'primary' },
            { label: 'Shu oy', value: busy ? <Skel /> : formatNumber(data?.recentEnrollments ?? 0), tone: 'success' },
            { label: 'Faol sinflar', value: busy ? <Skel /> : formatNumber(data?.totalGroups ?? 0), tone: 'violet' },
          ]} />
          <div className="d2-chart">
            {busy ? <div className="d2-skel-block" /> : <AreaLineChart points={trendPoints} color="var(--line-a)" height={190} />}
          </div>
        </Panel>

        <Panel title="O‘qituvchilar yuklamasi" sub="Haftalik darslar" actions={<Link href="/staff" className="btn btn-ghost btn-sm"><span>Xodimlar</span><Ico d={I.arrow} size={14} /></Link>}>
          {teachers.length === 0 ? <div className="d2-empty">{busy ? 'Yuklanmoqda…' : 'Ma’lumot yo‘q'}</div> : (
            <ul className="d2-load">
              {teachers.map((t, i) => {
                const name = formatPersonName(`${t.lastName} ${t.firstName}`);
                const pct = Math.min(100, t.utilizationPct || 0);
                return (
                  <li key={i}>
                    <span className="d2-avatar d2-avatar--sm">{name.split(/\s+/).map((w) => w.charAt(0)).slice(0, 2).join('')}</span>
                    <span className="d2-load__name">{name}<small>{t.todayLessons} bugun · {t.weekLessons} hafta</small></span>
                    <span className="d2-load__bar"><span style={{ width: `${pct}%` }} className={pct >= 80 ? 'is-busy' : ''} /></span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

export type { ReactNode };
