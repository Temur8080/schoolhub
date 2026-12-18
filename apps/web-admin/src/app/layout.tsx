import './globals.css';
import './ui-polish.css';
import './sidebar.css';
import './dashboard.css';
import './modals.css';
import './controls.css';
import './theme.css';
import './glass.css';
import './shell.css';
import './page.css';
import type { Metadata, Viewport } from 'next';
import { THEME_BOOT_SCRIPT } from '@/lib/theme-boot';
export const metadata: Metadata = {
    title: 'SchoolHub Admin',
    description: 'SchoolHub — xususiy maktab boshqaruv paneli',
};
export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 5,
    viewportFit: 'cover',
    themeColor: '#f4f5f9',
};
export default function RootLayout({ children }: {
    children: React.ReactNode;
}) {
    return (<html lang="uz" data-theme="sapphire" data-mode="light" data-nav="open" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }}/>
      </head>
      <body>{children}</body>
    </html>);
}
