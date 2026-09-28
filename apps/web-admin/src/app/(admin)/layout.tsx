import { AdminClientShell } from '@/components/AdminClientShell';

export default function AdminLayout({ children }: {
    children: React.ReactNode;
}) {
    return <AdminClientShell>{children}</AdminClientShell>;
}
