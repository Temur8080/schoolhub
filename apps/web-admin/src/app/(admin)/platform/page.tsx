'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Spinner } from '@/components/ui/Spinner';
export default function PlatformPage() {
    const router = useRouter();
    useEffect(() => {
        router.replace('/dashboard');
    }, [router]);
    return (<div className="loading-shell">
      <Spinner size={32} label="Yuklanmoqda..."/>
    </div>);
}
