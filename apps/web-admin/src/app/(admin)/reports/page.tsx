'use client';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { PageHeader, Panel, type HeaderStat, type HeaderTab } from '@/components/ui/PageHeader';
import { PeriodRange } from '@/components/ui/MonthSwitcher';
import { AreaLineChart, DonutChart, formatMonthLabel, formatSom } from '@/components/charts/Charts';
import { useBranchContext } from '@/lib/branch-context';
import { statusLabel } from '@/lib/status-labels';
import { downloadXlsx, formatDate, formatDateTime, formatMonthUz, localMonthValue, monthRange } from '@/lib/csv';
import { formatMoney } from '@/lib/format';
import { ToolbarDownloadButton } from '@/components/ui/ToolbarIcons';
import '../payments/payments2.css';
import './reports2.css';

type TabId = 'overview' | 'finance' | 'students' | 'attendance' | 'teachers' | 'transport' | 'crm';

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
    enrollments: Array<{ id: string; firstName: string; lastName: string; phone: string; status: string; enrolledAt: string | null; groupName: string | null }>;
  };
  lessons: {
    summary: { total: number; present: number; late: number; absent: number; excused: number };
    rows: Array<{ id: string; date: string; periodNumber: number; groupName: string; subjectName: string; topic: string | null; teacherName: string | null; present: number; absent: number }>;
  };
  crm: {
    byStatus: Array<{ status: string; count: number }>;
    leads: Array<{ id: string; firstName: string; lastName: string; phone: string; status: string; source: string | null; createdAt: string }>;
  };
  enrollmentTrend: Array<{ month: string; enrollments: number }>;
  teachers: Array<{ firstName: string; lastName: string; role: string; weeklyLessons: number; lessonsHeld30d: number; attendanceMarked30d: number }>;
  workload: { teachers: Array<{ firstName: string; lastName: string; todayLessons: number; weekLessons: number; utilizationPct: number }> } | null;
  gps: {
    summary: { activeStaff: number; totalDistanceKm: number; inVehicleDistanceKm: number; gpsOnline: number; vehiclesActive: number; alertsTotal: number; alertsOpen: number; speedingEvents: number; offRouteEvents: number; fuelVisits: number };
    staff: Array<{ id: string; firstName: string; lastName: string; role: string; distanceKm: number; inVehicleDistanceKm: number; maxSpeedKmh: number; avgSpeedKmh: number | null; inVehicleMinutes: number; speedingCount: number; offRouteCount: number; fuelVisitCount: number; activeDays?: number }>;
  } | null;
}

interface FinanceMonth {
  month: string;
  billed: number;
  collected: number;
  income: number;
  expenses: number;
  net: number;
  byProvider: Record<string, number>;
  byCategory: Record<string, number>;
}

const TAB_LIST: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'Umumiy' },
  { id: 'finance', label: 'Moliya' },
  { id: 'students', label: 'O‘quvchilar' },
  { id: 'attendance', label: 'Davomat' },
  { id: 'teachers', label: 'O‘qituvchilar' },
  { id: 'transport', label: 'Transport' },
  { id: 'crm', label: 'Qabul (CRM)' },
];

const PROVIDER_LABELS: Record<string, string> = { CASH: 'Naqd', CARD: 'Karta', PAYME: 'Payme', CLICK: 'Click', UZUM: 'Uzum', UZUM_NASIYA: 'Uzum Nasiya' };
const CATEGORY_LABELS: Record<string, string> = { SALARY: 'Ish haqi', RENT: 'Ijara', UTILITIES: 'Kommunal', FUEL: 'Yoqilg‘i', MAINTENANCE: 'Ta’mir / xizmat', OFFICE: 'Ofis', MARKETING: 'Reklama', TAX: 'Soliq', OTHER: 'Boshqa' };
const STATUS_COLORS = ['#2563eb', '#059669', '#d97706', '#0d9488', '#7c3aed', '#ea580c', '#64748b'];

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const fullName = (p: { firstName: string; lastName: string }) => `${p.lastName} ${p.firstName}`.trim();

