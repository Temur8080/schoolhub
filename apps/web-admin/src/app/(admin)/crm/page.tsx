'use client';
import { useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { PhoneInput, phonePayload } from '@/components/ui/FormattedInputs';
import { PageHeader, StatusBadge } from '@/components/ui/PageHeader';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { formatDate } from '@/lib/format';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
interface Lead {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
    source?: string | null;
    status: string;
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
function sourceLabel(source?: string | null) {
    if (source === 'telegram')
        return 'Telegram';
    if (source === 'instagram')
        return 'Instagram';
    if (source === 'web' || source === 'manual')
        return 'Qo‘lda';
    return source || '—';
}
function SourceBadge({ source }: {
    source?: string | null;
}) {
    const label = sourceLabel(source);
    const tone = source === 'telegram'
        ? { bg: '#e8f4fd', color: '#0b6bcb' }
        : source === 'instagram'
            ? { bg: '#fce7f3', color: '#9d174d' }
            : { bg: '#f1f5f9', color: '#475569' };
    return (<span style={{
            display: 'inline-block',
            padding: '2px 8px',
            borderRadius: 6,
            fontSize: 12,
            fontWeight: 600,
            background: tone.bg,
            color: tone.color,
        }}>
      {label}
    </span>);
}
export default function CrmPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManageIntegrations = user?.role === 'DIRECTOR' || user?.role === 'SUPER_ADMIN' || user?.role === 'SUPPORT' || user?.role === 'MARKETOLOG' || user?.role === 'MODERATOR';
    const [leads, setLeads] = useState<Lead[]>([]);
    const [pipeline, setPipeline] = useState<Pipeline | null>(null);
    const [editing, setEditing] = useState<Lead | null>(null);
    const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', source: '' });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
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
    function load() {
        if (!orgId)
            return;
        Promise.all([
            api<Lead[]>(`/organizations/${orgId}/crm/leads`),
            api<Pipeline>(`/organizations/${orgId}/crm/pipeline`),
        ]).then(([l, p]) => { setLeads(l); setPipeline(p); }).catch(console.error);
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
    function openEdit(l: Lead) {
        setEditing(l);
        setForm({
            firstName: l.firstName,
            lastName: l.lastName,
            phone: l.phone,
            source: l.source ?? '',
        });
        setError('');
    }
    async function saveEdit() {
        if (!orgId || !editing)
            return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/crm/leads/${editing.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ ...form, phone: phonePayload(form.phone) }),
            });
            setEditing(null);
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
    async function convertLead(id: string) {
        if (!orgId)
            return;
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
    return (<PageShell>
      <PageHeader title="CRM" actions={canManageIntegrations ? (<button type="button" className="btn btn-secondary" onClick={() => setShowIntegrations((v) => !v)}>
              {showIntegrations ? 'Integratsiyani yopish' : 'Telegram / Instagram'}
            </button>) : undefined}>
        {pipeline && (
          <div className="page-head__stats">
            <div className="page-head__stat"><strong>{pipeline.leads}</strong><span>Ochiq arizalar</span></div>
            <div className="page-head__stat"><strong>{pipeline.enrolled}</strong><span>Yozilgan o‘quvchilar</span></div>
            <div className="page-head__stat"><strong>{pipeline.active}</strong><span>O‘qiyotgan</span></div>
            <div className="page-head__stat" title="O‘quvchiga aylangan arizalar / barcha arizalar">
              <strong>{pipeline.conversionRate == null ? '—' : `${pipeline.conversionRate}%`}</strong>
              <span>
                Konversiya
                {pipeline.leadsTotal ? ` · ${pipeline.leadsConverted ?? 0}/${pipeline.leadsTotal}` : ' · arizalar yo‘q'}
              </span>
            </div>
          </div>
        )}
      </PageHeader>

      {showIntegrations && canManageIntegrations && (<div className="card" style={{ marginBottom: 20, padding: 20 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Ijtimoiy tarmoq arizalari</h3>
          <p style={{ margin: '0 0 16px', color: 'var(--muted)', fontSize: 14 }}>
            Telegram bot va Instagram Lead Ads orqali kelgan arizalar CRM ga tushadi.
            Server manzili internetga ochiq bo‘lishi kerak (<code>APP_PUBLIC_URL</code>).
          </p>
          {integErr && <div className="alert alert-error" style={{ marginBottom: 12 }}>{integErr}</div>}
          {integMsg && <div className="alert alert-success" style={{ marginBottom: 12 }}>{integMsg}</div>}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
            <div>
              <h4 style={{ margin: '0 0 12px' }}>Telegram</h4>
              <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
                Holat: {social?.telegramConfigured ? `ulangan ${social.telegramBotTokenMasked}` : 'sozlanmagan'}
                {social?.telegramBotUsername ? ` · @${social.telegramBotUsername}` : ''}
              </p>
              <label className="field-label">Bot token (@BotFather)</label>
              <input className="input" type="password" placeholder={social?.telegramConfigured ? 'Yangi token (ixtiyoriy)' : '123456:ABC...'} value={integForm.telegramBotToken} onChange={(e) => setIntegForm((f) => ({ ...f, telegramBotToken: e.target.value }))} style={{ marginBottom: 10 }}/>
              <label className="field-label">Bot username</label>
              <input className="input" placeholder="maktab_bot" value={integForm.telegramBotUsername} onChange={(e) => setIntegForm((f) => ({ ...f, telegramBotUsername: e.target.value }))} style={{ marginBottom: 10 }}/>
              {social?.telegramWebhookUrl && (<div style={{ marginBottom: 10 }}>
                  <label className="field-label">Webhook URL</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input className="input" readOnly value={social.telegramWebhookUrl}/>
                    <button type="button" className="btn btn-secondary" onClick={() => copyText(social.telegramWebhookUrl)}>
                      Nusxa
                    </button>
                  </div>
                </div>)}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" disabled={integSaving} onClick={saveIntegrations}>
                  Saqlash
                </button>
                <button type="button" className="btn btn-secondary" disabled={integSaving} onClick={registerTelegramWebhook}>
                  Webhookni o‘rnatish
                </button>
              </div>
            </div>

            <div>
              <h4 style={{ margin: '0 0 12px' }}>Instagram (Meta Lead Ads)</h4>
              <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
                Holat: {social?.metaConfigured ? `ulangan ${social.metaPageAccessTokenMasked}` : 'sozlanmagan'}
              </p>
              <label className="field-label">Verify token (o‘zingiz tanlang)</label>
              <input className="input" type="password" placeholder={social?.metaVerifyTokenSet ? 'Yangi verify token' : 'masalan: maktab-verify'} value={integForm.metaVerifyToken} onChange={(e) => setIntegForm((f) => ({ ...f, metaVerifyToken: e.target.value }))} style={{ marginBottom: 10 }}/>
              <label className="field-label">Page access token</label>
              <input className="input" type="password" placeholder={social?.metaPageAccessTokenMasked ? 'Yangi token' : 'EAAB...'} value={integForm.metaPageAccessToken} onChange={(e) => setIntegForm((f) => ({ ...f, metaPageAccessToken: e.target.value }))} style={{ marginBottom: 10 }}/>
              <label className="field-label">App secret (ixtiyoriy, imzo tekshiruvi)</label>
              <input className="input" type="password" placeholder="Meta App Secret" value={integForm.metaAppSecret} onChange={(e) => setIntegForm((f) => ({ ...f, metaAppSecret: e.target.value }))} style={{ marginBottom: 10 }}/>
              {social?.metaWebhookUrl && (<div style={{ marginBottom: 10 }}>
                  <label className="field-label">Callback URL (Meta Developer)</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input className="input" readOnly value={social.metaWebhookUrl}/>
                    <button type="button" className="btn btn-secondary" onClick={() => copyText(social.metaWebhookUrl)}>
                      Nusxa
                    </button>
                  </div>
                  <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
                    Meta da webhook field: <strong>leadgen</strong>. Verify token yuqoridagi bilan bir xil bo‘lsin.
                  </p>
                </div>)}
              <button type="button" className="btn btn-primary" disabled={integSaving} onClick={saveIntegrations}>
                Saqlash
              </button>
            </div>
          </div>
        </div>)}

      <PageBody>
        <DataTable footer={`${leads.length} ta ariza`}>
          <thead>
            <tr>
              <th className="col-no">№</th>
              <th>Ariza</th>
              <th>Manba</th>
              <th>Holat</th>
              <th>Sana</th>
              <th className="col-actions">Amallar</th>
            </tr>
          </thead>
          <tbody>
            {leads.map((l, i) => (<tr key={l.id}>
                <td className="col-no">{i + 1}</td>
                <td><PersonCell name={`${l.lastName} ${l.firstName}`}/></td>
                <td><SourceBadge source={l.source}/></td>
                <td><StatusBadge status={l.status}/></td>
                <td className="cell-muted">{formatDate(l.createdAt)}</td>
                <td className="col-actions">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>
                    {l.status === 'LEAD' && (<button type="button" className="btn btn-secondary" style={{ fontSize: 12, padding: '4px 8px' }} onClick={() => convertLead(l.id)} title="O‘quvchiga aylantirish">
                        Qabul
                      </button>)}
                    <RowActions onEdit={() => openEdit(l)} onDelete={() => deleteLead(l.id)}/>
                  </div>
                </td>
              </tr>))}
            {!leads.length && <tr><td colSpan={6} className="empty empty--state">Arizalar yo'q</td></tr>}
          </tbody>
        </DataTable>
      </PageBody>

      {editing && (
        <Modal
          title="Arizani tahrirlash"
          subtitle={`${form.firstName} ${form.lastName}`.trim() || 'Lead'}
          onClose={() => setEditing(null)}
          size="sm"
          footer={(
            <>
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)} disabled={saving}>Bekor</button>
            <button type="button" className="btn btn-primary" onClick={saveEdit} disabled={saving}>
              {saving ? 'Saqlanmoqda...' : 'Saqlash'}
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
            <div>
              <label className="field-label">Manba</label>
              <input className="input" value={form.source} onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}/>
            </div>
          </FormSection>
        </Modal>
      )}
    </PageShell>);
}
