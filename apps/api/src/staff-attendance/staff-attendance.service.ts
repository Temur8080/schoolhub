import { Injectable, NotFoundException, BadRequestException, ForbiddenException, } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StaffCheckType, StaffOnboardingStatus, StaffVerifyMethod, UserRole } from '@prisma/client';
import { STAFF_ROLES } from '@avtomaktab/shared';
import { CreateStaffWorkScheduleDto, UpdateStaffWorkScheduleDto, StaffCheckDto, AdminStaffCheckDto, } from './staff-attendance.dto';
import { distanceMeters, parseTimeToMinutes, nowMinutesLocal, todayDayOfWeek, formatTimeLocal, formatDateLocal, tashkentDayBounds, tashkentParts, tashkentDateTime, } from '../common/geo.util';
import { JwtPayload } from '../common/current-user.decorator';
import { BranchScopeService } from '../common/branch-scope.service';
import { FaceMatchService } from '../common/face-match.service';
import { StaffAttendanceLiveUpdate, StaffAttendanceRealtimeService, } from './staff-attendance-realtime.service';
/** Telefon GPS ofisda ko‘pincha 20–80 m xato beradi — 10 m radius deyarli ishlamaydi. */
const MAX_GPS_ACCURACY_METERS = 100;
const DEFAULT_GEOFENCE_RADIUS_M = 50;
const MIN_GEOFENCE_RADIUS_M = 40;
/** GPS uncertainty ni radiusga qo‘shish (maks). */
const GPS_ACCURACY_SLACK_M = 40;
const CHECK_IN_EARLY_MINUTES = 60;
const CHECK_OUT_LATE_MINUTES = 120;
/** Kirishdan keyin chiqishgacha kamida shuncha daqiqa o‘tishi kerak (tasodifiy ikki marta bosishdan himoya). */
const MIN_CHECK_OUT_AFTER_CHECK_IN_MINUTES = 60;

