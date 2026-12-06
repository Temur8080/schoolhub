import { Injectable, Logger, NotFoundException, BadRequestException, } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CrmService } from './crm.service';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { PlatformSettingsService } from '../platform/platform-settings.service';
import { UserRole } from '@prisma/client';
type TgSession = {
    step: 'ask_name' | 'ask_phone';
    firstName?: string;
    lastName?: string;
};
@Injectable()
export class SocialLeadsService {
    private readonly logger = new Logger(SocialLeadsService.name);
    private readonly tgSessions = new Map<string, TgSession>();
    constructor(private prisma: PrismaService, private crm: CrmService, private settings: PlatformSettingsService, private notifications: InAppNotificationsService) { }
    private sessionKey(orgId: string, chatId: string | number) {
        return `${orgId}:${chatId}`;
    }
    async getSocialSettings(organizationId: string) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: {
                telegramBotToken: true,
                telegramBotUsername: true,
                metaVerifyToken: true,
                metaPageAccessToken: true,
                metaAppSecret: true,
            },
        });
        if (!org)
            throw new NotFoundException('Tashkilot topilmadi');
        const publicBase = ((await this.settings.get('APP_PUBLIC_URL')) || 'http://localhost:3001').replace(/\/$/, '');
        return {
            telegramBotUsername: org.telegramBotUsername ?? '',
            telegramConfigured: Boolean(org.telegramBotToken),
            metaConfigured: Boolean(org.metaPageAccessToken && org.metaVerifyToken),
            metaVerifyTokenSet: Boolean(org.metaVerifyToken),
            telegramWebhookUrl: `${publicBase}/api/v1/webhooks/telegram/${organizationId}`,
            metaWebhookUrl: `${publicBase}/api/v1/webhooks/meta/${organizationId}`,
            telegramBotTokenMasked: org.telegramBotToken
                ? `••••${org.telegramBotToken.slice(-4)}`
                : '',
            metaPageAccessTokenMasked: org.metaPageAccessToken
                ? `••••${org.metaPageAccessToken.slice(-4)}`
                : '',
        };
    }
    async updateSocialSettings(organizationId: string, data: {
        telegramBotToken?: string;
        telegramBotUsername?: string;
        metaVerifyToken?: string;
        metaPageAccessToken?: string;
        metaAppSecret?: string;
    }) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { id: true },
        });
        if (!org)
            throw new NotFoundException('Tashkilot topilmadi');
        const patch: Record<string, string | null> = {};
        if (data.telegramBotToken !== undefined) {
            patch.telegramBotToken = data.telegramBotToken.trim() || null;
        }
        if (data.telegramBotUsername !== undefined) {
            patch.telegramBotUsername = data.telegramBotUsername
                .replace(/^@/, '')
                .trim() || null;
        }
        if (data.metaVerifyToken !== undefined) {
            patch.metaVerifyToken = data.metaVerifyToken.trim() || null;
        }
        if (data.metaPageAccessToken !== undefined) {
            patch.metaPageAccessToken = data.metaPageAccessToken.trim() || null;
        }
        if (data.metaAppSecret !== undefined) {
            patch.metaAppSecret = data.metaAppSecret.trim() || null;
        }
        await this.prisma.organization.update({
            where: { id: organizationId },
            data: patch,
        });
        return this.getSocialSettings(organizationId);
    }
    async registerTelegramWebhook(organizationId: string) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { telegramBotToken: true },
        });
        if (!org?.telegramBotToken) {
            throw new BadRequestException('Avval Telegram bot tokenini saqlang');
        }
        const publicBase = ((await this.settings.get('APP_PUBLIC_URL')) || 'http://localhost:3001').replace(/\/$/, '');
        const url = `${publicBase}/api/v1/webhooks/telegram/${organizationId}`;
        const res = await fetch(`https://api.telegram.org/bot${org.telegramBotToken}/setWebhook`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                url,
                allowed_updates: ['message'],
                drop_pending_updates: true,
            }),
        });
        const body = (await res.json()) as {
            ok?: boolean;
            description?: string;
        };
        if (!body.ok) {
            throw new BadRequestException(body.description || 'Telegram webhook o‘rnatilmadi');
        }
        return { ok: true, url };
    }
    async handleTelegramUpdate(organizationId: string, update: any) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { telegramBotToken: true, name: true },
        });
        if (!org?.telegramBotToken)
            return { ok: false };
        const message = update?.message;
        if (!message?.chat?.id)
            return { ok: true };
        const chatId = message.chat.id;
        const token = org.telegramBotToken;
        const text = String(message.text || '').trim();
        const key = this.sessionKey(organizationId, chatId);
        const contactPhone = message.contact?.phone_number as string | undefined;
        const reply = async (msg: string, extra?: Record<string, unknown>) => {
            await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    chat_id: chatId,
                    text: msg,
                    ...extra,
                }),
            }).catch((e) => this.logger.warn(`TG send failed: ${e}`));
        };
        if (text === '/start' || text === '/ariza') {
            this.tgSessions.set(key, { step: 'ask_name' });
            await reply(`Assalomu alaykum! ${org.name} ga xush kelibsiz.\n\nO‘qishga yozilish uchun ism va familiyangizni yuboring.\nMasalan: Temur Odamboyev`, {
                reply_markup: { remove_keyboard: true },
            });
            return { ok: true };
        }
        let session = this.tgSessions.get(key);
        if (!session) {
            this.tgSessions.set(key, { step: 'ask_name' });
            session = this.tgSessions.get(key)!;
            await reply('Avval /start bosing yoki ism-familiyangizni yuboring.');
            return { ok: true };
        }
        if (session.step === 'ask_name' && text && !text.startsWith('/')) {
            const parts = text.split(/\s+/).filter(Boolean);
            session.firstName = parts[0] || 'Telegram';
            session.lastName = parts.slice(1).join(' ') || 'Foydalanuvchi';
            session.step = 'ask_phone';
            this.tgSessions.set(key, session);
            await reply('Telefon raqamingizni yuboring yoki pastdagi tugma orqali ulashing.', {
                reply_markup: {
                    keyboard: [
                        [{ text: '📱 Telefonni ulashish', request_contact: true }],
                    ],
                    resize_keyboard: true,
                    one_time_keyboard: true,
                },
            });
            return { ok: true };
        }
        if (session.step === 'ask_phone') {
            const rawPhone = contactPhone || text;
            const phoneMatch = rawPhone?.replace(/[^\d+]/g, '');
            if (!phoneMatch || phoneMatch.replace(/\D/g, '').length < 9) {
                await reply('Telefon raqamini to‘g‘ri yuboring. Masalan: +998901234567');
                return { ok: true };
            }
            try {
                const result = await this.crm.ingestSocialLead({
                    organizationId,
                    firstName: session.firstName || message.chat.first_name || 'Telegram',
                    lastName: session.lastName || message.chat.last_name || 'Foydalanuvchi',
                    phone: phoneMatch,
                    source: 'telegram',
                    externalId: `tg:${chatId}`,
                    notes: `Telegram @${message.from?.username || chatId}`,
                });
                this.tgSessions.delete(key);
                if (!result.duplicate) {
                    await this.notifyStaffNewLead(organizationId, result.lead);
                }
                await reply(result.duplicate
                    ? 'Arizangiz allaqachon qabul qilingan. Tez orada bog‘lanamiz.'
                    : 'Arizangiz qabul qilindi! Operator tez orada bog‘lanadi. Rahmat!', { reply_markup: { remove_keyboard: true } });
            }
            catch (e) {
                this.logger.error(e);
                await reply('Xatolik yuz berdi. Keyinroq urinib ko‘ring.');
            }
            return { ok: true };
        }
        return { ok: true };
    }
    verifyMetaChallenge(organizationId: string, mode?: string, verifyToken?: string, challenge?: string) {
        return this.prisma.organization
            .findUnique({
            where: { id: organizationId },
            select: { metaVerifyToken: true },
        })
            .then((org) => {
            if (mode === 'subscribe' &&
                org?.metaVerifyToken &&
                verifyToken === org.metaVerifyToken &&
                challenge) {
                return challenge;
            }
            return null;
        });
    }
    verifyMetaSignature(appSecret: string | null | undefined, rawBody: string, signatureHeader?: string) {
        if (!appSecret)
            return true;
        if (!signatureHeader?.startsWith('sha256='))
            return false;
        const expected = createHmac('sha256', appSecret)
            .update(rawBody)
            .digest('hex');
        const received = signatureHeader.slice('sha256='.length);
        try {
            return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(received, 'hex'));
        }
        catch {
            return false;
        }
    }
    async handleMetaWebhook(organizationId: string, body: any) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { metaPageAccessToken: true, name: true },
        });
        if (!org?.metaPageAccessToken)
            return { ok: false };
        const entries = body?.entry ?? [];
        for (const entry of entries) {
            const changes = entry?.changes ?? [];
            for (const change of changes) {
                if (change?.field !== 'leadgen')
                    continue;
                const leadgenId = change?.value?.leadgen_id as string | undefined;
                if (!leadgenId)
                    continue;
                try {
                    await this.ingestInstagramLead(organizationId, leadgenId, org.metaPageAccessToken);
                }
                catch (e) {
                    this.logger.error(`IG lead ${leadgenId}: ${e}`);
                }
            }
        }
        return { ok: true };
    }
    private async ingestInstagramLead(organizationId: string, leadgenId: string, accessToken: string) {
        const url = `https://graph.facebook.com/v19.0/${leadgenId}?access_token=${encodeURIComponent(accessToken)}`;
        const res = await fetch(url);
        if (!res.ok) {
            throw new BadRequestException(`Meta lead yuklanmadi (${res.status})`);
        }
        const data = (await res.json()) as {
            id?: string;
            field_data?: Array<{
                name: string;
                values: string[];
            }>;
        };
        const fields = new Map<string, string>();
        for (const f of data.field_data ?? []) {
            const key = f.name?.toLowerCase?.() ?? '';
            const val = f.values?.[0] ?? '';
            fields.set(key, val);
        }
        const fullName = fields.get('full_name') ||
            fields.get('name') ||
            [fields.get('first_name'), fields.get('last_name')]
                .filter(Boolean)
                .join(' ') ||
            'Instagram';
        const parts = fullName.trim().split(/\s+/);
        const firstName = parts[0] || 'Instagram';
        const lastName = parts.slice(1).join(' ') || 'Lead';
        const phone = fields.get('phone_number') ||
            fields.get('phone') ||
            fields.get('mobile') ||
            '';
        if (!phone) {
            this.logger.warn(`IG lead ${leadgenId} telefon yo‘q`);
            return;
        }
        const result = await this.crm.ingestSocialLead({
            organizationId,
            firstName,
            lastName,
            phone,
            source: 'instagram',
            externalId: `ig:${leadgenId}`,
            notes: `Instagram Lead Ads · ${[...fields.entries()]
                .map(([k, v]) => `${k}: ${v}`)
                .join('; ')}`,
        });
        if (!result.duplicate) {
            await this.notifyStaffNewLead(organizationId, result.lead);
        }
    }
    async notifyStaffNewLead(organizationId: string, lead: {
        id: string;
        firstName: string;
        lastName: string;
        phone: string;
        source: string | null;
    }) {
        const staff = await this.prisma.user.findMany({
            where: {
                organizationId,
                isActive: true,
                role: {
                    in: [UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR],
                },
            },
            select: { id: true },
        });
        const sourceLabel = lead.source === 'telegram'
            ? 'Telegram'
            : lead.source === 'instagram'
                ? 'Instagram'
                : lead.source || 'CRM';
        await this.notifications.notifyUsers({
            organizationId,
            userIds: staff.map((s) => s.id),
            title: `Yangi ariza · ${sourceLabel}`,
            body: `${lead.firstName} ${lead.lastName} · ${lead.phone}`,
            payload: { href: '/crm', leadId: lead.id, source: lead.source },
        });
    }
}