export default function ReportsPage() {
  const user = getUser();
  const orgId = user?.organizationId;
  const { activeBranchId } = useBranchContext();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<TabId>(() => {
    const t = searchParams.get('tab') as TabId | null;
    return t && TAB_LIST.some((x) => x.id === t) ? t : 'overview';
  });
  /** Kunlar oralig'i (YYYY-MM-DD), standart — joriy oy. */
  const [range, setRange] = useState(() => monthRange(localMonthValue()));
  const { from, to } = range;
  const month = to.slice(0, 7);
  const periodLabel = `${formatDate(from)} – ${formatDate(to)}`;
  const [data, setData] = useState<FullReport | null>(null);
  const [finance, setFinance] = useState<FinanceMonth[] | null>(null);
  const [cur, setCur] = useState<Omit<FinanceMonth, 'month'> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    if (!orgId) return;
    setLoading(true);
    setError('');
    Promise.all([
      api<FullReport>(`/organizations/${orgId}/reports/full?from=${from}&to=${to}`),
      api<{ months: FinanceMonth[]; period: Omit<FinanceMonth, 'month'> | null }>(`/organizations/${orgId}/reports/finance?to=${month}&months=6&periodFrom=${from}&periodTo=${to}${activeBranchId ? `&branchId=${encodeURIComponent(activeBranchId)}` : ''}`).catch(() => null),
    ])
      .then(([full, fin]) => { setData(full); setFinance(fin?.months ?? null); setCur(fin?.period ?? null); })
      .catch((e) => setError(e instanceof Error ? e.message : 'Hisobot yuklanmadi'))
      .finally(() => setLoading(false));
  }, [orgId, from, to, month, activeBranchId]);

  useEffect(() => { load(); }, [load]);

  // ---------- hosilalar ----------

  const classAttendance = useMemo(() => {
    const map = new Map<string, { name: string; lessons: number; present: number; absent: number }>();
    for (const r of data?.lessons.rows ?? []) {
      const g = map.get(r.groupName) ?? { name: r.groupName, lessons: 0, present: 0, absent: 0 };
      g.lessons += 1;
      g.present += r.present;
      g.absent += r.absent;
      map.set(r.groupName, g);
    }
    return [...map.values()].map((g) => ({ ...g, rate: pct(g.present, g.present + g.absent) })).sort((a, b) => a.rate - b.rate);
  }, [data]);

  const teacherRows = useMemo(() => (data?.teachers ?? []).map((t) => {
    const wl = data?.workload?.teachers.find((w) => w.firstName === t.firstName && w.lastName === t.lastName);
    return { name: fullName(t), weekly: t.weeklyLessons, today: wl?.todayLessons ?? 0, util: wl?.utilizationPct ?? 0, held: t.lessonsHeld30d, marked: t.attendanceMarked30d };
  }).sort((a, b) => b.weekly - a.weekly), [data]);
  const maxWeekly = Math.max(1, ...teacherRows.map((t) => t.weekly));

  const crmSources = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of data?.crm.leads ?? []) map.set(l.source || 'Ko‘rsatilmagan', (map.get(l.source || 'Ko‘rsatilmagan') ?? 0) + 1);
    return [...map.entries()].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count);
  }, [data]);
  const crmEnrolled = data?.crm.byStatus.find((s) => s.status === 'ENROLLED')?.count ?? 0;
  const crmTotal = data?.crm.leads.length ?? 0;

  function exportCurrent() {
    if (!data) return;
    const stamp = `${from}_${to}`;
    switch (tab) {
      case 'finance':
        downloadXlsx(`moliya_${stamp}`, ['Oy', 'Hisoblangan', "Yig'ildi (hisob)", 'Kassaga tushgan', 'Chiqim', 'Sof natija'],
          (finance ?? []).map((m) => [formatMonthUz(m.month), Math.round(m.billed), Math.round(m.collected), Math.round(m.income), Math.round(m.expenses), Math.round(m.net)]));
        break;
      case 'students':
        downloadXlsx(`qabul_${stamp}`, ["O'quvchi", 'Telefon', 'Holat', 'Sinf', 'Qabul sanasi'],
          data.students.enrollments.map((s) => [fullName(s), s.phone, statusLabel(s.status), s.groupName ?? '', formatDate(s.enrolledAt)]));
        break;
      case 'attendance':
        downloadXlsx(`davomat-sinflar_${stamp}`, ['Sinf', 'Darslar', 'Keldi', 'Kelmadi', 'Davomat %'],
          classAttendance.map((c) => [c.name, c.lessons, c.present, c.absent, c.rate]));
        break;
      case 'teachers':
        downloadXlsx(`oqituvchilar_${stamp}`, ["O'qituvchi", 'Haftalik soat', 'Bugun', 'Yuklama %', "O'tilgan (30 kun)", 'Davomat belgilangan (30 kun)'],
          teacherRows.map((t) => [t.name, t.weekly, t.today, t.util, t.held, t.marked]));
        break;
      case 'transport':
        downloadXlsx(`transport_${stamp}`, ['Xodim', 'Faol kun', 'Masofa km', 'Avtobusda km', 'Eng yuqori tezlik', 'Tezlik buzish', 'Marshrutdan chiqish', 'Yoqilg‘i quyish'],
          (data.gps?.staff ?? []).map((s) => [fullName(s), s.activeDays ?? '', s.distanceKm, s.inVehicleDistanceKm, s.maxSpeedKmh, s.speedingCount, s.offRouteCount, s.fuelVisitCount]));
        break;
      case 'crm':
        downloadXlsx(`crm_${stamp}`, ['Ism', 'Telefon', 'Holat', 'Manba', 'Sana'],
          data.crm.leads.map((l) => [fullName(l), l.phone, statusLabel(l.status), l.source ?? '', formatDateTime(l.createdAt)]));
        break;
      default: {
        const o = data.overview;
        downloadXlsx(`umumiy_${stamp}`, ["Ko'rsatkich", 'Qiymat'], [
          ['Kirim', cur?.income ?? o.revenueInPeriod],
          ['Chiqim', cur?.expenses ?? ''],
          ['Sof natija', cur?.net ?? ''],
          ["O'quvchilar jami", o.studentsTotal],
          ["O'qimoqda", o.studentsActive],
          ['Yangi qabul', o.enrollmentsInPeriod],
          ['Davomat %', o.attendanceRate ?? ''],
          ["O'tilgan darslar", o.lessonsHeld],
          ['CRM lidlar', o.crmLeadsInPeriod],
        ]);
      }
    }
  }

  // ---------- sarlavha statistikasi (tabga qarab) ----------
  const stats: HeaderStat[] = useMemo(() => {
    if (!data) return [];
    const o = data.overview;
    const L = data.lessons.summary;
    switch (tab) {
      case 'finance':
        if (!cur) return [];
        return [
          { label: 'Kirim', value: formatSom(cur.income), hint: 'kassaga tushgan', tone: 'success' },
          { label: 'Chiqim', value: formatSom(cur.expenses), hint: 'barcha xarajatlar', tone: 'danger' },
          { label: 'Sof natija', value: formatSom(cur.net), hint: 'kirim − chiqim', tone: cur.net < 0 ? 'danger' : 'primary' },
          { label: 'Yig‘ilish', value: `${pct(cur.collected, cur.billed)}%`, hint: `${formatSom(cur.collected)} / ${formatSom(cur.billed)}`, tone: 'warning' },
        ];
      case 'students':
        return [
          { label: 'Jami o‘quvchi', value: o.studentsTotal, hint: `${o.studentsActive} ta o‘qimoqda`, tone: 'primary' },
          { label: 'Yangi qabul', value: o.enrollmentsInPeriod, hint: periodLabel, tone: 'success' },
          ...data.students.byStatus.slice(0, 3).map((s, i) => ({ label: statusLabel(s.status), value: s.count, tone: (['info', 'warning', 'neutral'] as const)[i] })),
        ];
      case 'attendance':
        return [
          { label: 'Davomat', value: o.attendanceRate == null ? '—' : `${o.attendanceRate}%`, hint: `${L.total} ta dars`, tone: 'primary' },
          { label: 'Keldi', value: L.present, tone: 'success' },
          { label: 'Kechikdi', value: L.late, tone: 'warning' },
          { label: 'Kelmadi', value: L.absent, tone: 'danger' },
          { label: 'Sababli', value: L.excused, tone: 'neutral' },
        ];
      case 'teachers':
        return [
          { label: 'O‘qituvchilar', value: teacherRows.length, tone: 'primary' },
          { label: 'Haftalik soat', value: teacherRows.reduce((s, t) => s + t.weekly, 0), hint: 'jadval bo‘yicha', tone: 'info' },
          { label: 'O‘tilgan darslar', value: teacherRows.reduce((s, t) => s + t.held, 0), hint: 'so‘nggi 30 kun', tone: 'success' },
        ];
      case 'transport': {
        const s = data.gps?.summary;
        if (!s) return [];
        return [
          { label: 'Bosib o‘tilgan', value: `${s.totalDistanceKm} km`, hint: `avtobusda ${s.inVehicleDistanceKm} km`, tone: 'primary' },
          { label: 'GPS onlayn', value: `${s.gpsOnline} / ${s.vehiclesActive}`, hint: 'avtobus', tone: 'success' },
          { label: 'Tezlik buzish', value: s.speedingEvents, tone: s.speedingEvents ? 'danger' : 'neutral' },
          { label: 'Marshrutdan chiqish', value: s.offRouteEvents, tone: s.offRouteEvents ? 'warning' : 'neutral' },
          { label: 'Ochiq ogohlantirish', value: `${s.alertsOpen} / ${s.alertsTotal}`, tone: s.alertsOpen ? 'danger' : 'neutral' },
        ];
      }
      case 'crm':
        return [
          { label: 'Yangi arizalar', value: crmTotal, hint: periodLabel, tone: 'primary' },
          { label: 'O‘qishga yozildi', value: crmEnrolled, hint: `konversiya ${pct(crmEnrolled, crmTotal)}%`, tone: 'success' },
          { label: 'Asosiy manba', value: crmSources[0]?.source ?? '—', hint: crmSources[0] ? `${crmSources[0].count} ta ariza` : undefined, tone: 'info' },
        ];
      default:
        return [];
    }
  }, [data, tab, cur, periodLabel, teacherRows, crmTotal, crmEnrolled, crmSources]);

  const tabs: HeaderTab<TabId>[] = TAB_LIST.map((t) => ({ value: t.id, label: t.label }));

  return (
    <div className="page-shell page-shell--flow rpt2">
      <PageHeader<TabId>
        title="Hisobotlar"
        description={data ? `${periodLabel} · yangilangan ${formatDateTime(data.generatedAt)}` : 'Maktab faoliyati bo‘yicha hisobotlar'}
        actions={(
          <>
            <PeriodRange value={range} onChange={setRange} />
            <ToolbarDownloadButton label="Excelga yuklab olish" onClick={exportCurrent} disabled={!data || loading} />
          </>
        )}
        stats={stats}
        tabs={tabs}
        tab={tab}
        onTab={setTab}
      />

      {loading && !data && <div className="rpt2-empty">Hisobot yuklanmoqda…</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {data && tab === 'overview' && (
        <div className="rpt2-stack">
          <div className="rpt-cards">
            <ReportCard title="Moliya" tone="primary" onOpen={() => setTab('finance')}
              value={cur ? formatSom(cur.net) : formatSom(data.overview.revenueInPeriod)}
              valueLabel={cur ? 'sof natija' : 'kirim'}
              lines={cur ? [`Kirim ${formatSom(cur.income)}`, `Chiqim ${formatSom(cur.expenses)}`] : [`${data.overview.paymentsCount} ta to‘lov`]}
              bad={!!cur && cur.net < 0} />
            <ReportCard title="O‘quvchilar" tone="info" onOpen={() => setTab('students')}
              value={String(data.overview.studentsTotal)} valueLabel="jami"
              lines={[`${data.overview.studentsActive} ta o‘qimoqda`, `${data.overview.enrollmentsInPeriod} ta yangi qabul`]} />
            <ReportCard title="Davomat" tone="success" onOpen={() => setTab('attendance')}
              value={data.overview.attendanceRate == null ? '—' : `${data.overview.attendanceRate}%`} valueLabel="o‘rtacha"
              lines={[`${data.lessons.summary.total} ta dars`, classAttendance[0] ? `Eng past: ${classAttendance[0].name} · ${classAttendance[0].rate}%` : 'Maʼlumot yo‘q']}
              bad={(data.overview.attendanceRate ?? 100) < 80} />
            <ReportCard title="O‘qituvchilar" tone="violet" onOpen={() => setTab('teachers')}
              value={String(teacherRows.length)} valueLabel="nafar"
              lines={[`${teacherRows.reduce((s, t) => s + t.weekly, 0)} soat haftasiga`, `${teacherRows.reduce((s, t) => s + t.held, 0)} dars o‘tildi (30 kun)`]} />
            <ReportCard title="Transport" tone="warning" onOpen={() => setTab('transport')}
              value={data.gps ? `${data.gps.summary.totalDistanceKm} km` : '—'} valueLabel="masofa"
              lines={data.gps ? [`${data.gps.summary.vehiclesActive} ta faol avtobus`, `${data.gps.summary.alertsOpen} ta ochiq ogohlantirish`] : ['GPS maʼlumoti yo‘q']}
              bad={!!data.gps?.summary.alertsOpen} />
            <ReportCard title="Qabul (CRM)" tone="neutral" onOpen={() => setTab('crm')}
              value={String(crmTotal)} valueLabel="ariza"
              lines={[`${crmEnrolled} ta yozildi`, `konversiya ${pct(crmEnrolled, crmTotal)}%`]} />
          </div>
          {finance && (
            <Panel title="Kirim va chiqim" sub={`${formatMonthUz(month)} gacha so‘nggi 6 oy`} actions={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab('finance')}>Batafsil →</button>}>
              <PairBars months={finance} />
            </Panel>
          )}
        </div>
      )}

      {data && tab === 'finance' && (
        finance ? (
          <div className="rpt2-stack">
            <Panel title="Kirim va chiqim" sub={`${formatMonthUz(month)} gacha so‘nggi 6 oy · yashil — kirim, qizil — chiqim`}>
              <PairBars months={finance} />
            </Panel>
            <Panel flush title="Oylar kesimida" sub="Hisoblangan — o‘quvchilarga yozilgan oylik to‘lov; kassaga tushgan — haqiqatda olingan pul">
              <ReportTable
                numeric={[1, 2, 3, 4, 5, 6]}
                headers={['Oy', 'Hisoblangan', 'Yig‘ildi', 'Yig‘ilish', 'Kassaga tushgan', 'Chiqim', 'Sof natija']}
                rows={[...finance].reverse().map((m) => [
                  formatMonthUz(m.month),
                  formatMoney(m.billed),
                  formatMoney(m.collected),
                  m.billed ? `${pct(m.collected, m.billed)}%` : '—',
                  formatMoney(m.income),
                  formatMoney(m.expenses),
                  <span key="n" className={m.net < 0 ? 'pay-debt' : 'rpt-good'}>{formatMoney(m.net)}</span>,
                ])}
              />
            </Panel>
            {cur && (
              <div className="grid-2">
                <Panel title="Kirim — to‘lov usuli" sub={periodLabel}>
                  <ShareList total={cur.income} items={Object.entries(cur.byProvider).map(([k, v]) => ({ label: PROVIDER_LABELS[k] ?? k, value: v }))} color="var(--success)" />
                </Panel>
                <Panel title="Chiqim — kategoriya" sub={periodLabel}>
                  <ShareList total={cur.expenses} items={Object.entries(cur.byCategory).map(([k, v]) => ({ label: CATEGORY_LABELS[k] ?? k, value: v }))} color="var(--danger)" />
                </Panel>
              </div>
            )}
          </div>
        ) : <Panel><div className="rpt2-empty">Moliya maʼlumotini ko‘rish uchun ruxsat yo‘q</div></Panel>
      )}

      {data && tab === 'students' && (
        <div className="rpt2-stack">
          <div className="grid-main-side">
            <Panel title="Qabul trendi" sub="har oyda yangi o‘quvchilar">
              <AreaLineChart points={data.enrollmentTrend.map((t) => ({ label: formatMonthLabel(t.month), value: t.enrollments }))} height={190} />
            </Panel>
            <Panel title="Holat bo‘yicha" sub="joriy baza">
              {data.students.byStatus.length ? (
                <DonutChart centerValue={String(data.overview.studentsTotal)} centerLabel="jami" slices={data.students.byStatus.map((s, i) => ({ label: statusLabel(s.status), value: s.count, color: STATUS_COLORS[i % STATUS_COLORS.length] }))} />
              ) : <div className="rpt2-empty">Maʼlumot yo‘q</div>}
            </Panel>
          </div>
          <Panel flush className="rpt2-fill" title={`${periodLabel} qabul qilinganlar`} sub={`${data.students.enrollments.length} ta o‘quvchi`}>
            <ReportTable
              empty="Bu oyda yangi qabul yo‘q"
              headers={['O‘quvchi', 'Telefon', 'Sinf', 'Holat', 'Qabul sanasi']}
              rows={data.students.enrollments.map((s) => [fullName(s), s.phone, s.groupName ?? '—', statusLabel(s.status), formatDate(s.enrolledAt)])}
            />
          </Panel>
        </div>
      )}

      {data && tab === 'attendance' && (
        <div className="grid-main-side rpt2-fill-grid">
          <Panel flush className="rpt2-fill" title="Sinflar reytingi" sub="eng past davomat tepada — e’tibor kerak bo‘lgan sinflar">
            <ReportTable
              empty="Bu oyda davomat belgilangan dars yo‘q"
              numeric={[1, 2, 3]}
              headers={['Sinf', 'Darslar', 'Keldi', 'Kelmadi', 'Davomat']}
              rows={classAttendance.map((c) => [c.name, c.lessons, c.present, c.absent, <RateBar key="r" value={c.rate} />])}
            />
          </Panel>
          <Panel flush className="rpt2-fill" title="O‘tilgan darslar" sub={`${data.lessons.rows.length} ta`}>
            <ReportTable
              empty="Dars yo‘q"
              numeric={[3, 4]}
              headers={['Sana', 'Sinf', 'Fan', 'Keldi', 'Kelmadi']}
              rows={data.lessons.rows.map((r) => [`${formatDate(r.date)} · ${r.periodNumber}`, r.groupName, r.subjectName, r.present, r.absent])}
            />
          </Panel>
        </div>
      )}

      {data && tab === 'teachers' && (
        <Panel flush className="rpt2-fill" title="O‘qituvchilar yuklamasi" sub="haftalik jadval soati bo‘yicha saralangan">
          <ReportTable
            empty="O‘qituvchi yo‘q"
            numeric={[2, 3, 4, 5]}
            headers={['O‘qituvchi', 'Haftalik soat', 'Bugun', 'Yuklama', 'O‘tilgan (30 kun)', 'Davomat belgilagan (30 kun)']}
            rows={teacherRows.map((t) => [
              t.name,
              <span key="w" className="rpt-inline-bar"><span><span style={{ width: `${pct(t.weekly, maxWeekly)}%` }} /></span><b>{t.weekly}</b></span>,
              t.today,
              `${t.util}%`,
              t.held,
              t.marked,
            ])}
          />
        </Panel>
      )}

      {data && tab === 'transport' && (
        data.gps ? (
          <Panel flush className="rpt2-fill" title="Haydovchi va xodimlar harakati" sub="GPS bo‘yicha, eng ko‘p masofa tepada">
            <ReportTable
              empty="Bu oyda GPS harakati yo‘q"
              numeric={[1, 2, 3, 4, 5, 6, 7]}
              headers={['Xodim', 'Faol kun', 'Masofa, km', 'Avtobusda, km', 'Eng yuqori tezlik', 'Tezlik buzish', 'Marshrutdan chiqish', 'Yoqilg‘i quyish']}
              rows={[...data.gps.staff].sort((a, b) => b.distanceKm - a.distanceKm).map((s) => [
                fullName(s),
                s.activeDays ?? '—',
                s.distanceKm,
                s.inVehicleDistanceKm,
                `${s.maxSpeedKmh} km/soat`,
                s.speedingCount ? <span key="sp" className="pay-debt">{s.speedingCount}</span> : 0,
                s.offRouteCount,
                s.fuelVisitCount,
              ])}
            />
          </Panel>
        ) : <Panel><div className="rpt2-empty">GPS maʼlumoti yo‘q</div></Panel>
      )}

      {data && tab === 'crm' && (
        <div className="rpt2-stack">
          <div className="grid-2">
            <Panel title="Arizalar holati" sub="voronka">
              <ShareList total={data.crm.byStatus.reduce((s, x) => s + x.count, 0)} items={data.crm.byStatus.map((s) => ({ label: statusLabel(s.status), value: s.count }))} color="var(--primary)" plain />
            </Panel>
            <Panel title="Qayerdan kelgan" sub="manba bo‘yicha">
              <ShareList total={crmTotal} items={crmSources.map((s) => ({ label: s.source, value: s.count }))} color="var(--info, #0ea5e9)" plain />
            </Panel>
          </div>
          <Panel flush className="rpt2-fill" title={`${periodLabel} arizalari`} sub={`${crmTotal} ta`}>
            <ReportTable
              empty="Bu oyda ariza yo‘q"
              headers={['Ism', 'Telefon', 'Holat', 'Manba', 'Sana']}
              rows={data.crm.leads.map((l) => [fullName(l), l.phone, statusLabel(l.status), l.source ?? '—', formatDateTime(l.createdAt)])}
            />
          </Panel>
        </div>
      )}
    </div>
  );
}

