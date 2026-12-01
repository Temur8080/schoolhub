import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { StaffSalaryPeriod, UserRole } from '@prisma/client';
import { STAFF_ROLES } from '@avtomaktab/shared';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { PRACTICAL_DEADLINE_RE } from '../common/geo.util';
import { SalaryCalcConfigDto, SalaryPolicyDto, UpdateOrgSettingsDto } from './org-settings.dto';

const SETTINGS_ROLES = [UserRole.DIRECTOR, UserRole.MODERATOR] as UserRole[];

export type SalaryCalcConfig = {
    weekMode: 'workdays' | 'fixed';
    weekFixed: number;
    monthMode: 'workdays' | 'fixed';
    monthFixed: number;
    attendanceMode: 'first_last' | 'all_segments';
    hourlyPayBasis: 'actual' | 'schedule' | 'schedule_window';
};

export type SalaryPolicy = {
    enabled: boolean;
    lateGraceMinutes: number;
    latePerMinute: number;
    maxDailyFine: number;
    bonusPerMinute: number;
    bonusGraceMinutes: number;
};

const DEFAULT_CALC_CONFIG: SalaryCalcConfig = {
    weekMode: 'workdays',
    weekFixed: 5,
    monthMode: 'workdays',
    monthFixed: 30,
    attendanceMode: 'first_last',
    hourlyPayBasis: 'actual',
};

@Injectable()
export class OrgSettingsService {
    constructor(private prisma: PrismaService) {}

    private assertAccess(user: JwtPayload, organizationId: string) {
        if (!SETTINGS_ROLES.includes(user.role as UserRole)) {
            throw new ForbiddenException('Ruxsat yo‘q');
        }
        if (user.organizationId !== organizationId) {
            throw new ForbiddenException('Ruxsat yo‘q');
        }
    }

    private num(v: unknown): number {
        if (v == null) return 0;
        return Number(v);
    }

