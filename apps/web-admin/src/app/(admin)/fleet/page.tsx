'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { PageHeader, type HeaderStat } from '@/components/ui/PageHeader';
import { PageShell } from '@/components/ui/DataTable';
import type { FleetMapSummary } from '@/components/GpsFleetMap';
import { useBranchContext } from '@/lib/branch-context';
import { formatTime } from '@/lib/format';
import './fleet2.css';

const GpsFleetMap = dynamic(() => import('@/components/GpsFleetMap'), { ssr: false });

export default function XaritaPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { activeBranchId } = useBranchContext();
    const [summary, setSummary] = useState<FleetMapSummary | null>(null);

    useEffect(() => {
        const tab = searchParams.get('tab');
        if (tab && tab !== 'xarita') {
            const params = new URLSearchParams();
            params.set('tab', tab);
            const vehicleId = searchParams.get('vehicleId');
            if (vehicleId) params.set('vehicleId', vehicleId);
            router.replace(`/avtopark?${params.toString()}`);
        }
    }, [searchParams, router]);

    const v = (n: number | undefined) => (summary ? n : <span className="skeleton">0</span>);
    const stats: HeaderStat[] = [
        { label: 'Jami transport', value: v(summary?.vehicles), hint: summary ? `${summary.fuel} ta yoqilg‘i joyi` : undefined, tone: 'primary' },
        { label: 'Onlayn', value: v(summary?.vehiclesOnline), hint: 'GPS signal bor', tone: 'success' },
        { label: 'Harakatda', value: v(summary?.vehiclesMoving), hint: '≥ 1 km/soat', tone: 'info' },
        { label: 'Ogohlantirish', value: v(summary?.vehiclesNoGps), hint: 'GPS signali yo‘q', tone: summary && summary.vehiclesNoGps > 0 ? 'warning' : 'neutral' },
        { label: 'Odamlar jonli', value: v(summary ? summary.staffLive + summary.studentsLive : undefined), hint: summary ? `${summary.staffLive} xodim · ${summary.studentsLive} o‘quvchi` : undefined, tone: 'violet' },
    ];
    const statusTone = !summary ? 'idle' : !summary.live ? 'paused' : summary.anySignal ? 'live' : 'nosignal';
    const statusText = !summary ? 'Ulanmoqda…' : !summary.live ? 'Kuzatuv pauzada' : summary.anySignal ? 'Jonli kuzatuv' : 'Signal yo‘q';

    return (
        <PageShell className="xarita-page fleet2">
            <PageHeader
                title="Xarita"
                description="Avtobuslar, xodimlar va o‘quvchilarning GPS joylashuvi real vaqtda"
                actions={(<>
                    <span className={`fleet2-live fleet2-live--${statusTone}`} role="status">
                        <span className="fleet2-live__dot" aria-hidden />
                        {statusText}
                        {summary?.lastUpdate && <span className="fleet2-live__time">· {formatTime(summary.lastUpdate)}</span>}
                    </span>
                    <Link href="/avtopark" className="btn btn-secondary btn-sm"><span>Avtobuslar</span></Link>
                </>)}
                stats={stats}
            />
            <section className="panel fleet2-map">
                <GpsFleetMap fill branchId={activeBranchId} onSummary={setSummary} />
            </section>
        </PageShell>
    );
}
