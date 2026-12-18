'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { OrgProfilePanel } from '@/components/settings/OrgProfilePanel';
import { OrgPayrollDefaultsPanel } from '@/components/settings/OrgPayrollDefaultsPanel';
import { OrgBranchesPanel } from '@/components/settings/OrgBranchesPanel';
import { OrgNotifyStudentsPanel } from '@/components/settings/OrgNotifyStudentsPanel';
import { OrgAcademicsPanel } from '@/components/settings/OrgAcademicsPanel';
import { Spinner } from '@/components/ui/Spinner';
import { PageHeader } from '@/components/ui/PageHeader';
import './settings2.css';

type SettingsTab = 'tashkilot' | 'oquv' | 'ish-haqqi' | 'filiallar' | 'bildirishnoma' | 'sms';

const ORG_ADMIN_ROLES = ['DIRECTOR', 'MODERATOR'];
const NOTIFY_ROLES = ['DIRECTOR', 'MODERATOR', 'HEAD_TEACHER', 'TEACHER', 'CLASS_TEACHER'];

const ALL_TABS: Array<{
  id: SettingsTab;
  label: string;
  hint: string;
  multibranchOnly?: boolean;
  orgAdminOnly?: boolean;
  notifyOnly?: boolean;
}> = [
  { id: 'tashkilot', label: 'Tashkilot', hint: 'Profil va rekvizitlar', orgAdminOnly: true },
  { id: 'oquv', label: 'O‘quv jarayoni', hint: 'Aralash yoki alohida o‘qish', orgAdminOnly: true },
  { id: 'ish-haqqi', label: 'Ish haqqi', hint: 'Hisoblash qoidalari', orgAdminOnly: true },
  { id: 'filiallar', label: 'Filiallar', hint: 'Filiallar ro‘yxati', orgAdminOnly: true, multibranchOnly: true },
  { id: 'bildirishnoma', label: 'Bildirishnoma', hint: 'Ilova ichida xabar', notifyOnly: true },
  { id: 'sms', label: 'SMS', hint: 'Telefon raqamiga SMS', notifyOnly: true },
];

const TAB_TITLES: Record<SettingsTab, { title: string; description: string }> = {
  tashkilot: {
    title: 'Tashkilot',
    description: 'Profil, telefon, manzil va litsenziya ma’lumotlari',
  },
  oquv: {
    title: 'O‘quv jarayoni',
    description: 'O‘quvchilar faqat o‘z sinfi bilan yoki boshqa sinflar bilan aralash o‘qishi',
  },
  'ish-haqqi': {
    title: 'Ish haqqi hisoblash',
    description: 'Hafta/oy, davomat, terminal vaqti va jarima/bonus siyosati',
  },
  filiallar: {
    title: 'Filiallar',
    description: 'Filiallar ro‘yxati (qo‘shish — Super Admin)',
  },
  bildirishnoma: {
    title: 'Bildirishnoma',
    description: 'O‘quvchilarga ilova ichidagi bildirishnoma yuborish',
  },
  sms: {
    title: 'SMS',
    description: 'O‘quvchilarga telefon orqali SMS yuborish',
  },
};

const TAB_ICONS: Record<SettingsTab, string> = {
  tashkilot: 'M3 21h18M5 21V7l7-4 7 4v14M9 9h1m4 0h1M9 13h1m4 0h1M10 21v-4h4v4',
  oquv: 'M22 10 12 5 2 10l10 5 10-5zM6 12v5c3 2 9 2 12 0v-5',
  'ish-haqqi': 'M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 7v10M18 7v10',
  filiallar: 'M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  bildirishnoma: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
  sms: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
};

function resolveTab(raw: string | null, available: SettingsTab[]): SettingsTab {
  // eski ?tab=xabar havolasini yangi bo‘limga o‘tkazish
  if (raw === 'xabar' && available.includes('bildirishnoma')) return 'bildirishnoma';
  if (raw && available.includes(raw as SettingsTab)) return raw as SettingsTab;
  return available[0] ?? 'tashkilot';
}

function setSettingsQuery(tab: SettingsTab) {
  const params = new URLSearchParams(window.location.search);
  params.set('tab', tab);
  window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <SettingsPageInner />
    </Suspense>
  );
}

