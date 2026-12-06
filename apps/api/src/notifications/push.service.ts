import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createSign } from 'crypto';
import { readFileSync } from 'fs';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Firebase Cloud Messaging (HTTP v1) orqali push bildirishnoma.
 *
 * Sozlash (.env) — biri yetarli:
 *   FCM_SERVICE_ACCOUNT_FILE=/abs/path/firebase-service-account.json
 *   FCM_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'
 * Sozlanmagan bo'lsa servis jim ishlamaydi (in-app bildirishnomalar odatdagidek ishlaydi).
 */
interface ServiceAccount {
    project_id: string;
    client_email: string;
    private_key: string;
}

export interface PushMessage {
    title: string;
    body: string;
    /** Mobil ilova bosilganda qayerga o'tishni hal qiladi. Qiymatlar string bo'lishi shart (FCM talabi). */
    data?: Record<string, string>;
}

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const ANDROID_CHANNEL_ID = 'schoolhub_default';
const MAX_PARALLEL = 10;

@Injectable()
export class PushService {
    private readonly logger = new Logger(PushService.name);
    private account: ServiceAccount | null | undefined;
    private accessToken: { value: string; expiresAt: number } | null = null;

    constructor(private prisma: PrismaService, private config: ConfigService) { }

    private loadAccount(): ServiceAccount | null {
        if (this.account !== undefined) return this.account;
        try {
            const file = this.config.get<string>('FCM_SERVICE_ACCOUNT_FILE');
            const inline = this.config.get<string>('FCM_SERVICE_ACCOUNT_JSON');
            const raw = file ? readFileSync(file, 'utf8') : inline;
            if (!raw) {
                this.logger.log('FCM sozlanmagan — push bildirishnomalar o‘chiq');
                this.account = null;
                return null;
            }
            const parsed = JSON.parse(raw) as ServiceAccount;
            if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
                throw new Error('service account JSON to‘liq emas');
            }
            this.account = parsed;
            this.logger.log(`FCM yoqildi (project: ${parsed.project_id})`);
        }
        catch (e) {
            this.logger.error(`FCM service account o‘qilmadi: ${e instanceof Error ? e.message : e}`);
            this.account = null;
        }
        return this.account;
    }

    get enabled(): boolean {
        return this.loadAccount() !== null;
    }

    private async getAccessToken(account: ServiceAccount): Promise<string> {
        if (this.accessToken && this.accessToken.expiresAt > Date.now() + 60_000) {
            return this.accessToken.value;
        }
        const now = Math.floor(Date.now() / 1000);
        const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
        const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
            iss: account.client_email,
            scope: FCM_SCOPE,
            aud: TOKEN_URL,
            iat: now,
            exp: now + 3600,
        })}`;
        const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url');
        const res = await fetch(TOKEN_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
                assertion: `${unsigned}.${signature}`,
            }),
        });
        if (!res.ok) {
            throw new Error(`Google OAuth ${res.status}: ${(await res.text()).slice(0, 200)}`);
        }
        const json = (await res.json()) as { access_token: string; expires_in: number };
        this.accessToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
        return json.access_token;
    }

    /**
     * Foydalanuvchilarning barcha qurilmalariga yuboradi. Hech qachon xato tashlamaydi —
     * push ishlamasa ham asosiy jarayon (in-app yozuv) buzilmasligi kerak.
     */
    async sendToUsers(userIds: string[], message: PushMessage): Promise<void> {
        const account = this.loadAccount();
        if (!account) return;
        const ids = [...new Set(userIds.filter(Boolean))];
        if (!ids.length) return;
        try {
            const devices = await this.prisma.pushDevice.findMany({
                where: { userId: { in: ids } },
                select: { token: true, platform: true },
            });
            if (!devices.length) return;
            const accessToken = await this.getAccessToken(account);
            for (let i = 0; i < devices.length; i += MAX_PARALLEL) {
                await Promise.all(devices.slice(i, i + MAX_PARALLEL).map((d) => this.sendOne(account, accessToken, d.token, message)));
            }
        }
        catch (e) {
            this.logger.warn(`Push yuborilmadi: ${e instanceof Error ? e.message : e}`);
        }
    }

    private async sendOne(account: ServiceAccount, accessToken: string, token: string, message: PushMessage) {
        try {
            const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    message: {
                        token,
                        notification: { title: message.title, body: message.body },
                        data: message.data ?? {},
                        android: {
                            priority: 'HIGH',
                            notification: { channel_id: ANDROID_CHANNEL_ID, sound: 'default' },
                        },
                        apns: { payload: { aps: { sound: 'default' } } },
                    },
                }),
            });
            if (res.ok) return;
            const text = await res.text();
            // Ilova o'chirilgan / token eskirgan — keyingi safar urinmaslik uchun o'chiramiz.
            if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/i.test(text) ||
                (res.status === 400 && /INVALID_ARGUMENT/.test(text) && /token/i.test(text))) {
                await this.prisma.pushDevice.deleteMany({ where: { token } });
                return;
            }
            this.logger.warn(`FCM ${res.status}: ${text.slice(0, 200)}`);
        }
        catch (e) {
            this.logger.warn(`FCM tarmoq xatosi: ${e instanceof Error ? e.message : e}`);
        }
    }

    async registerDevice(userId: string, dto: { token: string; platform: string; appVersion?: string; locale?: string }) {
        const data = {
            userId,
            platform: dto.platform,
            // Berilmagan maydonlar mavjud qiymatni o'chirmasin (undefined = o'zgarmaydi).
            appVersion: dto.appVersion,
            locale: dto.locale,
            lastSeenAt: new Date(),
        };
        await this.prisma.pushDevice.upsert({
            where: { token: dto.token },
            create: { token: dto.token, ...data },
            // Qurilmada boshqa hisobga kirilgan bo'lsa — token yangi egaga o'tadi.
            update: data,
        });
        return { ok: true };
    }

    async unregisterDevice(userId: string, token: string) {
        await this.prisma.pushDevice.deleteMany({ where: { token, userId } });
        return { ok: true };
    }
}