function ReportCard({ title, value, valueLabel, lines, tone, bad, onOpen }: {
  title: string; value: string; valueLabel: string; lines: string[]; tone: string; bad?: boolean; onOpen: () => void;
}) {
  return (
    <button type="button" className={`rpt-card rpt-card--${tone}${bad ? ' is-bad' : ''}`} onClick={onOpen}>
      <span className="rpt-card__head">
        <span className="rpt-card__dot" aria-hidden />
        <span className="rpt-card__title">{title}</span>
        <svg className="rpt-card__go" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
      </span>
      <span className="rpt-card__value">{value}<small>{valueLabel}</small></span>
      <span className="rpt-card__lines">{lines.map((l) => <span key={l}>{l}</span>)}</span>
    </button>
  );
}

function PairBars({ months }: { months: FinanceMonth[] }) {
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.expenses]));
  return (
    <div className="rpt-pairs">
      {months.map((m) => (
        <div key={m.month} className="rpt-pairs__col" title={`${formatMonthUz(m.month)}: kirim ${formatMoney(m.income)}, chiqim ${formatMoney(m.expenses)}, sof ${formatMoney(m.net)}`}>
          <span className={`rpt-pairs__net${m.net < 0 ? ' is-bad' : ''}`}>{formatSom(m.net)}</span>
          <div className="rpt-pairs__bars">
            <span className="rpt-pairs__in" style={{ height: `${(m.income / max) * 100}%` }} />
            <span className="rpt-pairs__out" style={{ height: `${(m.expenses / max) * 100}%` }} />
          </div>
          <span className="rpt-pairs__label">{formatMonthLabel(m.month)}</span>
        </div>
      ))}
    </div>
  );
}

