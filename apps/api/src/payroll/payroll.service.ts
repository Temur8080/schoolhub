import { BadRequestException, ForbiddenException, Injectable, NotFoundException, } from '@nestjs/common';
import { StaffCheckType, StaffOnboardingStatus, StaffPayrollAdjustmentType, StaffPayrollPayoutMethod, StaffSalaryPeriod, UserRole, } from '@prisma/client';
import { STAFF_ROLES } from '@avtomaktab/shared';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { BranchScopeService } from '../common/branch-scope.service';
import { CreateStaffPayrollAdjustmentDto, CreateStaffPayrollPayoutDto, SaveSalaryRatesDto, UpdateStaffPayrollSettingsDto, } from './payroll.dto';
import { OrgSettingsService, SalaryCalcConfig, SalaryPolicy } from '../org-settings/org-settings.service';
type ScheduleRow = {
    id: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    locationName: string | null;
    isActive: boolean;
};
type AttendanceRow = {
    id: string;
    checkType: StaffCheckType;
    checkedAt: Date;
    scheduleDeltaMinutes: number | null;
    summaryText: string | null;
    schedule: {
        id: string;
        dayOfWeek: number;
        startTime: string;
        endTime: string;
        locationName: string | null;
    };
};
type DayAgg = {
    date: string;
    expected: boolean;
    schedule: ScheduleRow | null;
    checkInAt: Date | null;
    checkOutAt: Date | null;
    lateMinutesRaw: number;
    earlyLeaveMinutesRaw: number;
    chargeableLateMinutes: number;
    chargeableEarlyMinutes: number;
    workedMinutes: number;
    shiftMinutes: number;
    dayPay: number;
    lateFine: number;
    earlyFine: number;
    autoFine: number;
    overtimeBonus: number;
    locationName: string | null;
};
@Injectable()
export class PayrollService {
    constructor(
        private prisma: PrismaService,
        private branchScope: BranchScopeService,
        private orgSettings: OrgSettingsService,
    ) {}

