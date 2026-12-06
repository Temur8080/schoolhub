import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { OrgPassportView, type PassportData } from './OrgPassportView';

const RESERVED = new Set([
  'login',
  'privacy',
  'jadval',
  'dashboard',
  'students',
  'groups',
  'staff',
  'payments',
  'expenses',
  'payroll',
  'cameras',
  'camera-rooms',
  'rooms',
  'schedules',
  'reports',
  'settings',
  'crm',
  'fleet',
  'avtopark',
  'branches',
  'notifications',
  'platform',
  'attendance',
  'timetable',
  'academics',
  'staff-attendance',
  'api',
  'pay',
  'favicon.ico',
  'icon.png',
  '_next',
]);

function apiBase() {
  const env = process.env.NEXT_PUBLIC_API_URL || process.env.API_INTERNAL_URL;
  if (env) return env.replace(/\/$/, '');
  // Same host PM2: web :3000 talks to api :3001
  return 'http://127.0.0.1:3001/api/v1';
}

async function loadPassport(slug: string): Promise<PassportData | null> {
  try {
    const res = await fetch(`${apiBase()}/public/orgs/${encodeURIComponent(slug)}/passport`, {
      next: { revalidate: 60 },
    });
    if (res.status === 404) return null;
    if (!res.ok) return null;
    return (await res.json()) as PassportData;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const resolved = await params;
  const slug = String(resolved.slug || '').toLowerCase();
  if (!slug || RESERVED.has(slug)) return { title: 'Topilmadi' };
  const data = await loadPassport(slug);
  if (!data) return { title: 'Topilmadi' };
  return {
    title: `${data.name} — maktab passporti`,
    description: data.tagline || data.about,
  };
}

export default async function OrgPassportPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const resolved = await params;
  const slug = String(resolved.slug || '').toLowerCase();
  if (!slug || RESERVED.has(slug)) notFound();
  const data = await loadPassport(slug);
  if (!data) notFound();
  return <OrgPassportView data={data} />;
}