function SettingsPageInner() {
  const user = getUser();
  const orgId = user?.organizationId;
  const role = user?.role ?? '';
  const searchParams = useSearchParams();
  const isOrgAdmin = ORG_ADMIN_ROLES.includes(role);
  const canNotify = NOTIFY_ROLES.includes(role);

  const [branchCount, setBranchCount] = useState<number | null>(null);

  const loadBranchCount = useCallback(async () => {
    if (!orgId || !isOrgAdmin) return;
    try {
      const list = await api<{ id: string }[]>(`/organizations/${orgId}/branches`);
      setBranchCount(list.length);
    } catch {
      setBranchCount(1);
    }
  }, [orgId, isOrgAdmin]);

  useEffect(() => {
    void loadBranchCount();
  }, [loadBranchCount]);

  const isMultiBranch = branchCount !== null && branchCount > 1;

  const visibleTabs = ALL_TABS.filter((t) => {
    if (t.orgAdminOnly && !isOrgAdmin) return false;
    if (t.notifyOnly && !canNotify) return false;
    if (t.multibranchOnly && !isMultiBranch) return false;
    return true;
  });
  const availableTabs = visibleTabs.map((t) => t.id);

  const [tab, setTab] = useState<SettingsTab>(() =>
    resolveTab(searchParams.get('tab'), availableTabs),
  );

  useEffect(() => {
    setTab((prev) =>
      availableTabs.includes(prev)
        ? prev
        : resolveTab(searchParams.get('tab'), availableTabs),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMultiBranch, isOrgAdmin, canNotify]);

  function goTab(next: SettingsTab) {
    setTab(next);
    setSettingsQuery(next);
  }

  if (!orgId) {
    return (
      <div className="page-shell page-shell--flow settings2">
        <PageHeader title="Sozlamalar" />
        <div className="settings-alert settings-alert--error">
          Tashkilot topilmadi — direktor yoki moderator hisobi bilan kiring
        </div>
      </div>
    );
  }

  if (!isOrgAdmin && !canNotify) {
    return (
      <div className="page-shell page-shell--flow settings2">
        <PageHeader title="Sozlamalar" />
        <div className="settings-alert settings-alert--error">
          Sozlamalarga kirish huquqi yo‘q
        </div>
      </div>
    );
  }

  const meta = TAB_TITLES[tab];

  return (
    <div className="page-shell page-shell--flow settings2">
      <PageHeader
        title="Sozlamalar"
        description="Tashkilot profili, o‘quv jarayoni, ish haqi va xabarnomalar"
      />

      <div className="settings2__layout">
        <nav className="settings2__nav" aria-label="Sozlamalar bo‘limlari">
          <div className="settings2__nav-title">Bo‘limlar</div>
          {visibleTabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`settings2__nav-item${active ? ' is-active' : ''}`}
                onClick={() => goTab(item.id)}
                aria-current={active ? 'page' : undefined}
              >
                <span className="settings2__nav-icon" aria-hidden>
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d={TAB_ICONS[item.id]} />
                  </svg>
                </span>
                <span className="settings2__nav-text">
                  <span className="settings2__nav-label">{item.label}</span>
                  <span className="settings2__nav-hint">{item.hint}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="settings2__content" key={tab}>
          <div className="settings2__section-head">
            <h2>{meta.title}</h2>
            <p>{meta.description}</p>
          </div>
          {tab === 'tashkilot' && isOrgAdmin && <OrgProfilePanel orgId={orgId} />}
          {tab === 'oquv' && isOrgAdmin && <OrgAcademicsPanel orgId={orgId} />}
          {tab === 'ish-haqqi' && isOrgAdmin && <OrgPayrollDefaultsPanel orgId={orgId} />}
          {tab === 'filiallar' && isOrgAdmin && isMultiBranch && <OrgBranchesPanel />}
          {tab === 'bildirishnoma' && canNotify && <OrgNotifyStudentsPanel channel="inApp" />}
          {tab === 'sms' && canNotify && <OrgNotifyStudentsPanel channel="sms" />}
        </div>
      </div>
    </div>
  );
}
