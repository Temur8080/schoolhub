'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { loginWithPassword, setAuth, type SubscriptionWarning } from '@/lib/api';
import { APP_BRAND } from '@/lib/brand';
import { formatDate, formatTime } from '@/lib/format';
import './login.css';

function safeNextPath(raw: string | null): string {
    if (!raw || !raw.startsWith('/') || raw.startsWith('//'))
        return '/dashboard';
    return raw;
}

const FEATURES = [
    { title: "O'quvchilar va guruhlar", text: "Ro'yxatdan o'tkazish, davomat va imtihon natijalari" },
    { title: 'Amaliy darslar jadvali', text: "Instruktor va mashinalar bandligi bir joyda" },
    { title: "To'lovlar va hisobotlar", text: "Kirim-chiqim, ish haqi va oylik hisobotlar" },
];

function Icon({ d, size = 18 }: { d: string; size?: number }) {
    return (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d}/>
    </svg>);
}

const ICONS = {
    user: 'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
    lock: 'M7 11V7a5 5 0 0 1 10 0v4M5 11h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    eyeOff: 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.1 3.9M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6',
    alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
    check: 'M20 6 9 17l-5-5',
    arrow: 'M5 12h14M13 6l6 6-6 6',
    clock: 'M12 7v5l3 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
};

export default function LoginPage() {
    const router = useRouter();
    const [nextPath, setNextPath] = useState('/dashboard');
    const [login, setLogin] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [capsLock, setCapsLock] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [subWarning, setSubWarning] = useState<SubscriptionWarning | null>(null);
    const loginRef = useRef<HTMLInputElement>(null);
    useEffect(() => {
        const q = new URLSearchParams(window.location.search);
        setNextPath(safeNextPath(q.get('next')));
        loginRef.current?.focus();
    }, []);
    async function handleLogin(e: React.FormEvent) {
        e.preventDefault();
        if (loading)
            return;
        setLoading(true);
        setError('');
        try {
            const result = await loginWithPassword(login.trim(), password);
            setAuth(result.accessToken, result.user);
            if (result.subscriptionWarning) {
                setSubWarning(result.subscriptionWarning);
                setLoading(false);
                return;
            }
            const dest = result.user.role === 'PRACTICE_DESK' && nextPath === '/dashboard'
                ? '/schedules'
                : nextPath;
            router.push(dest);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik yuz berdi');
            setLoading(false);
        }
    }
    function handleContinue() {
        setSubWarning(null);
        router.push(nextPath);
    }
    function trackCaps(e: React.KeyboardEvent<HTMLInputElement>) {
        setCapsLock(e.getModifierState?.('CapsLock') ?? false);
    }
    const expired = subWarning ? subWarning.daysLeft <= 0 : false;
    const year = new Date().getFullYear();

    return (<div className="auth">
      <aside className="auth-brand">
        <div className="auth-brand-road" aria-hidden="true"/>
        <div className="auth-brand-top">
          <span className="auth-brand-logo">
            <img src={APP_BRAND.logoSrc} alt="" width={40} height={40}/>
          </span>
          <span className="auth-brand-name">{APP_BRAND.name}</span>
        </div>

        <div className="auth-brand-body">
          <h2 className="auth-brand-title">Avtomaktabingizni bitta tizimda boshqaring</h2>
          <ul className="auth-features">
            {FEATURES.map((f) => (<li key={f.title}>
                <span className="auth-feature-check"><Icon d={ICONS.check} size={14}/></span>
                <div>
                  <div className="auth-feature-title">{f.title}</div>
                  <div className="auth-feature-text">{f.text}</div>
                </div>
              </li>))}
          </ul>
        </div>

        <div className="auth-brand-foot">
          © {year} <a href={APP_BRAND.websiteUrl} target="_blank" rel="noreferrer">{APP_BRAND.domain}</a>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-panel">
          <img src={APP_BRAND.logoSrc} alt={APP_BRAND.name} className="auth-mobile-logo" width={88} height={88}/>

          {subWarning ? (<div className={`auth-sub ${expired ? 'is-expired' : ''}`} role="alert">
              <span className="auth-sub-icon"><Icon d={expired ? ICONS.alert : ICONS.clock} size={28}/></span>
              <h1 className="auth-title">
                {expired ? 'Obuna muddati tugagan' : `Obuna tugashiga ${subWarning.daysLeft} kun qoldi`}
              </h1>
              <p className="auth-subtitle">
                Tugash sanasi: <b>{formatDate(subWarning.endDate)} {formatTime(subWarning.endDate)}</b>
              </p>
              {subWarning.note && <div className="auth-sub-note">{subWarning.note}</div>}
              <p className="auth-sub-hint">
                {expired
                ? "Tashkilot bloklangan. Obunani yangilash uchun administrator bilan bog'laning."
                : "Obunani o'z vaqtida yangilang, aks holda tizim avtomatik bloklanadi."}
              </p>
              {!expired && (<button className="auth-submit" type="button" onClick={handleContinue}>
                  Davom etish <Icon d={ICONS.arrow} size={16}/>
                </button>)}
            </div>) : (<>
              <header className="auth-head">
                <h1 className="auth-title">Tizimga kirish</h1>
                <p className="auth-subtitle">Davom etish uchun login va parolingizni kiriting</p>
              </header>

              {error && (<div className="auth-error" role="alert">
                  <Icon d={ICONS.alert} size={18}/>
                  <span>{error}</span>
                </div>)}

              <form onSubmit={handleLogin}>
                <div className="auth-field">
                  <label className="auth-label" htmlFor="login">Login</label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon"><Icon d={ICONS.user}/></span>
                    <input ref={loginRef} id="login" name="username" className="auth-input" value={login} onChange={(e) => { setLogin(e.target.value); setError(''); }} placeholder="Loginingizni kiriting" autoComplete="username" autoCapitalize="none" spellCheck={false} aria-invalid={!!error} required/>
                  </div>
                </div>

                <div className="auth-field">
                  <label className="auth-label" htmlFor="password">Parol</label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon"><Icon d={ICONS.lock}/></span>
                    <input id="password" name="password" className="auth-input auth-input--pw" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} onKeyUp={trackCaps} onKeyDown={trackCaps} onBlur={() => setCapsLock(false)} placeholder="Parolingizni kiriting" autoComplete="current-password" aria-invalid={!!error} required/>
                    <button type="button" className="auth-eye" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Parolni yashirish' : "Parolni ko'rsatish"} aria-pressed={showPassword}>
                      <Icon d={showPassword ? ICONS.eyeOff : ICONS.eye}/>
                    </button>
                  </div>
                  {capsLock && <p className="auth-hint">Caps Lock yoqilgan</p>}
                </div>

                <button className="auth-submit" type="submit" disabled={loading} aria-busy={loading}>
                  {loading ? (<><span className="auth-spinner" aria-hidden="true"/> Tekshirilmoqda…</>) : 'Kirish'}
                </button>
              </form>

              <p className="auth-help">
                Login yoki parolni unutdingizmi? Avtomaktab administratoriga murojaat qiling.
              </p>
            </>)}

          <footer className="auth-foot">
            <a href="/privacy">Maxfiylik siyosati</a>
            <span aria-hidden="true">·</span>
            <a href={APP_BRAND.websiteUrl} target="_blank" rel="noreferrer">{APP_BRAND.domain}</a>
          </footer>
        </div>
      </main>
    </div>);
}
