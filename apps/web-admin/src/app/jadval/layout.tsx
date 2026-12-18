import type { Metadata, Viewport } from 'next';
export const metadata: Metadata = {
    title: 'Dars jadvali · SchoolHub',
    description: 'Bugungi dars jadvali — katta monitor',
};
export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 1,
};
export default function JadvalLayout({ children }: {
    children: React.ReactNode;
}) {
    return children;
}
