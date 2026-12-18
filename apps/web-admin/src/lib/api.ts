import { Permission } from '@schoolhub/shared';
export interface AuthUser {
    id: string;
    phone: string;
    login?: string;
    firstName: string;
    lastName: string;
    role: string;
    organizationId?: string;
    branchId?: string;
    position?: string;
    permissions?: Permission[];
    /** Tashkilot uchun platforma o'chirgan huquqlar */
    lockedPermissions?: string[];
    organizationName?: string;
    profilePhotoBase64?: string | null;
    avatarBase64?: string | null;
}
export function getToken(): string | null {
    if (typeof window === 'undefined')
        return null;
    return localStorage.getItem('token');
}
export function setAuth(token: string, user: AuthUser) {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
}
export function clearAuth() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
}
export function getUser(): AuthUser | null {
    if (typeof window === 'undefined')
        return null;
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
}
export async function refreshUserProfile(): Promise<AuthUser | null> {
    const token = getToken();
    if (!token)
        return null;
    const profile = await api<AuthUser>('/auth/me');
    setAuth(token, profile);
    return profile;
}
function getApiUrl(): string {
    if (typeof window !== 'undefined') {
        const env = process.env.NEXT_PUBLIC_API_URL;
        if (env)
            return env;
        return `http://${window.location.hostname}:3001/api/v1`;
    }
    return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
}
export function getCameraHlsUrl(orgId: string, cameraId: string): string | null {
    const token = getToken();
    if (!token)
        return null;
    return `${getApiUrl()}/organizations/${orgId}/cameras/${cameraId}/hls/index.m3u8?token=${encodeURIComponent(token)}`;
}
export function getCameraLiveUrl(orgId: string, cameraId: string): string | null {
    const token = getToken();
    if (!token)
        return null;
    return `${getApiUrl()}/organizations/${orgId}/cameras/${cameraId}/live?token=${encodeURIComponent(token)}`;
}
export { getApiUrl };
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
    const token = getToken();
    const url = `${getApiUrl()}${path}`;
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    let res: Response;
    try {
        res = await fetch(url, {
            cache: 'no-store',
            ...options,
            headers: {
                ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...options.headers,
            },
        });
    }
    catch {
        throw new Error(`API serverga ulanib bo'lmadi (${url}). API ishga tushiring: cd apps/api && npm run dev`);
    }
    if (!res.ok) {
        const err = await res.json().catch(() => ({ message: res.statusText }));
        // Faqat autentifikatsiya yo‘qolganda chiqaramiz — 403 (huquq) sessiya o‘chmasin
        if (res.status === 401) {
            clearAuth();
        }
        const message = Array.isArray(err.message)
            ? err.message.join('. ')
            : (err.message || 'API xatosi');
        throw new Error(String(message));
    }
    return res.json();
}
export async function apiBlob(path: string): Promise<Blob> {
    const token = getToken();
    const url = `${getApiUrl()}${path}`;
    let res: Response;
    try {
        res = await fetch(url, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            cache: 'no-store',
        });
    }
    catch {
        throw new Error(`API serverga ulanib bo'lmadi (${url}). API ishga tushiring: cd apps/api && npm run dev`);
    }
    if (!res.ok) {
        const err = await res.json().catch(() => ({ message: res.statusText }));
        throw new Error(err.message || 'Faylni yuklab bo‘lmadi');
    }
    return res.blob();
}
export interface SubscriptionWarning {
    daysLeft: number;
    endDate: string;
    note?: string;
}
export async function loginWithPassword(login: string, password: string) {
    return api<{
        accessToken: string;
        user: AuthUser;
        subscriptionWarning?: SubscriptionWarning | null;
    }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ login, password, client: 'panel' }),
    });
}
