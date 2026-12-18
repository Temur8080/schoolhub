'use client';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { PhoneInput, phonePayload } from '@/components/ui/FormattedInputs';
import { FilterSelect, PageHeader, SearchInput, StatusBadge, Toolbar, type HeaderStat } from '@/components/ui/PageHeader';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { formatDate } from '@/lib/format';
import { statusLabel } from '@/lib/status-labels';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
import './crm-board.css';
interface Lead {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
    source?: string | null;
    status: string;
    notes?: string | null;
    convertedStudentId?: string | null;
    assignedTo?: { id: string; firstName: string; lastName: string } | null;
    createdAt: string;
}
interface Pipeline {
    leads: number;
    enrolled: number;
    active: number;
    graduated: number;
    conversionRate: number | null;
    leadsTotal?: number;
    leadsConverted?: number;
}
interface SocialSettings {
    telegramBotUsername: string;
    telegramConfigured: boolean;
    metaConfigured: boolean;
    metaVerifyTokenSet: boolean;
    telegramWebhookUrl: string;
    metaWebhookUrl: string;
    telegramBotTokenMasked: string;
    metaPageAccessTokenMasked: string;
}
/** Kanban ustunlari — API dagi CrmLeadStatus tartibida. */
const LEAD_STAGES: Array<{ status: string; label: string; hint: string; tone: 'primary' | 'info' | 'warning' | 'success' | 'danger' }> = [
    { status: 'LEAD', label: 'Yangi ariza', hint: 'Javob kutilmoqda', tone: 'primary' },
    { status: 'CONTACTED', label: 'Bog‘lanilgan', hint: 'Suhbat bo‘ldi', tone: 'info' },
    { status: 'QUALIFIED', label: 'Mos', hint: 'Qabulga tayyor', tone: 'warning' },
    { status: 'ENROLLED', label: 'Yozilgan', hint: 'O‘quvchiga aylangan', tone: 'success' },
    { status: 'LOST', label: 'Yo‘qotilgan', hint: 'Rad etilgan', tone: 'danger' },
];
const STAGE_BADGE: Record<string, string> = {
    LEAD: 'badge-blue',
    CONTACTED: 'badge-gray',
    QUALIFIED: 'badge-amber',
    ENROLLED: 'badge-green',
    LOST: 'badge-red',
};
type ViewMode = 'board' | 'list';
const VIEW_KEY = 'crm:view';
function sourceLabel(source?: string | null) {
    if (source === 'telegram')
        return 'Telegram';
    if (source === 'instagram')
        return 'Instagram';
    if (source === 'web' || source === 'manual')
        return 'Qo‘lda';
    return source || '—';
}
function sourceKey(source?: string | null) {
    if (source === 'telegram' || source === 'instagram')
        return source;
    if (!source || source === 'web' || source === 'manual')
        return 'manual';
    return source;
}
function SourceBadge({ source }: {
    source?: string | null;
}) {
    const key = sourceKey(source);
    return (<span className={`crm-src crm-src--${key === 'telegram' || key === 'instagram' ? key : 'other'}`}>
      {sourceLabel(source)}
    </span>);
}
function LeadStatusTag({ status }: { status: string }) {
    return <span className={`badge ${STAGE_BADGE[status] ?? 'badge-gray'}`}>{statusLabel(status)}</span>;
}
function startOfWeek(): number {
    const d = new Date();
    const day = (d.getDay() + 6) % 7; // dushanba = 0
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - day);
    return d.getTime();
}
const EMPTY_FORM = { firstName: '', lastName: '', phone: '', source: '', notes: '', status: 'LEAD' };
export default function CrmPage() {
    return (<Suspense fallback={null}>
      <CrmPageInner />
    </Suspense>);
}
function CrmPageInner() {
    const user = getUser();
    const orgId = user?.organizationId;
    const router = useRouter();
    const searchParams = useSearchParams();
    const canManageIntegrations = user?.role === 'DIRECTOR' || user?.role === 'SUPER_ADMIN' || user?.role === 'SUPPORT' || user?.role === 'MARKETOLOG' || user?.role === 'MODERATOR';
    const [leads, setLeads] = useState<Lead[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [pipeline, setPipeline] = useState<Pipeline | null>(null);
    const [editing, setEditing] = useState<Lead | null>(null);
    const [creating, setCreating] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [pageError, setPageError] = useState('');
    const [view, setView] = useState<ViewMode>('board');
    const [search, setSearch] = useState('');
    const [sourceFilter, setSourceFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [menuFor, setMenuFor] = useState<string | null>(null);
    const [dragId, setDragId] = useState<string | null>(null);
    const [dropTarget, setDropTarget] = useState<string | null>(null);
    const [showIntegrations, setShowIntegrations] = useState(false);
    const [social, setSocial] = useState<SocialSettings | null>(null);
    const [integForm, setIntegForm] = useState({
        telegramBotToken: '',
        telegramBotUsername: '',
        metaVerifyToken: '',
        metaPageAccessToken: '',
        metaAppSecret: '',
    });
    const [integMsg, setIntegMsg] = useState('');
    const [integErr, setIntegErr] = useState('');
    const [integSaving, setIntegSaving] = useState(false);
    const menuRef = useRef<HTMLDivElement | null>(null);
    function load() {
        if (!orgId)
            return;
        Promise.all([
            api<Lead[]>(`/organizations/${orgId}/crm/leads`),
            api<Pipeline>(`/organizations/${orgId}/crm/pipeline`),
        ]).then(([l, p]) => { setLeads(l); setPipeline(p); }).catch(console.error).finally(() => setLoaded(true));
    }
    async function loadSocial() {
        if (!orgId || !canManageIntegrations)
            return;
        try {
            const s = await api<SocialSettings>(`/organizations/${orgId}/crm/social-settings`);
            setSocial(s);
            setIntegForm((f) => ({
                ...f,
                telegramBotUsername: s.telegramBotUsername || '',
            }));
        }
        catch (e) {
            console.error(e);
        }
    }
    useEffect(() => { load(); }, [orgId]);
    useEffect(() => {
        if (showIntegrations)
            loadSocial();
    }, [showIntegrations, orgId]);
    // Ko'rinish tanlovini eslab qolamiz
    useEffect(() => {
        try {
            const v = window.localStorage.getItem(VIEW_KEY);
            if (v === 'list' || v === 'board')
                setView(v);
        }
        catch { /* ignore */ }
    }, []);
    function changeView(v: ViewMode) {
        setView(v);
        try {
            window.localStorage.setItem(VIEW_KEY, v);
        }
        catch { /* ignore */ }
    }
    // "+ Yangi" menyusidan kelganda yaratish oynasini ochamiz
    useEffect(() => {
        if (searchParams.get('new') === '1') {
            openCreate();
            router.replace('/crm');
        }
    }, [searchParams, router]);
    // Kartochka menyusini tashqarida bosilganda yopish
    useEffect(() => {
        if (!menuFor)
            return;
        const onDown = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node))
                setMenuFor(null);
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape')
            setMenuFor(null); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [menuFor]);
    function openCreate() {
        setEditing(null);
        setForm(EMPTY_FORM);
        setError('');
        setCreating(true);
    }
    function openEdit(l: Lead) {
        setMenuFor(null);
        setCreating(false);
        setEditing(l);
        setForm({
            firstName: l.firstName,
            lastName: l.lastName,
            phone: l.phone,
            source: l.source ?? '',
            notes: l.notes ?? '',
            status: l.status,
        });
        setError('');
    }
    function closeModal() {
        setEditing(null);
        setCreating(false);
    }
    async function saveEdit() {
        if (!orgId)
            return;
        if (creating && (!form.firstName.trim() || !form.lastName.trim() || !form.phone.trim())) {
            setError('Ism, familiya va telefon majburiy');
            return;
        }
        setSaving(true);
        setError('');
        try {
            if (creating) {
                const body: Record<string, string> = {
                    firstName: form.firstName.trim(),
                    lastName: form.lastName.trim(),
                    phone: phonePayload(form.phone),
                };
                if (form.source.trim())
                    body.source = form.source.trim();
                if (form.notes.trim())
                    body.notes = form.notes.trim();
                await api(`/organizations/${orgId}/crm/leads`, {
                    method: 'POST',
                    body: JSON.stringify(body),
                });
            }
            else if (editing) {
                await api(`/organizations/${orgId}/crm/leads/${editing.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({
                        firstName: form.firstName,
                        lastName: form.lastName,
                        phone: phonePayload(form.phone),
                        source: form.source,
                        notes: form.notes,
                        ...(form.status !== editing.status ? { status: form.status } : {}),
                    }),
                });
            }
            closeModal();
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function deleteLead(id: string) {
        if (!orgId)
            return;
        await api(`/organizations/${orgId}/crm/leads/${id}`, { method: 'DELETE' });
        load();
    }
    async function confirmDelete(l: Lead) {
        setMenuFor(null);
        if (!await confirmDialog('O‘chirishni tasdiqlaysizmi?'))
            return;
        try {
            await deleteLead(l.id);
        }
        catch (e) {
            setPageError(e instanceof Error ? e.message : 'Xatolik');
        }
    }
    async function convertLead(id: string) {
        if (!orgId)
            return;
        setMenuFor(null);
        if (!await confirmDialog('Arizani o‘quvchiga aylantirasizmi?'))
            return;
        try {
            await api(`/organizations/${orgId}/crm/leads/${id}/convert`, {
                method: 'POST',
                body: JSON.stringify({}),
            });
            load();
        }
        catch (e) {
            alert(e instanceof Error ? e.message : 'Xatolik');
        }
    }
    /** Holatni mavjud PATCH endpoint orqali o'zgartirish (optimistik). */
    async function changeStatus(lead: Lead, status: string) {
        setMenuFor(null);
        if (!orgId || lead.status === status)
            return;
        // "Yozilgan" — haqiqiy qabul: o'quvchi yaratiladi
        if (status === 'ENROLLED' && !lead.convertedStudentId) {
            await convertLead(lead.id);
            return;
        }
        const prev = leads;
        setLeads((list) => list.map((l) => l.id === lead.id ? { ...l, status } : l));
        setPageError('');
        try {
            await api(`/organizations/${orgId}/crm/leads/${lead.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ status }),
            });
            load();
        }
        catch (e) {
            setLeads(prev);
            setPageError(e instanceof Error ? e.message : 'Holatni o‘zgartirib bo‘lmadi');
        }
    }
    async function saveIntegrations() {
        if (!orgId)
            return;
        setIntegSaving(true);
        setIntegErr('');
        setIntegMsg('');
        try {
            const body: Record<string, string> = {};
            if (integForm.telegramBotToken.trim())
                body.telegramBotToken = integForm.telegramBotToken.trim();
            if (integForm.telegramBotUsername.trim())
                body.telegramBotUsername = integForm.telegramBotUsername.trim();
            if (integForm.metaVerifyToken.trim())
                body.metaVerifyToken = integForm.metaVerifyToken.trim();
            if (integForm.metaPageAccessToken.trim())
                body.metaPageAccessToken = integForm.metaPageAccessToken.trim();
            if (integForm.metaAppSecret.trim())
                body.metaAppSecret = integForm.metaAppSecret.trim();
            const s = await api<SocialSettings>(`/organizations/${orgId}/crm/social-settings`, {
                method: 'PATCH',
                body: JSON.stringify(body),
            });
            setSocial(s);
            setIntegForm((f) => ({
                ...f,
                telegramBotToken: '',
                metaPageAccessToken: '',
                metaVerifyToken: '',
                metaAppSecret: '',
                telegramBotUsername: s.telegramBotUsername || '',
            }));
            setIntegMsg('Sozlamalar saqlandi');
        }
        catch (e) {
            setIntegErr(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setIntegSaving(false);
        }
    }
    async function registerTelegramWebhook() {
        if (!orgId)
            return;
        setIntegSaving(true);
        setIntegErr('');
        setIntegMsg('');
        try {
            const r = await api<{
                ok: boolean;
                url: string;
            }>(`/organizations/${orgId}/crm/social-settings/telegram-webhook`, { method: 'POST', body: JSON.stringify({}) });
            setIntegMsg(`Telegram webhook o‘rnatildi: ${r.url}`);
            await loadSocial();
        }
        catch (e) {
            setIntegErr(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setIntegSaving(false);
        }
    }
    function copyText(text: string) {
        void navigator.clipboard.writeText(text);
        setIntegMsg('Nusxa olindi');
    }
    /* ---------------------------------------------------------- hisoblar */
    const sourceOptions = useMemo(() => {
        const set = new Map<string, string>();
        for (const l of leads)
            {
            const k = sourceKey(l.source);
            set.set(k, k === 'manual' ? 'Qo‘lda' : sourceLabel(l.source));
        }
        return [...set.entries()];
    }, [leads]);
    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        const qDigits = q.replace(/\D/g, '');
        return leads.filter((l) => {
            if (sourceFilter && sourceKey(l.source) !== sourceFilter)
                return false;
            if (statusFilter && l.status !== statusFilter)
                return false;
            if (!q)
                return true;
            const name = `${l.lastName} ${l.firstName}`.toLowerCase();
            if (name.includes(q) || `${l.firstName} ${l.lastName}`.toLowerCase().includes(q))
                return true;
            return qDigits.length >= 2 && l.phone.replace(/\D/g, '').includes(qDigits);
        });
    }, [leads, search, sourceFilter, statusFilter]);
    const byStage = useMemo(() => {
        const map = new Map<string, Lead[]>(LEAD_STAGES.map((s) => [s.status, []]));
        for (const l of filtered) {
            const bucket = map.get(l.status) ?? map.get('LEAD')!;
            bucket.push(l);
        }
        return map;
    }, [filtered]);
    const weekStart = useMemo(() => startOfWeek(), []);
    const newThisWeek = useMemo(() => leads.filter((l) => new Date(l.createdAt).getTime() >= weekStart).length, [leads, weekStart]);
    const totalLeads = pipeline?.leadsTotal ?? leads.length;
    const stats: HeaderStat[] = [
        { label: 'Jami arizalar', value: totalLeads, hint: pipeline ? `${pipeline.leads} tasi ochiq` : undefined, tone: 'primary' },
        { label: 'Yangi (bu hafta)', value: newThisWeek, hint: 'Dushanbadan beri', tone: 'info' },
        { label: 'Yozilgan', value: pipeline?.leadsConverted ?? leads.filter((l) => l.status === 'ENROLLED').length, hint: pipeline ? `${pipeline.active} ta o‘qiyapti` : undefined, tone: 'success' },
        {
            label: 'Konversiya',
            value: pipeline?.conversionRate == null ? '—' : `${pipeline.conversionRate}%`,
            hint: pipeline?.leadsTotal ? `${pipeline.leadsConverted ?? 0} / ${pipeline.leadsTotal}` : 'arizalar yo‘q',
            tone: 'violet',
        },
    ];
    const hasFilters = Boolean(search || sourceFilter || statusFilter);
    function clearFilters() {
        setSearch('');
        setSourceFilter('');
        setStatusFilter('');
    }
    const toolbar = (<Toolbar end={<>
          {hasFilters && <button type="button" className="tb__clear" onClick={clearFilters}>Filtrlarni tozalash</button>}
          <div className="crm-view-switch" role="tablist" aria-label="Ko‘rinish">
            <button type="button" role="tab" aria-selected={view === 'board'} className={view === 'board' ? 'is-active' : ''} onClick={() => changeView('board')}>
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/></svg>
              <span>Doska</span>
            </button>
            <button type="button" role="tab" aria-selected={view === 'list'} className={view === 'list' ? 'is-active' : ''} onClick={() => changeView('list')}>
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>
              <span>Ro‘yxat</span>
            </button>
          </div>
        </>}>
      <SearchInput value={search} onChange={setSearch} placeholder="Ism yoki telefon…"/>
      <FilterSelect label="Manba" value={sourceFilter} onChange={setSourceFilter}>
        <option value="">Barchasi</option>
        {sourceOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </FilterSelect>
      {view === 'list' && (<FilterSelect label="Holat" value={statusFilter} onChange={setStatusFilter}>
          <option value="">Barchasi</option>
          {LEAD_STAGES.map((s) => <option key={s.status} value={s.status}>{s.label}</option>)}
        </FilterSelect>)}
    </Toolbar>);
    function renderCard(l: Lead) {
        const assignee = l.assignedTo ? `${l.assignedTo.firstName} ${l.assignedTo.lastName}`.trim() : '';
        const initial = (l.firstName || l.lastName || '?').charAt(0).toUpperCase();
        const canConvert = l.status !== 'ENROLLED' && !l.convertedStudentId;
        return (<article key={l.id} className={`crm-card${dragId === l.id ? ' is-dragging' : ''}`} draggable onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', l.id);
                e.dataTransfer.effectAllowed = 'move';
                setDragId(l.id);
            }} onDragEnd={() => { setDragId(null); setDropTarget(null); }} onClick={() => openEdit(l)} role="button" tabIndex={0} onKeyDown={(e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    openEdit(l);
                }
            }}>
        <div className="crm-card__top">
          <span className="crm-card__avatar" aria-hidden>{initial}</span>
          <div className="crm-card__who">
            <div className="crm-card__name">{`${l.lastName} ${l.firstName}`.trim() || '—'}</div>
            <a className="crm-card__phone" href={`tel:${l.phone}`} onClick={(e) => e.stopPropagation()}>{l.phone || '—'}</a>
          </div>
          <div className="crm-card__menu" ref={menuFor === l.id ? menuRef : undefined} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="crm-card__more" aria-label="Amallar" aria-haspopup="menu" aria-expanded={menuFor === l.id} onClick={() => setMenuFor(menuFor === l.id ? null : l.id)}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
            </button>
            {menuFor === l.id && (<div className="crm-menu" role="menu">
                <div className="crm-menu__label">Holatga o‘tkazish</div>
                {LEAD_STAGES.filter((s) => s.status !== l.status).map((s) => (<button key={s.status} type="button" role="menuitem" className="crm-menu__item" onClick={() => void changeStatus(l, s.status)}>
                    <span className={`crm-dot crm-dot--${s.tone}`} aria-hidden/>
                    {s.label}
                  </button>))}
                <div className="crm-menu__sep"/>
                <button type="button" role="menuitem" className="crm-menu__item" onClick={() => openEdit(l)}>Tahrirlash</button>
                {canConvert && <button type="button" role="menuitem" className="crm-menu__item" onClick={() => void convertLead(l.id)}>O‘quvchiga aylantirish</button>}
                <button type="button" role="menuitem" className="crm-menu__item crm-menu__item--danger" onClick={() => void confirmDelete(l)}>O‘chirish</button>
              </div>)}
          </div>
        </div>
        <div className="crm-card__tags">
          <SourceBadge source={l.source}/>
          <LeadStatusTag status={l.status}/>
        </div>
        {l.notes && <p className="crm-card__notes">{l.notes}</p>}
        <div className="crm-card__foot">
          <span title="Mas’ul">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
            {assignee || 'Biriktirilmagan'}
          </span>
          <span>{formatDate(l.createdAt)}</span>
        </div>
      </article>);
    }
    const modalOpen = creating || editing;
    return (<PageShell className="page-shell--crm">
      <PageHeader title="CRM" description="Arizalar oqimi: birinchi murojaatdan o‘quvchigacha" actions={<>
          {canManageIntegrations && (<button type="button" className="btn btn-secondary" onClick={() => setShowIntegrations(true)}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>
              <span>Telegram / Instagram</span>
            </button>)}
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14"/></svg>
            <span>Yangi ariza</span>
          </button>
        </>} stats={stats}/>

      {showIntegrations && canManageIntegrations && (<Modal title="Telegram / Instagram ulash" subtitle="Telegram bot va Instagram Lead Ads orqali kelgan arizalar CRM ga tushadi. Server manzili internetga ochiq bo‘lishi kerak." size="lg" maxWidth={860} onClose={() => setShowIntegrations(false)} closeDisabled={integSaving} autoFocus={false}>
          {integErr && <div className="alert alert-error" style={{ marginBottom: 12 }}>{integErr}</div>}
          {integMsg && <div className="alert alert-success" style={{ marginBottom: 12 }}>{integMsg}</div>}

          <div className="grid-2">
            <div className="crm-integ__col">
              <div className="crm-integ__head">
                <h4>Telegram</h4>
                <span className={`badge ${social?.telegramConfigured ? 'badge-green' : 'badge-gray'}`}>{social?.telegramConfigured ? 'Ulangan' : 'Sozlanmagan'}</span>
              </div>
              <p className="crm-integ__state">
                {social?.telegramConfigured ? `Token ${social.telegramBotTokenMasked}` : 'Bot token kiritilmagan'}
                {social?.telegramBotUsername ? ` · @${social.telegramBotUsername}` : ''}
              </p>
              <label className="field-label">Bot token (@BotFather)</label>
              <input className="input" type="password" placeholder={social?.telegramConfigured ? 'Yangi token (ixtiyoriy)' : '123456:ABC...'} value={integForm.telegramBotToken} onChange={(e) => setIntegForm((f) => ({ ...f, telegramBotToken: e.target.value }))}/>
              <label className="field-label">Bot username</label>
              <input className="input" placeholder="maktab_bot" value={integForm.telegramBotUsername} onChange={(e) => setIntegForm((f) => ({ ...f, telegramBotUsername: e.target.value }))}/>
              {social?.telegramWebhookUrl && (<>
                  <label className="field-label">Webhook URL</label>
                  <div className="crm-integ__copy">
                    <input className="input" readOnly value={social.telegramWebhookUrl}/>
                    <button type="button" className="btn btn-secondary" onClick={() => copyText(social.telegramWebhookUrl)}>
                      Nusxa
                    </button>
                  </div>
                </>)}
              <div className="crm-integ__actions">
                <button type="button" className="btn btn-primary" disabled={integSaving} onClick={saveIntegrations}>
                  Saqlash
                </button>
                <button type="button" className="btn btn-secondary" disabled={integSaving} onClick={registerTelegramWebhook}>
                  Webhookni o‘rnatish
                </button>
              </div>
            </div>

            <div className="crm-integ__col">
              <div className="crm-integ__head">
                <h4>Instagram (Meta Lead Ads)</h4>
                <span className={`badge ${social?.metaConfigured ? 'badge-green' : 'badge-gray'}`}>{social?.metaConfigured ? 'Ulangan' : 'Sozlanmagan'}</span>
              </div>
              <p className="crm-integ__state">
                {social?.metaConfigured ? `Token ${social.metaPageAccessTokenMasked}` : 'Page access token kiritilmagan'}
              </p>
              <label className="field-label">Verify token (o‘zingiz tanlang)</label>
              <input className="input" type="password" placeholder={social?.metaVerifyTokenSet ? 'Yangi verify token' : 'masalan: maktab-verify'} value={integForm.metaVerifyToken} onChange={(e) => setIntegForm((f) => ({ ...f, metaVerifyToken: e.target.value }))}/>
              <label className="field-label">Page access token</label>
              <input className="input" type="password" placeholder={social?.metaPageAccessTokenMasked ? 'Yangi token' : 'EAAB...'} value={integForm.metaPageAccessToken} onChange={(e) => setIntegForm((f) => ({ ...f, metaPageAccessToken: e.target.value }))}/>
              <label className="field-label">App secret (ixtiyoriy, imzo tekshiruvi)</label>
              <input className="input" type="password" placeholder="Meta App Secret" value={integForm.metaAppSecret} onChange={(e) => setIntegForm((f) => ({ ...f, metaAppSecret: e.target.value }))}/>
              {social?.metaWebhookUrl && (<>
                  <label className="field-label">Callback URL (Meta Developer)</label>
                  <div className="crm-integ__copy">
                    <input className="input" readOnly value={social.metaWebhookUrl}/>
                    <button type="button" className="btn btn-secondary" onClick={() => copyText(social.metaWebhookUrl)}>
                      Nusxa
                    </button>
                  </div>
                  <p className="crm-integ__note">
                    Meta da webhook field: <strong>leadgen</strong>. Verify token yuqoridagi bilan bir xil bo‘lsin.
                  </p>
                </>)}
              <div className="crm-integ__actions">
                <button type="button" className="btn btn-primary" disabled={integSaving} onClick={saveIntegrations}>
                  Saqlash
                </button>
              </div>
            </div>
          </div>
        </Modal>)}

      {pageError && <div className="alert alert-error">{pageError}</div>}

      <PageBody>
        {view === 'board' ? (<section className="panel crm-board-panel">
            {toolbar}
            {loaded && !leads.length ? (<div className="crm-empty">
                <div className="crm-empty__title">Hali arizalar yo‘q</div>
                <p>Birinchi arizani qo‘lda qo‘shing yoki Telegram / Instagram integratsiyasini ulang.</p>
                <button type="button" className="btn btn-primary" onClick={openCreate}><span>Yangi ariza</span></button>
              </div>) : (<div className="crm-board" role="list">
                {LEAD_STAGES.map((stage) => {
                    const items = byStage.get(stage.status) ?? [];
                    return (<div key={stage.status} role="listitem" className={`crm-col crm-col--${stage.tone}${dropTarget === stage.status ? ' is-drop' : ''}`} onDragOver={(e) => {
                            if (!dragId)
                                return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dropTarget !== stage.status)
                                setDropTarget(stage.status);
                        }} onDragLeave={(e) => {
                            if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node))
                                setDropTarget((t) => (t === stage.status ? null : t));
                        }} onDrop={(e) => {
                            e.preventDefault();
                            const id = e.dataTransfer.getData('text/plain') || dragId;
                            setDropTarget(null);
                            setDragId(null);
                            const lead = leads.find((x) => x.id === id);
                            if (lead)
                                void changeStatus(lead, stage.status);
                        }}>
                      <header className="crm-col__head">
                        <span className={`crm-dot crm-dot--${stage.tone}`} aria-hidden/>
                        <div className="crm-col__titles">
                          <span className="crm-col__title">{stage.label}</span>
                          <span className="crm-col__hint">{stage.hint}</span>
                        </div>
                        <span className="crm-col__count">{items.length}</span>
                      </header>
                      <div className="crm-col__body">
                        {items.map(renderCard)}
                        {!items.length && (<div className="crm-col__empty">
                            {!loaded ? 'Yuklanmoqda…' : hasFilters ? 'Mos ariza yo‘q' : dragId ? 'Shu yerga tashlang' : 'Bo‘sh'}
                          </div>)}
                      </div>
                    </div>);
                })}
              </div>)}
          </section>) : (<DataTable toolbar={toolbar} footer={filtered.length === leads.length ? `${leads.length} ta ariza` : `${filtered.length} / ${leads.length} ta ariza`}>
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Ariza</th>
                <th>Manba</th>
                <th>Holat</th>
                <th>Mas’ul</th>
                <th>Sana</th>
                <th className="col-actions">Amallar</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((l, i) => (<tr key={l.id}>
                  <td className="col-no">{i + 1}</td>
                  <td><PersonCell name={`${l.lastName} ${l.firstName}`} sub={l.phone}/></td>
                  <td><SourceBadge source={l.source}/></td>
                  <td><StatusBadge status={l.status}/></td>
                  <td className="cell-muted">{l.assignedTo ? `${l.assignedTo.firstName} ${l.assignedTo.lastName}` : '—'}</td>
                  <td className="cell-muted">{formatDate(l.createdAt)}</td>
                  <td className="col-actions">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>
                      {l.status === 'LEAD' && (<button type="button" className="btn btn-secondary btn-sm" onClick={() => convertLead(l.id)} title="O‘quvchiga aylantirish">
                          Qabul
                        </button>)}
                      <RowActions onEdit={() => openEdit(l)} onDelete={() => deleteLead(l.id)}/>
                    </div>
                  </td>
                </tr>))}
              {!filtered.length && <tr><td colSpan={7} className="empty empty--state">{leads.length ? 'Filtr bo‘yicha ariza yo‘q' : 'Arizalar yo‘q'}</td></tr>}
            </tbody>
          </DataTable>)}
      </PageBody>

      {modalOpen && (
        <Modal
          title={creating ? 'Yangi ariza' : 'Arizani tahrirlash'}
          subtitle={creating ? 'Qo‘lda kiritilgan murojaat' : (`${form.firstName} ${form.lastName}`.trim() || 'Lead')}
          onClose={closeModal}
          size="sm"
          footer={(
            <>
            <button type="button" className="btn btn-secondary" onClick={closeModal} disabled={saving}>Bekor</button>
            <button type="button" className="btn btn-primary" onClick={saveEdit} disabled={saving}>
              {saving ? 'Saqlanmoqda...' : creating ? 'Qo‘shish' : 'Saqlash'}
            </button>
            </>
          )}
        >
          {error && <div className="alert alert-error">{error}</div>}
          <FormSection title="Asosiy">
            <FormRow>
              <div>
                <label className="field-label">Familiya</label>
                <input className="input" value={form.lastName} onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}/>
              </div>
              <div>
                <label className="field-label">Ism</label>
                <input className="input" value={form.firstName} onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}/>
              </div>
            </FormRow>
            <div>
              <label className="field-label">Telefon</label>
              <PhoneInput value={form.phone} onChange={(phone) => setForm((f) => ({ ...f, phone }))}/>
            </div>
            <FormRow>
              <div>
                <label className="field-label">Manba</label>
                <input className="input" list="crm-sources" placeholder="manual, telegram, instagram…" value={form.source} onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}/>
                <datalist id="crm-sources">
                  <option value="manual"/>
                  <option value="telegram"/>
                  <option value="instagram"/>
                </datalist>
              </div>
              {!creating && (<div>
                  <label className="field-label">Holat</label>
                  <select className="input" value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                    {LEAD_STAGES.map((s) => <option key={s.status} value={s.status}>{s.label}</option>)}
                  </select>
                </div>)}
            </FormRow>
            <div>
              <label className="field-label">Izoh</label>
              <textarea className="input" rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}/>
            </div>
          </FormSection>
        </Modal>
      )}
    </PageShell>);
}
