import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { StaffSalaryPeriod, UserRole } from '@prisma/client';
import { STAFF_ROLES } from '@avtomaktab/shared';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { UpdateOrgSettingsDto } from './org-settings.dto';

const SETTINGS_ROLES = [UserRole.DIRECTOR, UserRole.MODERATOR] as UserRole[];

@Injectable()
export class OrgSettingsService {
    constructor(private prisma: PrismaService) { }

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

    async getSettings(organizationId: string, user: JwtPayload) {
        this.assertAccess(user, organizationId);
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: {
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
            },
        });
        if (!org) throw new NotFoundException('Tashkilot topilmadi');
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
            payrollDefaults: this.mapPayrollDefaults(org),
        };
    }

    async updateSettings(organizationId: string, user: JwtPayload, dto: UpdateOrgSettingsDto) {
        this.assertAccess(user, organizationId);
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
        if (Object.keys(data).length === 0) {
            throw new BadRequestException('Yangilash uchun maydon yo‘q');
        }
        const org = await this.prisma.organization.update({
            where: { id: organizationId },
            data: data as never,
            select: {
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
            },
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
            payrollDefaults: this.mapPayrollDefaults(org),
        };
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
