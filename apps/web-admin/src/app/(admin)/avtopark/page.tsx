'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageShell } from '@/components/ui/DataTable';
import './avtopark2.css';
import { useBranchContext } from '@/lib/branch-context';

const FleetVehiclesPanel = dynamic(() => import('@/components/FleetVehiclesPanel'), { ssr: false });
const FuelLocationsPanel = dynamic(() => import('@/components/FuelLocationsPanel'), { ssr: false });
const VehicleServicePanel = dynamic(() => import('@/components/VehicleServicePanel'), { ssr: false });

type AvtoparkTab = 'mashinalar' | 'servis' | 'yoqilgi';

const TABS: Array<{ id: AvtoparkTab; label: string }> = [
    { id: 'mashinalar', label: 'Avtobuslar' },
    { id: 'servis', label: 'Servis / Nazorat' },
    { id: 'yoqilgi', label: 'Yoqilg‘i joylari' },
];

const TAB_TITLES: Record<AvtoparkTab, string> = {
    mashinalar: 'Maktab avtobuslari, haydovchi va marshrut',
    servis: 'Yoqilg‘i, ta’mir va texnik yozuvlar',
    yoqilgi: 'Yoqilg‘i quyish joylari va avtobuslarning kunlik kirishlari',
};

function resolveTab(raw: string | null): AvtoparkTab {
    if (!raw) return 'mashinalar';
    if (raw === 'xarita') return 'mashinalar';
    return TABS.some((t) => t.id === raw) ? (raw as AvtoparkTab) : 'mashinalar';
}

function setAvtoparkQuery(tab: AvtoparkTab, vehicleId?: string) {
    const params = new URLSearchParams(window.location.search);
    params.set('tab', tab);
    if (vehicleId) params.set('vehicleId', vehicleId);
    else params.delete('vehicleId');
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
}

export default function AvtoparkPage() {
    const searchParams = useSearchParams();
    const [tab, setTab] = useState<AvtoparkTab>(() => resolveTab(searchParams.get('tab')));
    const [vehicleId, setVehicleId] = useState(() => searchParams.get('vehicleId') ?? '');
    const { activeBranchId, createBranchId } = useBranchContext();
    const branchId = activeBranchId;

    useEffect(() => {
        setTab(resolveTab(searchParams.get('tab')));
        setVehicleId(searchParams.get('vehicleId') ?? '');
    }, [searchParams]);

    function goTab(next: AvtoparkTab) {
        setTab(next);
        const keepVehicle = next === 'servis' ? vehicleId || undefined : undefined;
        if (next !== 'servis') setVehicleId('');
        setAvtoparkQuery(next, keepVehicle);
    }

    return (
        <PageShell className="page-shell--flow avtopark-page avt2">
            <PageHeader<AvtoparkTab>
                title="Avtobuslar"
                description={TAB_TITLES[tab]}
                actions={(
                    <Link href="/fleet" className="btn btn-secondary btn-sm">
                        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/></svg>
                        <span>Xaritada ko‘rish</span>
                    </Link>
                )}
                tabs={TABS.map((t) => ({ value: t.id, label: t.label }))}
                tab={tab}
                onTab={goTab}
            />

            {tab === 'mashinalar' && <FleetVehiclesPanel branchId={branchId} createBranchId={createBranchId} />}
            {tab === 'servis' && <VehicleServicePanel branchId={branchId} initialVehicleId={vehicleId} />}
            {tab === 'yoqilgi' && <FuelLocationsPanel branchId={branchId} />}
        </PageShell>
    );
}
