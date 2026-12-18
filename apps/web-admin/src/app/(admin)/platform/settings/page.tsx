'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { FilterSelect, PageHeader, Panel, SearchInput, Toolbar } from '@/components/ui/PageHeader';
import '../platform2.css';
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
    const [fieldQuery, setFieldQuery] = useState('');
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
    const q = fieldQuery.trim().toLowerCase();
    const allItems = data ? Object.values(data.groups).flatMap((g) => g.items) : [];
    const configuredCount = allItems.filter((i) => i.configured).length;
    const inheritedCount = allItems.filter((i) => i.inherited).length;
    const secretCount = allItems.filter((i) => i.secret).length;
    const needsTarget = (scope === 'ORGANIZATION' && !orgId) || (scope === 'BRANCH' && !branchId);
    const matchItem = (item: SettingItem) => !q || `${item.label} ${item.key} ${item.hint ?? ''}`.toLowerCase().includes(q);
    const dash = (v: number) => (data ? v : '—');
    return (<div className="page-shell page-shell--flow plat2">
      <PageHeader<SettingScope>
        eyebrow="Super admin"
        title="Platform sozlamalari"
        description={scope === 'PLATFORM'
            ? 'Barcha tashkilotlar uchun: URL, SMS gateway, to‘lov va integratsiyalar'
            : scope === 'ORGANIZATION'
                ? 'Tanlangan tashkilot uchun alohida qiymatlar — bo‘sh maydon platformadan meros oladi'
                : 'Filial darajasidagi ixtiyoriy override — bo‘sh bo‘lsa tashkilot qiymati'}
        actions={<button type="button" className="btn btn-primary btn-sm" disabled={saving || !data || needsTarget} onClick={save}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12l5 5L20 7"/></svg>
            <span>{saving ? 'Saqlanmoqda…' : 'Saqlash'}</span>
          </button>}
        stats={[
            { label: 'Sozlangan', value: dash(configuredCount), hint: data ? `${allItems.length} ta maydondan` : undefined, tone: 'success' },
            { label: 'Meros / default', value: dash(inheritedCount), hint: scope === 'PLATFORM' ? 'standart qiymat' : 'yuqori darajadan', tone: 'info' },
            { label: 'Maxfiy kalitlar', value: dash(secretCount), hint: 'faqat yangi qiymat yoziladi', tone: 'warning' },
            { label: 'Tashkilotlar', value: targets.length, hint: `${targets.reduce((n, t) => n + t.branches.length, 0)} ta filial`, tone: 'primary' },
        ]}
        tabs={[
            { value: 'PLATFORM', label: 'Platforma (global)' },
            { value: 'ORGANIZATION', label: 'Tashkilot', count: targets.length || null },
            { value: 'BRANCH', label: 'Filial' },
        ]}
        tab={scope}
        onTab={switchScope}
      />

      <div className="panel plat2-bar">
        <Toolbar end={data?.branch ? (<span className="chip chip--primary">{data.branch.organizationName} / {data.branch.name}</span>) : undefined}>
          <SearchInput value={fieldQuery} onChange={setFieldQuery} placeholder="Sozlama nomi yoki kaliti…"/>
          {(scope === 'ORGANIZATION' || scope === 'BRANCH') && (<FilterSelect label="Tashkilot" value={orgId} onChange={(v) => {
                setOrgId(v);
                setBranchId('');
            }}>
              <option value="">— Tanlang —</option>
              {targets.map((o) => (<option key={o.id} value={o.id}>
                  {o.name} ({o.slug})
                </option>))}
            </FilterSelect>)}
          {scope === 'BRANCH' && (<FilterSelect label="Filial" value={branchId} onChange={setBranchId}>
              <option value="">{orgId ? '— Tanlang —' : 'Avval tashkilot'}</option>
              {branches.map((b) => (<option key={b.id} value={b.id}>
                  {b.name}
                </option>))}
            </FilterSelect>)}
        </Toolbar>
      </div>

      {error && (<div className="alert alert-error">{error}</div>)}
      {ok && (<div className="alert alert-success">{ok}</div>)}

      <div className="grid-main-side">
        <div className="plat2-main">
          {needsTarget && (<div className="panel plat2-empty">
              <div className="plat2-empty__title">{scope === 'ORGANIZATION' ? 'Tashkilotni tanlang' : 'Tashkilot va filialni tanlang'}</div>
              <p>Yuqoridagi filtrdan tanlang — shu daraja uchun sozlamalar yuklanadi.</p>
            </div>)}

          {data && !needsTarget && (() => {
            const paymentKeys = PAYMENT_COLUMNS.filter((k) => data.groups[k] && data.groups[k].items.some(matchItem));
            const otherKeys = GROUP_ORDER.filter((k) => data.groups[k] && !(PAYMENT_COLUMNS as readonly string[]).includes(k) && data.groups[k].items.some(matchItem));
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
                const items = group.items.filter(matchItem);
                const set = group.items.filter((i) => i.configured).length;
                return (<Panel key={groupKey} className="plat2-group" title={group.title} sub={`${set} / ${group.items.length} sozlangan`}>
              <div className="platform-settings-fields">
                {items.map(renderField)}
              </div>
            </Panel>);
            }
            if (!paymentKeys.length && !otherKeys.length) {
                return (<div className="panel plat2-empty">
                <div className="plat2-empty__title">Mos sozlama topilmadi</div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFieldQuery('')}><span>Qidiruvni tozalash</span></button>
              </div>);
            }
            return (<>
            {paymentKeys.length > 0 && (<section className="plat2-section">
                <h2 className="plat2-section__title">To‘lovlar</h2>
                <div className="grid-2">
                  {paymentKeys.map(renderCard)}
                </div>
              </section>)}
            {otherKeys.length > 0 && (<section className="plat2-section">
                {paymentKeys.length > 0 && <h2 className="plat2-section__title">Integratsiyalar va ilova</h2>}
                <div className="grid-2">
                  {otherKeys.map(renderCard)}
                </div>
              </section>)}
          </>);
        })()}
        </div>

        <aside className="plat2-side">
          <Panel title="Joriy daraja" sub={scope === 'PLATFORM' ? 'Global — barcha tashkilotlarga ta’sir qiladi' : scope === 'ORGANIZATION' ? 'Bitta tashkilot' : 'Bitta filial'}>
            {data?.note ? (<p className="plat2-note">{data.note}</p>) : (<p className="plat2-note">{needsTarget ? 'Daraja tanlanmagan.' : 'Yuklanmoqda…'}</p>)}
            {data?.branch && (<p className="plat2-note"><strong>{data.branch.organizationName}</strong> / {data.branch.name}</p>)}
          </Panel>
          <Panel title="Qanday ishlaydi">
            <ul className="plat2-list">
              <li><strong>Platforma</strong> — URL, SMS gateway, mock va umumiy default qiymatlar</li>
              <li><strong>Tashkilot</strong> — Click / Payme / Uzum merchant, slug, CRM — har bir maktab alohida</li>
              <li><strong>Filial</strong> — ixtiyoriy override; bo‘sh bo‘lsa tashkilot qiymati</li>
              <li>Merchant kalitlari platformadan meros olinmaydi</li>
              <li>Maxfiy maydonlar ko‘rsatilmaydi — faqat yangi qiymat yozing</li>
            </ul>
          </Panel>
        </aside>
      </div>
    </div>);
}
