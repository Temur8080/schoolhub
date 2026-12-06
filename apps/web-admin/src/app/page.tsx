'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getToken } from '@/lib/api';
export default function Home() {
    const router = useRouter();
    useEffect(() => {
        if (getToken()) {
            router.replace('/dashboard');
        }
        else {
            router.replace('/login');
        }
    }, [router]);
    return (<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100dvh', width: '100%' }}>
      Yuklanmoqda...
    </div>);
}
