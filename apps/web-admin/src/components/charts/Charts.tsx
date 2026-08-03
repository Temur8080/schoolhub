'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
export type ChartPoint = {
    label: string;
    value: number;
};
export type DonutSlice = {
    label: string;
    value: number;
    color: string;
};
function niceMax(raw: number) {
    if (raw <= 0)
        return 1;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const n = raw / pow;
    const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
    return step * pow;
}
function buildAreaPath(points: ChartPoint[], w: number, h: number, padX: number, padY: number) {
    const max = niceMax(Math.max(...points.map((p) => p.value), 0));
    const innerW = w - padX * 2;
    const innerH = h - padY * 2;
    const step = points.length <= 1 ? 0 : innerW / (points.length - 1);
    const coords = points.map((p, i) => {
        const x = padX + i * step;
        const y = padY + innerH - (p.value / max) * innerH;
        return { x, y, ...p };
    });
    if (coords.length === 0) {
        return { line: '', area: '', coords, max };
    }
    let line = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 1; i < coords.length; i++) {
        const prev = coords[i - 1];
        const cur = coords[i];
        const cx = (prev.x + cur.x) / 2;
        line += ` C ${cx} ${prev.y}, ${cx} ${cur.y}, ${cur.x} ${cur.y}`;
    }
    const baseline = padY + innerH;
    const area = `${line} L ${coords[coords.length - 1].x} ${baseline} L ${coords[0].x} ${baseline} Z`;
    return { line, area, coords, max };
}
function useChartWidth(fallback = 560) {
    const ref = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(fallback);
    useEffect(() => {
        const el = ref.current;
        if (!el)
            return;
        const update = () => {
            const next = Math.max(240, Math.round(el.clientWidth));
            setWidth((prev) => (Math.abs(prev - next) > 1 ? next : prev));
        };
        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return { ref, width };
}
export function AreaLineChart({ points, color = '#2563eb', height = 220, showDots = true, }: {
    points: ChartPoint[];
    color?: string;
    height?: number;
    showDots?: boolean;
}) {
    const id = useId().replace(/:/g, '');
    const { ref, width: w } = useChartWidth();
    const h = height;
    const padX = 12;
    const padY = 14;
    const { line, area, coords, max } = useMemo(() => buildAreaPath(points.length ? points : [{ label: '—', value: 0 }], w, h, padX, padY), [points, w, h]);
    const gridYs = [0.25, 0.5, 0.75, 1].map((t) => padY + (h - padY * 2) * (1 - t));
    return (<div className="chart-wrap" ref={ref}>
      <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className="chart-svg chart-svg--fixed" role="img" aria-label="Trend chart" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28"/>
            <stop offset="100%" stopColor={color} stopOpacity="0.02"/>
          </linearGradient>
        </defs>
        {gridYs.map((y, i) => (<line key={i} x1={padX} x2={w - padX} y1={y} y2={y} stroke="var(--border)" strokeWidth={1} strokeDasharray="4 6" vectorEffect="non-scaling-stroke"/>))}
        <path d={area} fill={`url(#fill-${id})`}/>
        <path d={line} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
        {showDots &&
            coords.map((c, i) => (<g key={i}>
              <circle cx={c.x} cy={c.y} r={4} fill="#fff" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke"/>
              <title>
                {c.label}: {c.value}
              </title>
            </g>))}
      </svg>
      <div className="chart-x-labels">
        {points.map((p) => (<span key={p.label}>{p.label}</span>))}
      </div>
      <div className="chart-max-hint">max {Math.round(max)}</div>
    </div>);
}
export function DualAreaChart({ seriesA, seriesB, colorA = '#2563eb', colorB = '#f59e0b', labelA, labelB, height = 220, }: {
    seriesA: ChartPoint[];
    seriesB: ChartPoint[];
    colorA?: string;
    colorB?: string;
    labelA: string;
    labelB: string;
    height?: number;
}) {
    const id = useId().replace(/:/g, '');
    const labels = seriesA.map((p) => p.label);
    const w = 560;
    const h = height;
    const padX = 12;
    const padY = 18;
    const max = niceMax(Math.max(...seriesA.map((p) => p.value), ...seriesB.map((p) => p.value), 0));
    const toPath = (pts: ChartPoint[]) => {
        const innerW = w - padX * 2;
        const innerH = h - padY * 2;
        const step = pts.length <= 1 ? 0 : innerW / (pts.length - 1);
        const coords = pts.map((p, i) => ({
            x: padX + i * step,
            y: padY + innerH - (p.value / max) * innerH,
        }));
        if (!coords.length)
            return { line: '', area: '', coords };
        let line = `M ${coords[0].x} ${coords[0].y}`;
        for (let i = 1; i < coords.length; i++) {
            const prev = coords[i - 1];
            const cur = coords[i];
            const cx = (prev.x + cur.x) / 2;
            line += ` C ${cx} ${prev.y}, ${cx} ${cur.y}, ${cur.x} ${cur.y}`;
        }
        const baseline = padY + innerH;
        const area = `${line} L ${coords[coords.length - 1].x} ${baseline} L ${coords[0].x} ${baseline} Z`;
        return { line, area, coords };
    };
    const a = toPath(seriesA.length ? seriesA : [{ label: '—', value: 0 }]);
    const b = toPath(seriesB.length ? seriesB : [{ label: '—', value: 0 }]);
    return (<div className="chart-wrap">
      <div className="chart-legend">
        <span>
          <i style={{ background: colorA }}/> {labelA}
        </span>
        <span>
          <i style={{ background: colorB }}/> {labelB}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="chart-svg" role="img">
        <defs>
          <linearGradient id={`a-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colorA} stopOpacity="0.22"/>
            <stop offset="100%" stopColor={colorA} stopOpacity="0.02"/>
          </linearGradient>
          <linearGradient id={`b-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colorB} stopOpacity="0.18"/>
            <stop offset="100%" stopColor={colorB} stopOpacity="0.02"/>
          </linearGradient>
        </defs>
        <path d={a.area} fill={`url(#a-${id})`}/>
        <path d={b.area} fill={`url(#b-${id})`}/>
        <path d={a.line} fill="none" stroke={colorA} strokeWidth="3" strokeLinecap="round"/>
        <path d={b.line} fill="none" stroke={colorB} strokeWidth="3" strokeLinecap="round"/>
      </svg>
      <div className="chart-x-labels">
        {labels.map((l) => (<span key={l}>{l}</span>))}
      </div>
    </div>);
}
export function DonutChart({ slices, centerValue, centerLabel, size = 168, }: {
    slices: DonutSlice[];
    centerValue: string;
    centerLabel: string;
    size?: number;
}) {
    const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
    const r = 42;
    const c = 2 * Math.PI * r;
    let offset = 0;
    const arcs = total <= 0
        ? [{ color: 'var(--border)', dash: c, gap: 0, offset: 0, pct: 0, label: '—' }]
        : slices
            .filter((s) => s.value > 0)
            .map((s) => {
            const len = (s.value / total) * c;
            const item = {
                color: s.color,
                dash: len,
                gap: c - len,
                offset,
                pct: Math.round((s.value / total) * 100),
                label: s.label,
                value: s.value,
            };
            offset += len;
            return item;
        });
    return (<div className="donut-chart">
      <div className="donut-chart__visual" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" width={size} height={size}>
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--border)" strokeWidth="12"/>
          {arcs.map((a, i) => (<circle key={i} cx="50" cy="50" r={r} fill="none" stroke={a.color} strokeWidth="12" strokeDasharray={`${a.dash} ${a.gap}`} strokeDashoffset={-a.offset} strokeLinecap="butt" transform="rotate(-90 50 50)"/>))}
        </svg>
        <div className="donut-chart__center">
          <strong>{centerValue}</strong>
          <span>{centerLabel}</span>
        </div>
      </div>
      <ul className="donut-chart__legend">
        {slices.map((s) => {
            const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
            return (<li key={s.label}>
              <span className="donut-dot" style={{ background: s.color }}/>
              <span className="donut-label">{s.label}</span>
              <span className="donut-pct">{pct}%</span>
              <span className="donut-val">{Math.round(s.value)}</span>
            </li>);
        })}
      </ul>
    </div>);
}
export function BarChart({ points, color = '#2563eb', height = 180, }: {
    points: ChartPoint[];
    color?: string;
    height?: number;
}) {
    const max = niceMax(Math.max(...points.map((p) => p.value), 0));
    return (<div className="bar-chart" style={{ height }}>
      {points.map((p) => {
            const pct = Math.max(6, (p.value / max) * 100);
            return (<div key={p.label} className="bar-chart__col">
            <span className="bar-chart__val">{Math.round(p.value)}</span>
            <div className="bar-chart__track">
              <div className="bar-chart__fill" style={{
                    height: `${pct}%`,
                    background: `linear-gradient(180deg, ${color}cc, ${color})`,
                }}/>
            </div>
            <span className="bar-chart__label">{p.label}</span>
          </div>);
        })}
    </div>);
}
export function Sparkline({ values, color = '#2563eb', fill = true, }: {
    values: number[];
    color?: string;
    fill?: boolean;
}) {
    const id = useId().replace(/:/g, '');
    const w = 120;
    const h = 44;
    const max = Math.max(...values, 1);
    const min = Math.min(...values, 0);
    const range = Math.max(max - min, 1);
    const step = values.length <= 1 ? 0 : w / (values.length - 1);
    const coords = values.map((v, i) => ({
        x: i * step,
        y: h - ((v - min) / range) * (h - 6) - 3,
    }));
    const line = coords.length === 0
        ? ''
        : coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
    const area = coords.length === 0
        ? ''
        : `${line} L ${coords[coords.length - 1].x} ${h} L ${coords[0].x} ${h} Z`;
    return (<svg viewBox={`0 0 ${w} ${h}`} className="sparkline" aria-hidden>
      <defs>
        <linearGradient id={`sp-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35"/>
          <stop offset="100%" stopColor={color} stopOpacity="0"/>
        </linearGradient>
      </defs>
      {fill && <path d={area} fill={`url(#sp-${id})`}/>}
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round"/>
    </svg>);
}
export function HorizontalBars({ items, color = '#2563eb', }: {
    items: Array<{
        label: string;
        value: number;
        hint?: string;
    }>;
    color?: string;
}) {
    const max = Math.max(...items.map((i) => i.value), 1);
    return (<div className="h-bars">
      {items.map((item) => (<div key={item.label} className="h-bars__row">
          <div className="h-bars__meta">
            <span>{item.label}</span>
            <strong>
              {item.hint ?? item.value}
            </strong>
          </div>
          <div className="h-bars__track">
            <div className="h-bars__fill" style={{
                width: `${Math.max(4, (item.value / max) * 100)}%`,
                background: color,
            }}/>
          </div>
        </div>))}
    </div>);
}
const UZ_MONTHS = [
    'Yan',
    'Fev',
    'Mar',
    'Apr',
    'May',
    'Iyun',
    'Iyul',
    'Avg',
    'Sen',
    'Okt',
    'Noy',
    'Dek',
];
export function formatMonthLabel(yyyyMm: string) {
    const parts = yyyyMm.split('-');
    const m = Number(parts[1] ?? 1);
    return UZ_MONTHS[(m - 1 + 12) % 12] ?? yyyyMm;
}
export function formatSom(value: number) {
    if (value >= 1000000000)
        return `${(value / 1000000000).toFixed(1)} mlrd`;
    if (value >= 1000000)
        return `${(value / 1000000).toFixed(1)} mln`;
    if (value >= 1000)
        return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)} ming`;
    return value.toLocaleString('uz-UZ');
}
