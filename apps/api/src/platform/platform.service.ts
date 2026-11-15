import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionPlan, UserRole } from '@prisma/client';
import { Permission, ORG_PERMISSIONS } from '@avtomaktab/shared';
import { normalizePhone } from '@avtomaktab/shared';
import { hashPassword, normalizeLogin } from '../common/password.util';
import { CreateRegionDto, CreateDistrictDto, CreateOrgWithDirectorDto, LockOrgPermissionsDto, AssignDirectorDto, SetUserCredentialsDto, } from './platform.dto';
@Injectable()
export class PlatformService {
    constructor(private prisma: PrismaService) { }
    async getGlobalKpi() {
        const [organizations, students, groups, users, revenue] = await Promise.all([
            this.prisma.organization.count({ where: { isActive: true } }),
            this.prisma.student.count(),
            this.prisma.group.count({ where: { isActive: true, kind: 'STANDARD' } }),
            this.prisma.user.count({ where: { isActive: true } }),
            this.prisma.payment.aggregate({
                where: { status: 'COMPLETED' },
                _sum: { amount: true },
            }),
        ]);
        const planBreakdown = await this.prisma.organization.groupBy({
            by: ['plan'],
            _count: { id: true },
        });
        return {
            organizations,
            students,
            groups,
            users,
            totalRevenue: Number(revenue._sum.amount || 0),
            planBreakdown: planBreakdown.map((p) => ({ plan: p.plan, count: p._count.id })),
        };
    }
    async updateTenantPlan(organizationId: string, plan: SubscriptionPlan) {
        await this.prisma.organization.update({
            where: { id: organizationId },
            data: { plan },
        });
        await this.prisma.subscription.create({
            data: { organizationId, plan, startsAt: new Date() },
        });
        return { organizationId, plan, updatedAt: new Date() };
    }
    async getPlans() {
        return [
            { id: SubscriptionPlan.BASIC, name: 'Basic', price: 500000, features: ['1 filial', '100 o\'quvchi'] },
            { id: SubscriptionPlan.PRO, name: 'Pro', price: 1500000, features: ['3 filial', '500 o\'quvchi', 'GPS'] },
            { id: SubscriptionPlan.ENTERPRISE, name: 'Enterprise', price: 0, features: ['Cheksiz', 'API', 'White-label'] },
        ];
    }
    async listRegions() {
        return this.prisma.region.findMany({
            include: { _count: { select: { districts: true, organizations: true } } },
            orderBy: { name: 'asc' },
        });
    }
    async createRegion(dto: CreateRegionDto) {
        return this.prisma.region.create({ data: dto });
    }
    async listDistricts(regionId: string) {
        return this.prisma.district.findMany({
            where: { regionId },
            include: { _count: { select: { organizations: true } } },
            orderBy: { name: 'asc' },
        });
    }
    async createDistrict(regionId: string, dto: CreateDistrictDto) {
        const region = await this.prisma.region.findUnique({ where: { id: regionId } });
        if (!region)
            throw new NotFoundException('Viloyat topilmadi');
        return this.prisma.district.create({ data: { regionId, name: dto.name } });
    }
    async listOrganizationsFull() {
        return this.prisma.organization.findMany({
            include: {
                region: true,
                district: true,
                users: {
                    where: { role: UserRole.DIRECTOR },
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        phone: true,
                        login: true,
                        isAccessLocked: true,
                        isActive: true,
                    },
                },
                _count: { select: { students: true, users: true } },
                branches: {
                    where: { isActive: true },
                    select: { id: true, name: true, address: true, phone: true },
                    orderBy: { createdAt: 'asc' },
                },
            },
            orderBy: { createdAt: 'desc' },
        }).then((orgs) => orgs.map((o) => ({
            ...o,
            clickSecretKey: o.clickSecretKey ? '••••••••' : null,
            paymePassword: o.paymePassword ? '••••••••' : null,
            uzumApiKey: o.uzumApiKey ? '••••••••' : null,
            nasiyaToken: o.nasiyaToken ? '••••••••' : null,
            paymentSecretKey: o.paymentSecretKey ? '••••••••' : null,
            subscriptionEndDate: o.subscriptionEndDate,
            subscriptionNote: o.subscriptionNote,
        })));
    }
    async createOrganizationWithDirector(dto: CreateOrgWithDirectorDto) {
        const slugExists = await this.prisma.organization.findUnique({ where: { slug: dto.slug } });
        if (slugExists)
            throw new ConflictException('Slug band');
        const phone = normalizePhone(dto.directorPhone);
        const phoneExists = await this.prisma.user.findUnique({ where: { phone } });
        if (phoneExists)
            throw new ConflictException('Direktor telefoni band');
        const loginBase = dto.directorLogin?.trim()
            ? normalizeLogin(dto.directorLogin)
            : normalizeLogin(`${dto.slug}-admin`);
        const login = await this.ensureUniqueLogin(loginBase, Boolean(dto.directorLogin?.trim()));
        const passwordHash = await hashPassword(dto.directorPassword);
        const locked = dto.lockedPermissions ?? [];
        const branchItems = dto.branches?.filter((b) => b.name?.trim()) ?? [];
        const branchesToCreate = branchItems.length > 0
            ? branchItems.map((b) => ({
                name: b.name.trim(),
                address: b.address ?? dto.address,
                phone: b.phone ?? dto.phone,
            }))
            : [{ name: 'Asosiy filial', address: dto.address, phone: dto.phone }];
        let districtId = dto.districtId;
        const districtName = dto.districtName?.trim();
        if (!districtId && districtName && dto.regionId) {
            const district = await this.prisma.district.upsert({
                where: { regionId_name: { regionId: dto.regionId, name: districtName } },
                update: {},
                create: { regionId: dto.regionId, name: districtName },
            });
            districtId = district.id;
        }
        return this.prisma.$transaction(async (tx) => {
            const org = await tx.organization.create({
                data: {
                    name: dto.name,
                    slug: dto.slug,
                    phone: dto.phone,
                    address: dto.address,
                    regionId: dto.regionId,
                    districtId,
                    lockedPermissions: locked,
                    subscriptions: { create: { plan: 'PRO', startsAt: new Date() } },
                    branches: { create: branchesToCreate },
                },
                include: { branches: true },
            });
            const director = await tx.user.create({
                data: {
                    organizationId: org.id,
                    branchId: null,
                    phone,
                    login,
                    passwordHash,
                    appPasswordPlain: dto.directorPassword,
                    firstName: dto.directorFirstName,
                    lastName: dto.directorLastName,
                    role: UserRole.DIRECTOR,
                    position: 'Direktor',
                    permissions: ORG_PERMISSIONS.filter((p) => !locked.includes(p)),
                },
            });
            return { organization: org, director };
        });
    }
    async lockOrganizationPermissions(organizationId: string, dto: LockOrgPermissionsDto) {
        await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
        return this.prisma.organization.update({
            where: { id: organizationId },
            data: { lockedPermissions: dto.lockedPermissions },
        });
    }
    async assignDirector(organizationId: string, dto: AssignDirectorDto) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            include: { branches: true },
        });
        if (!org)
            throw new NotFoundException('Tashkilot topilmadi');
        const existingDirector = await this.prisma.user.findFirst({
            where: { organizationId, role: UserRole.DIRECTOR, isActive: true },
        });
        if (existingDirector) {
            await this.prisma.user.update({
                where: { id: existingDirector.id },
                data: { isActive: false },
            });
        }
        const phone = normalizePhone(dto.phone);
        const locked = this.parsePerms(org.lockedPermissions);
        const creds: {
            login?: string;
            passwordHash?: string;
            appPasswordPlain?: string;
        } = {};
        if (dto.login) {
            const login = normalizeLogin(dto.login);
            const taken = await this.prisma.user.findFirst({
                where: { login, phone: { not: phone } },
            });
            if (taken)
                throw new ConflictException(`"${login}" login band — boshqa login tanlang`);
            creds.login = login;
        }
        if (dto.password) {
            creds.passwordHash = await hashPassword(dto.password);
            creds.appPasswordPlain = dto.password;
        }
        const defaultPlain = 'ChangeMe1!';
        return this.prisma.user.upsert({
            where: { phone },
            create: {
                organizationId,
                branchId: null,
                phone,
                login: creds.login ?? normalizeLogin(`${org.slug}-admin`),
                passwordHash: creds.passwordHash ?? (await hashPassword(defaultPlain)),
                appPasswordPlain: creds.appPasswordPlain ?? defaultPlain,
                firstName: dto.firstName,
                lastName: dto.lastName,
                role: UserRole.DIRECTOR,
                position: 'Direktor',
                permissions: ORG_PERMISSIONS.filter((p) => !locked.includes(p)),
                isAccessLocked: dto.isAccessLocked ?? false,
            },
            update: {
                organizationId,
                firstName: dto.firstName,
                lastName: dto.lastName,
                role: UserRole.DIRECTOR,
                position: 'Direktor',
                isActive: true,
                isAccessLocked: dto.isAccessLocked ?? false,
                permissions: ORG_PERMISSIONS.filter((p) => !locked.includes(p)),
                ...creds,
            },
        });
    }
    async setUserCredentials(userId: string, dto: SetUserCredentialsDto) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user)
            throw new NotFoundException('Foydalanuvchi topilmadi');
        if (user.role !== UserRole.DIRECTOR && user.role !== UserRole.SUPER_ADMIN) {
            throw new BadRequestException('Faqat direktor yoki super admin uchun');
        }
        const login = normalizeLogin(dto.login);
        const taken = await this.prisma.user.findFirst({
            where: { login, id: { not: userId } },
        });
        if (taken)
            throw new ConflictException(`"${login}" login band — boshqa login tanlang`);
        return this.prisma.user.update({
            where: { id: userId },
            data: {
                login,
                passwordHash: await hashPassword(dto.password),
                appPasswordPlain: dto.password,
            },
            select: { id: true, login: true, firstName: true, lastName: true, role: true },
        });
    }
    async lockDirectorAccess(userId: string, locked: boolean) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user || user.role !== UserRole.DIRECTOR) {
            throw new BadRequestException('Faqat direktor hisobini bloklash mumkin');
        }
        return this.prisma.user.update({
            where: { id: userId },
            data: { isAccessLocked: locked },
        });
    }
    async getAllPermissions() {
        return {
            permissions: Object.values(Permission),
            orgPermissions: ORG_PERMISSIONS,
        };
    }
    private parsePerms(value: unknown): Permission[] {
        if (!Array.isArray(value))
            return [];
        return value.filter((p): p is Permission => ORG_PERMISSIONS.includes(p as Permission));
    }
    private async ensureUniqueLogin(preferred: string, strict: boolean): Promise<string> {
        const base = normalizeLogin(preferred);
        if (!base)
            throw new BadRequestException('Login kiritilishi shart');
        let candidate = base;
        for (let i = 0; i < 50; i++) {
            const exists = await this.prisma.user.findUnique({ where: { login: candidate } });
            if (!exists)
                return candidate;
            if (strict && i === 0) {
                throw new ConflictException(`"${base}" login band — boshqa login tanlang`);
            }
            candidate = `${base}-${i + 2}`;
        }
        throw new ConflictException('Boshqa login tanlang');
    }
    async updateOrganization(organizationId: string, data: {
        name?: string;
        phone?: string;
        address?: string;
        paymentMerchantId?: string;
        paymentUserId?: string;
        paymentTerminalId?: string;
        paymentSecretKey?: string;
        paymentProvider?: string;
        clickMerchantId?: string;
        clickServiceId?: string;
        clickMerchantUserId?: string;
        clickSecretKey?: string;
        paymeMerchantId?: string;
        paymeUsername?: string;
        paymePassword?: string;
        uzumTerminalId?: string;
        uzumApiKey?: string;
        uzumBaseUrl?: string;
        nasiyaToken?: string;
        nasiyaBaseUrl?: string;
    }) {
        await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
        const clean = { ...data };
        for (const key of [
            'clickSecretKey',
            'paymePassword',
            'uzumApiKey',
            'nasiyaToken',
            'paymentSecretKey',
        ] as const) {
            const v = clean[key];
            if (typeof v === 'string' && (v.includes('•') || v === '')) {
                delete clean[key];
            }
        }
        const updated = await this.prisma.organization.update({
            where: { id: organizationId },
            data: clean,
            select: {
                id: true, name: true, phone: true, address: true, slug: true,
                paymentMerchantId: true, paymentUserId: true,
                paymentTerminalId: true, paymentProvider: true,
                clickMerchantId: true, clickServiceId: true, clickMerchantUserId: true,
                paymeMerchantId: true, paymeUsername: true,
                uzumTerminalId: true, uzumBaseUrl: true,
                nasiyaBaseUrl: true,
                clickSecretKey: true, paymePassword: true, uzumApiKey: true,
                nasiyaToken: true, paymentSecretKey: true,
            },
        });
        return {
            ...updated,
            clickSecretKey: updated.clickSecretKey ? '••••••••' : null,
            paymePassword: updated.paymePassword ? '••••••••' : null,
            uzumApiKey: updated.uzumApiKey ? '••••••••' : null,
            nasiyaToken: updated.nasiyaToken ? '••••••••' : null,
            paymentSecretKey: updated.paymentSecretKey ? '••••••••' : null,
        };
    }

    async deleteOrganization(organizationId: string) {
        const org = await this.prisma.organization.findUniqueOrThrow({
            where: { id: organizationId },
            select: { id: true, name: true, slug: true },
        });
        await this.prisma.$transaction([
            this.prisma.user.updateMany({
                where: { organizationId },
                data: { isActive: false, isAccessLocked: true },
            }),
            this.prisma.organization.update({
                where: { id: organizationId },
                data: { isActive: false },
            }),
        ]);
        return { id: org.id, name: org.name, slug: org.slug, deleted: true };
    }

    async updateSubscription(organizationId: string, endDate: string | null, note?: string) {
        await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
        return this.prisma.organization.update({
            where: { id: organizationId },
            data: {
                subscriptionEndDate: endDate ? new Date(endDate) : null,
                subscriptionNote: note ?? null,
            },
            select: { id: true, name: true, subscriptionEndDate: true, subscriptionNote: true },
        });
    }
    async checkAndBlockExpired() {
        const now = new Date();
        const expired = await this.prisma.organization.findMany({
            where: {
                subscriptionEndDate: { lte: now },
                isActive: true,
            },
            select: { id: true, name: true },
        });
        for (const org of expired) {
            await this.prisma.organization.update({
                where: { id: org.id },
                data: { isActive: false },
            });
        }
        return { blocked: expired.length, organizations: expired };
    }
    async recordMetric(metric: string, value: number) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return this.prisma.platformMetric.upsert({
            where: { date_metric: { date: today, metric } },
            create: { date: today, metric, value },
            update: { value },
        });
    }
}
