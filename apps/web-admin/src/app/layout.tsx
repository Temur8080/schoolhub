import './globals.css';
import './ui-polish.css';
import './sidebar.css';
import './dashboard.css';
import './modals.css';
import type { Metadata, Viewport } from 'next';
export const metadata: Metadata = {
    title: 'Avtomaktab Admin',
    description: 'Avtomaktab boshqaruv paneli',
};
export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 5,
    viewportFit: 'cover',
    themeColor: '#0b1220',
};
export default function RootLayout({ children }: {
    children: React.ReactNode;
}) {
    return (<html lang="uz">
      <body>{children}</body>
    </html>);
}
