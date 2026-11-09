'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { loginWithPassword, setAuth, type SubscriptionWarning } from '@/lib/api';
import { APP_BRAND } from '@/lib/brand';

function safeNextPath(raw: string | null): string {
    if (!raw || !raw.startsWith('/') || raw.startsWith('//'))
        return '/dashboard';
    return raw;
}

export default function LoginPage() {
    const router = useRouter();
    const [nextPath, setNextPath] = useState('/dashboard');
    const [login, setLogin] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [subWarning, setSubWarning] = useState<SubscriptionWarning | null>(null);
    useEffect(() => {
        const q = new URLSearchParams(window.location.search);
        setNextPath(safeNextPath(q.get('next')));
    }, []);
    async function handleLogin(e: React.FormEvent) {
        e.preventDefault();
        setLoading(true);
        setError('');
        try {
            const result = await loginWithPassword(login, password);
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
            setError(err instanceof Error ? err.message : 'Xatolik');
        }
        finally {
            setLoading(false);
        }
    }
    function handleContinue() {
        setSubWarning(null);
        router.push(nextPath);
    }
    return (<div className="login-page">
      <div className="login-card">
        <img src={APP_BRAND.logoSrc} alt={APP_BRAND.name} className="login-logo" width={120} height={120}/>

        {error && <div className="alert-error">{error}</div>}

        {subWarning ? (<div className="sub-warning-box">
            <div className="sub-warning-icon">⚠️</div>
            <h3 className="sub-warning-title">
              {subWarning.daysLeft <= 0
                ? 'Obuna muddati tugagan!'
                : `Obuna tugashiga ${subWarning.daysLeft} kun qoldi!`}
            </h3>
            <p className="sub-warning-date">
              Tugash sanasi: {new Date(subWarning.endDate).toLocaleDateString('uz-UZ')}{' '}
              {new Date(subWarning.endDate).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}
            </p>
            {subWarning.note && (<div className="sub-warning-note">{subWarning.note}</div>)}
            <p className="sub-warning-hint">
              {subWarning.daysLeft <= 0
                ? 'Tashkilot bloklangan. Obunani yangilash uchun administrator bilan bog\'laning.'
                : 'Obunani o\'z vaqtida yangilang, aks holda tizim avtomatik bloklanadi.'}
            </p>
            {subWarning.daysLeft > 0 && (<button className="btn btn-primary" style={{ width: '100%', marginTop: 12 }} onClick={handleContinue}>
                Davom etish
              </button>)}
          </div>) : (<form onSubmit={handleLogin}>
            <div className="field">
              <label className="field-label">Login</label>
              <input className="input" value={login} onChange={(e) => setLogin(e.target.value)} placeholder="Login" autoComplete="username" required/>
            </div>
            <div className="field">
              <label className="field-label">Parol</label>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" required/>
            </div>
            <button className="btn btn-primary" style={{ width: '100%' }} type="submit" disabled={loading}>
              {loading ? 'Kirish...' : 'Kirish'}
            </button>
          </form>)}
      </div>
    </div>);
}
