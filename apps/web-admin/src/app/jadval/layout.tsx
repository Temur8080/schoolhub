import type { Metadata, Viewport } from 'next';
export const metadata: Metadata = {
    title: 'Amaliy jadval · Avtomaktab',
    description: 'Bugungi amaliy mashg‘ulotlar — katta monitor',
};
export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 1,
    themeColor: '#0c1a24',
};
export default function JadvalLayout({ children }: {
    children: React.ReactNode;
}) {
    return children;
}
