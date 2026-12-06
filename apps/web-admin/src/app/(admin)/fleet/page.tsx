'use client';
import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { PageHeader } from '@/components/ui/PageHeader';
import { useBranchContext } from '@/lib/branch-context';

const GpsFleetMap = dynamic(() => import('@/components/GpsFleetMap'), { ssr: false });

export default function XaritaPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { activeBranchId } = useBranchContext();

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

    return (
        <div className="page-shell xarita-page">
            <PageHeader title="Xarita" />
            <GpsFleetMap fill branchId={activeBranchId} />
        </div>
    );
}