function ShareList({ items, total, color, plain }: { items: Array<{ label: string; value: number }>; total: number; color: string; plain?: boolean }) {
  const sorted = [...items].filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  if (!sorted.length) return <div className="rpt2-empty">Maʼlumot yo‘q</div>;
  return (
    <ul className="rpt-share">
      {sorted.map((i) => {
        const share = pct(i.value, total);
        return (
          <li key={i.label}>
            <span className="rpt-share__name">{i.label}</span>
            <span className="rpt-share__track"><span style={{ width: `${share}%`, background: color }} /></span>
            <span className="rpt-share__pct">{share}%</span>
            <b>{plain ? i.value : formatMoney(i.value)}</b>
          </li>
        );
      })}
    </ul>
  );
}

function RateBar({ value }: { value: number }) {
  const tone = value >= 90 ? 'good' : value >= 75 ? 'mid' : 'low';
  return (
    <span className={`fin-progress fin-progress--${tone}`}>
      <span className="fin-progress__bar"><span style={{ width: `${value}%` }} /></span>
      <b>{value}%</b>
    </span>
  );
}

function ReportTable({ headers, rows, empty, numeric = [] }: {
  headers: string[];
  rows: Array<Array<ReactNode>>;
  empty?: string;
  /** o‘ngga tekislanadigan ustun indekslari */
  numeric?: number[];
}) {
  if (rows.length === 0) return <div className="rpt2-empty">{empty ?? 'Maʼlumot yo‘q'}</div>;
  return (
    <div className="rpt-table-wrap rpt2-table-wrap">
      <table className="rpt-table rpt2-table fin-table">
        <thead>
          <tr>
            <th className="col-no">№</th>
            {headers.map((h, j) => <th key={h} className={numeric.includes(j) ? 'num' : undefined}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              <td className="col-no">{i + 1}</td>
              {row.map((cell, j) => <td key={j} className={numeric.includes(j) ? 'num' : undefined}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
