'use client';
import { useEffect, useState } from 'react';

/** Tizimga kirgan foydalanuvchi uchun "Kabinet", aks holda "Kirish". */
export default function LandingAuthButton({ className, big }: { className?: string; big?: boolean }) {
    const [authed, setAuthed] = useState(false);
    useEffect(() => { setAuthed(Boolean(localStorage.getItem('token'))); }, []);
    return (<a href={authed ? '/dashboard' : '/login'} className={className}>
      {authed ? 'Kabinetga o‘tish' : big ? 'Tizimga kirish' : 'Kirish'}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 12h14M13 6l6 6-6 6"/>
      </svg>
    </a>);
}
