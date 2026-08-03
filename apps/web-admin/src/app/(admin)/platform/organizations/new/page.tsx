'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Spinner } from '@/components/ui/Spinner';
export default function NewOrganizationRedirectPage() {
    const router = useRouter();
    useEffect(() => {
        try {
            sessionStorage.setItem('openCreateOrg', '1');
        }
        catch {
        }
        router.replace('/platform/organizations');
    }, [router]);
    return (<div className="loading-shell" style={{ padding: 48, display: 'flex', justifyContent: 'center' }}>
      <Spinner size={36} label="Yuklanmoqda..."/>
    </div>);
}
