import { Injectable, NotFoundException } from '@nestjs/common';
import { StudentStatus, UserRole, VehicleStatus } from '@prisma/client';
import { toBuffer as qrToBuffer, toDataURL as qrToDataUrl } from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';

type PassportContact = {
    role: string;
    name: string;
    phone: string;
};

type PassportStatOverrides = {
    vehicles?: number;
    instructors?: number;
    groups?: number;
    studentsTotal?: number;
    studentsLearning?: number;
    studentsGraduated?: number;
    branches?: number;
};

type PublicPassportConfig = {
    enabled?: boolean;
    tagline?: string;
    about?: string;
    telegram?: string;
    mapUrl?: string;
    contacts?: PassportContact[];
    /** Qo‘lda ko‘rsatiladigan raqamlar (jonli hisobdan ustun) */
    statsOverrides?: PassportStatOverrides;
};

function asPassport(raw: unknown): PublicPassportConfig | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    return raw as PublicPassportConfig;
}

function asStringArray(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((v) => String(v)).filter(Boolean);
}

function pickStat(override: unknown, live: number): number {
    const n = typeof override === 'number' ? override : Number(override);
    if (!Number.isFinite(n) || n < 0) return live;
    return Math.round(n);
}

@Injectable()
export class PublicOrgService {
    constructor(private prisma: PrismaService) {}

    private passportPublicUrl(slug: string) {
        const base = (process.env.APP_PUBLIC_URL || 'https://mcontrol.uz').replace(/\/$/, '');
        return `${base}/${slug}`;
    }

    private async loadEnabledOrg(slug: string) {
        const key = String(slug || '')
            .trim()
            .toLowerCase()
            .replace(/^\/+|\/+$/g, '');
        if (!key) throw new NotFoundException('Tashkilot topilmadi');

        const org = await this.prisma.organization.findFirst({
            where: { slug: key, isActive: true },
            select: {
                id: true,
                name: true,
                slug: true,
                phone: true,
                email: true,
                address: true,
                inn: true,
                licenseNo: true,
                logoUrl: true,
                primaryColor: true,
                licenseCategories: true,
                publicPassport: true,
                region: { select: { name: true } },
                district: { select: { name: true } },
                branches: {
                    where: { isActive: true },
                    select: { name: true, address: true, phone: true },
                    orderBy: { createdAt: 'asc' },
                    take: 5,
                },
            },
        });
        if (!org) throw new NotFoundException('Tashkilot topilmadi');

        const passport = asPassport(org.publicPassport);
        if (!passport?.enabled) throw new NotFoundException('Passport ochilmagan');
        return { org, passport, key };
    }

    async getPassportQrPng(slug: string): Promise<Buffer> {
        const { key } = await this.loadEnabledOrg(slug);
        const url = this.passportPublicUrl(key);
        return qrToBuffer(url, {
            type: 'png',
            width: 640,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: { dark: '#0b1f1c', light: '#ffffff' },
        });
    }

    async getPassportCard(slug: string) {
        const data = await this.getPassport(slug);
        const url = this.passportPublicUrl(data.slug);
        const qrDataUrl = await qrToDataUrl(url, {
            width: 480,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: { dark: '#0b1f1c', light: '#ffffff' },
        });
        return { ...data, passportUrl: url, qrDataUrl };
    }

    async getPassport(slug: string) {
        const { org, passport } = await this.loadEnabledOrg(slug);

        const [vehicles, instructors, groups, studentGroups] = await Promise.all([
            this.prisma.vehicle.count({
                where: { organizationId: org.id, status: VehicleStatus.ACTIVE },
            }),
            this.prisma.user.count({
                where: {
                    organizationId: org.id,
                    isActive: true,
                    role: { in: [UserRole.INSTRUCTOR, UserRole.THEORY_TEACHER] },
                },
            }),
            this.prisma.group.count({ where: { organizationId: org.id, isActive: true, kind: 'STANDARD' } }),
            this.prisma.student.groupBy({
                by: ['status'],
                where: { organizationId: org.id },
                _count: { _all: true },
            }),
        ]);

        const byStatus = Object.fromEntries(
            studentGroups.map((g) => [g.status, g._count._all]),
        ) as Partial<Record<StudentStatus, number>>;

        const enrolled = byStatus.ENROLLED ?? 0;
        const active = byStatus.ACTIVE ?? 0;
        const graduated = byStatus.GRADUATED ?? 0;
        const studentsLearning = enrolled + active;
        const studentsTotal = studentGroups.reduce((s, g) => s + g._count._all, 0);

        const locationParts = [
            org.region?.name,
            org.district?.name,
            org.address,
        ].filter(Boolean);

        const contacts = Array.isArray(passport.contacts)
            ? passport.contacts
                  .filter((c) => c && (c.name || c.phone))
                  .map((c) => ({
                      role: String(c.role || '').trim() || 'Aloqa',
                      name: String(c.name || '').trim(),
                      phone: String(c.phone || '').trim(),
                  }))
            : [];

        return {
            name: org.name,
            slug: org.slug,
            phone: org.phone,
            email: org.email,
            address: locationParts.join(', ') || org.address,
            region: org.region?.name ?? null,
            district: org.district?.name ?? null,
            inn: org.inn,
            licenseNo: org.licenseNo,
            logoUrl: org.logoUrl,
            primaryColor: org.primaryColor || '#0f766e',
            licenseCategories: asStringArray(org.licenseCategories),
            tagline:
                passport.tagline?.trim() ||
                'Zamonaviy avtomaktab — nazariya, amaliyot va ishonchli natija',
            about:
                passport.about?.trim() ||
                `${org.name} — haydovchilik guvohnomasiga tayyorlov, malakali instruktorlar va zamonaviy o‘quv jarayoni.`,
            telegram: passport.telegram?.trim() || null,
            mapUrl: passport.mapUrl?.trim() || null,
            contacts,
            branches: org.branches,
            stats: {
                vehicles: pickStat(passport.statsOverrides?.vehicles, vehicles),
                instructors: pickStat(passport.statsOverrides?.instructors, instructors),
                groups: pickStat(passport.statsOverrides?.groups, groups),
                studentsTotal: pickStat(passport.statsOverrides?.studentsTotal, studentsTotal),
                studentsLearning: pickStat(passport.statsOverrides?.studentsLearning, studentsLearning),
                studentsGraduated: pickStat(passport.statsOverrides?.studentsGraduated, graduated),
                branches: pickStat(passport.statsOverrides?.branches, org.branches.length),
            },
        };
    }
}
