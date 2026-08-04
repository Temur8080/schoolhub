import { Injectable, NotFoundException, BadRequestException, ForbiddenException, } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StaffCheckType, StaffOnboardingStatus, StaffVerifyMethod, UserRole } from '@prisma/client';
import { STAFF_ROLES } from '@avtomaktab/shared';
import { CreateStaffWorkScheduleDto, UpdateStaffWorkScheduleDto, StaffCheckDto, AdminStaffCheckDto, } from './staff-attendance.dto';
import { distanceMeters, parseTimeToMinutes, nowMinutesLocal, todayDayOfWeek, formatTimeLocal, } from '../common/geo.util';
import { JwtPayload } from '../common/current-user.decorator';
import { BranchScopeService } from '../common/branch-scope.service';
import { verifyPassword } from '../common/password.util';
import { FaceMatchService } from '../common/face-match.service';
import { StaffAttendanceLiveUpdate, StaffAttendanceRealtimeService, } from './staff-attendance-realtime.service';
const MAX_GPS_ACCURACY_METERS = 50;
const CHECK_IN_EARLY_MINUTES = 15;
const CHECK_OUT_LATE_MINUTES = 30;
type AttendanceRowStatus = 'AT_WORK' | 'ABSENT' | 'LEFT' | 'NO_SCHEDULE';
function parseDashboardDate(dateStr?: string): Date {
    if (!dateStr)
        return new Date();
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
}
function dayBounds(d: Date) {
    const start = new Date(d);
    start.setHours(0, 0, 0, 0);
    const end = new Date(d);
    end.setHours(23, 59, 59, 999);
    return { start, end, dayOfWeek: d.getDay() };
}
function formatTimeFromDate(d: Date): string {
    const h = d.getHours().toString().padStart(2, '0');
    const m = d.getMinutes().toString().padStart(2, '0');
    return `${h}:${m}`;
}
function formatDateInput(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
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
                radiusMeters: dto.radiusMeters ?? 10,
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
        const radiusMeters = location.radiusMeters ?? 10;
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
                photoBase64: true,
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
        const staff = await this.prisma.user.findMany({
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
                profilePhotoBase64: true,
                branch: { select: { id: true, name: true } },
            },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        });
        const staffIds = staff.map((s) => s.id);
        if (!staffIds.length) {
            return {
                date: formatDateInput(targetDate),
                stats: { total: 0, atWork: 0, late: 0, left: 0, absent: 0 },
                rows: [],
            };
        }
        const schedules = await this.prisma.staffWorkSchedule.findMany({
            where: {
                organizationId,
                userId: { in: staffIds },
                dayOfWeek,
                isActive: true,
            },
            orderBy: { startTime: 'asc' },
        });
        const scheduleByUser = new Map<string, (typeof schedules)[0]>();
        for (const sch of schedules) {
            if (!scheduleByUser.has(sch.userId))
                scheduleByUser.set(sch.userId, sch);
        }
        const records = await this.prisma.staffAttendanceRecord.findMany({
            where: {
                organizationId,
                userId: { in: staffIds },
                checkedAt: { gte: startOfDay, lte: endOfDay },
                isVerified: true,
            },
            orderBy: { checkedAt: 'asc' },
        });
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
        const rows = staff.map((member) => {
            const schedule = scheduleByUser.get(member.id);
            if (!schedule) {
                return {
                    id: member.id,
                    firstName: member.firstName,
                    lastName: member.lastName,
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
                status = 'AT_WORK';
                atWork += 1;
                if ((checkIn.scheduleDeltaMinutes ?? 0) > 0)
                    late += 1;
            }
            else {
                status = 'ABSENT';
                absent += 1;
            }
            return {
                id: member.id,
                firstName: member.firstName,
                lastName: member.lastName,
                profilePhotoBase64: member.profilePhotoBase64,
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
            },
            rows,
        };
    }
    async adminPerformCheck(organizationId: string, directorId: string, dto: AdminStaffCheckDto) {
        const director = await this.prisma.user.findFirst({
            where: { id: directorId, organizationId, role: UserRole.DIRECTOR },
        });
        if (!director)
            throw new ForbiddenException('Faqat direktor belgilay oladi');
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
        const checkedAt = new Date(targetDate);
        if (targetDate.toDateString() === now.toDateString()) {
            checkedAt.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), 0);
        }
        else if (dto.checkType === StaffCheckType.CHECK_IN) {
            const [h, m] = schedule.startTime.split(':').map(Number);
            checkedAt.setHours(h, m, 0, 0);
        }
        else {
            const [h, m] = schedule.endTime.split(':').map(Number);
            checkedAt.setHours(h, m, 0, 0);
        }
        const checkedMin = checkedAt.getHours() * 60 + checkedAt.getMinutes();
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
                authAllowPassword: true,
                authAllowFingerprint: true,
                authAllowFaceId: true,
                faceIdEnrolled: true,
                fingerprintEnrolled: true,
                profilePhotoBase64: true,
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
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date();
        endOfDay.setHours(23, 59, 59, 999);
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
                    authAllowPassword: true,
                    authAllowFingerprint: staffUser.authAllowFingerprint,
                    authAllowFaceId: staffUser.authAllowFaceId || staffUser.faceIdEnrolled,
                    faceIdEnrolled: staffUser.faceIdEnrolled,
                    fingerprintEnrolled: staffUser.fingerprintEnrolled,
                    firstName: staffUser.firstName,
                    profilePhotoBase64: staffUser.profilePhotoBase64,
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
            throw new BadRequestException(`GPS aniqligi yetarli emas (${Math.round(dto.accuracyMeters)} m). Ochiq joyda kutib, qayta urinib ko\'ring`);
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
            throw new NotFoundException('Ish grafigi topilmadi');
        if (schedule.dayOfWeek !== todayDayOfWeek()) {
            throw new BadRequestException('Bugun bu ish grafigi uchun kun emas');
        }
        const nowMin = nowMinutesLocal();
        const startMin = parseTimeToMinutes(schedule.startTime) - CHECK_IN_EARLY_MINUTES;
        const endMin = parseTimeToMinutes(schedule.endTime) +
            (dto.checkType === StaffCheckType.CHECK_OUT ? CHECK_OUT_LATE_MINUTES : 0);
        if (nowMin < startMin || nowMin > endMin) {
            throw new BadRequestException(`Belgilangan vaqt oralig\'ida emas (${schedule.startTime}–${schedule.endTime})`);
        }
        const dist = distanceMeters(dto.gpsLat, dto.gpsLng, schedule.locationLat, schedule.locationLng);
        if (dist > schedule.radiusMeters) {
            throw new BadRequestException(`Ish joyidan juda uzoqdasiz (${Math.round(dist)} m). Ruxsat: ${schedule.radiusMeters} m radius`);
        }
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date();
        endOfDay.setHours(23, 59, 59, 999);
        const todayForSchedule = await this.prisma.staffAttendanceRecord.findMany({
            where: {
                userId: user.sub,
                scheduleId: schedule.id,
                checkedAt: { gte: startOfDay, lte: endOfDay },
            },
        });
        const hasCheckIn = todayForSchedule.some((r: {
            checkType: StaffCheckType;
            isVerified: boolean;
        }) => r.checkType === StaffCheckType.CHECK_IN && r.isVerified);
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
        }
        const staffUser = await this.prisma.user.findUnique({
            where: { id: user.sub },
            select: {
                firstName: true,
                passwordHash: true,
                authAllowPassword: true,
                authAllowFingerprint: true,
                authAllowFaceId: true,
                faceIdEnrolled: true,
                fingerprintEnrolled: true,
                profilePhotoBase64: true,
                faceDescriptor: true,
            },
        });
        if (!staffUser)
            throw new NotFoundException('Hodim topilmadi');
        await this.assertVerifyMethod(staffUser, dto);
        const photoBase64 = this.resolveCheckPhoto(dto, staffUser.profilePhotoBase64);
        if (dto.verifyMethod === StaffVerifyMethod.FACE_ID) {
            await this.assertFaceMatchesEnrolled(user.sub, staffUser, photoBase64!);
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
    private resolveCheckPhoto(dto: StaffCheckDto, profilePhotoBase64: string | null): string | null {
        if (dto.photoBase64?.trim())
            return dto.photoBase64.trim();
        if (dto.verifyMethod === StaffVerifyMethod.FACE_ID) {
            throw new BadRequestException('Face ID uchun jonli yuz rasmi kerak. Qayta urinib ko\'ring.');
        }
        if (dto.verifyMethod === StaffVerifyMethod.FINGERPRINT) {
            if (!profilePhotoBase64) {
                throw new BadRequestException('Avval profil rasmingizni qo\'shing (Profil → Shaxsiy ma\'lumotlar)');
            }
            return profilePhotoBase64;
        }
        return dto.photoBase64 ?? null;
    }
    private async assertVerifyMethod(staffUser: {
        passwordHash: string | null;
        authAllowPassword: boolean;
        authAllowFingerprint: boolean;
        authAllowFaceId: boolean;
        faceIdEnrolled: boolean;
        fingerprintEnrolled: boolean;
    }, dto: StaffCheckDto) {
        switch (dto.verifyMethod) {
            case StaffVerifyMethod.PASSWORD:
                if (!staffUser.authAllowPassword) {
                    throw new ForbiddenException('Parol bilan tasdiqlash ruxsat etilmagan');
                }
                if (!dto.password?.trim()) {
                    throw new BadRequestException('Parol kiritilishi shart');
                }
                if (!staffUser.passwordHash) {
                    throw new BadRequestException('Parol o\'rnatilmagan');
                }
                const valid = await verifyPassword(dto.password, staffUser.passwordHash);
                if (!valid)
                    throw new ForbiddenException('Noto\'g\'ri parol');
                break;
            case StaffVerifyMethod.FINGERPRINT:
                if (!staffUser.authAllowFingerprint) {
                    throw new ForbiddenException('Barmoq izi bilan tasdiqlash ruxsat etilmagan');
                }
                break;
            case StaffVerifyMethod.FACE_ID:
                if (!staffUser.faceIdEnrolled) {
                    throw new ForbiddenException('Avval profilga yuzingizni ulang (dumaloq kamera)');
                }
                if (!staffUser.authAllowFaceId) {
                    throw new ForbiddenException('Face ID bilan tasdiqlash ruxsat etilmagan');
                }
                break;
            default:
                throw new BadRequestException('Tasdiqlash usuli noto\'g\'ri');
        }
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
