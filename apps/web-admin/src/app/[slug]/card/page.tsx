import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { OrgCardView, type PassportCardData } from './OrgCardView';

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
]);

function apiBase() {
  const env = process.env.NEXT_PUBLIC_API_URL || process.env.API_INTERNAL_URL;
  if (env) return env.replace(/\/$/, '');
  return 'http://127.0.0.1:3001/api/v1';
}

async function loadCard(slug: string): Promise<PassportCardData | null> {
  try {
    const res = await fetch(`${apiBase()}/public/orgs/${encodeURIComponent(slug)}/passport-card`, {
      next: { revalidate: 60 },
    });
    if (res.status === 404) return null;
    if (!res.ok) return null;
    return (await res.json()) as PassportCardData;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const key = String(slug || '').toLowerCase();
  if (!key || RESERVED.has(key)) return { title: 'Topilmadi' };
  const data = await loadCard(key);
  if (!data) return { title: 'Topilmadi' };
  return {
    title: `${data.name} — tashrif qog‘ozi`,
    description: 'QR kod orqali maktab passportini ochish',
  };
}

export default async function OrgCardPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const key = String(slug || '').toLowerCase();
  if (!key || RESERVED.has(key)) notFound();
  const data = await loadCard(key);
  if (!data) notFound();
  return <OrgCardView data={data} />;
}