    private asInt(v: unknown, fallback: number, min = 0, max = 9999) {
        const n = Math.trunc(Number(v));
        if (!Number.isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, n));
    }

    normalizeCalcConfig(raw: unknown): SalaryCalcConfig {
        const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
        return {
            weekMode: o.weekMode === 'fixed' ? 'fixed' : 'workdays',
            weekFixed: this.asInt(o.weekFixed, 5, 1, 7),
            monthMode: o.monthMode === 'fixed' ? 'fixed' : 'workdays',
            monthFixed: this.asInt(o.monthFixed, 30, 1, 31),
            attendanceMode: o.attendanceMode === 'all_segments' ? 'all_segments' : 'first_last',
            hourlyPayBasis:
                o.hourlyPayBasis === 'schedule' || o.hourlyPayBasis === 'schedule_window' ? o.hourlyPayBasis : 'actual',
        };
    }

    normalizePolicy(raw: unknown, fallbackFromDefaults?: {
        lateGraceMinutes: number;
        latePerMinute: number;
        maxDailyFine: number;
        bonusPerMinute: number;
        bonusGraceMinutes: number;
        enabled?: boolean;
    }): SalaryPolicy {
        const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
        const f = fallbackFromDefaults;
        return {
            enabled: o.enabled !== undefined ? o.enabled !== false : f?.enabled !== false,
            lateGraceMinutes: this.asInt(
                o.lateGraceMinutes ?? f?.lateGraceMinutes,
                f?.lateGraceMinutes ?? 5,
                0,
                480,
            ),
            latePerMinute: Math.max(0, this.num(o.latePerMinute ?? f?.latePerMinute)),
            maxDailyFine: Math.max(0, this.num(o.maxDailyFine ?? f?.maxDailyFine)),
            bonusPerMinute: Math.max(0, this.num(o.bonusPerMinute ?? f?.bonusPerMinute)),
            bonusGraceMinutes: this.asInt(
                o.bonusGraceMinutes ?? f?.bonusGraceMinutes,
                f?.bonusGraceMinutes ?? 0,
                0,
                480,
            ),
        };
    }

    private normalizeOverrides(raw: unknown): Record<string, Omit<SalaryPolicy, 'enabled'>> {
        if (!raw || typeof raw !== 'object') return {};
        const out: Record<string, Omit<SalaryPolicy, 'enabled'>> = {};
        for (const [id, item] of Object.entries(raw as Record<string, unknown>)) {
            if (!id || !item || typeof item !== 'object') continue;
            const p = this.normalizePolicy(item);
            out[id] = {
                lateGraceMinutes: p.lateGraceMinutes,
                latePerMinute: p.latePerMinute,
                maxDailyFine: p.maxDailyFine,
                bonusPerMinute: p.bonusPerMinute,
                bonusGraceMinutes: p.bonusGraceMinutes,
            };
        }
        return out;
    }

    private mapPayrollDefaults(org: {
        defaultBaseSalary: unknown;
        defaultSalaryPeriod: StaffSalaryPeriod;
        defaultLatePenaltyPerMinute: unknown;
        defaultLateGraceMinutes: number;
        defaultMaxLatePenalty: unknown;
        defaultOvertimeBonusPerMinute: unknown;
        defaultOvertimeGraceMinutes: number;
        overtimeBonusEnabled: boolean;
    }) {
        return {
            baseSalary: this.num(org.defaultBaseSalary),
            salaryPeriod: org.defaultSalaryPeriod,
            latePenaltyPerMinute: this.num(org.defaultLatePenaltyPerMinute),
            lateGraceMinutes: org.defaultLateGraceMinutes,
            maxLatePenalty: this.num(org.defaultMaxLatePenalty),
            overtimeBonusPerMinute: this.num(org.defaultOvertimeBonusPerMinute),
            overtimeGraceMinutes: org.defaultOvertimeGraceMinutes,
            overtimeBonusEnabled: org.overtimeBonusEnabled,
        };
    }

    private orgSelect = {
        id: true,
        name: true,
        slug: true,
        phone: true,
        address: true,
        email: true,
        licenseNo: true,
        inn: true,
        primaryColor: true,
        referralBonusAmount: true,
        licenseCategories: true,
        defaultBaseSalary: true,
        defaultSalaryPeriod: true,
        defaultLatePenaltyPerMinute: true,
        defaultLateGraceMinutes: true,
        defaultMaxLatePenalty: true,
        defaultOvertimeBonusPerMinute: true,
        defaultOvertimeGraceMinutes: true,
        overtimeBonusEnabled: true,
        salaryCalcDefaultConfig: true,
        salaryCalcConfigsByBranch: true,
        salaryPolicy: true,
        salaryPolicyEmployeeOverrides: true,
        terminalTimezoneOffsetHours: true,
        practicalCreateDeadline: true,
    } as const;

    private buildResponse(org: {
        name: string;
        slug: string;
        phone: string | null;
        address: string | null;
        email: string | null;
        licenseNo: string | null;
        inn: string | null;
        primaryColor: string | null;
        referralBonusAmount: unknown;
        licenseCategories: unknown;
        defaultBaseSalary: unknown;
        defaultSalaryPeriod: StaffSalaryPeriod;
        defaultLatePenaltyPerMinute: unknown;
        defaultLateGraceMinutes: number;
        defaultMaxLatePenalty: unknown;
        defaultOvertimeBonusPerMinute: unknown;
        defaultOvertimeGraceMinutes: number;
        overtimeBonusEnabled: boolean;
        salaryCalcDefaultConfig: unknown;
        salaryCalcConfigsByBranch: unknown;
        salaryPolicy: unknown;
        salaryPolicyEmployeeOverrides: unknown;
        terminalTimezoneOffsetHours: number;
        practicalCreateDeadline: string | null;
    }) {
        const payrollDefaults = this.mapPayrollDefaults(org);
        const salaryCalcDefaultConfig = this.normalizeCalcConfig(
            org.salaryCalcDefaultConfig ?? DEFAULT_CALC_CONFIG,
        );
        const byBranchRaw =
            org.salaryCalcConfigsByBranch && typeof org.salaryCalcConfigsByBranch === 'object'
                ? (org.salaryCalcConfigsByBranch as Record<string, unknown>)
                : {};
        const salaryCalcConfigsByBranch: Record<string, SalaryCalcConfig> = {};
        for (const [k, v] of Object.entries(byBranchRaw)) {
            salaryCalcConfigsByBranch[k] = this.normalizeCalcConfig(v);
        }
        const salaryPolicy = this.normalizePolicy(org.salaryPolicy, {
            lateGraceMinutes: payrollDefaults.lateGraceMinutes,
            latePerMinute: payrollDefaults.latePenaltyPerMinute,
            maxDailyFine: payrollDefaults.maxLatePenalty,
            bonusPerMinute: payrollDefaults.overtimeBonusPerMinute,
            bonusGraceMinutes: payrollDefaults.overtimeGraceMinutes,
            enabled: payrollDefaults.overtimeBonusEnabled || payrollDefaults.latePenaltyPerMinute > 0,
        });
        const categories = Array.isArray(org.licenseCategories)
            ? (org.licenseCategories as string[])
            : [];
        return {
            profile: {
                name: org.name,
                slug: org.slug,
                phone: org.phone ?? '',
                address: org.address ?? '',
                email: org.email ?? '',
                licenseNo: org.licenseNo ?? '',
                inn: org.inn ?? '',
                primaryColor: org.primaryColor ?? '#2563EB',
                referralBonusAmount: this.num(org.referralBonusAmount),
            },
            licenseCategories: categories,
            payrollDefaults,
            salaryCalcDefaultConfig,
            salaryCalcConfigsByBranch,
            salaryPolicy,
            salaryPolicyEmployeeOverrides: this.normalizeOverrides(org.salaryPolicyEmployeeOverrides),
            terminalTimezoneOffsetHours: this.asInt(org.terminalTimezoneOffsetHours, 5, -12, 14),
            practicalCreateDeadline: org.practicalCreateDeadline ?? null,
        };
    }

    async getSettings(organizationId: string, user: JwtPayload) {
        this.assertAccess(user, organizationId);
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: this.orgSelect,
        });
        if (!org) throw new NotFoundException('Tashkilot topilmadi');
        return this.withDirector(this.buildResponse(org), await this.findDirector(organizationId));
    }

    /** Tashkilot direktori — eng birinchi yaratilgan faol DIRECTOR hisobi. */
    private findDirector(organizationId: string) {
        return this.prisma.user.findFirst({
            where: { organizationId, role: UserRole.DIRECTOR, isActive: true },
            orderBy: { createdAt: 'asc' },
            select: { id: true, firstName: true, lastName: true },
        });
    }

    private withDirector<T extends { profile: Record<string, unknown> }>(
        res: T,
        director: { firstName: string; lastName: string } | null,
    ) {
        return {
            ...res,
            profile: {
                ...res.profile,
                hasDirector: !!director,
                directorFirstName: director?.firstName ?? '',
                directorLastName: director?.lastName ?? '',
            },
        };
    }

    /** Payroll hisob uchun (auth ichida chaqiriladi) */
    async getSalaryCalcForOrg(organizationId: string, branchId?: string | null) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: {
                salaryCalcDefaultConfig: true,
                salaryCalcConfigsByBranch: true,
                salaryPolicy: true,
                salaryPolicyEmployeeOverrides: true,
                terminalTimezoneOffsetHours: true,
                defaultLatePenaltyPerMinute: true,
                defaultLateGraceMinutes: true,
                defaultMaxLatePenalty: true,
                defaultOvertimeBonusPerMinute: true,
                defaultOvertimeGraceMinutes: true,
                overtimeBonusEnabled: true,
            },
        });
        if (!org) {
            return {
                config: { ...DEFAULT_CALC_CONFIG },
                policy: this.normalizePolicy(null),
                overrides: {} as Record<string, Omit<SalaryPolicy, 'enabled'>>,
                terminalTimezoneOffsetHours: 5,
                configsByBranch: {} as Record<string, SalaryCalcConfig>,
                defaultConfig: { ...DEFAULT_CALC_CONFIG },
            };
        }
        const defaults = this.normalizeCalcConfig(org.salaryCalcDefaultConfig ?? DEFAULT_CALC_CONFIG);
        const byBranch =
            org.salaryCalcConfigsByBranch && typeof org.salaryCalcConfigsByBranch === 'object'
                ? (org.salaryCalcConfigsByBranch as Record<string, unknown>)
                : {};
        const config =
            branchId && byBranch[branchId]
                ? this.normalizeCalcConfig(byBranch[branchId])
                : defaults;
        const policy = this.normalizePolicy(org.salaryPolicy, {
            lateGraceMinutes: org.defaultLateGraceMinutes,
            latePerMinute: this.num(org.defaultLatePenaltyPerMinute),
            maxDailyFine: this.num(org.defaultMaxLatePenalty),
            bonusPerMinute: this.num(org.defaultOvertimeBonusPerMinute),
            bonusGraceMinutes: org.defaultOvertimeGraceMinutes,
            enabled: org.overtimeBonusEnabled || this.num(org.defaultLatePenaltyPerMinute) > 0,
        });
        return {
            config,
            policy,
            overrides: this.normalizeOverrides(org.salaryPolicyEmployeeOverrides),
            terminalTimezoneOffsetHours: this.asInt(org.terminalTimezoneOffsetHours, 5, -12, 14),
            configsByBranch: (() => {
                const byBranch =
                    org.salaryCalcConfigsByBranch && typeof org.salaryCalcConfigsByBranch === 'object'
                        ? (org.salaryCalcConfigsByBranch as Record<string, unknown>)
                        : {};
                const map: Record<string, SalaryCalcConfig> = {};
                for (const [k, v] of Object.entries(byBranch)) {
                    map[k] = this.normalizeCalcConfig(v);
                }
                return map;
            })(),
            defaultConfig: defaults,
        };
    }

    private mergeCalc(dto?: SalaryCalcConfigDto, prev?: SalaryCalcConfig): SalaryCalcConfig {
        const base = prev ?? { ...DEFAULT_CALC_CONFIG };
        if (!dto) return base;
        return this.normalizeCalcConfig({ ...base, ...dto });
    }

    async updateSettings(organizationId: string, user: JwtPayload, dto: UpdateOrgSettingsDto) {
        this.assertAccess(user, organizationId);
        const existing = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: this.orgSelect,
        });
        if (!existing) throw new NotFoundException('Tashkilot topilmadi');

        const data: Record<string, unknown> = {};
        if (dto.name !== undefined) {
            const name = dto.name.trim();
            if (!name) throw new BadRequestException('Tashkilot nomi bo‘sh bo‘lmasligi kerak');
            data.name = name;
        }
        if (dto.phone !== undefined) data.phone = dto.phone.trim() || null;
        if (dto.address !== undefined) data.address = dto.address.trim() || null;
        if (dto.email !== undefined) data.email = dto.email.trim() || null;
        if (dto.licenseNo !== undefined) data.licenseNo = dto.licenseNo.trim() || null;
        if (dto.inn !== undefined) data.inn = dto.inn.trim() || null;
        if (dto.primaryColor !== undefined) data.primaryColor = dto.primaryColor.trim() || null;
        if (dto.referralBonusAmount !== undefined) data.referralBonusAmount = dto.referralBonusAmount;
        if (dto.defaultBaseSalary !== undefined) data.defaultBaseSalary = dto.defaultBaseSalary;
        if (dto.defaultSalaryPeriod !== undefined) data.defaultSalaryPeriod = dto.defaultSalaryPeriod;
        if (dto.defaultLatePenaltyPerMinute !== undefined) {
            data.defaultLatePenaltyPerMinute = dto.defaultLatePenaltyPerMinute;
        }
        if (dto.defaultLateGraceMinutes !== undefined) {
            data.defaultLateGraceMinutes = dto.defaultLateGraceMinutes;
        }
        if (dto.defaultMaxLatePenalty !== undefined) data.defaultMaxLatePenalty = dto.defaultMaxLatePenalty;
        if (dto.defaultOvertimeBonusPerMinute !== undefined) {
            data.defaultOvertimeBonusPerMinute = dto.defaultOvertimeBonusPerMinute;
        }
        if (dto.defaultOvertimeGraceMinutes !== undefined) {
            data.defaultOvertimeGraceMinutes = dto.defaultOvertimeGraceMinutes;
        }
        if (dto.overtimeBonusEnabled !== undefined) {
            data.overtimeBonusEnabled = dto.overtimeBonusEnabled;
        }
        if (dto.practicalCreateDeadline !== undefined) {
            const v = dto.practicalCreateDeadline.trim();
            if (v && !PRACTICAL_DEADLINE_RE.test(v)) {
                throw new BadRequestException('Vaqt HH:mm ko‘rinishida bo‘lishi kerak (masalan 14:00)');
            }
            data.practicalCreateDeadline = v || null;
        }
        if (dto.terminalTimezoneOffsetHours !== undefined) {
            data.terminalTimezoneOffsetHours = this.asInt(dto.terminalTimezoneOffsetHours, 5, -12, 14);
        }

        if (dto.salaryCalcConfig) {
            const branchId = dto.salaryCalcBranchId?.trim() || null;
            const nextCfg = this.mergeCalc(
                dto.salaryCalcConfig,
                this.normalizeCalcConfig(existing.salaryCalcDefaultConfig ?? DEFAULT_CALC_CONFIG),
            );
            if (!branchId) {
                data.salaryCalcDefaultConfig = nextCfg;
                const branches = await this.prisma.branch.findMany({
                    where: { organizationId, isActive: true },
                    select: { id: true },
                });
                const prevMap =
                    existing.salaryCalcConfigsByBranch &&
                    typeof existing.salaryCalcConfigsByBranch === 'object'
                        ? (existing.salaryCalcConfigsByBranch as Record<string, unknown>)
                        : {};
                const nextMap: Record<string, SalaryCalcConfig> = {};
                for (const [k, v] of Object.entries(prevMap)) {
                    nextMap[k] = this.normalizeCalcConfig(v);
                }
                for (const b of branches) {
                    nextMap[b.id] = nextCfg;
                }
                data.salaryCalcConfigsByBranch = nextMap;
            } else {
                const branch = await this.prisma.branch.findFirst({
                    where: { id: branchId, organizationId },
                    select: { id: true },
                });
                if (!branch) throw new BadRequestException('Filial topilmadi');
                const prevMap =
                    existing.salaryCalcConfigsByBranch &&
                    typeof existing.salaryCalcConfigsByBranch === 'object'
                        ? (existing.salaryCalcConfigsByBranch as Record<string, unknown>)
                        : {};
                const nextMap: Record<string, SalaryCalcConfig> = {};
                for (const [k, v] of Object.entries(prevMap)) {
                    nextMap[k] = this.normalizeCalcConfig(v);
                }
                nextMap[branchId] = nextCfg;
                data.salaryCalcConfigsByBranch = nextMap;
            }
        }

        if (dto.salaryPolicy) {
            const policy = this.normalizePolicy(dto.salaryPolicy, {
                lateGraceMinutes: existing.defaultLateGraceMinutes,
                latePerMinute: this.num(existing.defaultLatePenaltyPerMinute),
                maxDailyFine: this.num(existing.defaultMaxLatePenalty),
                bonusPerMinute: this.num(existing.defaultOvertimeBonusPerMinute),
                bonusGraceMinutes: existing.defaultOvertimeGraceMinutes,
                enabled: existing.overtimeBonusEnabled,
            });
            data.salaryPolicy = policy;
            // Mavjud default maydonlar bilan sinxron
            data.defaultLateGraceMinutes = policy.lateGraceMinutes;
            data.defaultLatePenaltyPerMinute = policy.latePerMinute;
            data.defaultMaxLatePenalty = policy.maxDailyFine;
            data.defaultOvertimeBonusPerMinute = policy.bonusPerMinute;
            data.defaultOvertimeGraceMinutes = policy.bonusGraceMinutes;
            data.overtimeBonusEnabled = policy.enabled;
        }

        if (dto.salaryPolicyEmployeeOverrides !== undefined) {
            const overrides = this.normalizeOverrides(dto.salaryPolicyEmployeeOverrides);
            data.salaryPolicyEmployeeOverrides = overrides;
            // Hodim sozlamalariga yozish
            const staffIds = Object.keys(overrides);
            if (staffIds.length) {
                const staff = await this.prisma.user.findMany({
                    where: {
                        organizationId,
                        id: { in: staffIds },
                        role: { in: STAFF_ROLES as UserRole[] },
                    },
                    select: { id: true },
                });
                const okIds = new Set(staff.map((s) => s.id));
                await Promise.all(
                    staffIds
                        .filter((id) => okIds.has(id))
                        .map((id) => {
                            const o = overrides[id];
                            return this.prisma.user.update({
                                where: { id },
                                data: {
                                    lateGraceMinutes: o.lateGraceMinutes,
                                    latePenaltyPerMinute: o.latePerMinute,
                                    maxLatePenalty: o.maxDailyFine,
                                    overtimeBonusPerMinute: o.bonusPerMinute,
                                    overtimeGraceMinutes: o.bonusGraceMinutes,
                                    overtimeBonusEnabled: true,
                                },
                            });
                        }),
                );
            }
        }

        let director = await this.findDirector(organizationId);
        const directorData: { firstName?: string; lastName?: string } = {};
        if (dto.directorFirstName !== undefined) {
            const v = dto.directorFirstName.trim();
            if (!v) throw new BadRequestException('Direktor ismi bo‘sh bo‘lmasligi kerak');
            directorData.firstName = v;
        }
        if (dto.directorLastName !== undefined) {
            const v = dto.directorLastName.trim();
            if (!v) throw new BadRequestException('Direktor familiyasi bo‘sh bo‘lmasligi kerak');
            directorData.lastName = v;
        }
        const hasDirectorChange = Object.keys(directorData).length > 0;
        if (hasDirectorChange && !director) {
            throw new BadRequestException('Tashkilotda direktor hisobi topilmadi');
        }

        if (Object.keys(data).length === 0 && !hasDirectorChange) {
            throw new BadRequestException('Yangilash uchun maydon yo‘q');
        }
        if (hasDirectorChange && director) {
            director = await this.prisma.user.update({
                where: { id: director.id },
                data: directorData,
                select: { id: true, firstName: true, lastName: true },
            });
        }
        const org = Object.keys(data).length
            ? await this.prisma.organization.update({
                where: { id: organizationId },
                data: data as never,
                select: this.orgSelect,
            })
            : existing;
        return this.withDirector(this.buildResponse(org), director);
    }

    async applyPayrollDefaults(organizationId: string, user: JwtPayload) {
        if (user.role !== UserRole.DIRECTOR) {
            throw new ForbiddenException('Faqat direktor barcha hodimlarga qo‘llashi mumkin');
        }
        this.assertAccess(user, organizationId);
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: {
                defaultBaseSalary: true,
                defaultSalaryPeriod: true,
                defaultLatePenaltyPerMinute: true,
                defaultLateGraceMinutes: true,
                defaultMaxLatePenalty: true,
                defaultOvertimeBonusPerMinute: true,
                defaultOvertimeGraceMinutes: true,
                overtimeBonusEnabled: true,
            },
        });
        if (!org) throw new NotFoundException('Tashkilot topilmadi');
        const result = await this.prisma.user.updateMany({
            where: {
                organizationId,
                role: { in: STAFF_ROLES as UserRole[] },
            },
            data: {
                baseSalary: org.defaultBaseSalary,
                salaryPeriod: org.defaultSalaryPeriod,
                latePenaltyPerMinute: org.defaultLatePenaltyPerMinute,
                lateGraceMinutes: org.defaultLateGraceMinutes,
                maxLatePenalty: org.defaultMaxLatePenalty,
                overtimeBonusPerMinute: org.defaultOvertimeBonusPerMinute,
                overtimeGraceMinutes: org.defaultOvertimeGraceMinutes,
                overtimeBonusEnabled: org.overtimeBonusEnabled,
            },
        });
        return { updated: result.count };
    }

    async getPayrollDefaultsForNewStaff(organizationId: string) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: {
                defaultBaseSalary: true,
                defaultSalaryPeriod: true,
                defaultLatePenaltyPerMinute: true,
                defaultLateGraceMinutes: true,
                defaultMaxLatePenalty: true,
                defaultOvertimeBonusPerMinute: true,
                defaultOvertimeGraceMinutes: true,
                overtimeBonusEnabled: true,
            },
        });
        if (!org) return null;
        return {
            baseSalary: org.defaultBaseSalary,
            salaryPeriod: org.defaultSalaryPeriod,
            latePenaltyPerMinute: org.defaultLatePenaltyPerMinute,
            lateGraceMinutes: org.defaultLateGraceMinutes,
            maxLatePenalty: org.defaultMaxLatePenalty,
            overtimeBonusPerMinute: org.defaultOvertimeBonusPerMinute,
            overtimeGraceMinutes: org.defaultOvertimeGraceMinutes,
            overtimeBonusEnabled: org.overtimeBonusEnabled,
        };
    }
}
