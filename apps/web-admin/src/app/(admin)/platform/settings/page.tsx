'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
type SettingScope = 'PLATFORM' | 'ORGANIZATION' | 'BRANCH';
type SettingItem = {
    key: string;
    label: string;
    value: string | null;
    secret: boolean;
    boolean: boolean;
    hint?: string;
    configured: boolean;
    inherited?: boolean;
};
type SettingsResponse = {
    scope: SettingScope;
    scopeId: string;
    groups: Record<string, {
        title: string;
        items: SettingItem[];
    }>;
    note: string;
    branch?: {
        id: string;
        name: string;
        organizationId: string;
        organizationName: string;
    } | null;
};
type OrgTarget = {
    id: string;
    name: string;
    slug: string;
    branches: Array<{
        id: string;
        name: string;
    }>;
};
const GROUP_ORDER = [
    'app',
    'org',
    'sms',
    'oneid',
    'eavtotalim',
    'payments',
    'pay_slug',
    'pay_click',
    'pay_payme',
    'pay_uzum',
    'pay_paynet',
    'telematics',
    'crm',
    'branch',
];
const PAYMENT_COLUMNS = ['pay_slug', 'pay_click', 'pay_payme', 'pay_uzum', 'pay_paynet'] as const;
export default function PlatformSettingsPage() {
    const [scope, setScope] = useState<SettingScope>('PLATFORM');
    const [orgId, setOrgId] = useState('');
    const [branchId, setBranchId] = useState('');
    const [targets, setTargets] = useState<OrgTarget[]>([]);
    const [data, setData] = useState<SettingsResponse | null>(null);
    const [draft, setDraft] = useState<Record<string, string>>({});
    const [error, setError] = useState('');
    const [ok, setOk] = useState('');
    const [saving, setSaving] = useState(false);
    const selectedOrg = targets.find((o) => o.id === orgId);
    const branches = selectedOrg?.branches ?? [];
    useEffect(() => {
        api<{
            organizations: OrgTarget[];
        }>('/platform/settings/targets')
            .then((r) => setTargets(r.organizations))
            .catch((e) => setError(e.message));
    }, []);
    const load = useCallback(() => {
        if (scope === 'ORGANIZATION' && !orgId) {
            setData(null);
            return;
        }
        if (scope === 'BRANCH' && !branchId) {
            setData(null);
            return;
        }
        setError('');
        setOk('');
        const q = scope === 'PLATFORM'
            ? '?scope=PLATFORM'
            : scope === 'ORGANIZATION'
                ? `?scope=ORGANIZATION&organizationId=${encodeURIComponent(orgId)}`
                : `?scope=BRANCH&branchId=${encodeURIComponent(branchId)}`;
        api<SettingsResponse>(`/platform/settings${q}`)
            .then((res) => {
            setData(res);
            const next: Record<string, string> = {};
            for (const g of Object.values(res.groups)) {
                for (const item of g.items) {
                    if (item.secret && item.configured)
                        next[item.key] = '';
                    else if (item.inherited)
                        next[item.key] = '';
                    else
                        next[item.key] = item.value ?? '';
                }
            }
            setDraft(next);
        })
            .catch((e) => setError(e.message));
    }, [scope, orgId, branchId]);
    useEffect(() => {
        load();
    }, [load]);
    async function save() {
        if (!data)
            return;
        if (scope === 'ORGANIZATION' && !orgId)
            return;
        if (scope === 'BRANCH' && !branchId)
            return;
        setSaving(true);
        setError('');
        setOk('');
        try {
            const values: Record<string, string | null> = {};
            for (const g of Object.values(data.groups)) {
                for (const item of g.items) {
                    const v = draft[item.key];
                    if (item.secret) {
                        if (v === undefined || v === '')
                            continue;
                        values[item.key] = v;
                    }
                    else {
                        values[item.key] = v ?? '';
                    }
                }
            }
            await api('/platform/settings', {
                method: 'PATCH',
                body: JSON.stringify({
                    scope,
                    organizationId: orgId || undefined,
                    branchId: branchId || undefined,
                    values,
                }),
            });
            setOk('Sozlamalar saqlandi');
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    function switchScope(next: SettingScope) {
        setScope(next);
        setData(null);
        setOk('');
        if (next === 'PLATFORM') {
            setOrgId('');
            setBranchId('');
        }
        if (next === 'ORGANIZATION') {
            setBranchId('');
        }
    }
    return (<div className="page-shell page-shell--flow">
      <PageHeader title="Platform sozlamalari" description={scope === 'PLATFORM'
            ? 'Barcha tashkilotlar uchun: URL, SMS gateway, mock'
            : 'Platforma umumiy · har bir tashkilot / filial alohida'} actions={<button type="button" className="btn btn-primary" disabled={saving ||
                !data ||
                (scope === 'ORGANIZATION' && !orgId) ||
                (scope === 'BRANCH' && !branchId)} onClick={save}>
            {saving ? 'Saqlanmoqda…' : 'Saqlash'}
          </button>}/>

      <div className="settings-scope-tabs">
        {([
            ['PLATFORM', 'Platforma (global)'],
            ['ORGANIZATION', 'Tashkilot'],
            ['BRANCH', 'Filial'],
        ] as const).map(([id, label]) => (<button key={id} type="button" className={scope === id ? 'is-active' : undefined} onClick={() => switchScope(id)}>
            {label}
          </button>))}
      </div>

      {(scope === 'ORGANIZATION' || scope === 'BRANCH') && (<div className="settings-scope-pickers card dash-panel">
          <label>
            <span>Tashkilot</span>
            <select value={orgId} onChange={(e) => {
                setOrgId(e.target.value);
                setBranchId('');
            }}>
              <option value="">— Tanlang —</option>
              {targets.map((o) => (<option key={o.id} value={o.id}>
                  {o.name} ({o.slug})
                </option>))}
            </select>
          </label>

          {scope === 'BRANCH' && (<label>
              <span>Filial</span>
              <select value={branchId} disabled={!orgId} onChange={(e) => setBranchId(e.target.value)}>
                <option value="">— Tanlang —</option>
                {branches.map((b) => (<option key={b.id} value={b.id}>
                    {b.name}
                  </option>))}
              </select>
            </label>)}
        </div>)}

      {data?.note ? (<div className="alert" style={{
                marginBottom: 12,
                background: 'var(--primary-soft)',
                border: '1px solid var(--border)',
            }}>
          {data.note}
          {data.branch && (<>
              {' '}
              · <strong>{data.branch.organizationName}</strong> / {data.branch.name}
            </>)}
        </div>) : null}
      {error && (<div className="alert alert-error" style={{ marginBottom: 12 }}>
          {error}
        </div>)}
      {ok && (<div className="alert alert-success" style={{ marginBottom: 12 }}>
          {ok}
        </div>)}

      {scope === 'ORGANIZATION' && !orgId && (<div className="empty empty--state">Tashkilotni tanlang</div>)}
      {scope === 'BRANCH' && !branchId && (<div className="empty empty--state">Tashkilot va filialni tanlang</div>)}

      {data && (() => {
            const paymentKeys = PAYMENT_COLUMNS.filter((k) => data.groups[k]);
            const otherKeys = GROUP_ORDER.filter((k) => data.groups[k] && !(PAYMENT_COLUMNS as readonly string[]).includes(k));
            function renderField(item: SettingItem) {
                return (<label key={item.key} className="platform-settings-field">
              <span className="platform-settings-label">
                {item.label}
                {item.configured && (<em className="platform-settings-set"> · sozlangan</em>)}
                        {item.inherited && (<em className="platform-settings-inherited">
                            {scope === 'PLATFORM' ? ' · default' : ' · meros'}
                          </em>)}
              </span>
              {item.hint && (<span className="platform-settings-hint">{item.hint}</span>)}
              {item.boolean ? (<select value={draft[item.key] === ''
                            ? ''
                            : draft[item.key] === 'true'
                                ? 'true'
                                : 'false'} onChange={(e) => setDraft((d) => ({ ...d, [item.key]: e.target.value }))}>
                  {scope !== 'PLATFORM' && (<option value="">— Meros —</option>)}
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>) : (<input type={item.secret ? 'password' : 'text'} name={`setting-${item.key}`} autoComplete={item.secret ? 'new-password' : 'off'} data-lpignore="true" data-1p-ignore data-form-type="other" placeholder={item.secret && item.configured
                            ? '•••••••• (yangi qiymat)'
                            : item.inherited
                                ? 'Bo‘sh = meros'
                                : item.key} value={draft[item.key] ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [item.key]: e.target.value }))}/>)}
              <code className="platform-settings-key">{item.key}</code>
            </label>);
            }
            function renderCard(groupKey: string) {
                const group = data!.groups[groupKey];
                return (<section key={groupKey} className="card dash-panel platform-settings-card">
              <h2 className="dash-panel__title">{group.title}</h2>
              <div className="platform-settings-fields">
                {group.items.map(renderField)}
              </div>
            </section>);
            }
            return (<>
            {paymentKeys.length > 0 && (<div className="platform-settings-payments">
                <h2 className="platform-settings-payments__heading">To‘lovlar</h2>
                <div className="platform-settings-payments__cols">
                  {paymentKeys.map(renderCard)}
                </div>
              </div>)}
            <div className="platform-settings-grid">
              {otherKeys.map(renderCard)}
            </div>
          </>);
        })()}

      {scope !== 'PLATFORM' && (<div className="card dash-panel" style={{ marginTop: 16 }}>
          <h2 className="dash-panel__title">Qanday ishlaydi</h2>
          <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-muted)', fontSize: 13, lineHeight: 1.6 }}>
            <li><strong>Tashkilot</strong> — Click / Payme / Uzum merchant, slug, CRM — har bir maktab alohida</li>
            <li><strong>Filial</strong> — ixtiyoriy override; bo‘sh bo‘lsa tashkilot qiymati</li>
            <li>Merchant kalitlari platformadan meros olinmaydi</li>
          </ul>
        </div>)}
    </div>);
}
