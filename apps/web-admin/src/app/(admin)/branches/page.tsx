'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Legacy route — filiallar Sozlamalar ichida. */
export default function BranchesPage() {
    const router = useRouter();
    useEffect(() => {
        router.replace('/settings?tab=filiallar');
    }, [router]);
    return null;
}
