import { BadRequestException, ConflictException, Injectable, OnModuleInit, Logger, NotFoundException, } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
export type SettingScope = 'PLATFORM' | 'ORGANIZATION' | 'BRANCH';
export type SettingGroup = 'app' | 'org' | 'sms' | 'oneid' | 'eavtotalim' | 'payments' | 'pay_slug' | 'pay_click' | 'pay_payme' | 'pay_uzum' | 'pay_paynet' | 'telematics' | 'crm' | 'branch';
export type SettingDef = {
    key: string;
    label: string;
    group: SettingGroup;
    secret?: boolean;
    boolean?: boolean;
    hint?: string;
    envFallback?: string;
    defaultValue?: string;
    scopes: SettingScope[];
    orgColumn?: string;
};
export const PLATFORM_SETTING_DEFS: SettingDef[] = [
    {
        key: 'APP_PUBLIC_URL',
        label: 'API public URL',
        group: 'app',
        hint: 'Serverning ochiq manzili — to‘lov/CRM webhook shu yerga keladi',
        envFallback: 'APP_PUBLIC_URL',
        defaultValue: 'http://localhost:3001',
        scopes: ['PLATFORM'],
    },
    {
        key: 'ORG_NAME',
        label: 'Tashkilot nomi',
        group: 'org',
        scopes: ['ORGANIZATION'],
        orgColumn: 'name',
    },
    {
        key: 'ORG_PHONE',
        label: 'Telefon',
        group: 'org',
        scopes: ['ORGANIZATION'],
        orgColumn: 'phone',
    },
    {
        key: 'ORG_ADDRESS',
        label: 'Manzil',
        group: 'org',
        scopes: ['ORGANIZATION'],
        orgColumn: 'address',
    },
    {
        key: 'ORG_SLUG',
        label: 'Slug',
        group: 'pay_slug',
        hint: 'Callback: /api/v1/payments/click/{slug}',
        scopes: ['ORGANIZATION'],
        orgColumn: 'slug',
    },
    {
        key: 'CLICK_MERCHANT_ID',
        label: 'Merchant ID',
        group: 'pay_click',
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'clickMerchantId',
    },
    {
        key: 'CLICK_SERVICE_ID',
        label: 'Service ID',
        group: 'pay_click',
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'clickServiceId',
    },
    {
        key: 'CLICK_MERCHANT_USER_ID',
        label: 'Merchant user ID',
        group: 'pay_click',
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'clickMerchantUserId',
    },
    {
        key: 'CLICK_SECRET_KEY',
        label: 'Secret key',
        group: 'pay_click',
        secret: true,
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'clickSecretKey',
    },
    {
        key: 'PAYME_MERCHANT_ID',
        label: 'Merchant ID',
        group: 'pay_payme',
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'paymeMerchantId',
    },
    {
        key: 'PAYME_USERNAME',
        label: 'Username',
        group: 'pay_payme',
        defaultValue: 'Paycom',
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'paymeUsername',
    },
    {
        key: 'PAYME_PASSWORD',
        label: 'Password',
        group: 'pay_payme',
        secret: true,
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'paymePassword',
    },
    {
        key: 'PAYNET_USERNAME',
        label: 'Username',
        group: 'pay_paynet',
        hint: 'Endpoint: /api/v1/payments/paynet/{slug}',
        scopes: ['ORGANIZATION'],
    },
    {
        key: 'PAYNET_PASSWORD',
        label: 'Password',
        group: 'pay_paynet',
        secret: true,
        scopes: ['ORGANIZATION'],
    },
    {
        key: 'PAYNET_SERVICE_ID',
        label: 'Service ID',
        group: 'pay_paynet',
        hint: 'Ixtiyoriy: berilsa, boshqa serviceId rad etiladi',
        scopes: ['ORGANIZATION'],
    },
    {
        key: 'PAYNET_APP_URL',
        label: 'Ilova havolasi',
        group: 'pay_paynet',
        hint: "To'lov sahifasidagi Paynet tugmasi ochadigan havola, masalan https://app.paynet.uz/?m=55243",
        scopes: ['ORGANIZATION'],
    },
    {
        key: 'UZUM_TERMINAL_ID',
        label: 'Terminal ID',
        group: 'pay_uzum',
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'uzumTerminalId',
    },
    {
        key: 'UZUM_MERCHANT_ID',
        label: 'Merchant ID',
        group: 'pay_uzum',
        scopes: ['ORGANIZATION', 'BRANCH'],
    },
    {
        key: 'UZUM_API_KEY',
        label: 'API key',
        group: 'pay_uzum',
        secret: true,
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'uzumApiKey',
    },
    {
        key: 'UZUM_BASE_URL',
        label: 'Base URL',
        group: 'pay_uzum',
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'uzumBaseUrl',
    },
    {
        key: 'UZUM_NASIYA_TOKEN',
        label: 'Nasiya token',
        group: 'pay_uzum',
        secret: true,
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'nasiyaToken',
    },
    {
        key: 'NASIYA_BASE_URL',
        label: 'Nasiya base URL',
        group: 'pay_uzum',
        scopes: ['ORGANIZATION', 'BRANCH'],
        orgColumn: 'nasiyaBaseUrl',
    },
    {
        key: 'SMS_MOCK',
        label: 'SMS mock rejimi',
        group: 'sms',
        boolean: true,
        hint: 'false = shu tashkilot haqiqiy SMS yuboradi. Boshqa tashkilotlar o‘z sozlamasini alohida qo‘yadi',
        envFallback: 'SMS_MOCK',
        defaultValue: 'true',
        scopes: ['PLATFORM', 'ORGANIZATION'],
    },
    {
        key: 'SMS_PROVIDER',
        label: 'SMS provayder',
        group: 'sms',
        hint: 'eskiz — yoki bo‘sh qoldiring va pastdagi email/parolni kiriting',
        envFallback: 'SMS_PROVIDER',
        scopes: ['PLATFORM', 'ORGANIZATION', 'BRANCH'],
    },
    {
        key: 'SMS_ESKIZ_EMAIL',
        label: 'Eskiz email',
        group: 'sms',
        hint: 'my.eskiz.uz kabinetidagi login',
        envFallback: 'SMS_ESKIZ_EMAIL',
        scopes: ['PLATFORM', 'ORGANIZATION', 'BRANCH'],
    },
    {
        key: 'SMS_ESKIZ_PASSWORD',
        label: 'Eskiz parol',
        group: 'sms',
        secret: true,
        envFallback: 'SMS_ESKIZ_PASSWORD',
        scopes: ['PLATFORM', 'ORGANIZATION', 'BRANCH'],
    },
    {
        key: 'SMS_ESKIZ_FROM',
        label: 'Eskiz yuboruvchi (from)',
        group: 'sms',
        hint: 'Kabinetda tasdiqlangan nik. Test: 4546',
        envFallback: 'SMS_ESKIZ_FROM',
        defaultValue: '4546',
        scopes: ['PLATFORM', 'ORGANIZATION', 'BRANCH'],
    },
    {
        key: 'SMS_PROVIDER_URL',
        label: 'SMS provayder URL',
        group: 'sms',
        hint: 'Eskizdan boshqa gateway uchun',
        envFallback: 'SMS_PROVIDER_URL',
        scopes: ['PLATFORM', 'ORGANIZATION', 'BRANCH'],
    },
    {
        key: 'SMS_PROVIDER_TOKEN',
        label: 'SMS provayder token',
        group: 'sms',
        secret: true,
        envFallback: 'SMS_PROVIDER_TOKEN',
        scopes: ['PLATFORM', 'ORGANIZATION', 'BRANCH'],
    },
    {
        key: 'OTP_MOCK_CODE',
        label: 'OTP mock kodi',
        group: 'sms',
        secret: true,
        envFallback: 'OTP_MOCK_CODE',
        defaultValue: '123456',
        scopes: ['PLATFORM'],
    },
    {
        key: 'ONEID_MOCK',
        label: 'OneID mock rejimi',
        group: 'oneid',
        boolean: true,
        hint: 'true = haqiqiy OneID o‘rniga test (local/dev)',
        envFallback: 'ONEID_MOCK',
        defaultValue: 'true',
        scopes: ['PLATFORM'],
    },
    {
        key: 'ONEID_MOCK_SECRET',
        label: 'OneID mock secret',
        group: 'oneid',
        secret: true,
        hint: 'Faqat mock rejimida — test token imzolash uchun kalit',
        envFallback: 'ONEID_MOCK_SECRET',
        defaultValue: 'dev-oneid-mock',
        scopes: ['PLATFORM'],
    },
    {
        key: 'E_AVTOTALIM_MOCK',
        label: 'e-avtotalim mock',
        group: 'eavtotalim',
        boolean: true,
        hint: 'true = haqiqiy e-avtotalim o‘rniga test',
        envFallback: 'E_AVTOTALIM_MOCK',
        defaultValue: 'true',
        scopes: ['PLATFORM'],
    },
    {
        key: 'E_AVTOTALIM_BASE_URL',
        label: 'e-avtotalim base URL',
        group: 'eavtotalim',
        envFallback: 'E_AVTOTALIM_BASE_URL',
        defaultValue: "https://e-avtota'lim.uz/api",
        scopes: ['ORGANIZATION'],
    },
    {
        key: 'E_AVTOTALIM_API_KEY',
        label: 'e-avtotalim API key',
        group: 'eavtotalim',
        secret: true,
        hint: 'Har bir tashkilot shartnomasi bo‘yicha alohida',
        scopes: ['ORGANIZATION'],
    },
    {
        key: 'UZUM_CALLBACK_SECRET',
        label: 'Uzum callback secret',
        group: 'payments',
        secret: true,
        envFallback: 'UZUM_CALLBACK_SECRET',
        scopes: [],
    },
    {
        key: 'UZUM_CHECKOUT_BASE_URL',
        label: 'Uzum checkout base URL',
        group: 'payments',
        envFallback: 'UZUM_CHECKOUT_BASE_URL',
        defaultValue: 'https://checkout-key.inplat-tech.com',
        scopes: [],
    },
    {
        key: 'UZUM_MOCK',
        label: 'Uzum Checkout mock',
        group: 'payments',
        boolean: true,
        envFallback: 'UZUM_MOCK',
        defaultValue: 'false',
        scopes: [],
    },
    {
        key: 'UZUM_NASIYA_BASE_URL',
        label: 'Uzum Nasiya base URL',
        group: 'payments',
        envFallback: 'UZUM_NASIYA_BASE_URL',
        defaultValue: 'https://merchants-api.uzumnasiya.uz',
        scopes: [],
    },
    {
        key: 'UZUM_NASIYA_WEB_URL',
        label: 'Uzum Nasiya web URL',
        group: 'payments',
        envFallback: 'UZUM_NASIYA_WEB_URL',
        defaultValue: 'https://uzumnasiya.uz',
        scopes: [],
    },
    {
        key: 'UZUM_NASIYA_MOCK',
        label: 'Uzum Nasiya mock',
        group: 'payments',
        boolean: true,
        envFallback: 'UZUM_NASIYA_MOCK',
        defaultValue: 'false',
        scopes: [],
    },
    {
        key: 'TELEMATICS_WEBHOOK_SECRET',
        label: 'GPS webhook secret',
        group: 'telematics',
        secret: true,
        envFallback: 'TELEMATICS_WEBHOOK_SECRET',
        scopes: [],
    },
    {
        key: 'TELEGRAM_BOT_TOKEN',
        label: 'Telegram bot token',
        group: 'crm',
        secret: true,
        scopes: ['ORGANIZATION'],
        orgColumn: 'telegramBotToken',
    },
    {
        key: 'TELEGRAM_BOT_USERNAME',
        label: 'Telegram bot username',
        group: 'crm',
        scopes: ['ORGANIZATION'],
        orgColumn: 'telegramBotUsername',
    },
    {
        key: 'META_VERIFY_TOKEN',
        label: 'Meta verify token',
        group: 'crm',
        secret: true,
        scopes: ['ORGANIZATION'],
        orgColumn: 'metaVerifyToken',
    },
    {
        key: 'META_PAGE_ACCESS_TOKEN',
        label: 'Meta page access token',
        group: 'crm',
        secret: true,
        scopes: ['ORGANIZATION'],
        orgColumn: 'metaPageAccessToken',
    },
    {
        key: 'META_APP_SECRET',
        label: 'Meta app secret',
        group: 'crm',
        secret: true,
        scopes: ['ORGANIZATION'],
        orgColumn: 'metaAppSecret',
    },
    {
        key: 'REFERRAL_BONUS_AMOUNT',
        label: 'Referral bonus (so‘m)',
        group: 'crm',
        hint: 'Hodim o‘quvchi olib kelganda',
        scopes: ['ORGANIZATION'],
        orgColumn: 'referralBonusAmount',
    },
    {
        key: 'BRANCH_PHONE',
        label: 'Filial telefoni',
        group: 'branch',
        scopes: ['BRANCH'],
    },
    {
        key: 'BRANCH_ADDRESS',
        label: 'Filial manzili',
        group: 'branch',
        scopes: ['BRANCH'],
    },
];
const MASK = '••••••••';
const GROUP_TITLES: Record<SettingGroup, string> = {
    app: 'Ilova',
    org: 'Tashkilot profili',
    sms: 'SMS / OTP',
    oneid: 'OneID',
    eavtotalim: 'e-avtotalim',
    payments: 'To‘lov infratuzilmasi',
    pay_slug: 'Slug',
    pay_click: 'Click',
    pay_payme: 'Payme',
    pay_uzum: 'Uzum',
    pay_paynet: 'Paynet',
    telematics: 'GPS / Telematics',
    crm: 'CRM / Marketing',
    branch: 'Filial ma’lumoti',
};
type ResolveCtx = {
    organizationId?: string | null;
    branchId?: string | null;
};
@Injectable()
export class PlatformSettingsService implements OnModuleInit {
    private readonly logger = new Logger(PlatformSettingsService.name);
    private cache = new Map<string, string>();
    private cacheAt = 0;
    private readonly CACHE_TTL_MS = 10000;
    constructor(private prisma: PrismaService, private config: ConfigService) { }
    async onModuleInit() {
        try {
            await this.refreshCache();
            this.logger.log(`Scoped settings loaded (${this.cache.size} rows)`);
        }
        catch (e) {
            this.logger.warn(`Settings load failed: ${e instanceof Error ? e.message : e}`);
        }
    }
    private cacheKey(scope: SettingScope, scopeId: string, key: string) {
        return `${scope}:${scopeId}:${key}`;
    }
    private defByKey(key: string) {
        return PLATFORM_SETTING_DEFS.find((d) => d.key === key);
    }
    private async refreshCache() {
        const rows = await this.prisma.platformSetting.findMany();
        this.cache.clear();
        for (const row of rows) {
            this.cache.set(this.cacheKey(row.scope as SettingScope, row.scopeId, row.key), row.value);
        }
        this.cacheAt = Date.now();
    }
    private async ensureCache() {
        if (Date.now() - this.cacheAt > this.CACHE_TTL_MS) {
            await this.refreshCache();
        }
    }
    private envValue(key: string): string | undefined {
        const def = this.defByKey(key);
        if (!def?.envFallback)
            return undefined;
        const fromEnv = this.config.get<string>(def.envFallback);
        if (fromEnv != null && fromEnv !== '')
            return fromEnv;
        if (key === 'TELEMATICS_WEBHOOK_SECRET') {
            return this.config.get<string>('TELEMICS_WEBHOOK_SECRET') || undefined;
        }
        if (key === 'PAYME_PASSWORD') {
            return this.config.get<string>('PAYME_SECRET_KEY') || undefined;
        }
        return undefined;
    }
    private async scopedRow(scope: SettingScope, scopeId: string, key: string): Promise<string | undefined> {
        await this.ensureCache();
        const ck = this.cacheKey(scope, scopeId, key);
        if (this.cache.has(ck))
            return this.cache.get(ck);
        return undefined;
    }
    async get(key: string): Promise<string | undefined> {
        return this.resolve(key, {});
    }
    async getBool(key: string, fallback = false): Promise<boolean> {
        const v = await this.get(key);
        if (v == null || v === '')
            return fallback;
        return v === 'true' || v === '1' || v === 'yes';
    }
    async resolve(key: string, ctx: ResolveCtx = {}): Promise<string | undefined> {
        const def = this.defByKey(key);
        const orgOnly = !!def &&
            def.scopes.length > 0 &&
            !def.scopes.includes('PLATFORM');
        const allowsPlatformRow = !def || def.scopes.includes('PLATFORM') || def.scopes.length === 0;
        if (ctx.branchId) {
            const b = await this.scopedRow('BRANCH', ctx.branchId, key);
            if (b != null && b !== '')
                return b;
        }
        if (ctx.organizationId) {
            const o = await this.scopedRow('ORGANIZATION', ctx.organizationId, key);
            if (o != null && o !== '')
                return o;
            if (def?.orgColumn) {
                const org = await this.prisma.organization.findUnique({
                    where: { id: ctx.organizationId },
                    select: { [def.orgColumn]: true } as Record<string, boolean>,
                });
                const raw = org ? (org as Record<string, unknown>)[def.orgColumn] : undefined;
                if (raw != null && String(raw) !== '')
                    return String(raw);
            }
            if (orgOnly) {
                const env = this.envValue(key);
                if (env != null)
                    return env;
                return def?.defaultValue;
            }
        }
        if (allowsPlatformRow) {
            const p = await this.scopedRow('PLATFORM', '', key);
            if (p != null && p !== '')
                return p;
        }
        const env = this.envValue(key);
        if (env != null)
            return env;
        return def?.defaultValue;
    }
    async listTargets() {
        const orgs = await this.prisma.organization.findMany({
            where: { isActive: true },
            orderBy: { name: 'asc' },
            select: {
                id: true,
                name: true,
                slug: true,
                branches: {
                    where: { isActive: true },
                    orderBy: { name: 'asc' },
                    select: { id: true, name: true, phone: true, address: true },
                },
            },
        });
        return { organizations: orgs };
    }
    async listForAdmin(scope: SettingScope, scopeId = '') {
        if (scope === 'ORGANIZATION' && !scopeId) {
            throw new BadRequestException('organizationId kerak');
        }
        if (scope === 'BRANCH' && !scopeId) {
            throw new BadRequestException('branchId kerak');
        }
        let orgId: string | null = null;
        let branchMeta: {
            id: string;
            name: string;
            organizationId: string;
            organizationName: string;
        } | null = null;
        if (scope === 'ORGANIZATION') {
            const org = await this.prisma.organization.findUnique({
                where: { id: scopeId },
                select: { id: true, name: true, slug: true },
            });
            if (!org)
                throw new NotFoundException('Tashkilot topilmadi');
            orgId = org.id;
        }
        if (scope === 'BRANCH') {
            const branch = await this.prisma.branch.findUnique({
                where: { id: scopeId },
                select: {
                    id: true,
                    name: true,
                    organizationId: true,
                    phone: true,
                    address: true,
                    organization: { select: { name: true } },
                },
            });
            if (!branch)
                throw new NotFoundException('Filial topilmadi');
            orgId = branch.organizationId;
            branchMeta = {
                id: branch.id,
                name: branch.name,
                organizationId: branch.organizationId,
                organizationName: branch.organization.name,
            };
        }
        const defs = PLATFORM_SETTING_DEFS.filter((d) => d.scopes.includes(scope));
        const groups: Record<string, Array<{
            key: string;
            label: string;
            value: string | null;
            secret: boolean;
            boolean: boolean;
            hint?: string;
            configured: boolean;
            inherited?: boolean;
        }>> = {};
        for (const def of defs) {
            let raw: string | undefined;
            let inherited = false;
            if (scope === 'PLATFORM') {
                raw = await this.scopedRow('PLATFORM', '', def.key);
                if (raw == null || raw === '') {
                    raw = this.envValue(def.key) ?? def.defaultValue;
                    inherited = Boolean(raw);
                }
            }
            else if (scope === 'ORGANIZATION') {
                raw = await this.scopedRow('ORGANIZATION', scopeId, def.key);
                if ((raw == null || raw === '') && def.orgColumn) {
                    const org = await this.prisma.organization.findUnique({
                        where: { id: scopeId },
                        select: { [def.orgColumn]: true } as Record<string, boolean>,
                    });
                    const col = org
                        ? (org as Record<string, unknown>)[def.orgColumn]
                        : undefined;
                    if (col != null && String(col) !== '')
                        raw = String(col);
                }
                if (raw == null || raw === '') {
                    if (def.scopes.includes('PLATFORM')) {
                        const fallback = await this.resolve(def.key, {});
                        raw = fallback;
                        inherited = Boolean(fallback);
                    }
                    else if (def.defaultValue) {
                        raw = def.defaultValue;
                        inherited = true;
                    }
                }
            }
            else {
                raw = await this.scopedRow('BRANCH', scopeId, def.key);
                if ((raw == null || raw === '') && def.key === 'BRANCH_PHONE' && branchMeta) {
                    const b = await this.prisma.branch.findUnique({
                        where: { id: scopeId },
                        select: { phone: true },
                    });
                    if (b?.phone)
                        raw = b.phone;
                }
                if ((raw == null || raw === '') && def.key === 'BRANCH_ADDRESS' && branchMeta) {
                    const b = await this.prisma.branch.findUnique({
                        where: { id: scopeId },
                        select: { address: true },
                    });
                    if (b?.address)
                        raw = b.address;
                }
                if (raw == null || raw === '') {
                    const fallback = await this.resolve(def.key, {
                        organizationId: orgId,
                    });
                    if (fallback != null && fallback !== def.defaultValue) {
                        raw = fallback;
                        inherited = true;
                    }
                    else if (fallback != null && def.scopes.includes('PLATFORM')) {
                        raw = fallback;
                        inherited = true;
                    }
                    else if (fallback === def.defaultValue && def.defaultValue) {
                        raw = def.defaultValue;
                        inherited = true;
                    }
                }
            }
            const configured = raw != null && raw !== '' && !inherited;
            const value = def.secret && raw && !inherited ? MASK : raw ?? null;
            const g = def.group;
            if (!groups[g])
                groups[g] = [];
            let hint = def.hint;
            if (inherited) {
                if (scope === 'PLATFORM') {
                    const base = def.hint ?? '';
                    hint = base
                        ? `${base} — hozir .env yoki default qiymat`
                        : 'Hozir .env yoki default qiymat (panelda saqlanmagan)';
                }
                else {
                    const base = def.hint ?? '';
                    hint = base
                        ? `${base} — yuqoridan meros`
                        : 'Yuqoridan meros (tashkilot / platforma)';
                }
            }
            groups[g].push({
                key: def.key,
                label: def.label,
                value,
                secret: !!def.secret,
                boolean: !!def.boolean,
                hint,
                configured,
                inherited,
            });
        }
        const ordered: Record<string, {
            title: string;
            items: (typeof groups)[string];
        }> = {};
        for (const g of Object.keys(GROUP_TITLES) as SettingGroup[]) {
            if (groups[g]?.length) {
                ordered[g] = { title: GROUP_TITLES[g], items: groups[g] };
            }
        }
        return {
            scope,
            scopeId,
            branch: branchMeta,
            groups: ordered,
            note: scope === 'PLATFORM'
                ? ''
                : scope === 'ORGANIZATION'
                    ? 'Shu tashkilotning o‘z profili, Click/Payme/Uzum va CRM. Boshqa maktablarga ta’sir qilmaydi.'
                    : 'Shu filial uchun maxsus override. Bo‘sh = shu tashkilot qiymati.',
        };
    }
    async updateMany(scope: SettingScope, scopeId: string, patch: Record<string, string | null | undefined>, updatedBy?: string) {
        if (scope === 'ORGANIZATION' && !scopeId) {
            throw new BadRequestException('organizationId kerak');
        }
        if (scope === 'BRANCH' && !scopeId) {
            throw new BadRequestException('branchId kerak');
        }
        const allowed = new Set(PLATFORM_SETTING_DEFS.filter((d) => d.scopes.includes(scope)).map((d) => d.key));
        const orgColumnPatch: Record<string, string | null> = {};
        const branchContact: {
            phone?: string | null;
            address?: string | null;
        } = {};
        for (const [key, raw] of Object.entries(patch)) {
            if (!allowed.has(key))
                continue;
            if (raw === undefined)
                continue;
            if (raw === MASK || raw === '********')
                continue;
            const def = this.defByKey(key)!;
            const value = raw === null || raw === '' ? null : String(raw);
            if (scope === 'ORGANIZATION' && def.orgColumn) {
                orgColumnPatch[def.orgColumn] = value;
                await this.prisma.platformSetting
                    .deleteMany({ where: { scope: 'ORGANIZATION', scopeId, key } })
                    .catch(() => null);
                this.cache.delete(this.cacheKey('ORGANIZATION', scopeId, key));
                continue;
            }
            if (scope === 'BRANCH' && key === 'BRANCH_PHONE') {
                branchContact.phone = value;
                continue;
            }
            if (scope === 'BRANCH' && key === 'BRANCH_ADDRESS') {
                branchContact.address = value;
                continue;
            }
            if (value === null) {
                await this.prisma.platformSetting.deleteMany({
                    where: { scope, scopeId: scope === 'PLATFORM' ? '' : scopeId, key },
                });
                this.cache.delete(this.cacheKey(scope, scope === 'PLATFORM' ? '' : scopeId, key));
                continue;
            }
            const sid = scope === 'PLATFORM' ? '' : scopeId;
            await this.prisma.platformSetting.upsert({
                where: {
                    scope_scopeId_key: { scope, scopeId: sid, key },
                },
                create: { scope, scopeId: sid, key, value, updatedBy },
                update: { value, updatedBy },
            });
            this.cache.set(this.cacheKey(scope, sid, key), value);
        }
        if (scope === 'ORGANIZATION' && Object.keys(orgColumnPatch).length) {
            if (orgColumnPatch.slug != null && orgColumnPatch.slug !== '') {
                const slug = String(orgColumnPatch.slug)
                    .trim()
                    .toLowerCase()
                    .replace(/[^a-z0-9-]+/g, '-')
                    .replace(/^-+|-+$/g, '');
                if (!slug)
                    throw new BadRequestException('Slug noto‘g‘ri');
                const taken = await this.prisma.organization.findFirst({
                    where: { slug, NOT: { id: scopeId } },
                    select: { id: true },
                });
                if (taken)
                    throw new ConflictException('Slug band');
                orgColumnPatch.slug = slug;
            }
            if (orgColumnPatch.name != null && String(orgColumnPatch.name).trim() === '') {
                throw new BadRequestException('Tashkilot nomi bo‘sh bo‘lmasligi kerak');
            }
            await this.prisma.organization.update({
                where: { id: scopeId },
                data: orgColumnPatch,
            });
        }
        if (scope === 'BRANCH' && (branchContact.phone !== undefined || branchContact.address !== undefined)) {
            await this.prisma.branch.update({
                where: { id: scopeId },
                data: branchContact,
            });
        }
        this.cacheAt = Date.now();
        return this.listForAdmin(scope, scope === 'PLATFORM' ? '' : scopeId);
    }
}