function effectiveCheckRadius(scheduleRadius: number, accuracyMeters?: number | null): number {
    const base = Math.max(scheduleRadius || DEFAULT_GEOFENCE_RADIUS_M, MIN_GEOFENCE_RADIUS_M);
    const slack =
        accuracyMeters != null && Number.isFinite(accuracyMeters) && accuracyMeters > 0
            ? Math.min(accuracyMeters, GPS_ACCURACY_SLACK_M)
            : 0;
    return base + slack;
}
type AttendanceRowStatus = 'AT_WORK' | 'LATE' | 'ABSENT' | 'LEFT' | 'NO_SCHEDULE';
function parseDashboardDate(dateStr?: string): Date {
    if (!dateStr)
        return new Date();
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d)
        return new Date();
    return new Date(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T12:00:00+05:00`);
}
function dayBounds(d: Date) {
    return tashkentDayBounds(d);
}
function formatTimeFromDate(d: Date): string {
    return formatTimeLocal(d);
}
function formatDateInput(d: Date): string {
    return formatDateLocal(d);
}
@Injectable()
export class StaffAttendanceService {
    constructor(private prisma: PrismaService, private branchScope: BranchScopeService, private realtime: StaffAttendanceRealtimeService, private faceMatch: FaceMatchService) { }
    async listSchedules(organizationId: string, userId?: string) {
        return this.prisma.staffWorkSchedule.findMany({
            where: {
                organizationId,
                ...(userId ? { userId } : {}),
            },
            include: {
                user: { select: { id: true, firstName: true, lastName: true, role: true, position: true } },
            },
            orderBy: [{ userId: 'asc' }, { dayOfWeek: 'asc' }, { startTime: 'asc' }],
        });
    }
    async createSchedule(organizationId: string, dto: CreateStaffWorkScheduleDto) {
        const user = await this.prisma.user.findFirst({
            where: { id: dto.userId, organizationId, isActive: true },
        });
        if (!user)
            throw new NotFoundException('Hodim topilmadi');
        if (user.role === UserRole.STUDENT || user.role === UserRole.DIRECTOR) {
            throw new BadRequestException('Bu foydalanuvchi uchun ish grafigi belgilab bo\'lmaydi');
        }
        if (parseTimeToMinutes(dto.startTime) >= parseTimeToMinutes(dto.endTime)) {
            throw new BadRequestException('Boshlanish vaqti tugash vaqtidan oldin bo\'lishi kerak');
        }
        return this.prisma.staffWorkSchedule.create({
            data: {
                organizationId,
                userId: dto.userId,
                branchId: dto.branchId,
                dayOfWeek: dto.dayOfWeek,
                startTime: dto.startTime,
                endTime: dto.endTime,
                locationName: dto.locationName,
                locationLat: dto.locationLat,
                locationLng: dto.locationLng,
                radiusMeters: dto.radiusMeters ?? DEFAULT_GEOFENCE_RADIUS_M,
            },
            include: {
                user: { select: { id: true, firstName: true, lastName: true, role: true } },
            },
        });
    }
    async updateSchedule(organizationId: string, id: string, dto: UpdateStaffWorkScheduleDto) {
        const existing = await this.prisma.staffWorkSchedule.findFirst({
            where: { id, organizationId },
        });
        if (!existing)
            throw new NotFoundException('Ish grafigi topilmadi');
        const start = dto.startTime ?? existing.startTime;
        const end = dto.endTime ?? existing.endTime;
        if (parseTimeToMinutes(start) >= parseTimeToMinutes(end)) {
            throw new BadRequestException('Boshlanish vaqti tugash vaqtidan oldin bo\'lishi kerak');
        }
        return this.prisma.staffWorkSchedule.update({
            where: { id },
            data: dto,
            include: {
                user: { select: { id: true, firstName: true, lastName: true, role: true } },
            },
        });
    }
    async deleteSchedule(organizationId: string, id: string) {
        const existing = await this.prisma.staffWorkSchedule.findFirst({
            where: { id, organizationId },
        });
        if (!existing)
            throw new NotFoundException('Ish grafigi topilmadi');
        await this.prisma.staffWorkSchedule.delete({ where: { id } });
        return { deleted: true };
    }
    /** Eng so‘nggi saqlangan ofis manzili (yangi grafik uchun default). */
    async getOfficeLocation(organizationId: string) {
        const row = await this.prisma.staffWorkSchedule.findFirst({
            where: { organizationId, isActive: true },
            orderBy: { updatedAt: 'desc' },
            select: {
                locationName: true,
                locationLat: true,
                locationLng: true,
                radiusMeters: true,
            },
        });
        return row;
    }
    /** Barcha hodimlar ish grafigidagi ofis manzilini yangilaydi (vaqt/kunlar o‘zgarmaydi). */
    async applyOfficeLocation(organizationId: string, location: {
        locationName: string;
        locationLat: number;
        locationLng: number;
        radiusMeters?: number;
    }) {
        const radiusMeters = location.radiusMeters ?? DEFAULT_GEOFENCE_RADIUS_M;
        const result = await this.prisma.staffWorkSchedule.updateMany({
            where: { organizationId },
            data: {
                locationName: location.locationName,
                locationLat: location.locationLat,
                locationLng: location.locationLng,
                radiusMeters,
            },
        });
        return {
            updated: result.count,
            locationName: location.locationName,
            locationLat: location.locationLat,
            locationLng: location.locationLng,
            radiusMeters,
        };
    }
    async listAttendanceLogs(organizationId: string, filters: {
        userId?: string;
        from?: string;
        to?: string;
    }) {
        return this.prisma.staffAttendanceRecord.findMany({
            where: {
                organizationId,
                ...(filters.userId ? { userId: filters.userId } : {}),
                ...(filters.from || filters.to
                    ? {
                        checkedAt: {
                            ...(filters.from ? { gte: new Date(filters.from) } : {}),
                            ...(filters.to ? { lte: new Date(filters.to) } : {}),
                        },
                    }
                    : {}),
            },
            omit: { photoBase64: true },
            include: {
                user: { select: { id: true, firstName: true, lastName: true, role: true } },
                schedule: { select: { locationName: true, startTime: true, endTime: true } },
            },
            orderBy: { checkedAt: 'desc' },
            take: 500,
        });
    }
    async getStaffAttendanceHistory(organizationId: string, userId: string, user: JwtPayload, month?: string) {
        const staff = await this.prisma.user.findFirst({
            where: { id: userId, organizationId, isActive: true },
            select: { id: true, firstName: true, lastName: true, position: true, branchId: true, profilePhotoBase64: true },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        this.branchScope.assertBranchAccess(user, staff.branchId);
        const now = new Date();
        const monthKey = month ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const [year, mon] = monthKey.split('-').map(Number);
        const start = new Date(year, mon - 1, 1, 0, 0, 0, 0);
        const end = new Date(year, mon, 0, 23, 59, 59, 999);
        const records = await this.prisma.staffAttendanceRecord.findMany({
            where: {
                organizationId,
                userId,
                isVerified: true,
                checkedAt: { gte: start, lte: end },
            },
            select: {
                id: true,
                scheduleId: true,
                checkType: true,
                photoBase64: true,
                scheduleDeltaMinutes: true,
                checkedAt: true,
                schedule: { select: { locationName: true, startTime: true, endTime: true } },
            },
            orderBy: { checkedAt: 'desc' },
        });
        type DayGroup = {
            date: string;
            scheduleId: string;
            locationName: string;
            checkIn: (typeof records)[0] | null;
            checkOut: (typeof records)[0] | null;
        };
        const groups = new Map<string, DayGroup>();
        for (const rec of records) {
            const dateKey = formatDateInput(rec.checkedAt);
            const groupKey = `${dateKey}:${rec.scheduleId}`;
            const existing = groups.get(groupKey) ?? {
                date: dateKey,
                scheduleId: rec.scheduleId,
                locationName: rec.schedule.locationName,
                checkIn: null,
                checkOut: null,
            };
            if (rec.checkType === StaffCheckType.CHECK_IN) {
                if (!existing.checkIn || rec.checkedAt > existing.checkIn.checkedAt) {
                    existing.checkIn = rec;
                }
            }
            else if (rec.checkType === StaffCheckType.CHECK_OUT) {
                if (!existing.checkOut || rec.checkedAt > existing.checkOut.checkedAt) {
                    existing.checkOut = rec;
                }
            }
            groups.set(groupKey, existing);
        }
        const days = Array.from(groups.values())
            .sort((a, b) => b.date.localeCompare(a.date) || a.scheduleId.localeCompare(b.scheduleId))
            .map((g) => {
            const recordCount = (g.checkIn ? 1 : 0) + (g.checkOut ? 1 : 0);
            const checkInDelta = g.checkIn?.scheduleDeltaMinutes ?? null;
            return {
                date: g.date,
                scheduleId: g.scheduleId,
                locationName: g.locationName,
                recordCount,
                isLate: checkInDelta != null && checkInDelta > 0,
                checkIn: g.checkIn
                    ? {
                        id: g.checkIn.id,
                        time: formatTimeFromDate(g.checkIn.checkedAt),
                        delta: g.checkIn.scheduleDeltaMinutes,
                        photoBase64: g.checkIn.photoBase64 ?? staff.profilePhotoBase64,
                    }
                    : null,
                checkOut: g.checkOut
                    ? {
                        id: g.checkOut.id,
                        time: formatTimeFromDate(g.checkOut.checkedAt),
                        delta: g.checkOut.scheduleDeltaMinutes,
                        photoBase64: g.checkOut.photoBase64 ?? staff.profilePhotoBase64,
                    }
                    : null,
            };
        });
        return {
            staff,
            month: monthKey,
            totalRecords: records.length,
            days,
            fleetEvents: await this.getStaffFleetEventsForMonth(organizationId, userId, start, end),
        };
    }
    private async getStaffFleetEventsForMonth(organizationId: string, userId: string, start: Date, end: Date) {
        const events = await this.prisma.vehicleEvent.findMany({
            where: {
                organizationId,
                userId,
                createdAt: { gte: start, lte: end },
            },
            include: {
                vehicle: { select: { plateNumber: true, brand: true, model: true } },
                fuelLocation: { select: { name: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        return events.map((e) => ({
            id: e.id,
            eventType: e.eventType,
            message: e.message,
            lat: e.lat,
            lng: e.lng,
            createdAt: e.createdAt.toISOString(),
            vehicle: e.vehicle
                ? { plateNumber: e.vehicle.plateNumber, brand: e.vehicle.brand, model: e.vehicle.model }
                : null,
            fuelLocationName: e.fuelLocation?.name ?? null,
            metadata: e.metadata,
        }));
    }
    async getRecentAlerts(organizationId: string, limit = 50) {
        return this.prisma.staffAttendanceRecord.findMany({
            where: { organizationId, isVerified: true },
            select: {
                id: true,
                checkType: true,
                verifyMethod: true,
                summaryText: true,
                scheduleDeltaMinutes: true,
                checkedAt: true,
                user: { select: { id: true, firstName: true, lastName: true, role: true } },
                schedule: { select: { startTime: true, endTime: true, locationName: true } },
            },
            orderBy: { checkedAt: 'desc' },
            take: limit,
        });
    }
    async getAttendanceDashboard(organizationId: string, user: JwtPayload, filters: {
        date?: string;
        branchId?: string;
    }) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, filters.branchId);
        const targetDate = parseDashboardDate(filters.date);
        const { start: startOfDay, end: endOfDay, dayOfWeek } = dayBounds(targetDate);
        const [org, staff] = await Promise.all([
            this.prisma.organization.findUnique({
                where: { id: organizationId },
                select: { defaultBaseSalary: true, defaultSalaryPeriod: true },
            }),
            this.prisma.user.findMany({
                where: {
                    organizationId,
                    isActive: true,
                    onboardingStatus: StaffOnboardingStatus.APPROVED,
                    role: { in: STAFF_ROLES },
                    ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
                },
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    position: true,
                    role: true,
                    branchId: true,
                    baseSalary: true,
                    salaryPeriod: true,
                    branch: { select: { id: true, name: true } },
                },
                orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
            }),
        ]);
        const defaultBase = Number(org?.defaultBaseSalary ?? 0);
        const defaultPeriod = org?.defaultSalaryPeriod ?? 'MONTH';
        const staffIds = staff.map((s) => s.id);
        if (!staffIds.length) {
            return {
                date: formatDateInput(targetDate),
                stats: { total: 0, atWork: 0, late: 0, left: 0, absent: 0, noSchedule: 0 },
                rows: [],
            };
        }
        const [schedules, records] = await Promise.all([
            this.prisma.staffWorkSchedule.findMany({
                where: {
                    organizationId,
                    userId: { in: staffIds },
                    dayOfWeek,
                    isActive: true,
                },
                orderBy: { startTime: 'asc' },
            }),
            this.prisma.staffAttendanceRecord.findMany({
                where: {
                    organizationId,
                    userId: { in: staffIds },
                    checkedAt: { gte: startOfDay, lte: endOfDay },
                    isVerified: true,
                },
                select: {
                    userId: true,
                    scheduleId: true,
                    checkType: true,
                    checkedAt: true,
                    scheduleDeltaMinutes: true,
                },
                orderBy: { checkedAt: 'asc' },
            }),
        ]);
        const scheduleByUser = new Map<string, (typeof schedules)[0]>();
        for (const sch of schedules) {
            if (!scheduleByUser.has(sch.userId))
                scheduleByUser.set(sch.userId, sch);
        }
        const recordsByUserSchedule = new Map<string, typeof records>();
        for (const rec of records) {
            const key = `${rec.userId}:${rec.scheduleId}`;
            const list = recordsByUserSchedule.get(key) ?? [];
            list.push(rec);
            recordsByUserSchedule.set(key, list);
        }
        let atWork = 0;
        let late = 0;
        let left = 0;
        let absent = 0;
        let noSchedule = 0;
        const rows = staff.map((member) => {
            const baseSalary = Number(member.baseSalary ?? 0);
            const salaryPeriod = member.salaryPeriod;
            const hasCustomRate =
                Math.round(baseSalary) !== Math.round(defaultBase) || salaryPeriod !== defaultPeriod;
            const salaryFields = {
                baseSalary,
                salaryPeriod,
                hasCustomRate,
            };
            const schedule = scheduleByUser.get(member.id);
            if (!schedule) {
                noSchedule += 1;
                return {
                    id: member.id,
                    firstName: member.firstName,
                    lastName: member.lastName,
                    profilePhotoBase64: null as string | null,
                    position: member.position,
                    role: member.role,
                    branchId: member.branchId,
                    branchName: member.branch?.name ?? 'Asosiy',
                    scheduleId: null as string | null,
                    shiftStart: null as string | null,
                    shiftEnd: null as string | null,
                    status: 'NO_SCHEDULE' as AttendanceRowStatus,
                    checkInTime: null as string | null,
                    checkInDelta: null as number | null,
                    checkOutTime: null as string | null,
                    checkOutDelta: null as number | null,
                    canCheckIn: false,
                    canCheckOut: false,
                    ...salaryFields,
                };
            }
            const key = `${member.id}:${schedule.id}`;
            const dayRecords = recordsByUserSchedule.get(key) ?? [];
            const checkIn = dayRecords.find((r) => r.checkType === StaffCheckType.CHECK_IN);
            const checkOut = dayRecords.find((r) => r.checkType === StaffCheckType.CHECK_OUT);
            let status: AttendanceRowStatus;
            if (checkOut) {
                status = 'LEFT';
                left += 1;
            }
            else if (checkIn) {
                atWork += 1;
                if ((checkIn.scheduleDeltaMinutes ?? 0) > 0) {
                    status = 'LATE';
                    late += 1;
                }
                else {
                    status = 'AT_WORK';
                }
            }
            else {
                status = 'ABSENT';
                absent += 1;
            }
            return {
                id: member.id,
                firstName: member.firstName,
                lastName: member.lastName,
                profilePhotoBase64: null as string | null,
                position: member.position,
                role: member.role,
                branchId: member.branchId,
                branchName: member.branch?.name ?? 'Asosiy',
                scheduleId: schedule.id,
                shiftStart: schedule.startTime,
                shiftEnd: schedule.endTime,
                status,
                checkInTime: checkIn ? formatTimeFromDate(checkIn.checkedAt) : null,
                checkInDelta: checkIn?.scheduleDeltaMinutes ?? null,
                checkOutTime: checkOut ? formatTimeFromDate(checkOut.checkedAt) : null,
                checkOutDelta: checkOut?.scheduleDeltaMinutes ?? null,
                canCheckIn: !checkIn,
                canCheckOut: !!checkIn && !checkOut,
                ...salaryFields,
            };
        });
        return {
            date: formatDateInput(targetDate),
            stats: {
                total: staff.length,
                atWork,
                late,
                left,
                absent,
                noSchedule,
            },
            rows,
        };
    }
    async adminPerformCheck(organizationId: string, directorId: string, dto: AdminStaffCheckDto) {
        const director = await this.prisma.user.findFirst({
            where: { id: directorId, organizationId, role: { in: [UserRole.DIRECTOR, UserRole.MODERATOR] } },
        });
        if (!director)
            throw new ForbiddenException('Faqat direktor yoki moderator belgilay oladi');
        const staffUser = await this.prisma.user.findFirst({
            where: {
                id: dto.userId,
                organizationId,
                isActive: true,
                role: { in: STAFF_ROLES },
            },
        });
        if (!staffUser)
            throw new NotFoundException('Hodim topilmadi');
        const targetDate = parseDashboardDate(dto.date);
        const { start: startOfDay, end: endOfDay, dayOfWeek } = dayBounds(targetDate);
        const schedule = dto.scheduleId
            ? await this.prisma.staffWorkSchedule.findFirst({
                where: {
                    id: dto.scheduleId,
                    userId: dto.userId,
                    organizationId,
                    isActive: true,
                },
            })
            : await this.prisma.staffWorkSchedule.findFirst({
                where: {
                    userId: dto.userId,
                    organizationId,
                    dayOfWeek,
                    isActive: true,
                },
                orderBy: { startTime: 'asc' },
            });
        if (!schedule)
            throw new NotFoundException('Bugun uchun ish grafigi topilmadi');
        const todayForSchedule = await this.prisma.staffAttendanceRecord.findMany({
            where: {
                userId: dto.userId,
                scheduleId: schedule.id,
                checkedAt: { gte: startOfDay, lte: endOfDay },
            },
            select: { checkType: true, isVerified: true },
        });
        const hasCheckIn = todayForSchedule.some((r) => r.checkType === StaffCheckType.CHECK_IN && r.isVerified);
        const hasCheckOut = todayForSchedule.some((r) => r.checkType === StaffCheckType.CHECK_OUT && r.isVerified);
        if (dto.checkType === StaffCheckType.CHECK_IN) {
            if (hasCheckIn)
                throw new BadRequestException('Bugun kelish allaqachon qayd etilgan');
        }
        else {
            if (!hasCheckIn)
                throw new BadRequestException('Avval kelishni belgilang');
            if (hasCheckOut)
                throw new BadRequestException('Bugun ketish allaqachon qayd etilgan');
        }
        const now = new Date();
        const day = tashkentParts(targetDate);
        let checkedAt: Date;
        if (formatDateLocal(targetDate) === formatDateLocal(now)) {
            const n = tashkentParts(now);
            checkedAt = tashkentDateTime(day.year, day.month, day.day, n.hour, n.minute, n.second);
        }
        else if (dto.checkType === StaffCheckType.CHECK_IN) {
            const [h, m] = schedule.startTime.split(':').map(Number);
            checkedAt = tashkentDateTime(day.year, day.month, day.day, h, m, 0);
        }
        else {
            const [h, m] = schedule.endTime.split(':').map(Number);
            checkedAt = tashkentDateTime(day.year, day.month, day.day, h, m, 0);
        }
        const checkedParts = tashkentParts(checkedAt);
        const checkedMin = checkedParts.hour * 60 + checkedParts.minute;
        const scheduleDeltaMinutes = dto.checkType === StaffCheckType.CHECK_IN
            ? checkedMin - parseTimeToMinutes(schedule.startTime)
            : checkedMin - parseTimeToMinutes(schedule.endTime);
        const sign = scheduleDeltaMinutes >= 0 ? '+' : '';
        const action = dto.checkType === StaffCheckType.CHECK_IN ? 'keldi' : 'ketdi';
        const timeLabel = formatTimeFromDate(checkedAt);
        const summaryText = `${staffUser.firstName} ${action} ${timeLabel} [${sign}${scheduleDeltaMinutes}] (direktor)`;
        const record = await this.prisma.staffAttendanceRecord.create({
            data: {
                organizationId,
                userId: dto.userId,
                scheduleId: schedule.id,
                checkType: dto.checkType,
                verifyMethod: null,
                gpsLat: schedule.locationLat,
                gpsLng: schedule.locationLng,
                accuracyMeters: null,
                distanceMeters: 0,
                isMockLocation: false,
                isVerified: true,
                scheduleDeltaMinutes,
                summaryText,
                checkedAt,
            },
            include: {
                user: { select: { firstName: true, lastName: true, branchId: true } },
                schedule: { select: { startTime: true, endTime: true, locationName: true, branchId: true } },
            },
        });
        this.emitLiveCheck(record, 'ADMIN');
        return record;
    }
    async getTodaySchedules(user: JwtPayload) {
        await this.assertStaffApproved(user);
        if (!user.organizationId)
            return { schedules: [], todayRecords: [], authMethods: null };
        const staffUser = await this.prisma.user.findUnique({
            where: { id: user.sub },
            select: {
                firstName: true,
                faceIdEnrolled: true,
            },
        });
        const day = todayDayOfWeek();
        const schedules = await this.prisma.staffWorkSchedule.findMany({
            where: {
                userId: user.sub,
                organizationId: user.organizationId,
                dayOfWeek: day,
                isActive: true,
            },
            orderBy: { startTime: 'asc' },
        });
        const weekSchedules = await this.prisma.staffWorkSchedule.findMany({
            where: {
                userId: user.sub,
                organizationId: user.organizationId,
                isActive: true,
            },
            orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
            select: {
                id: true,
                dayOfWeek: true,
                startTime: true,
                endTime: true,
                locationName: true,
                isActive: true,
            },
        });
        const { start: startOfDay, end: endOfDay } = tashkentDayBounds();
        const todayRecords = await this.prisma.staffAttendanceRecord.findMany({
            where: {
                userId: user.sub,
                checkedAt: { gte: startOfDay, lte: endOfDay },
            },
            orderBy: { checkedAt: 'asc' },
        });
        return {
            schedules,
            weekSchedules,
            todayDayOfWeek: day,
            todayRecords,
            serverTime: new Date().toISOString(),
            authMethods: staffUser
                ? {
                    authAllowFaceId: true,
                    faceIdEnrolled: staffUser.faceIdEnrolled,
                    firstName: staffUser.firstName,
                }
                : null,
        };
    }
    async performCheck(user: JwtPayload, dto: StaffCheckDto) {
        await this.assertStaffApproved(user);
        if (dto.isMocked) {
            throw new ForbiddenException('Soxta joylashuv aniqlandi. Fake GPS ilovasini o\'chiring va qayta urinib ko\'ring');
        }
        if (dto.accuracyMeters != null && dto.accuracyMeters > MAX_GPS_ACCURACY_METERS) {
            throw new BadRequestException(
                `GPS aniqligi yetarli emas (${Math.round(dto.accuracyMeters)} m). Oyna yonida / ochiq joyda bir oz kutib, qayta urinib ko‘ring`,
            );
        }
        const schedule = await this.prisma.staffWorkSchedule.findFirst({
            where: {
                id: dto.scheduleId,
                userId: user.sub,
                organizationId: user.organizationId ?? undefined,
                isActive: true,
            },
        });
        if (!schedule)
            throw new NotFoundException('Ish grafigi topilmadi. Direktor/admin ish grafigini belgilashi kerak');
        if (schedule.dayOfWeek !== todayDayOfWeek()) {
            const dayNames = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
            throw new BadRequestException(
                `Bugun (${dayNames[todayDayOfWeek()] ?? '—'}) bu grafik uchun kun emas. Grafik kuni: ${dayNames[schedule.dayOfWeek] ?? schedule.dayOfWeek}`,
            );
        }
        const nowMin = nowMinutesLocal();
        const startMin = parseTimeToMinutes(schedule.startTime) - CHECK_IN_EARLY_MINUTES;
        const endMin = parseTimeToMinutes(schedule.endTime) +
            (dto.checkType === StaffCheckType.CHECK_OUT ? CHECK_OUT_LATE_MINUTES : 0);
        if (nowMin < startMin || nowMin > endMin) {
            throw new BadRequestException(`Belgilangan vaqt oralig\'ida emas (${schedule.startTime}–${schedule.endTime})`);
        }
        const dist = distanceMeters(dto.gpsLat, dto.gpsLng, schedule.locationLat, schedule.locationLng);
        const allowedRadius = effectiveCheckRadius(schedule.radiusMeters, dto.accuracyMeters);
        if (dist > allowedRadius) {
            throw new BadRequestException(
                `Ish joyidan juda uzoqdasiz (${Math.round(dist)} m). Ruxsat: ~${Math.round(allowedRadius)} m` +
                    (dto.accuracyMeters != null ? ` (GPS ±${Math.round(dto.accuracyMeters)} m)` : ''),
            );
        }
        const { start: startOfDay, end: endOfDay } = tashkentDayBounds();
        const todayForSchedule = await this.prisma.staffAttendanceRecord.findMany({
            where: {
                userId: user.sub,
                scheduleId: schedule.id,
                checkedAt: { gte: startOfDay, lte: endOfDay },
            },
            select: { checkType: true, isVerified: true, checkedAt: true },
        });
        const checkInRecord = todayForSchedule.find((r) => r.checkType === StaffCheckType.CHECK_IN && r.isVerified);
        const hasCheckIn = !!checkInRecord;
        const hasCheckOut = todayForSchedule.some((r: {
            checkType: StaffCheckType;
            isVerified: boolean;
        }) => r.checkType === StaffCheckType.CHECK_OUT && r.isVerified);
        if (dto.checkType === StaffCheckType.CHECK_IN) {
            if (hasCheckIn)
                throw new BadRequestException('Bugun kelish allaqachon qayd etilgan');
        }
        else {
            if (!hasCheckIn)
                throw new BadRequestException('Avval kelishni belgilang');
            if (hasCheckOut)
                throw new BadRequestException('Bugun ketish allaqachon qayd etilgan');
            const minutesSinceCheckIn = (Date.now() - checkInRecord!.checkedAt.getTime()) / 60000;
            if (minutesSinceCheckIn < MIN_CHECK_OUT_AFTER_CHECK_IN_MINUTES) {
                const left = Math.ceil(MIN_CHECK_OUT_AFTER_CHECK_IN_MINUTES - minutesSinceCheckIn);
                throw new BadRequestException(
                    `Kirishdan keyin kamida ${MIN_CHECK_OUT_AFTER_CHECK_IN_MINUTES} daqiqa o‘tishi kerak. Chiqish ${left} daqiqadan keyin mumkin`,
                );
            }
        }
        const staffUser = await this.prisma.user.findUnique({
            where: { id: user.sub },
            select: {
                firstName: true,
                profilePhotoBase64: true,
                faceDescriptor: true,
                authAllowFingerprint: true,
                fingerprintEnrolled: true,
            },
        });
        if (!staffUser)
            throw new NotFoundException('Hodim topilmadi');
        this.assertVerifyMethodForStaff(dto.verifyMethod, staffUser);
        let photoBase64: string | null = null;
        if (dto.verifyMethod === StaffVerifyMethod.FACE_ID) {
            photoBase64 = this.requireLiveFacePhoto(dto);
            await this.assertFaceMatchesEnrolled(user.sub, staffUser, photoBase64);
        }
        else if (dto.verifyMethod === StaffVerifyMethod.FINGERPRINT) {
            if (!staffUser.fingerprintEnrolled) {
                await this.prisma.user.update({
                    where: { id: user.sub },
                    data: { fingerprintEnrolled: true },
                });
            }
        }
        const now = new Date();
        const scheduleDeltaMinutes = dto.checkType === StaffCheckType.CHECK_IN
            ? nowMin - parseTimeToMinutes(schedule.startTime)
            : nowMin - parseTimeToMinutes(schedule.endTime);
        const sign = scheduleDeltaMinutes >= 0 ? '+' : '';
        const action = dto.checkType === StaffCheckType.CHECK_IN ? 'keldi' : 'ketdi';
        const summaryText = `${staffUser.firstName} ${action} ${formatTimeLocal(now)} [${sign}${scheduleDeltaMinutes}]`;
        const record = await this.prisma.staffAttendanceRecord.create({
            data: {
                organizationId: schedule.organizationId,
                userId: user.sub,
                scheduleId: schedule.id,
                checkType: dto.checkType,
                verifyMethod: dto.verifyMethod,
                gpsLat: dto.gpsLat,
                gpsLng: dto.gpsLng,
                accuracyMeters: dto.accuracyMeters,
                distanceMeters: dist,
                isMockLocation: dto.isMocked,
                isVerified: true,
                photoBase64,
                scheduleDeltaMinutes,
                summaryText,
            },
            include: {
                user: { select: { firstName: true, lastName: true, branchId: true } },
                schedule: { select: { startTime: true, endTime: true, locationName: true, branchId: true } },
            },
        });
        this.emitLiveCheck(record, 'STAFF');
        return record;
    }
    getAttendanceStream(organizationId: string, opts?: {
        date?: string;
        branchId?: string;
    }) {
        return this.realtime.streamAsSse(organizationId, opts);
    }
    private emitLiveCheck(record: {
        organizationId: string;
        userId: string;
        checkType: StaffCheckType;
        checkedAt: Date;
        scheduleDeltaMinutes: number | null;
        summaryText: string | null;
        verifyMethod: StaffVerifyMethod | null;
        user: {
            firstName: string;
            lastName: string;
            branchId: string | null;
        };
        schedule: {
            branchId: string | null;
        };
    }, source: StaffAttendanceLiveUpdate['source']) {
        this.realtime.emit({
            type: 'check',
            organizationId: record.organizationId,
            date: formatDateInput(record.checkedAt),
            branchId: record.schedule.branchId ?? record.user.branchId,
            userId: record.userId,
            firstName: record.user.firstName,
            lastName: record.user.lastName,
            checkType: record.checkType,
            checkedAt: record.checkedAt.toISOString(),
            scheduleDeltaMinutes: record.scheduleDeltaMinutes ?? 0,
            summaryText: record.summaryText ?? '',
            verifyMethod: record.verifyMethod,
            source,
        });
    }
    private async assertFaceMatchesEnrolled(userId: string, staffUser: {
        profilePhotoBase64: string | null;
        faceDescriptor: unknown;
    }, livePhotoBase64: string) {
        if (!this.faceMatch.isReady()) {
            throw new BadRequestException('Yuz tanish tizimi hozircha ishlamayapti. Keyinroq urinib ko‘ring.');
        }
        let enrolled = this.faceMatch.parseStored(staffUser.faceDescriptor);
        if (!enrolled) {
            if (!staffUser.profilePhotoBase64?.trim()) {
                throw new ForbiddenException('Avval profilga o‘z yuzingizni ulang (dumaloq kamera)');
            }
            enrolled = await this.faceMatch.computeDescriptor(staffUser.profilePhotoBase64);
            await this.prisma.user.update({
                where: { id: userId },
                data: { faceDescriptor: enrolled, faceIdEnrolled: true },
            });
        }
        const probe = await this.faceMatch.computeDescriptor(livePhotoBase64);
        const { ok } = this.faceMatch.matches(enrolled, probe);
        if (!ok) {
            throw new ForbiddenException('Yuz mos kelmadi. Faqat o‘zingizning yuzingiz bilan davomatdan o‘tishingiz mumkin.');
        }
    }
    private requireLiveFacePhoto(dto: StaffCheckDto): string {
        const photo = dto.photoBase64?.trim();
        if (!photo) {
            throw new BadRequestException('Yuz rasmi kerak. Qayta urinib ko\'ring.');
        }
        return photo;
    }
    private assertVerifyMethodForStaff(method: StaffVerifyMethod, staffUser: {
        authAllowFingerprint: boolean;
    }) {
        if (method === StaffVerifyMethod.FINGERPRINT) {
            if (!staffUser.authAllowFingerprint) {
                throw new ForbiddenException('Barmoq izi ruxsat etilmagan. Direktor Holatdan yoqishi kerak.');
            }
            return;
        }
        if (method === StaffVerifyMethod.FACE_ID) {
            return;
        }
        throw new ForbiddenException('Davomat faqat yuz yoki barmoq izi orqali.');
    }
    async getMyHistory(user: JwtPayload, limit = 30) {
        return this.prisma.staffAttendanceRecord.findMany({
            where: { userId: user.sub },
            include: {
                schedule: { select: { locationName: true, startTime: true, endTime: true } },
            },
            orderBy: { checkedAt: 'desc' },
            take: limit,
        });
    }
    private async assertStaffApproved(user: JwtPayload) {
        const u = await this.prisma.user.findUnique({
            where: { id: user.sub },
            select: { onboardingStatus: true, isActive: true },
        });
        if (!u ||
            u.onboardingStatus !== StaffOnboardingStatus.APPROVED ||
            !u.isActive) {
            throw new ForbiddenException('Direktor tasdig\'idan keyin ishlaydi');
        }
    }
}
