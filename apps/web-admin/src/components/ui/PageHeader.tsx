import { ReactNode, type CSSProperties } from 'react';
import { statusLabel } from '@/lib/status-labels';
import { CountUp, replayMotion } from '@/components/ui/CountUp';

export type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'violet' | 'neutral';

export type HeaderStat = {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    tone?: Tone;
    /** bosilganda filtr: faol holat */
    active?: boolean;
    onClick?: () => void;
};

export type HeaderTab<T extends string = string> = {
    value: T;
    label: string;
    count?: number | null;
};

/**
 * Sahifa sarlavhasi (Glass v2): fon ustida katta sarlavha, o'ngda amallar,
 * pastida ixtiyoriy ko'rsatkichlar qatori va tablar.
 */
export function PageHeader<T extends string = string>({ title, description, eyebrow, actions, stats, tabs, tab, onTab, children, }: {
    title: ReactNode;
    description?: ReactNode;
    eyebrow?: ReactNode;
    actions?: ReactNode;
    stats?: HeaderStat[];
    tabs?: HeaderTab<T>[];
    tab?: T;
    onTab?: (t: T) => void;
    children?: ReactNode;
}) {
    return (<header className="ph">
      <div className="ph__row">
        <div className="ph__titles">
          {eyebrow && <div className="ph__eyebrow">{eyebrow}</div>}
          <h1 className="ph__title">{title}</h1>
          {description && <p className="ph__desc">{description}</p>}
        </div>
        {actions && <div className="ph__actions">{actions}</div>}
      </div>
      {stats && stats.length > 0 && <StatRow stats={stats}/>}
      {tabs && tabs.length > 0 && <Tabs tabs={tabs} value={tab} onChange={onTab}/>}
      {children && <div className="ph__extra">{children}</div>}
    </header>);
}

export function StatRow({ stats }: { stats: HeaderStat[] }) {
    return (<div className="stat-row">
      {stats.map((s, i) => {
        const cls = `stat stat--${s.tone ?? 'neutral'}${s.active ? ' is-active' : ''}${s.onClick ? ' is-clickable' : ''}`;
        const inner = (<>
            <span className="stat__text">
              <span className="stat__label"><span className="stat__dot" aria-hidden/>{s.label}</span>
              {s.hint != null && s.hint !== '' && <span className="stat__hint">{s.hint}</span>}
            </span>
            <span className="stat__value"><CountUp value={s.value}/></span>
          </>);
        return s.onClick
            ? (<button key={i} type="button" className={cls} style={{ '--i': i } as CSSProperties} onClick={s.onClick} aria-pressed={!!s.active}>{inner}</button>)
            : (<div key={i} className={cls} style={{ '--i': i } as CSSProperties}>{inner}</div>);
      })}
    </div>);
}

export function Tabs<T extends string = string>({ tabs, value, onChange, size }: {
    tabs: HeaderTab<T>[];
    value?: T;
    onChange?: (t: T) => void;
    size?: 'sm';
}) {
    return (<div className={`tabs2${size === 'sm' ? ' tabs2--sm' : ''}`} role="tablist">
      {tabs.map((t) => (<button key={t.value} type="button" role="tab" aria-selected={value === t.value} className={`tabs2__tab${value === t.value ? ' is-active' : ''}`} onClick={() => onChange?.(t.value)}>
          {t.label}
          {t.count != null && <span className="tabs2__count">{t.count}</span>}
        </button>))}
    </div>);
}

/** Sarlavhali shisha panel. */
export function Panel({ title, sub, actions, children, className, flush, }: {
    title?: ReactNode;
    sub?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
    /** ichki padding'siz (jadval uchun) */
    flush?: boolean;
}) {
    return (<section className={`panel${flush ? ' panel--flush' : ''}${className ? ` ${className}` : ''}`}>
      {(title || actions) && (<div className="panel__head">
          <div className="panel__titles">
            {title && <h2 className="panel__title">{title}</h2>}
            {sub && <p className="panel__sub">{sub}</p>}
          </div>
          {actions && <div className="panel__actions">{actions}</div>}
        </div>)}
      <div className="panel__body">{children}</div>
    </section>);
}

/** Jadval/ro'yxat ustidagi qidiruv va filtrlar qatori. */
export function Toolbar({ children, end }: { children?: ReactNode; end?: ReactNode }) {
    return (<div className="tb">
      <div className="tb__main">{children}</div>
      {end && <div className="tb__end">{end}</div>}
    </div>);
}

export function SearchInput({ value, onChange, placeholder, autoFocus }: {
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
    autoFocus?: boolean;
}) {
    return (<label className="search-field">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder ?? 'Qidirish…'} autoFocus={autoFocus} aria-label={placeholder ?? 'Qidirish'}/>
      {value && <button type="button" className="search-field__clear" aria-label="Tozalash" onClick={() => onChange('')}>×</button>}
    </label>);
}

/** Pill ko'rinishidagi ixcham select (filtrlar uchun). */
export function FilterSelect({ value, onChange, label, children }: {
    value: string;
    onChange: (v: string) => void;
    label: string;
    children: ReactNode;
}) {
    return (<label className={`filter-pill${value ? ' is-set' : ''}`}>
      <span className="filter-pill__label">{label}</span>
      <select value={value} onChange={(e) => { replayMotion(); onChange(e.target.value); }} aria-label={label}>{children}</select>
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="m6 9 6 6 6-6"/></svg>
    </label>);
}

export function StatusBadge({ status }: {
    status: string;
}) {
    const colorMap: Record<string, string> = {
        ACTIVE: 'badge-green',
        ENROLLED: 'badge-blue',
        LEAD: 'badge-amber',
        GRADUATED: 'badge-purple',
        COMPLETED: 'badge-green',
        PENDING: 'badge-amber',
        FAILED: 'badge-red',
        REFUNDED: 'badge-gray',
        DROPPED: 'badge-gray',
        SUSPENDED: 'badge-amber',
        CANCELLED: 'badge-gray',
        CONFIRMED: 'badge-green',
    };
    return (<span className={`badge ${colorMap[status] ?? 'badge-gray'}`}>
      {statusLabel(status)}
    </span>);
}