    private resolveStaffPolicyParams(params: {
        staffId: string;
        staff: {
            latePenaltyPerMinute: unknown;
            lateGraceMinutes: number | null;
            maxLatePenalty: unknown;
            overtimeBonusPerMinute: unknown;
            overtimeGraceMinutes: number | null;
            overtimeBonusEnabled: boolean | null;
            branchId?: string | null;
        };
        policy: SalaryPolicy;
        overrides: Record<string, Omit<SalaryPolicy, 'enabled'>>;
        config: SalaryCalcConfig;
        scheduleWorkDaysPerWeek: number;
        scheduleExpectedDays: number;
    }) {
        const ov = params.overrides[params.staffId];
        const hasOverride = !!ov;
        const policyOn = params.policy.enabled !== false || hasOverride;
        const lateGraceMinutes = hasOverride
            ? ov.lateGraceMinutes
            : (params.staff.lateGraceMinutes ?? params.policy.lateGraceMinutes);
        const latePenaltyPerMinute = !policyOn
            ? 0
            : hasOverride
              ? ov.latePerMinute
              : this.num(params.staff.latePenaltyPerMinute);
        const maxLatePenalty = !policyOn
            ? 0
            : hasOverride
              ? ov.maxDailyFine
              : this.num(params.staff.maxLatePenalty);
        const overtimeBonusPerMinute = !policyOn
            ? 0
            : hasOverride
              ? ov.bonusPerMinute
              : this.num(params.staff.overtimeBonusPerMinute);
        const overtimeGraceMinutes = hasOverride
            ? ov.bonusGraceMinutes
            : (params.staff.overtimeGraceMinutes ?? params.policy.bonusGraceMinutes);
        const overtimeBonusEnabled = !policyOn
            ? false
            : hasOverride
              ? overtimeBonusPerMinute > 0
              : !!(params.staff.overtimeBonusEnabled ?? params.policy.enabled);
        const workDaysPerWeek =
            params.config.weekMode === 'fixed'
                ? params.config.weekFixed
                : params.scheduleWorkDaysPerWeek || 5;
        const expectedDaysForPay =
            params.config.monthMode === 'fixed'
                ? params.config.monthFixed
                : params.scheduleExpectedDays;
        return {
            lateGraceMinutes,
            latePenaltyPerMinute,
            maxLatePenalty,
            overtimeBonusPerMinute,
            overtimeGraceMinutes,
            overtimeBonusEnabled,
            workDaysPerWeek,
            expectedDaysForPay,
            hourlyPayBasis: params.config.hourlyPayBasis,
        };
    }
    private num(v: unknown): number {
        if (v == null)
            return 0;
        return Number(v);
    }
    private periodBounds(year: number, month: number) {
        const start = new Date(year, month - 1, 1, 0, 0, 0, 0);
        const end = new Date(year, month, 1, 0, 0, 0, 0);
        return { start, end };
    }
    private resolvePeriod(year?: number, month?: number) {
        const now = new Date();
        const y = year ?? now.getFullYear();
        const m = month ?? now.getMonth() + 1;
        if (m < 1 || m > 12)
            throw new BadRequestException('Oy noto‘g‘ri');
        if (y < 2020 || y > 2100)
            throw new BadRequestException('Yil noto‘g‘ri');
        return { year: y, month: m, ...this.periodBounds(y, m) };
    }
    private timeToMinutes(value: string) {
        const [h, m] = value.split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
    }
    private dayKey(d: Date) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    private scheduleMinutes(startTime: string, endTime: string) {
        return Math.max(0, this.timeToMinutes(endTime) - this.timeToMinutes(startTime));
    }
    private periodLabel(period: StaffSalaryPeriod) {
        switch (period) {
            case StaffSalaryPeriod.HOUR:
                return 'soat';
            case StaffSalaryPeriod.DAY:
                return 'kun';
            case StaffSalaryPeriod.WEEK:
                return 'hafta';
            default:
                return 'oy';
        }
    }
    private async assertStaffInOrg(organizationId: string, userId: string) {
        const staff = await this.prisma.user.findFirst({
            where: {
                id: userId,
                organizationId,
                role: { notIn: [UserRole.STUDENT, UserRole.PARENT] },
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                role: true,
                position: true,
                baseSalary: true,
                salaryPeriod: true,
                latePenaltyPerMinute: true,
                lateGraceMinutes: true,
                maxLatePenalty: true,
                overtimeBonusPerMinute: true,
                overtimeGraceMinutes: true,
                overtimeBonusEnabled: true,
                branchId: true,
            },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        return staff;
    }
    private countExpectedDays(schedules: Array<{
        dayOfWeek: number;
        isActive: boolean;
    }>, year: number, month: number) {
        const activeDays = new Set(schedules.filter((s) => s.isActive).map((s) => s.dayOfWeek));
        if (activeDays.size === 0)
            return 0;
        const daysInMonth = new Date(year, month, 0).getDate();
        let expected = 0;
        for (let d = 1; d <= daysInMonth; d++) {
            const dow = new Date(year, month - 1, d).getDay();
            if (activeDays.has(dow))
                expected++;
        }
        return expected;
    }
    private scheduleForDow(schedules: ScheduleRow[], dow: number) {
        return schedules.find((s) => s.isActive && s.dayOfWeek === dow) ?? null;
    }
    private workedMinutesForDay(checkInAt: Date | null, checkOutAt: Date | null, schedule: ScheduleRow | null) {
        if (!checkInAt)
            return 0;
        const inMin = checkInAt.getHours() * 60 + checkInAt.getMinutes();
        let outMin: number;
        if (checkOutAt) {
            outMin = checkOutAt.getHours() * 60 + checkOutAt.getMinutes();
        }
        else if (schedule) {
            outMin = this.timeToMinutes(schedule.endTime);
        }
        else {
            return 0;
        }
        return Math.max(0, outMin - inMin);
    }
    /** Faqat smena oralig'iga tushgan ishlangan daqiqalar (erta kelish / kech ketish hisoblanmaydi). */
    private workedMinutesInsideSchedule(checkInAt: Date | null, checkOutAt: Date | null, schedule: ScheduleRow | null) {
        if (!checkInAt || !schedule)
            return 0;
        const start = this.timeToMinutes(schedule.startTime);
        const end = this.timeToMinutes(schedule.endTime);
        const inMin = Math.max(start, checkInAt.getHours() * 60 + checkInAt.getMinutes());
        const outMin = Math.min(end, checkOutAt ? checkOutAt.getHours() * 60 + checkOutAt.getMinutes() : end);
        return Math.max(0, outMin - inMin);
    }
    private dayEarnedPay(params: {
        baseSalary: number;
        salaryPeriod: StaffSalaryPeriod;
        workedMinutes: number;
        workDaysPerWeek: number;
        expectedDaysInMonth: number;
    }) {
        const { baseSalary, salaryPeriod, workedMinutes, workDaysPerWeek, expectedDaysInMonth } = params;
        if (baseSalary <= 0)
            return 0;
        switch (salaryPeriod) {
            case StaffSalaryPeriod.HOUR: {
                const hours = workedMinutes / 60;
                return Math.round(baseSalary * hours);
            }
            case StaffSalaryPeriod.DAY:
                return Math.round(baseSalary);
            case StaffSalaryPeriod.WEEK: {
                const denom = workDaysPerWeek > 0 ? workDaysPerWeek : 5;
                return Math.round(baseSalary / denom);
            }
            case StaffSalaryPeriod.MONTH:
            default: {
                const denom = expectedDaysInMonth > 0 ? expectedDaysInMonth : 30;
                return Math.round(baseSalary / denom);
            }
        }
    }
    private dayAutoFine(params: {
        lateMinutesRaw: number;
        earlyLeaveMinutesRaw: number;
        graceMinutes: number;
        perMinute: number;
        maxDailyFine: number;
    }) {
        const grace = Math.max(0, params.graceMinutes);
        const chargeableLate = Math.max(0, params.lateMinutesRaw - grace);
        const chargeableEarly = Math.max(0, params.earlyLeaveMinutesRaw - grace);
        const raw = (chargeableLate + chargeableEarly) * Math.max(0, params.perMinute);
        let amount = Math.round(raw);
        let capped = false;
        if (params.maxDailyFine > 0 && amount > params.maxDailyFine) {
            amount = Math.round(params.maxDailyFine);
            capped = true;
        }
        return {
            amount,
            capped,
            chargeableLate,
            chargeableEarly,
            lateFine: Math.round(chargeableLate * Math.max(0, params.perMinute)),
            earlyFine: Math.round(chargeableEarly * Math.max(0, params.perMinute)),
        };
    }
    private dayOvertimeBonus(params: {
        workedMinutes: number;
        shiftMinutes: number;
        overtimeGraceMinutes: number;
        overtimeBonusPerMinute: number;
    }) {
        const grace = Math.max(0, params.overtimeGraceMinutes);
        const rate = Math.max(0, params.overtimeBonusPerMinute);
        if (rate <= 0 || params.shiftMinutes <= 0)
            return 0;
        const extra = Math.max(0, params.workedMinutes - params.shiftMinutes - grace);
        return Math.round(extra * rate);
    }
    /**
     * Kunlik hisob yadrosi: jadval + davomat → asosiy, jarima, overtime.
     * Jadval yo‘q bo‘lsa: MONTH = to‘liq oylik; DAY/HOUR/WEEK = kelgan kunlar bo‘yicha.
     */
    private accumulateMonthFromDays(params: {
        byDay: Map<string, DayAgg>;
        expectedDays: number;
        workDaysPerWeek: number;
        baseSalary: number;
        salaryPeriod: StaffSalaryPeriod;
        latePenaltyPerMinute: number;
        lateGraceMinutes: number;
        maxLatePenalty: number;
        overtimeBonusPerMinute: number;
        overtimeGraceMinutes: number;
        overtimeBonusEnabled: boolean;
        expectedDaysForPay?: number;
        hourlyPayBasis?: 'actual' | 'schedule' | 'schedule_window';
    }) {
        const {
            byDay,
            expectedDays,
            workDaysPerWeek,
            baseSalary,
            salaryPeriod,
            latePenaltyPerMinute,
            lateGraceMinutes,
            maxLatePenalty,
            overtimeBonusPerMinute,
            overtimeGraceMinutes,
            overtimeBonusEnabled,
            expectedDaysForPay,
            hourlyPayBasis = 'actual',
        } = params;
        const payDenomDays = expectedDaysForPay && expectedDaysForPay > 0 ? expectedDaysForPay : expectedDays;
        const scheduleMissing = expectedDays === 0;
        let earnedBase = 0;
        let latePenalty = 0;
        let overtimeBonusTotal = 0;
        let latePenaltyCappedDays = 0;
        let attendedExpectedDays = 0;
        let checkInDays = 0;
        let totalLateRaw = 0;
        let totalEarlyRaw = 0;
        let chargeableLate = 0;
        let chargeableEarly = 0;
        let workedMinutesTotal = 0;
        let expectedMinutesTotal = 0;
        for (const day of byDay.values()) {
            if (day.expected)
                expectedMinutesTotal += day.shiftMinutes;
            const hasAttendance = Boolean(day.checkInAt);
            day.workedMinutes = this.workedMinutesForDay(day.checkInAt, day.checkOutAt, day.schedule);
            if (hasAttendance) {
                checkInDays += 1;
                workedMinutesTotal += day.workedMinutes;
                totalLateRaw += day.lateMinutesRaw;
                totalEarlyRaw += day.earlyLeaveMinutesRaw;
            }
            if (day.expected && hasAttendance)
                attendedExpectedDays += 1;
            const earnsToday = hasAttendance && (day.expected || (scheduleMissing && salaryPeriod !== StaffSalaryPeriod.MONTH));
            if (!earnsToday)
                continue;
            const hourlyOnSchedule = salaryPeriod === StaffSalaryPeriod.HOUR && day.shiftMinutes > 0 && day.schedule;
            const payMinutes = !hourlyOnSchedule
                ? day.workedMinutes
                : hourlyPayBasis === 'schedule'
                  ? day.shiftMinutes
                  : hourlyPayBasis === 'schedule_window'
                    ? this.workedMinutesInsideSchedule(day.checkInAt, day.checkOutAt, day.schedule)
                    : day.workedMinutes;
            day.dayPay = this.dayEarnedPay({
                baseSalary,
                salaryPeriod,
                workedMinutes: payMinutes,
                workDaysPerWeek: workDaysPerWeek || 5,
                expectedDaysInMonth: payDenomDays || 30,
            });
            earnedBase += day.dayPay;
            const fine = this.dayAutoFine({
                lateMinutesRaw: day.lateMinutesRaw,
                earlyLeaveMinutesRaw: day.earlyLeaveMinutesRaw,
                graceMinutes: lateGraceMinutes,
                perMinute: latePenaltyPerMinute,
                maxDailyFine: maxLatePenalty,
            });
            day.chargeableLateMinutes = fine.chargeableLate;
            day.chargeableEarlyMinutes = fine.chargeableEarly;
            day.lateFine = fine.lateFine;
            day.earlyFine = fine.earlyFine;
            day.autoFine = fine.amount;
            latePenalty += fine.amount;
            chargeableLate += fine.chargeableLate;
            chargeableEarly += fine.chargeableEarly;
            if (fine.capped)
                latePenaltyCappedDays += 1;
            day.overtimeBonus = overtimeBonusEnabled
                ? this.dayOvertimeBonus({
                    workedMinutes: day.workedMinutes,
                    shiftMinutes: day.shiftMinutes || day.workedMinutes,
                    overtimeGraceMinutes,
                    overtimeBonusPerMinute,
                })
                : 0;
            overtimeBonusTotal += day.overtimeBonus;
        }
        if (scheduleMissing && salaryPeriod === StaffSalaryPeriod.MONTH && baseSalary > 0) {
            const attended = [...byDay.values()].filter((d) => d.checkInAt);
            if (attended.length > 0) {
                const base = Math.round(baseSalary);
                const per = Math.floor(base / attended.length);
                let assigned = 0;
                attended.forEach((day, i) => {
                    const pay = i === attended.length - 1 ? base - assigned : per;
                    day.dayPay = Math.max(0, pay);
                    assigned += day.dayPay;
                });
                earnedBase = assigned;
            }
            else {
                earnedBase = Math.round(baseSalary);
            }
        }
        const attendedDays = scheduleMissing ? checkInDays : attendedExpectedDays;
        const absentDays = scheduleMissing
            ? 0
            : Math.max(0, expectedDays - attendedExpectedDays);
        const fullPeriodPay = (() => {
            if (scheduleMissing && salaryPeriod === StaffSalaryPeriod.MONTH)
                return Math.round(baseSalary);
            switch (salaryPeriod) {
                case StaffSalaryPeriod.HOUR: {
                    const hours = expectedMinutesTotal / 60;
                    return Math.round(baseSalary * hours);
                }
                case StaffSalaryPeriod.DAY:
                    return Math.round(baseSalary * (expectedDays || checkInDays));
                case StaffSalaryPeriod.WEEK: {
                    const weeks = workDaysPerWeek > 0
                        ? (expectedDays || checkInDays) / workDaysPerWeek
                        : (expectedDays || checkInDays) / 5;
                    return Math.round(baseSalary * weeks);
                }
                default:
                    return Math.round(baseSalary);
            }
        })();
        return {
            scheduleMissing,
            earnedBase,
            latePenalty,
            overtimeBonusTotal,
            latePenaltyCappedDays,
            attendedDays,
            absentDays,
            checkInDays,
            totalLateRaw,
            totalEarlyRaw,
            chargeableLate,
            chargeableEarly,
            workedMinutesTotal,
            expectedMinutesTotal,
            fullPeriodPay,
            attendanceRate: expectedDays > 0
                ? Math.min(1, attendedExpectedDays / expectedDays)
                : checkInDays > 0 ? 1 : 0,
        };
    }
    async updateSettings(organizationId: string, staffId: string, dto: UpdateStaffPayrollSettingsDto) {
        await this.assertStaffInOrg(organizationId, staffId);
        const data: Record<string, number | StaffSalaryPeriod | boolean> = {};
        if (dto.baseSalary !== undefined)
            data.baseSalary = dto.baseSalary;
        if (dto.salaryPeriod !== undefined)
            data.salaryPeriod = dto.salaryPeriod;
        if (dto.baseSalary !== undefined || dto.salaryPeriod !== undefined) {
            data.hasCustomSalaryRate = true;
        }
        if (dto.latePenaltyPerMinute !== undefined) {
            data.latePenaltyPerMinute = dto.latePenaltyPerMinute;
        }
        if (dto.lateGraceMinutes !== undefined) {
            data.lateGraceMinutes = dto.lateGraceMinutes;
        }
        if (dto.maxLatePenalty !== undefined) {
            data.maxLatePenalty = dto.maxLatePenalty;
        }
        if (dto.overtimeBonusPerMinute !== undefined) {
            data.overtimeBonusPerMinute = dto.overtimeBonusPerMinute;
        }
        if (dto.overtimeGraceMinutes !== undefined) {
            data.overtimeGraceMinutes = dto.overtimeGraceMinutes;
        }
        if (dto.overtimeBonusEnabled !== undefined) {
            data.overtimeBonusEnabled = dto.overtimeBonusEnabled;
        }
        if (Object.keys(data).length === 0) {
            throw new BadRequestException('Yangilash uchun maydon yo‘q');
        }
        const updated = await this.prisma.user.update({
            where: { id: staffId },
            data,
            select: {
                id: true,
                baseSalary: true,
                salaryPeriod: true,
                hasCustomSalaryRate: true,
                latePenaltyPerMinute: true,
                lateGraceMinutes: true,
                maxLatePenalty: true,
                overtimeBonusPerMinute: true,
                overtimeGraceMinutes: true,
                overtimeBonusEnabled: true,
            },
        });
        return {
            id: updated.id,
            baseSalary: this.num(updated.baseSalary),
            salaryPeriod: updated.salaryPeriod,
            hasCustomSalaryRate: updated.hasCustomSalaryRate,
            latePenaltyPerMinute: this.num(updated.latePenaltyPerMinute),
            lateGraceMinutes: updated.lateGraceMinutes,
            maxLatePenalty: this.num(updated.maxLatePenalty),
            overtimeBonusPerMinute: this.num(updated.overtimeBonusPerMinute),
            overtimeGraceMinutes: updated.overtimeGraceMinutes,
            overtimeBonusEnabled: updated.overtimeBonusEnabled,
        };
    }

    private parsePositionRates(raw: unknown): Record<string, { amount: number; period: StaffSalaryPeriod }> {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
        const out: Record<string, { amount: number; period: StaffSalaryPeriod }> = {};
        for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
            const position = String(key ?? '').trim();
            if (!position) continue;
            if (typeof value === 'number') {
                out[position] = { amount: value, period: StaffSalaryPeriod.MONTH };
                continue;
            }
            if (!value || typeof value !== 'object') continue;
            const obj = value as Record<string, unknown>;
            const amount = Number(obj.amount ?? obj.salary ?? 0);
            const periodRaw = String(obj.period ?? obj.type ?? 'MONTH').toUpperCase();
            const period = (['HOUR', 'DAY', 'WEEK', 'MONTH'].includes(periodRaw)
                ? periodRaw
                : 'MONTH') as StaffSalaryPeriod;
            out[position] = { amount: Number.isFinite(amount) ? amount : 0, period };
        }
        return out;
    }

    private normalizePositionKey(value: string | null | undefined): string {
        return String(value ?? '').trim().toLowerCase();
    }

    private findPositionRate(
        rates: Record<string, { amount: number; period: StaffSalaryPeriod }>,
        position: string | null | undefined,
    ): { amount: number; period: StaffSalaryPeriod } | null {
        const key = this.normalizePositionKey(position);
        if (!key) return null;
        for (const [name, rate] of Object.entries(rates)) {
            if (this.normalizePositionKey(name) === key) return rate;
        }
        return null;
    }

    async getSalaryRates(organizationId: string, user: JwtPayload, branchId?: string) {
        if (user.organizationId !== organizationId) {
            throw new ForbiddenException('Ruxsat yo‘q');
        }
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { positionSalaryRates: true },
        });
        if (!org) throw new NotFoundException('Tashkilot topilmadi');

