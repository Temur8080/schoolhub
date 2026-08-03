'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { PageHeader } from '@/components/ui/PageHeader';
import { useBranchContext } from '@/lib/branch-context';
const GpsFleetMap = dynamic(() => import('@/components/GpsFleetMap'), { ssr: false });
const FleetRoutePanel = dynamic(() => import('@/components/FleetRoutePanel'), { ssr: false });
const FleetVehiclesPanel = dynamic(() => import('@/components/FleetVehiclesPanel'), { ssr: false });
const FuelLocationsPanel = dynamic(() => import('@/components/FuelLocationsPanel'), { ssr: false });
const PracticeAreasPanel = dynamic(() => import('@/components/PracticeAreasPanel'), { ssr: false });
type FleetTab = 'xarita' | 'marshrut' | 'mashinalar' | 'yoqilgi' | 'poligon';
const VALID_TABS: FleetTab[] = ['xarita', 'marshrut', 'mashinalar', 'yoqilgi', 'poligon'];
function resolveTab(raw: string | null): FleetTab {
    if (!raw) return 'xarita';
    if (raw === 'polygons' || raw === 'poligonlar') return 'poligon';
    return VALID_TABS.includes(raw as FleetTab) ? (raw as FleetTab) : 'xarita';
}
export default function FleetPage() {
    const [tab, setTab] = useState<FleetTab>('xarita');
    const { activeBranchId, createBranchId } = useBranchContext();
    const branchId = activeBranchId;
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        setTab(resolveTab(params.get('tab')));
    }, []);
    return (<div>
      <PageHeader title="Jonli xarita" description="GPS ogohlantirishlar Bildirishnomalar bo‘limida"/>

      <div className="tabs">
        <button type="button" className={`tab${tab === 'xarita' ? ' active' : ''}`} onClick={() => setTab('xarita')}>
          Xarita
        </button>
        <button type="button" className={`tab${tab === 'marshrut' ? ' active' : ''}`} onClick={() => setTab('marshrut')}>
          Marshrut
        </button>
        <button type="button" className={`tab${tab === 'mashinalar' ? ' active' : ''}`} onClick={() => setTab('mashinalar')}>
          Mashinalar
        </button>
        <button type="button" className={`tab${tab === 'yoqilgi' ? ' active' : ''}`} onClick={() => setTab('yoqilgi')}>
          Yoqilg&apos;i joylari
        </button>
        <button type="button" className={`tab${tab === 'poligon' ? ' active' : ''}`} onClick={() => setTab('poligon')}>
          Poligonlar
        </button>
      </div>

      {tab === 'xarita' && <GpsFleetMap branchId={branchId}/>}
      {tab === 'marshrut' && <FleetRoutePanel branchId={branchId}/>}
      {tab === 'mashinalar' && <FleetVehiclesPanel branchId={branchId} createBranchId={createBranchId}/>}
      {tab === 'yoqilgi' && <FuelLocationsPanel branchId={branchId}/>}
      {tab === 'poligon' && <PracticeAreasPanel branchId={branchId}/>}
    </div>);
}
