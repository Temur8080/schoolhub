import { AdminClientShell } from '@/components/AdminClientShell';

export const dynamic = 'force-dynamic';

export default function AdminLayout({ children }: {
    children: React.ReactNode;
}) {
    return <AdminClientShell>{children}</AdminClientShell>;
}
