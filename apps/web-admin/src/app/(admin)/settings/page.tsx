'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { OrgProfilePanel } from '@/components/settings/OrgProfilePanel';
import { OrgPayrollDefaultsPanel } from '@/components/settings/OrgPayrollDefaultsPanel';
import { OrgStaffPayrollPanel } from '@/components/settings/OrgStaffPayrollPanel';
import { OrgBranchesPanel } from '@/components/settings/OrgBranchesPanel';
import { OrgLicenseCategoriesPanel } from '@/components/settings/OrgLicenseCategoriesPanel';
import { OrgNotifyStudentsPanel } from '@/components/settings/OrgNotifyStudentsPanel';
import { Spinner } from '@/components/ui/Spinner';

type SettingsTab = 'tashkilot' | 'ish-haqqi' | 'hodimlar' | 'filiallar' | 'toifalar' | 'xabar';

const ORG_ADMIN_ROLES = ['DIRECTOR', 'MODERATOR'];
const NOTIFY_ROLES = ['DIRECTOR', 'MODERATOR', 'INSTRUCTOR', 'THEORY_TEACHER', 'GROUP_LEADER'];

const ALL_TABS: Array<{
    id: SettingsTab;
    label: string;
    multibranchOnly?: boolean;
    orgAdminOnly?: boolean;
    notifyOnly?: boolean;
}> = [
    { id: 'tashkilot', label: 'Tashkilot', orgAdminOnly: true },
    { id: 'ish-haqqi', label: 'Ish haqqi (standart)', orgAdminOnly: true },
    { id: 'hodimlar', label: 'Hodimlar', orgAdminOnly: true },
    { id: 'filiallar', label: 'Filiallar', orgAdminOnly: true, multibranchOnly: true },
    { id: 'toifalar', label: 'Toifalar', orgAdminOnly: true },
    { id: 'xabar', label: 'O‘quvchilarga xabar', notifyOnly: true },
];

const TAB_TITLES: Record<SettingsTab, string> = {
    tashkilot: "Tashkilot profili va asosiy ma'lumotlar",
    'ish-haqqi': 'Standart stavka, jarima va overtime qoidalari',
    hodimlar: 'Har bir hodim uchun ish haqqi sozlamalari',
    filiallar: "Filiallar ro'yxati (qo'shish — Super Admin)",
    toifalar: 'Haydovchilik toifalari',
    xabar: 'Bitta o‘quvchi, guruh yoki barcha o‘quvchilarga xabar',
};

function resolveTab(raw: string | null, available: SettingsTab[]): SettingsTab {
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
            <div className="alert-error">
                Tashkilot topilmadi — direktor yoki moderator hisobi bilan kiring
            </div>
        );
    }

    if (!isOrgAdmin && !canNotify) {
        return (
            <div className="alert-error">
                Sozlamalarga kirish huquqi yo‘q
            </div>
        );
    }

    return (
        <div className="settings-page">
            <PageHeader title="Sozlamalar" description={TAB_TITLES[tab]} />

            <nav className="tabs tabs--settings" aria-label="Sozlamalar bo'limlari">
                {visibleTabs.map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        className={`tab${tab === item.id ? ' active' : ''}`}
                        onClick={() => goTab(item.id)}
                    >
                        {item.label}
                    </button>
                ))}
            </nav>

            {tab === 'tashkilot' && isOrgAdmin && <OrgProfilePanel orgId={orgId} />}
            {tab === 'ish-haqqi' && isOrgAdmin && <OrgPayrollDefaultsPanel orgId={orgId} />}
            {tab === 'hodimlar' && isOrgAdmin && <OrgStaffPayrollPanel orgId={orgId} />}
            {tab === 'filiallar' && isOrgAdmin && isMultiBranch && <OrgBranchesPanel />}
            {tab === 'toifalar' && isOrgAdmin && <OrgLicenseCategoriesPanel orgId={orgId} />}
            {tab === 'xabar' && canNotify && <OrgNotifyStudentsPanel />}
        </div>
    );
}
