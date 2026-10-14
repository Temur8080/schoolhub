'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { formatMonthUz, localMonthValue, localToday } from '@/lib/csv';

function parseYearMonth(ym: string) {
  const parts = String(ym || '').split('-');
  const y = Number.parseInt(parts[0], 10);
  const m = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return null;
  return { y, m };
}

function formatYearMonth(y: number, m: number) {
  return `${y}-${String(m).padStart(2, '0')}`;
}

function addMonthsYm(ym: string, delta: number) {
  const p = parseYearMonth(ym);
  if (!p) return localMonthValue();
  const d = new Date(p.y, p.m - 1 + delta, 1);
  return formatYearMonth(d.getFullYear(), d.getMonth() + 1);
}

function daysInMonth(y: number, m: number) {
  return new Date(y, m, 0).getDate();
}

function weekdayMon0(y: number, m: number, day: number) {
  const w = new Date(y, m - 1, day).getDay();
  return (w + 6) % 7;
}

function eachDateStrInMonth(yearMonth: string) {
  const p = parseYearMonth(yearMonth);
  if (!p) return [] as string[];
  const last = daysInMonth(p.y, p.m);
  const out: string[] = [];
  for (let d = 1; d <= last; d++) {
    out.push(`${p.y}-${String(p.m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return out;
}

function normalizeYmd(value?: string | null) {
  const s = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function clampRangeToMonth(ym: string, fromYmd?: string, toYmd?: string) {
  const days = eachDateStrInMonth(ym);
  if (!days.length) return { from: `${ym}-01`, to: `${ym}-01` };
  const first = days[0];
  const last = days[days.length - 1];
  let from = normalizeYmd(fromYmd) || first;
  let to = normalizeYmd(toYmd) || last;
  if (from < first || from > last) from = first;
  if (to < first || to > last) to = last;
  if (from > to) {
    const s = from;
    from = to;
    to = s;
  }
  return { from, to };
}

function orderedRange(a: string, b: string) {
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

function moneyShort(n: number) {
  const v = Math.trunc(n);
  if (v >= 1_000_000) {
    const mln = v / 1_000_000;
    const s = mln >= 10 ? mln.toFixed(0) : mln.toFixed(1).replace(/\.0$/, '');
    return `${s} mln`;
  }
  if (v >= 1000) {
    return `${Math.round(v / 1000)} ming`;
  }
  return `${v.toLocaleString('uz-UZ')} so‘m`;
}

const MONTH_NAMES = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
  'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr',
];

const WEEKDAYS = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];

export type ReportMonthRangeCommit = {
  month: string;
  from: string;
  to: string;
};

export function ReportMonthPicker({
  value,
  rangeFrom,
  rangeTo,
  onRangeCommit,
  onRangeClear,
  dayAmounts,
  className = '',
  ariaLabel = 'Hisobot oyi',
}: {
  value: string;
  rangeFrom?: string;
  rangeTo?: string;
  onRangeCommit?: (p: ReportMonthRangeCommit) => void;
  onRangeClear?: () => void;
  dayAmounts?: Record<string, number>;
  className?: string;
  ariaLabel?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => (parseYearMonth(value) ? value : localMonthValue()));
  const [popoverBox, setPopoverBox] = useState({ top: 0, left: 0, width: 340 });
  const [selFrom, setSelFrom] = useState('');
  const [selTo, setSelTo] = useState('');
  const [picking, setPicking] = useState(false);
  const [hoverDay, setHoverDay] = useState<string | null>(null);

  const syncSelectionForDraft = useCallback(
    (ym: string, preferCommitted: boolean) => {
      const days = eachDateStrInMonth(ym);
      if (!days.length) return;
      if (preferCommitted && ym === value) {
        const c = clampRangeToMonth(ym, rangeFrom, rangeTo);
        setSelFrom(c.from);
        setSelTo(c.to);
      } else {
        setSelFrom(days[0]);
        setSelTo(days[days.length - 1]);
      }
      setPicking(false);
      setHoverDay(null);
    },
    [value, rangeFrom, rangeTo],
  );

  useEffect(() => {
    if (!open) return;
    setDraft(parseYearMonth(value) ? value : localMonthValue());
    syncSelectionForDraft(parseYearMonth(value) ? value : localMonthValue(), true);
  }, [open, value, syncSelectionForDraft]);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e: PointerEvent) => {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t)) return;
      if (popoverRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const repositionPopover = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const vv = window.visualViewport;
    const vw = vv?.width ?? window.innerWidth;
    const vh = vv?.height ?? window.innerHeight;
    const margin = 12;
    const preferredW = vw >= 1200 ? 380 : 348;
    const maxW = Math.min(preferredW, vw - margin * 2);
    const rect = trigger.getBoundingClientRect();
    let left = rect.right - maxW;
    left = Math.max(margin, Math.min(left, vw - margin - maxW));
    const pop = popoverRef.current;
    const h = pop?.offsetHeight ?? 420;
    let top = rect.bottom + 8;
    // Ichki scroll yo‘q — butun popover ekranga sig‘ishi uchun yuqoriga siljitamiz
    if (top + h > vh - margin) {
      top = Math.max(margin, vh - margin - h);
    }
    if (top < margin) top = margin;
    setPopoverBox((prev) => {
      if (Math.abs(prev.top - top) < 1 && Math.abs(prev.left - left) < 1 && prev.width === maxW) {
        return prev;
      }
      return { top, left, width: maxW };
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    repositionPopover();
    const rafId = requestAnimationFrame(() => repositionPopover());

    const onWinScroll = (e: Event) => {
      const t = e.target;
      if (t instanceof Node && popoverRef.current?.contains(t)) return;
      repositionPopover();
    };
    const onResize = () => repositionPopover();

    window.addEventListener('resize', onResize);
    // capture, lekin popover ichidagi scrollni e'tiborsiz qoldiramiz — aks holda scroll "sakrab" qoladi
    window.addEventListener('scroll', onWinScroll, true);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', onResize);
    vv?.addEventListener('scroll', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onWinScroll, true);
      vv?.removeEventListener('resize', onResize);
      vv?.removeEventListener('scroll', onResize);
    };
  }, [open, draft, repositionPopover]);

  const parsed = parseYearMonth(draft) || parseYearMonth(localMonthValue())!;
  const viewY = parsed.y;
  const viewM = parsed.m;
  const dim = daysInMonth(viewY, viewM);
  const lead = weekdayMon0(viewY, viewM, 1);

  const years = useMemo(() => {
    const cy = new Date().getFullYear();
    const list: number[] = [];
    for (let y = cy - 10; y <= cy + 8; y++) list.push(y);
    return list;
  }, []);

  const preview = useMemo(() => {
    if (!picking || !selFrom || !hoverDay) return null;
    return orderedRange(selFrom, hoverDay);
  }, [picking, selFrom, hoverDay]);

  const displayFrom = preview?.from || selFrom;
  const displayTo = preview?.to || selTo;

  function changeDraftMonth(next: string) {
    setDraft(next);
    syncSelectionForDraft(next, next === value);
  }

  function apply() {
    const days = eachDateStrInMonth(draft);
    if (!days.length) {
      setOpen(false);
      return;
    }
    const first = days[0];
    const last = days[days.length - 1];
    let from = normalizeYmd(selFrom) || first;
    let to = normalizeYmd(selTo) || last;
    if (from > to) {
      const s = from;
      from = to;
      to = s;
    }
    // Tanlangan kunlar boshqa oyda qolgan bo‘lsa — shu oyning to‘liq oralig‘i
    if (from < first || to > last || from > last || to < first) {
      from = first;
      to = last;
    }
    from = from < first ? first : from > last ? last : from;
    to = to < first ? first : to > last ? last : to;
    onRangeCommit?.({ month: draft, from, to });
    setOpen(false);
  }

  function clear() {
    const ym = parseYearMonth(value) ? value : localMonthValue();
    const full = clampRangeToMonth(ym);
    setDraft(ym);
    setSelFrom(full.from);
    setSelTo(full.to);
    setPicking(false);
    setHoverDay(null);
    if (onRangeClear) onRangeClear();
    onRangeCommit?.({ month: ym, from: full.from, to: full.to });
    setOpen(false);
  }

  function handleDayClick(dateStr: string) {
    if (!picking) {
      setPicking(true);
      setSelFrom(dateStr);
      setSelTo(dateStr);
      setHoverDay(dateStr);
      return;
    }
    const next = orderedRange(selFrom, dateStr);
    setSelFrom(next.from);
    setSelTo(next.to);
    setPicking(false);
    setHoverDay(null);
  }

  const monthLabel = formatMonthUz(parseYearMonth(value) ? value : localMonthValue());
  const fullMonth = clampRangeToMonth(parseYearMonth(value) ? value : localMonthValue());
  const committedFrom = normalizeYmd(rangeFrom);
  const committedTo = normalizeYmd(rangeTo);
  const partialRange =
    !!(committedFrom &&
      committedTo &&
      (committedFrom !== fullMonth.from || committedTo !== fullMonth.to));
  const triggerRangeLabel = (() => {
    if (!partialRange || !committedFrom || !committedTo) return monthLabel;
    const fmt = (ymd: string) => `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}`;
    if (committedFrom === committedTo) return `${fmt(committedFrom)} · ${monthLabel}`;
    return `${fmt(committedFrom)}–${fmt(committedTo)} · ${monthLabel}`;
  })();

  return (
    <div className={`report-month-picker${open ? ' report-month-picker--open' : ''}`} ref={wrapRef}>
      <button
        type="button"
        ref={triggerRef}
        className={`report-month-picker-trigger btn btn-secondary btn-sm ${className}`.trim()}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="report-month-picker-trigger-label">
          {triggerRangeLabel}
        </span>
        <span className="report-month-picker-trigger-chevron" aria-hidden />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={popoverRef}
              className="report-month-picker-popover"
              role="dialog"
              aria-label={ariaLabel}
              style={{
                position: 'fixed',
                top: popoverBox.top,
                left: popoverBox.left,
                width: popoverBox.width,
                zIndex: 6000,
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
            >
              <div className="report-month-picker-head">
                <button
                  type="button"
                  className="report-month-picker-nav"
                  aria-label="Oldingi oy"
                  onClick={() => changeDraftMonth(addMonthsYm(draft, -1))}
                >
                  {'<'}
                </button>
                <div className="report-month-picker-selects">
                  <select
                    className="report-month-picker-select"
                    aria-label="Oy"
                    value={viewM}
                    onChange={(e) => changeDraftMonth(formatYearMonth(viewY, Number(e.target.value)))}
                  >
                    {MONTH_NAMES.map((name, i) => (
                      <option key={name} value={i + 1}>{name}</option>
                    ))}
                  </select>
                  <select
                    className="report-month-picker-select"
                    aria-label="Yil"
                    value={viewY}
                    onChange={(e) => changeDraftMonth(formatYearMonth(Number(e.target.value), viewM))}
                  >
                    {years.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  className="report-month-picker-nav"
                  aria-label="Keyingi oy"
                  onClick={() => changeDraftMonth(addMonthsYm(draft, 1))}
                >
                  {'>'}
                </button>
              </div>

              <p className="report-month-picker-range-hint">
                {picking
                  ? 'Tugash kunini bosing — oralik avtomatik belgilanadi.'
                  : 'Birinchi kunni, keyin tugash kunini bosing; «Qo‘llash» bilan tasdiqlang.'}
              </p>

              <div className="report-month-picker-body">
                <div className="report-month-picker-weekdays">
                  {WEEKDAYS.map((w) => (
                    <span key={w} className="report-month-picker-wd">{w}</span>
                  ))}
                </div>

                <div className="report-month-picker-grid">
                  {Array.from({ length: lead }, (_, i) => (
                    <div key={`pad-${i}`} className="report-month-picker-cell report-month-picker-cell--pad" />
                  ))}
                  {Array.from({ length: dim }, (_, i) => {
                    const day = i + 1;
                    const dateStr = `${viewY}-${String(viewM).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                    const amt = dayAmounts?.[dateStr];
                    const showAmt = amt != null && Number(amt) > 0;
                    const isToday = dateStr === localToday();
                    const inRange = !!(
                      displayFrom &&
                      displayTo &&
                      dateStr >= displayFrom &&
                      dateStr <= displayTo
                    );
                    const isRangeStart = dateStr === displayFrom;
                    const isRangeEnd = dateStr === displayTo && displayFrom !== displayTo;
                    const isSinglePick = !!(
                      displayFrom &&
                      displayTo &&
                      displayFrom === displayTo &&
                      dateStr === displayFrom
                    );
                    return (
                      <div
                        key={dateStr}
                        className={[
                          'report-month-picker-cell',
                          'report-month-picker-cell--clickable',
                          isToday ? 'report-month-picker-cell--today' : '',
                          inRange ? 'report-month-picker-cell--in-range' : '',
                          isRangeStart || isSinglePick ? 'report-month-picker-cell--range-from' : '',
                          isRangeEnd ? 'report-month-picker-cell--range-to' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <button
                          type="button"
                          className="report-month-picker-daybtn"
                          aria-pressed={inRange}
                          onMouseEnter={() => {
                            if (picking) setHoverDay(dateStr);
                          }}
                          onFocus={() => {
                            if (picking) setHoverDay(dateStr);
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDayClick(dateStr);
                          }}
                        >
                          <span className="report-month-picker-daynum">{day}</span>
                        {showAmt ? (
                            <span
                              className="report-month-picker-amount"
                              title={`${Math.trunc(amt!).toLocaleString('uz-UZ')} so‘m`}
                            >
                              {moneyShort(amt!)}
                            </span>
                          ) : null}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="report-month-picker-footer">
                <button
                  type="button"
                  className="report-month-picker-btn report-month-picker-btn--secondary"
                  onClick={clear}
                >
                  Tozalash
                </button>
                <button
                  type="button"
                  className="report-month-picker-btn report-month-picker-btn--primary"
                  onClick={apply}
                >
                  Qo‘llash
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export function defaultMonthRange(monthValue: string) {
  return clampRangeToMonth(monthValue);
}
