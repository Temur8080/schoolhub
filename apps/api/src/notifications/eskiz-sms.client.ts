const ESKIZ_BASE = 'https://notify.eskiz.uz';
const TOKEN_TTL_MS = 29 * 24 * 60 * 60 * 1000;

type CachedToken = {
    token: string;
    expiresAt: number;
};

const tokens = new Map<string, CachedToken>();

export function toEskizPhone(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    if (digits.startsWith('998') && digits.length === 12)
        return digits;
    if (digits.length === 9)
        return `998${digits}`;
    throw new Error(`Eskiz uchun telefon noto‘g‘ri: ${phone}`);
}

async function login(email: string, password: string): Promise<string> {
    const body = new FormData();
    body.set('email', email);
    body.set('password', password);
    const res = await fetch(`${ESKIZ_BASE}/api/auth/login`, { method: 'POST', body });
    const text = await res.text();
    if (!res.ok)
        throw new Error(`Eskiz login ${res.status}: ${text.slice(0, 300)}`);
    let token = '';
    try {
        const json = JSON.parse(text) as { data?: { token?: string } };
        token = json.data?.token ?? '';
    }
    catch {
        token = '';
    }
    if (!token)
        throw new Error('Eskiz token qaytmadi');
    tokens.set(email, { token, expiresAt: Date.now() + TOKEN_TTL_MS });
    return token;
}

async function tokenFor(email: string, password: string, force = false): Promise<string> {
    const cached = tokens.get(email);
    if (!force && cached && cached.expiresAt > Date.now())
        return cached.token;
    return login(email, password);
}

export async function sendEskizSms(opts: {
    email: string;
    password: string;
    from: string;
    phone: string;
    message: string;
}): Promise<void> {
    const mobile = toEskizPhone(opts.phone);
    const send = async (token: string) => {
        const body = new FormData();
        body.set('mobile_phone', mobile);
        body.set('message', opts.message);
        body.set('from', opts.from || '4546');
        return fetch(`${ESKIZ_BASE}/api/message/sms/send`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body,
        });
    };
    let token = await tokenFor(opts.email, opts.password);
    let res = await send(token);
    if (res.status === 401) {
        token = await tokenFor(opts.email, opts.password, true);
        res = await send(token);
    }
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Eskiz SMS ${res.status}: ${text.slice(0, 300)}`);
    }
}
