'use client';
import { useState } from 'react';

type Kind = 'order' | 'contact';
const EMPTY = { name: '', phone: '+998 ', company: '', branches: '', students: '', message: '', website: '' };

function apiUrl(): string {
    return process.env.NEXT_PUBLIC_API_URL || `http://${window.location.hostname}:3001/api/v1`;
}

function I({ d, size = 18 }: { d: string; size?: number }) {
    return (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d}/>
    </svg>);
}
const CART = 'M9 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM20 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6';
const CHAT = 'M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.2A8.4 8.4 0 1 1 21 11.5z';
const SEND = 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z';
const OK = 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3';

export default function LandingLeadForm() {
    const [kind, setKind] = useState<Kind>('order');
    const [form, setForm] = useState(EMPTY);
    const [status, setStatus] = useState<'idle' | 'sending' | 'done'>('idle');
    const [error, setError] = useState('');
    const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        setError('');
        if (!form.name.trim() || form.phone.replace(/\D/g, '').length < 9 || (kind === 'contact' && !form.message.trim())) {
            setError('Majburiy (*) maydonlarni to‘ldiring');
            return;
        }
        setStatus('sending');
        try {
            const body: Record<string, string> = { kind, name: form.name, phone: form.phone, message: form.message };
            if (kind === 'order') {
                body.company = form.company;
                body.branches = form.branches;
                body.students = form.students;
            }
            if (form.website)
                body.website = form.website;
            const res = await fetch(`${apiUrl()}/public/lead`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            if (!res.ok) {
                const data = await res.json().catch(() => null) as { message?: string | string[] } | null;
                const msg = Array.isArray(data?.message) ? data?.message[0] : data?.message;
                throw new Error(msg || 'Yuborib bo‘lmadi, keyinroq urinib ko‘ring');
            }
            setStatus('done');
            setForm(EMPTY);
        }
        catch (err) {
            setError(err instanceof Error && err.message !== 'Failed to fetch' ? err.message : 'Internet aloqasini tekshirib, qayta urinib ko‘ring');
            setStatus('idle');
        }
    }

    if (status === 'done') {
        return (<div className="lp-lead-card lp-lead-done">
        <I d={OK} size={48}/>
        <h3>Rahmat! So‘rovingiz qabul qilindi</h3>
        <p>Mutaxassisimiz tez orada siz bilan bog‘lanadi.</p>
        <button type="button" className="lp-btn lp-btn-outline" onClick={() => setStatus('idle')}>Yana yuborish</button>
      </div>);
    }

    return (<div className="lp-lead-card">
      <div className="lp-lead-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={kind === 'order'} className={kind === 'order' ? 'is-active' : ''} onClick={() => setKind('order')}>
          <I d={CART} size={16}/> Buyurtma berish
        </button>
        <button type="button" role="tab" aria-selected={kind === 'contact'} className={kind === 'contact' ? 'is-active' : ''} onClick={() => setKind('contact')}>
          <I d={CHAT} size={16}/> Savol yuborish
        </button>
      </div>
      <form className="lp-lead-form" onSubmit={submit} noValidate>
        <input type="text" name="website" value={form.website} onChange={set('website')} tabIndex={-1} autoComplete="off" className="lp-hp" aria-hidden="true"/>
        <div className="lp-lead-row">
          <label>
            <span>Ismingiz *</span>
            <input value={form.name} onChange={set('name')} autoComplete="name" maxLength={120}/>
          </label>
          <label>
            <span>Telefon raqam *</span>
            <input type="tel" value={form.phone} onChange={set('phone')} autoComplete="tel" inputMode="tel" maxLength={40}/>
          </label>
        </div>
        {kind === 'order' && (<>
            <label>
              <span>Maktab nomi</span>
              <input value={form.company} onChange={set('company')} autoComplete="organization" maxLength={160}/>
            </label>
            <div className="lp-lead-row">
              <label>
                <span>Filiallar soni</span>
                <input type="number" min="1" inputMode="numeric" value={form.branches} onChange={set('branches')}/>
              </label>
              <label>
                <span>O‘quvchilar soni</span>
                <input type="number" min="1" inputMode="numeric" value={form.students} onChange={set('students')}/>
              </label>
            </div>
          </>)}
        <label>
          <span>Xabar{kind === 'contact' ? ' *' : ''}</span>
          <textarea rows={kind === 'order' ? 3 : 5} value={form.message} onChange={set('message')} maxLength={2000} placeholder={kind === 'order' ? 'Qo‘shimcha istaklar (ixtiyoriy)' : 'Savolingizni yozing'}/>
        </label>
        {error && <p className="lp-lead-err" role="alert">{error}</p>}
        <button type="submit" className="lp-btn lp-btn-blue" disabled={status === 'sending'}>
          <I d={SEND}/>
          {status === 'sending' ? 'Yuborilmoqda…' : kind === 'order' ? 'Buyurtma yuborish' : 'Xabar yuborish'}
        </button>
      </form>
    </div>);
}