        const ratesMap = this.parsePositionRates(org.positionSalaryRates);
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(
            organizationId,
            user,
            branchId,
        );
        const staff = await this.prisma.user.findMany({
            where: {
                organizationId,
                role: { in: STAFF_ROLES as UserRole[] },
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                position: true,
                role: true,
                baseSalary: true,
                salaryPeriod: true,
                hasCustomSalaryRate: true,
                profilePhotoBase64: true,
            },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        });

        const positionsFromStaff = staff
            .map((s) => String(s.position ?? '').trim())
            .filter(Boolean);
        const orderedPositions: string[] = [];
        const seen = new Set<string>();
        for (const name of [...Object.keys(ratesMap), ...positionsFromStaff]) {
            const key = this.normalizePositionKey(name);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            orderedPositions.push(name.trim());
        }

        return {
            positions: orderedPositions.map((position) => {
                const rate = this.findPositionRate(ratesMap, position);
                return {
                    position,
                    amount: rate?.amount ?? 0,
                    period: rate?.period ?? StaffSalaryPeriod.MONTH,
                };
            }),
            staff: staff.map((s) => {
                const position = String(s.position ?? '').trim();
                const base = this.findPositionRate(ratesMap, position);
                return {
                    staffId: s.id,
                    firstName: s.firstName,
                    lastName: s.lastName,
                    position,
                    role: s.role,
                    profilePhotoBase64: s.profilePhotoBase64,
                    baseAmount: base?.amount ?? null,
                    basePeriod: base?.period ?? null,
                    hasCustomSalaryRate: s.hasCustomSalaryRate,
                    overrideAmount: s.hasCustomSalaryRate ? this.num(s.baseSalary) : null,
                    overridePeriod: s.hasCustomSalaryRate ? s.salaryPeriod : null,
                    currentAmount: this.num(s.baseSalary),
                    currentPeriod: s.salaryPeriod,
                };
            }),
        };
    }

    async saveSalaryRates(organizationId: string, user: JwtPayload, dto: SaveSalaryRatesDto) {
        if (user.organizationId !== organizationId) {
            throw new ForbiddenException('Ruxsat yo‘q');
        }
        const nextRates: Record<string, { amount: number; period: StaffSalaryPeriod }> = {};
        for (const row of dto.positions ?? []) {
            const position = String(row.position ?? '').trim();
            if (!position) continue;
            nextRates[position] = {
                amount: Number(row.amount) || 0,
                period: row.period ?? StaffSalaryPeriod.MONTH,
            };
        }

        await this.prisma.organization.update({
            where: { id: organizationId },
            data: { positionSalaryRates: nextRates },
        });

        const overrideById = new Map(
            (dto.staffOverrides ?? []).map((row) => [String(row.staffId), row]),
        );

        const staff = await this.prisma.user.findMany({
            where: {
                organizationId,
                role: { in: STAFF_ROLES as UserRole[] },
            },
            select: { id: true, position: true, hasCustomSalaryRate: true },
        });

        let updatedStaff = 0;
        for (const s of staff) {
            const override = overrideById.get(s.id);
            const inPayload = overrideById.has(s.id);
            const hasOverrideValue =
                override != null &&
                override.amount != null &&
                Number.isFinite(Number(override.amount));

            if (inPayload && hasOverrideValue) {
                await this.prisma.user.update({
                    where: { id: s.id },
                    data: {
                        baseSalary: Number(override!.amount),
                        salaryPeriod: override!.period ?? StaffSalaryPeriod.MONTH,
                        hasCustomSalaryRate: true,
                    },
                });
                updatedStaff += 1;
                continue;
            }

            // Filial filtrida kelmagan hodimlarning maxsus stavkasini saqlab qolish
            if (!inPayload && s.hasCustomSalaryRate) {
                continue;
            }

            const rate = this.findPositionRate(nextRates, s.position);
            if (!rate) {
                if (inPayload || s.hasCustomSalaryRate) {
                    await this.prisma.user.update({
                        where: { id: s.id },
                        data: { hasCustomSalaryRate: false },
                    });
                    updatedStaff += 1;
                }
                continue;
            }

            await this.prisma.user.update({
                where: { id: s.id },
                data: {
                    baseSalary: rate.amount,
                    salaryPeriod: rate.period,
                    hasCustomSalaryRate: false,
                },
            });
            updatedStaff += 1;
        }

        return {
            positionsSaved: Object.keys(nextRates).length,
            staffUpdated: updatedStaff,
            ...(await this.getSalaryRates(organizationId, user)),
        };
    }

    async createAdjustment(organizationId: string, staffId: string, actorId: string, dto: CreateStaffPayrollAdjustmentDto) {
        await this.assertStaffInOrg(organizationId, staffId);
        const { year, month } = this.resolvePeriod(dto.periodYear, dto.periodMonth);
        const row = await this.prisma.staffPayrollAdjustment.create({
            data: {
                organizationId,
                userId: staffId,
                type: dto.type,
                amount: dto.amount,
                reason: dto.reason.trim(),
                periodYear: year,
                periodMonth: month,
                createdById: actorId,
            },
            include: {
                createdBy: { select: { id: true, firstName: true, lastName: true } },
            },
        });
        return this.mapAdjustment(row);
    }
    async deleteAdjustment(organizationId: string, staffId: string, adjustmentId: string) {
        const row = await this.prisma.staffPayrollAdjustment.findFirst({
            where: { id: adjustmentId, organizationId, userId: staffId },
        });
        if (!row)
            throw new NotFoundException('Yozuv topilmadi');
        await this.prisma.staffPayrollAdjustment.delete({ where: { id: adjustmentId } });
        return { ok: true };
    }
    private payoutStatus(netPay: number, paidAmount: number): 'UNPAID' | 'PARTIAL' | 'PAID' {
        if (netPay <= 0) {
            return paidAmount > 0 ? 'PAID' : 'UNPAID';
        }
        if (paidAmount <= 0)
            return 'UNPAID';
        if (paidAmount + 0.5 >= netPay)
            return 'PAID';
        return 'PARTIAL';
    }
    private mapPayout(row: {
        id: string;
        amount: unknown;
        method: StaffPayrollPayoutMethod;
        note: string | null;
        periodYear: number;
        periodMonth: number;
        paidAt: Date;
        createdAt: Date;
        createdBy?: {
            id: string;
            firstName: string;
            lastName: string;
        } | null;
    }) {
        return {
            id: row.id,
            amount: this.num(row.amount),
            method: row.method,
            note: row.note,
            periodYear: row.periodYear,
            periodMonth: row.periodMonth,
            paidAt: row.paidAt.toISOString(),
            createdAt: row.createdAt.toISOString(),
            createdBy: row.createdBy
                ? {
                    id: row.createdBy.id,
                    name: `${row.createdBy.firstName} ${row.createdBy.lastName}`.trim(),
                }
                : null,
        };
    }
    async createPayout(organizationId: string, staffId: string, actorId: string, dto: CreateStaffPayrollPayoutDto) {
        await this.assertStaffInOrg(organizationId, staffId);
        const { year, month } = this.resolvePeriod(dto.periodYear, dto.periodMonth);
        const report = await this.getMonthReport(organizationId, staffId, year, month);
        const remaining = report.payout.remainingAmount;
        if (remaining <= 0) {
            throw new BadRequestException('Bu oy uchun beriladigan qarz qolmagan');
        }
        const amount = dto.amount != null ? Math.round(dto.amount) : remaining;
        if (amount <= 0) {
            throw new BadRequestException('Summa 0 dan katta bo‘lishi kerak');
        }
        if (amount > remaining + 1) {
            throw new BadRequestException(`Beriladigan maksimum: ${remaining} so‘m`);
        }
        const row = await this.prisma.staffPayrollPayout.create({
            data: {
                organizationId,
                userId: staffId,
                amount,
                method: dto.method ?? StaffPayrollPayoutMethod.CASH,
                note: dto.note?.trim() || null,
                periodYear: year,
                periodMonth: month,
                createdById: actorId,
            },
            include: {
                createdBy: { select: { id: true, firstName: true, lastName: true } },
            },
        });
        return this.mapPayout(row);
    }
    async deletePayout(organizationId: string, staffId: string, payoutId: string) {
        const row = await this.prisma.staffPayrollPayout.findFirst({
            where: { id: payoutId, organizationId, userId: staffId },
        });
        if (!row)
            throw new NotFoundException('To‘lov yozuvi topilmadi');
        await this.prisma.staffPayrollPayout.delete({ where: { id: payoutId } });
        return { ok: true };
    }
    /** Qoldiq bor barcha (yoki tanlangan) hodimlarga bir martada to‘liq to‘lash */
    async bulkPayRemaining(organizationId: string, actorId: string, dto: {
        periodYear?: number;
        periodMonth?: number;
        method?: StaffPayrollPayoutMethod;
        note?: string;
        staffIds?: string[];
        branchId?: string;
    }, user: JwtPayload) {
        const { year, month } = this.resolvePeriod(dto.periodYear, dto.periodMonth);
        const summary = await this.listOrgMonthReports(organizationId, user, year, month, dto.branchId);
        const wanted = dto.staffIds?.length ? new Set(dto.staffIds) : null;
        const targets = summary.rows.filter((r) => {
            if (wanted && !wanted.has(r.staffId))
                return false;
            return (r.remainingAmount ?? 0) > 0;
        });
        const created = [];
        for (const row of targets) {
            const payout = await this.createPayout(organizationId, row.staffId, actorId, {
                method: dto.method ?? StaffPayrollPayoutMethod.CASH,
                note: dto.note?.trim() || `Ommaviy to‘lov ${year}-${String(month).padStart(2, '0')}`,
                periodYear: year,
                periodMonth: month,
            });
            created.push({ staffId: row.staffId, name: `${row.firstName} ${row.lastName}`, ...payout });
        }
        return {
            period: { year, month },
            paidCount: created.length,
            paidTotal: created.reduce((s, p) => s + this.num(p.amount), 0),
            items: created,
        };
    }
    async listPayouts(organizationId: string, opts: { year?: number; month?: number; branchId?: string } = {}) {
        const now = new Date();
        const year = opts.year && Number.isFinite(opts.year) ? opts.year : now.getFullYear();
        const month = opts.month && Number.isFinite(opts.month) ? opts.month : now.getMonth() + 1;
        const rows = await this.prisma.staffPayrollPayout.findMany({
            where: {
                organizationId,
                periodYear: year,
                periodMonth: month,
                ...(opts.branchId ? { user: { branchId: opts.branchId } } : {}),
            },
            include: {
                user: {
                    select: { id: true, firstName: true, lastName: true, phone: true, role: true, position: true },
                },
            },
            orderBy: { paidAt: 'desc' },
            take: 500,
        });
        const items = rows.map((row) => ({
            id: row.id,
            staffId: row.userId,
            firstName: row.user.firstName,
            lastName: row.user.lastName,
            phone: row.user.phone,
            role: row.user.role,
            position: row.user.position,
            amount: this.num(row.amount),
            method: row.method,
            note: row.note,
            paidAt: row.paidAt.toISOString(),
            periodYear: row.periodYear,
            periodMonth: row.periodMonth,
        }));
        return {
            period: { year, month },
            count: items.length,
            totalAmount: items.reduce((s, p) => s + p.amount, 0),
            items,
        };
    }
    private mapAdjustment(row: {
        id: string;
        type: StaffPayrollAdjustmentType;
        amount: unknown;
        reason: string;
        periodYear: number;
        periodMonth: number;
        createdAt: Date;
        createdBy?: {
            id: string;
            firstName: string;
            lastName: string;
        } | null;
    }) {
        return {
            id: row.id,
            type: row.type,
            amount: this.num(row.amount),
            reason: row.reason,
            periodYear: row.periodYear,
            periodMonth: row.periodMonth,
            createdAt: row.createdAt,
            createdBy: row.createdBy
                ? {
                    id: row.createdBy.id,
                    name: `${row.createdBy.firstName} ${row.createdBy.lastName}`.trim(),
                }
                : null,
        };
    }
    private buildDayMap(schedules: ScheduleRow[], records: AttendanceRow[], year: number, month: number) {
        const daysInMonth = new Date(year, month, 0).getDate();
        const byDay = new Map<string, DayAgg>();
        for (let d = 1; d <= daysInMonth; d++) {
            const dt = new Date(year, month - 1, d);
            const key = this.dayKey(dt);
            const schedule = this.scheduleForDow(schedules, dt.getDay());
            byDay.set(key, {
                date: key,
                expected: Boolean(schedule),
                schedule,
                checkInAt: null,
                checkOutAt: null,
                lateMinutesRaw: 0,
                earlyLeaveMinutesRaw: 0,
                chargeableLateMinutes: 0,
                chargeableEarlyMinutes: 0,
                workedMinutes: 0,
                shiftMinutes: schedule
                    ? this.scheduleMinutes(schedule.startTime, schedule.endTime)
                    : 0,
                dayPay: 0,
                lateFine: 0,
                earlyFine: 0,
                autoFine: 0,
                overtimeBonus: 0,
                locationName: schedule?.locationName ?? null,
            });
        }
        for (const r of records) {
            const key = this.dayKey(r.checkedAt);
            const row = byDay.get(key);
            if (!row)
                continue;
            if (r.checkType === StaffCheckType.CHECK_IN) {
                if (!row.checkInAt || r.checkedAt < row.checkInAt) {
                    row.checkInAt = r.checkedAt;
                    row.lateMinutesRaw = Math.max(0, r.scheduleDeltaMinutes ?? 0);
                    row.locationName = r.schedule.locationName ?? row.locationName;
                    if (!row.schedule) {
                        row.shiftMinutes = this.scheduleMinutes(r.schedule.startTime, r.schedule.endTime);
                    }
                }
            }
            else {
                if (!row.checkOutAt || r.checkedAt > row.checkOutAt) {
                    row.checkOutAt = r.checkedAt;
                    const delta = r.scheduleDeltaMinutes ?? 0;
                    row.earlyLeaveMinutesRaw = delta < 0 ? Math.abs(delta) : 0;
                    if (!row.locationName)
                        row.locationName = r.schedule.locationName;
                }
            }
        }
        return byDay;
    }
    async getMonthReport(organizationId: string, staffId: string, year?: number, month?: number) {
        const staff = await this.assertStaffInOrg(organizationId, staffId);
        const period = this.resolvePeriod(year, month);
        const { start, end } = period;
        const [schedules, records, adjustments, payouts] = await Promise.all([
            this.prisma.staffWorkSchedule.findMany({
                where: { userId: staffId, organizationId, isActive: true },
                select: {
                    id: true,
                    dayOfWeek: true,
                    startTime: true,
                    endTime: true,
                    locationName: true,
                    isActive: true,
                },
            }),
            this.prisma.staffAttendanceRecord.findMany({
                where: {
                    userId: staffId,
                    organizationId,
                    isVerified: true,
                    checkedAt: { gte: start, lt: end },
                },
                omit: { photoBase64: true },
                include: {
                    schedule: {
                        select: {
                            id: true,
                            dayOfWeek: true,
                            startTime: true,
                            endTime: true,
                            locationName: true,
                        },
                    },
                },
                orderBy: { checkedAt: 'asc' },
            }),
            this.prisma.staffPayrollAdjustment.findMany({
                where: {
                    userId: staffId,
                    organizationId,
                    periodYear: period.year,
                    periodMonth: period.month,
                },
                include: {
                    createdBy: { select: { id: true, firstName: true, lastName: true } },
                },
                orderBy: { createdAt: 'desc' },
            }),
            this.prisma.staffPayrollPayout.findMany({
                where: {
                    userId: staffId,
                    organizationId,
                    periodYear: period.year,
                    periodMonth: period.month,
                },
                include: {
                    createdBy: { select: { id: true, firstName: true, lastName: true } },
                },
                orderBy: { paidAt: 'desc' },
            }),
        ]);
        const expectedDays = this.countExpectedDays(schedules, period.year, period.month);
        const scheduleWorkDays = new Set(schedules.filter((s) => s.isActive).map((s) => s.dayOfWeek)).size;
        const salaryBundle = await this.orgSettings.getSalaryCalcForOrg(organizationId, null);
        const config =
            (staff.branchId && salaryBundle.configsByBranch[staff.branchId]) ||
            salaryBundle.defaultConfig;
        const resolved = this.resolveStaffPolicyParams({
            staffId,
            staff,
            policy: salaryBundle.policy,
            overrides: salaryBundle.overrides,
            config,
            scheduleWorkDaysPerWeek: scheduleWorkDays,
            scheduleExpectedDays: expectedDays,
        });
        const baseSalary = this.num(staff.baseSalary);
        const latePenaltyPerMinute = resolved.latePenaltyPerMinute;
        const maxLatePenalty = resolved.maxLatePenalty;
        const overtimeBonusPerMinute = resolved.overtimeBonusPerMinute;
        const overtimeGraceMinutes = resolved.overtimeGraceMinutes;
        const overtimeBonusEnabled = resolved.overtimeBonusEnabled;
        const grace = resolved.lateGraceMinutes;
        const salaryPeriod = staff.salaryPeriod ?? StaffSalaryPeriod.MONTH;
        const workDaysPerWeek = resolved.workDaysPerWeek;
        const byDay = this.buildDayMap(schedules, records as AttendanceRow[], period.year, period.month);
        const core = this.accumulateMonthFromDays({
            byDay,
            expectedDays,
            workDaysPerWeek,
            baseSalary,
            salaryPeriod,
            latePenaltyPerMinute,
            lateGraceMinutes: grace,
            maxLatePenalty,
            overtimeBonusPerMinute,
            overtimeGraceMinutes,
            overtimeBonusEnabled,
            expectedDaysForPay: resolved.expectedDaysForPay,
            hourlyPayBasis: resolved.hourlyPayBasis,
        });
        const {
            scheduleMissing,
            earnedBase,
            latePenalty,
            overtimeBonusTotal,
            latePenaltyCappedDays,
            attendedDays,
            absentDays,
            totalLateRaw,
            totalEarlyRaw,
            chargeableLate,
            chargeableEarly,
            workedMinutesTotal,
            expectedMinutesTotal,
            fullPeriodPay,
            attendanceRate,
        } = core;
        const attendanceDeduction = Math.max(0, fullPeriodPay - earnedBase);
        const manualBonuses = adjustments
            .filter((a) => a.type === StaffPayrollAdjustmentType.BONUS)
            .reduce((s, a) => s + this.num(a.amount), 0);
        const manualFines = adjustments
            .filter((a) => a.type === StaffPayrollAdjustmentType.FINE)
            .reduce((s, a) => s + this.num(a.amount), 0);
        const advances = adjustments
            .filter((a) => a.type === StaffPayrollAdjustmentType.ADVANCE)
            .reduce((s, a) => s + this.num(a.amount), 0);
        const bonuses = manualBonuses + overtimeBonusTotal;
        const fines = manualFines;
        const adjustedTotal = Math.max(0, earnedBase + bonuses - fines - latePenalty - advances);
        const netPay = adjustedTotal;
        const paidAmount = Math.round(payouts.reduce((s, p) => s + this.num(p.amount), 0));
        const remainingAmount = Math.max(0, Math.round(netPay) - paidAmount);
        const status = this.payoutStatus(Math.round(netPay), paidAmount);
        const checkIns = records.filter((r) => r.checkType === StaffCheckType.CHECK_IN);
        const checkOuts = records.filter((r) => r.checkType === StaffCheckType.CHECK_OUT);
        const daily = [...byDay.values()]
            .filter((d) => d.expected || d.checkInAt || d.checkOutAt)
            .map((d) => ({
            date: d.date,
            expected: d.expected,
            checkInAt: d.checkInAt?.toISOString() ?? null,
            checkOutAt: d.checkOutAt?.toISOString() ?? null,
            lateMinutes: d.lateMinutesRaw,
            earlyLeaveMinutes: d.earlyLeaveMinutesRaw,
            workedHours: Math.round((d.workedMinutes / 60) * 100) / 100,
            dayPay: d.dayPay,
            autoFine: d.autoFine,
            overtimeBonus: d.overtimeBonus,
            locationName: d.locationName,
        }));
        return {
            staff: {
                id: staff.id,
                firstName: staff.firstName,
                lastName: staff.lastName,
                phone: staff.phone,
                role: staff.role,
                position: staff.position,
            },
            period: { year: period.year, month: period.month },
            settings: {
                baseSalary,
                salaryPeriod,
                latePenaltyPerMinute,
                lateGraceMinutes: grace,
                maxLatePenalty,
                overtimeBonusPerMinute,
                overtimeGraceMinutes,
                overtimeBonusEnabled,
            },
            warnings: scheduleMissing
                ? ['Ish jadvali yo‘q — oylik soddalashtirilgan hisob (MONTH = to‘liq stavka)']
                : [],
            attendance: {
                expectedDays,
                attendedDays,
                absentDays,
                scheduleMissing,
                attendanceRate: Math.round(attendanceRate * 1000) / 10,
                checkInCount: checkIns.length,
                checkOutCount: checkOuts.length,
                lateMinutes: totalLateRaw,
                chargeableLateMinutes: chargeableLate,
                waivedLateMinutes: Math.max(0, totalLateRaw - chargeableLate),
                earlyLeaveMinutes: totalEarlyRaw,
                chargeableEarlyMinutes: chargeableEarly,
                expectedHours: Math.round((expectedMinutesTotal / 60) * 10) / 10,
                workedHours: Math.round((workedMinutesTotal / 60) * 10) / 10,
            },
            calculation: {
                periodLabel: this.periodLabel(salaryPeriod),
                fullPeriodPay,
                earnedBase,
                attendanceDeduction,
                latePenalty,
                latePenaltyCapped: latePenaltyCappedDays > 0,
                latePenaltyCappedDays,
                overtimeBonus: overtimeBonusTotal,
                manualBonuses,
                manualFines,
                advances,
                bonuses,
                fines,
                adjustedTotal,
                netPay,
            },
            payout: {
                paidAmount,
                remainingAmount,
                status,
            },
            adjustments: adjustments.map((a) => this.mapAdjustment(a)),
            payouts: payouts.map((p) => this.mapPayout(p)),
            daily,
            records: records.map((r) => ({
                id: r.id,
                checkType: r.checkType,
                checkedAt: r.checkedAt,
                scheduleDeltaMinutes: r.scheduleDeltaMinutes,
                summaryText: r.summaryText,
                locationName: r.schedule.locationName,
                startTime: r.schedule.startTime,
                endTime: r.schedule.endTime,
            })),
        };
    }
    async getHistory(organizationId: string, staffId: string, months = 12) {
        await this.assertStaffInOrg(organizationId, staffId);
        const now = new Date();
        const items = [];
        for (let i = 0; i < months; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const report = await this.getMonthReport(organizationId, staffId, d.getFullYear(), d.getMonth() + 1);
            items.push({
                year: report.period.year,
                month: report.period.month,
                baseSalary: report.settings.baseSalary,
                salaryPeriod: report.settings.salaryPeriod,
                earnedBase: report.calculation.earnedBase,
                bonuses: report.calculation.bonuses,
                fines: report.calculation.fines,
                advances: report.calculation.advances ?? 0,
                latePenalty: report.calculation.latePenalty,
                overtimeBonus: report.calculation.overtimeBonus,
                netPay: report.calculation.netPay,
                paidAmount: report.payout.paidAmount,
                remainingAmount: report.payout.remainingAmount,
                payoutStatus: report.payout.status,
                attendedDays: report.attendance.attendedDays,
                expectedDays: report.attendance.expectedDays,
                absentDays: report.attendance.absentDays,
            });
        }
        return { items };
    }
    async getMyReport(user: JwtPayload, year?: number, month?: number) {
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        return this.getMonthReport(user.organizationId, user.sub, year, month);
    }
    async getMyHistory(user: JwtPayload, months = 12) {
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        return this.getHistory(user.organizationId, user.sub, months);
    }
    /** Tashkilot bo‘yicha oylik ish haqqi xulosasi (barcha hodimlar). */
    async listOrgMonthReports(
        organizationId: string,
        user: JwtPayload,
        year?: number,
        month?: number,
        branchId?: string,
        fromYmd?: string,
        toYmd?: string,
    ) {
        const period = this.resolvePeriod(year, month);
        const monthFirst = `${period.year}-${String(period.month).padStart(2, '0')}-01`;
        const monthLastDay = new Date(period.year, period.month, 0).getDate();
        const monthLast = `${period.year}-${String(period.month).padStart(2, '0')}-${String(monthLastDay).padStart(2, '0')}`;
        const rangeFrom = (fromYmd && /^\d{4}-\d{2}-\d{2}$/.test(fromYmd) ? fromYmd : monthFirst);
        const rangeTo = (toYmd && /^\d{4}-\d{2}-\d{2}$/.test(toYmd) ? toYmd : monthLast);
        const clipFrom = rangeFrom < monthFirst ? monthFirst : rangeFrom > monthLast ? monthLast : rangeFrom;
        const clipTo = rangeTo > monthLast ? monthLast : rangeTo < monthFirst ? monthFirst : rangeTo;
        const from = clipFrom <= clipTo ? clipFrom : clipTo;
        const to = clipFrom <= clipTo ? clipTo : clipFrom;
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        const staffRows = await this.prisma.user.findMany({
            where: {
                organizationId,
                isActive: true,
                role: { in: STAFF_ROLES },
                onboardingStatus: StaffOnboardingStatus.APPROVED,
                ...this.branchScope.listBranchWhere(scopedBranchId),
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                role: true,
                position: true,
                branchId: true,
                branch: { select: { id: true, name: true } },
                baseSalary: true,
                salaryPeriod: true,
                latePenaltyPerMinute: true,
                lateGraceMinutes: true,
                maxLatePenalty: true,
                overtimeBonusPerMinute: true,
                overtimeGraceMinutes: true,
                overtimeBonusEnabled: true,
            },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        });
        if (staffRows.length === 0) {
            return {
                period: { year: period.year, month: period.month, from, to },
                totals: {
                    staffCount: 0,
                    netPay: 0,
                    earnedBase: 0,
                    bonuses: 0,
                    fines: 0,
                    advances: 0,
                    latePenalty: 0,
                    paidAmount: 0,
                    remainingAmount: 0,
                },
                dailyTotals: {} as Record<string, number>,
                rows: [],
            };
        }
        const userIds = staffRows.map((s) => s.id);
        const { start, end } = period;
        const [orgDefaults, orgSalary, allSchedules, allRecords, allAdjustments, allPayouts] = await Promise.all([
            this.prisma.organization.findUnique({
                where: { id: organizationId },
                select: {
                    defaultBaseSalary: true,
                    defaultSalaryPeriod: true,
                },
            }),
            this.orgSettings.getSalaryCalcForOrg(organizationId, null),
            this.prisma.staffWorkSchedule.findMany({
                where: { organizationId, userId: { in: userIds }, isActive: true },
                select: {
                    userId: true,
                    id: true,
                    dayOfWeek: true,
                    startTime: true,
                    endTime: true,
                    locationName: true,
                    isActive: true,
                },
            }),
            this.prisma.staffAttendanceRecord.findMany({
                where: {
                    organizationId,
                    userId: { in: userIds },
                    isVerified: true,
                    checkedAt: { gte: start, lt: end },
                },
                select: {
                    id: true,
                    userId: true,
                    checkType: true,
                    checkedAt: true,
                    scheduleDeltaMinutes: true,
                    summaryText: true,
                    schedule: {
                        select: {
                            id: true,
                            dayOfWeek: true,
                            startTime: true,
                            endTime: true,
                            locationName: true,
                        },
                    },
                },
                orderBy: { checkedAt: 'asc' },
            }),
            this.prisma.staffPayrollAdjustment.findMany({
                where: {
                    organizationId,
                    userId: { in: userIds },
                    periodYear: period.year,
                    periodMonth: period.month,
                },
            }),
            this.prisma.staffPayrollPayout.findMany({
                where: {
                    organizationId,
                    userId: { in: userIds },
                    periodYear: period.year,
                    periodMonth: period.month,
                },
            }),
        ]);
        const defaultBase = this.num(orgDefaults?.defaultBaseSalary);
        const defaultPeriod = orgDefaults?.defaultSalaryPeriod ?? StaffSalaryPeriod.MONTH;
        const schedulesByUser = new Map<string, ScheduleRow[]>();
        for (const s of allSchedules) {
            const list = schedulesByUser.get(s.userId) ?? [];
            list.push({
                id: s.id,
                dayOfWeek: s.dayOfWeek,
                startTime: s.startTime,
                endTime: s.endTime,
                locationName: s.locationName,
                isActive: s.isActive,
            });
            schedulesByUser.set(s.userId, list);
        }
        const recordsByUser = new Map<string, AttendanceRow[]>();
        for (const r of allRecords) {
            const list = recordsByUser.get(r.userId) ?? [];
            list.push(r);
            recordsByUser.set(r.userId, list);
        }
        const adjByUser = new Map<string, typeof allAdjustments>();
        for (const a of allAdjustments) {
            const list = adjByUser.get(a.userId) ?? [];
            list.push(a);
            adjByUser.set(a.userId, list);
        }
        const payoutsByUser = new Map<string, typeof allPayouts>();
        for (const p of allPayouts) {
            const list = payoutsByUser.get(p.userId) ?? [];
            list.push(p);
            payoutsByUser.set(p.userId, list);
        }
        const dailyTotals: Record<string, number> = {};
        const fullMonthRange = from === monthFirst && to === monthLast;
        const rows = staffRows.map((s) => {
            const schedules = schedulesByUser.get(s.id) ?? [];
            const records = recordsByUser.get(s.id) ?? [];
            const adjustments = adjByUser.get(s.id) ?? [];
            const payouts = payoutsByUser.get(s.id) ?? [];
            const expectedDays = this.countExpectedDays(schedules, period.year, period.month);
            const scheduleWorkDays = new Set(schedules.filter((x) => x.isActive).map((x) => x.dayOfWeek)).size;
            const config =
                (s.branchId && orgSalary.configsByBranch[s.branchId]) ||
                orgSalary.defaultConfig;
            const resolved = this.resolveStaffPolicyParams({
                staffId: s.id,
                staff: s,
                policy: orgSalary.policy,
                overrides: orgSalary.overrides,
                config,
                scheduleWorkDaysPerWeek: scheduleWorkDays,
                scheduleExpectedDays: expectedDays,
            });
            const baseSalary = this.num(s.baseSalary);
            const latePenaltyPerMinute = resolved.latePenaltyPerMinute;
            const maxLatePenalty = resolved.maxLatePenalty;
            const overtimeBonusPerMinute = resolved.overtimeBonusPerMinute;
            const overtimeGraceMinutes = resolved.overtimeGraceMinutes;
            const overtimeBonusEnabled = resolved.overtimeBonusEnabled;
            const grace = resolved.lateGraceMinutes;
            const salaryPeriod = s.salaryPeriod ?? StaffSalaryPeriod.MONTH;
            const workDaysPerWeek = resolved.workDaysPerWeek;
            const accumulateParams = {
                expectedDays,
                workDaysPerWeek,
                baseSalary,
                salaryPeriod,
                latePenaltyPerMinute,
                lateGraceMinutes: grace,
                maxLatePenalty,
                overtimeBonusPerMinute,
                overtimeGraceMinutes,
                overtimeBonusEnabled,
                expectedDaysForPay: resolved.expectedDaysForPay,
                hourlyPayBasis: resolved.hourlyPayBasis,
            };
            const byDayFull = this.buildDayMap(schedules, records, period.year, period.month);
            const coreFull = this.accumulateMonthFromDays({
                byDay: byDayFull,
                ...accumulateParams,
            });
            for (const day of byDayFull.values()) {
                const due = Math.max(
                    0,
                    Math.round((day.dayPay || 0) + (day.overtimeBonus || 0) - (day.autoFine || 0)),
                );
                if (due > 0)
                    dailyTotals[day.date] = (dailyTotals[day.date] || 0) + due;
            }
            // Jadvalsiz oylik va kelmagan: to‘liq stavkani oyning 1-kuniga joylash (kalendar bo‘sh qolmasin)
            if (
                coreFull.scheduleMissing &&
                salaryPeriod === StaffSalaryPeriod.MONTH &&
                coreFull.earnedBase > 0 &&
                ![...byDayFull.values()].some((d) => (d.dayPay || 0) > 0)
            ) {
                const key = `${period.year}-${String(period.month).padStart(2, '0')}-01`;
                dailyTotals[key] = (dailyTotals[key] || 0) + Math.round(coreFull.earnedBase);
            }

            let byDay = byDayFull;
            let core = coreFull;
            if (!fullMonthRange) {
                byDay = new Map([...byDayFull.entries()].filter(([key]) => key >= from && key <= to));
                core = this.accumulateMonthFromDays({
                    byDay,
                    ...accumulateParams,
                });
            }
            const manualBonuses = adjustments
                .filter((a) => a.type === StaffPayrollAdjustmentType.BONUS)
                .reduce((sum, a) => sum + this.num(a.amount), 0);
            const manualFines = adjustments
                .filter((a) => a.type === StaffPayrollAdjustmentType.FINE)
                .reduce((sum, a) => sum + this.num(a.amount), 0);
            const advances = adjustments
                .filter((a) => a.type === StaffPayrollAdjustmentType.ADVANCE)
                .reduce((sum, a) => sum + this.num(a.amount), 0);
            const bonuses = manualBonuses + core.overtimeBonusTotal;
            const fines = manualFines;
            const netPay = Math.max(0, core.earnedBase + bonuses - fines - core.latePenalty - advances);
            const paidAmount = Math.round(payouts.reduce((sum, p) => sum + this.num(p.amount), 0));
            const remainingAmount = Math.max(0, Math.round(netPay) - paidAmount);
            let payableDays = 0;
            let remainingWorkedMinutes = 0;
            for (const day of byDay.values()) {
                const due = Math.max(0, Math.round((day.dayPay || 0) + (day.overtimeBonus || 0) - (day.autoFine || 0)));
                if (due <= 0)
                    continue;
                payableDays += 1;
                if (remainingAmount > 0)
                    remainingWorkedMinutes += day.workedMinutes || 0;
            }
            if (payableDays === 0 && Math.round(netPay) > 0) {
                payableDays = core.attendedDays || (core.scheduleMissing && salaryPeriod === StaffSalaryPeriod.MONTH ? 1 : 0);
                if (remainingAmount > 0)
                    remainingWorkedMinutes = core.workedMinutesTotal;
            }
            const hasCustomRate =
                Math.round(baseSalary) !== Math.round(defaultBase) ||
                salaryPeriod !== defaultPeriod;
            return {
                staffId: s.id,
                firstName: s.firstName,
                lastName: s.lastName,
                phone: s.phone,
                role: s.role,
                position: s.position,
                branchId: s.branchId,
                branchName: s.branch?.name ?? null,
                profilePhotoBase64: null as string | null,
                baseSalary,
                salaryPeriod,
                hasCustomRate,
                attendedDays: core.attendedDays,
                expectedDays,
                absentDays: core.absentDays,
                scheduleMissing: core.scheduleMissing,
                workedHours: Math.round((core.workedMinutesTotal / 60) * 10) / 10,
                workedMinutes: core.workedMinutesTotal,
                remainingWorkedMinutes,
                payableDays,
                remainingDays: remainingAmount > 0 ? payableDays : 0,
                paidDays: paidAmount > 0 && remainingAmount <= 0 ? payableDays : 0,
                lateMinutes: core.totalLateRaw,
                earnedBase: core.earnedBase,
                bonuses,
                fines,
                advances,
                latePenalty: core.latePenalty,
                overtimeBonus: core.overtimeBonusTotal,
                netPay: Math.round(netPay),
                paidAmount,
                remainingAmount,
                payoutStatus: this.payoutStatus(Math.round(netPay), paidAmount),
            };
        });
        const totals = rows.reduce((acc, r) => {
            acc.netPay += r.netPay;
            acc.earnedBase += r.earnedBase;
            acc.bonuses += r.bonuses;
            acc.fines += r.fines;
            acc.advances += r.advances;
            acc.latePenalty += r.latePenalty;
            acc.paidAmount += r.paidAmount;
            acc.remainingAmount += r.remainingAmount;
            return acc;
        }, { netPay: 0, earnedBase: 0, bonuses: 0, fines: 0, advances: 0, latePenalty: 0, paidAmount: 0, remainingAmount: 0 });
        return {
            period: { year: period.year, month: period.month, from, to },
            totals: {
                staffCount: rows.length,
                netPay: Math.round(totals.netPay),
                earnedBase: Math.round(totals.earnedBase),
                bonuses: Math.round(totals.bonuses),
                fines: Math.round(totals.fines),
                advances: Math.round(totals.advances),
                latePenalty: Math.round(totals.latePenalty),
                paidAmount: Math.round(totals.paidAmount),
                remainingAmount: Math.round(totals.remainingAmount),
            },
            dailyTotals,
            rows,
        };
    }
}
