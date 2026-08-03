import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ResourceAccessService } from '../common/resource-access.service';
import { BranchScopeService } from '../common/branch-scope.service';
import { CreateBookingDto, CreateMonthlyPlanDto, CreatePracticalSessionDto, PracticalLessonsQueryDto, SetAvailabilityDto, StudentLessonCheckDto, SubmitLessonReviewDto, } from './bookings.dto';
import { SmsTemplate, UserRole } from '@prisma/client';
import { canManageSchedule, Permission } from '@avtomaktab/shared';
import { JwtPayload } from '../common/current-user.decorator';
import { v4 as uuidv4 } from 'uuid';
@Injectable()
export class BookingsService {
    constructor(private prisma: PrismaService, private notifications: NotificationsService, private access: ResourceAccessService, private branchScope: BranchScopeService) { }
    private timeToMinutes(value: string) {
        const [hours, minutes] = value.split(':').map(Number);
        return hours * 60 + minutes;
    }
    private async assertInstructor(instructorId: string, organizationId?: string) {
        const instructor = await this.prisma.user.findUnique({
            where: { id: instructorId },
            select: {
                id: true,
                organizationId: true,
                role: true,
                isActive: true,
            },
        });
        if (!instructor ||
            instructor.role !== UserRole.INSTRUCTOR ||
            !instructor.isActive) {
            throw new NotFoundException('Faol instruktor topilmadi');
        }
        if (organizationId &&
            instructor.organizationId !== organizationId) {
            throw new BadRequestException('Instruktor boshqa tashkilotga tegishli');
        }
        return instructor;
    }
    async getAvailableSlots(organizationId: string, instructorId: string, date: string, user: JwtPayload, vehicleId?: string) {
        this.access.assertOrgAccess(user, organizationId);
        const dayStart = new Date(date);
        if (!Number.isFinite(dayStart.getTime())) {
            throw new BadRequestException('Sana noto‘g‘ri');
        }
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(date);
        dayEnd.setHours(23, 59, 59, 999);
        const dayOfWeek = dayStart.getDay();
        await this.assertInstructor(instructorId, organizationId);
        const [availability, vehicle] = await Promise.all([
            this.prisma.instructorAvailability.findUnique({
                where: { instructorId_dayOfWeek: { instructorId, dayOfWeek } },
            }),
            vehicleId
                ? this.prisma.vehicle.findFirst({
                    where: { id: vehicleId, organizationId, status: 'ACTIVE' },
                    select: { id: true, studentCapacity: true },
                })
                : null,
        ]);
        if (vehicleId && !vehicle)
            throw new NotFoundException('Faol avtomobil topilmadi');
        if (!availability?.isActive) {
            return { instructorId, date, slots: [] };
        }
        const booked = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId,
                status: { in: ['PENDING', 'CONFIRMED'] },
                startAt: { gte: dayStart, lte: dayEnd },
                OR: [
                    { instructorId },
                    ...(vehicleId ? [{ vehicleId }] : []),
                ],
            },
            include: {
                student: { select: { id: true, firstName: true, lastName: true } },
            },
        });
        const slots: Array<{
            startAt: string;
            endAt: string;
            available: boolean;
            occupancy: number;
            capacity: number;
            freeSeats: number;
            students: Array<{
                id: string;
                firstName: string;
                lastName: string;
            }>;
        }> = [];
        const startMinutes = this.timeToMinutes(availability.startTime);
        const endMinutes = this.timeToMinutes(availability.endTime);
        for (let minute = startMinutes; minute + 60 <= endMinutes; minute += 60) {
            const slotStart = new Date(dayStart);
            slotStart.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
            const slotEnd = new Date(dayStart);
            slotEnd.setHours(Math.floor((minute + 60) / 60), (minute + 60) % 60, 0, 0);
            const overlaps = booked.filter((booking) => booking.startAt < slotEnd && booking.endAt > slotStart);
            const exactSession = vehicleId
                ? overlaps.filter((booking) => booking.instructorId === instructorId &&
                    booking.vehicleId === vehicleId &&
                    booking.startAt.getTime() === slotStart.getTime() &&
                    booking.endAt.getTime() === slotEnd.getTime())
                : [];
            const incompatible = vehicleId
                ? overlaps.some((booking) => booking.instructorId !== instructorId ||
                    booking.vehicleId !== vehicleId ||
                    booking.startAt.getTime() !== slotStart.getTime() ||
                    booking.endAt.getTime() !== slotEnd.getTime())
                : overlaps.some((booking) => booking.instructorId === instructorId);
            const capacity = vehicle?.studentCapacity ?? 1;
            const occupancy = exactSession.length;
            const students = exactSession.map((b) => ({
                id: b.student.id,
                firstName: b.student.firstName,
                lastName: b.student.lastName,
            }));
            slots.push({
                startAt: slotStart.toISOString(),
                endAt: slotEnd.toISOString(),
                available: !incompatible && occupancy < capacity && slotStart > new Date(),
                occupancy,
                capacity,
                freeSeats: Math.max(0, capacity - occupancy),
                students,
            });
        }
        return { instructorId, date, vehicleId: vehicleId ?? null, slots };
    }
    async getVehicleDayOccupancy(organizationId: string, vehicleId: string, date: string, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const dayStart = new Date(date);
        if (!Number.isFinite(dayStart.getTime())) {
            throw new BadRequestException('Sana noto‘g‘ri');
        }
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(date);
        dayEnd.setHours(23, 59, 59, 999);
        const vehicle = await this.prisma.vehicle.findFirst({
            where: { id: vehicleId, organizationId, status: 'ACTIVE' },
            select: {
                id: true,
                plateNumber: true,
                brand: true,
                model: true,
                studentCapacity: true,
                assignedInstructor: { select: { id: true, firstName: true, lastName: true } },
            },
        });
        if (!vehicle)
            throw new NotFoundException('Faol avtomobil topilmadi');
        const bookings = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId,
                vehicleId,
                status: { in: ['PENDING', 'CONFIRMED'] },
                startAt: { gte: dayStart, lte: dayEnd },
            },
            include: {
                student: { select: { id: true, firstName: true, lastName: true, phone: true } },
                instructor: { select: { id: true, firstName: true, lastName: true } },
            },
            orderBy: { startAt: 'asc' },
        });
        const sessionsMap = new Map<string, {
            startAt: string;
            endAt: string;
            instructor: {
                id: string;
                firstName: string;
                lastName: string;
            };
            students: Array<{
                id: string;
                firstName: string;
                lastName: string;
                phone: string;
            }>;
        }>();
        for (const b of bookings) {
            const key = `${b.startAt.toISOString()}|${b.endAt.toISOString()}|${b.instructorId}`;
            const existing = sessionsMap.get(key);
            if (existing) {
                existing.students.push(b.student);
            }
            else {
                sessionsMap.set(key, {
                    startAt: b.startAt.toISOString(),
                    endAt: b.endAt.toISOString(),
                    instructor: b.instructor,
                    students: [b.student],
                });
            }
        }
        const capacity = vehicle.studentCapacity;
        const sessions = [...sessionsMap.values()].map((s) => ({
            ...s,
            occupancy: s.students.length,
            capacity,
            freeSeats: Math.max(0, capacity - s.students.length),
            studentsLabel: s.students.map((st) => `${st.firstName} ${st.lastName}`.trim()).join(', '),
        }));
        return {
            vehicle: {
                id: vehicle.id,
                plateNumber: vehicle.plateNumber,
                brand: vehicle.brand,
                model: vehicle.model,
                studentCapacity: capacity,
                assignedInstructor: vehicle.assignedInstructor,
            },
            date,
            capacity,
            sessions,
        };
    }
    async getPracticalLessons(organizationId: string, query: PracticalLessonsQueryDto, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, query.branchId);
        const bookings = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId,
                ...(query.status ? { status: query.status } : {}),
                ...(query.instructorId ? { instructorId: query.instructorId } : {}),
                ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
                ...(query.from || query.to
                    ? {
                        startAt: {
                            ...(query.from ? { gte: new Date(query.from) } : {}),
                            ...(query.to ? { lte: new Date(query.to) } : {}),
                        },
                    }
                    : {}),
                student: {
                    ...(query.groupId ? { groupId: query.groupId } : {}),
                    ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
                    ...(user.role === UserRole.GROUP_LEADER
                        ? { group: { leaderId: user.sub } }
                        : {}),
                },
            },
            include: {
                instructor: { select: { id: true, firstName: true, lastName: true } },
                vehicle: {
                    select: {
                        id: true,
                        plateNumber: true,
                        brand: true,
                        model: true,
                        studentCapacity: true,
                    },
                },
                trainingRoute: { select: { id: true, name: true } },
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        phone: true,
                        group: { select: { id: true, name: true } },
                    },
                },
            },
            orderBy: { startAt: 'asc' },
        });
        const sessions = new Map<string, {
            id: string;
            scheduleId: string | null;
            startAt: Date;
            endAt: Date;
            status: string;
            instructor: typeof bookings[number]['instructor'];
            vehicle: typeof bookings[number]['vehicle'];
            route: typeof bookings[number]['trainingRoute'];
            students: Array<typeof bookings[number]['student'] & {
                bookingId: string;
            }>;
        }>();
        for (const booking of bookings) {
            const key = [
                booking.instructorId,
                booking.vehicleId ?? 'no-vehicle',
                booking.routeId ?? 'no-route',
                booking.startAt.toISOString(),
                booking.endAt.toISOString(),
            ].join(':');
            const existing = sessions.get(key);
            if (existing) {
                existing.students.push({ ...booking.student, bookingId: booking.id });
                if (!existing.scheduleId && booking.scheduleId)
                    existing.scheduleId = booking.scheduleId;
            }
            else {
                sessions.set(key, {
                    id: key,
                    scheduleId: booking.scheduleId,
                    startAt: booking.startAt,
                    endAt: booking.endAt,
                    status: booking.status,
                    instructor: booking.instructor,
                    vehicle: booking.vehicle,
                    route: booking.trainingRoute,
                    students: [{ ...booking.student, bookingId: booking.id }],
                });
            }
        }
        const scheduleIds = [...sessions.values()]
            .map((s) => s.scheduleId)
            .filter((id): id is string => !!id);
        const [metrics, visits] = scheduleIds.length
            ? await Promise.all([
                this.prisma.practicalLessonMetric.findMany({
                    where: { scheduleId: { in: scheduleIds } },
                }),
                this.prisma.practicalVisit.findMany({
                    where: { scheduleId: { in: scheduleIds } },
                    include: { practiceArea: { select: { id: true, name: true } } },
                }),
            ])
            : [[], []];
        const metricBySchedule = new Map(metrics.map((m) => [m.scheduleId, m]));
        const visitBySchedule = new Map<string, (typeof visits)[number]>();
        for (const v of visits) {
            const prev = visitBySchedule.get(v.scheduleId);
            if (!prev || v.dwellSeconds > prev.dwellSeconds || ((v.enteredAt?.getTime() ?? 0) < (prev.enteredAt?.getTime() ?? Infinity)))
                visitBySchedule.set(v.scheduleId, v);
        }
        return [...sessions.values()].map((session) => {
            const metric = session.scheduleId ? metricBySchedule.get(session.scheduleId) : undefined;
            const visit = session.scheduleId ? visitBySchedule.get(session.scheduleId) : undefined;
            const dwellSeconds = visit?.dwellSeconds ?? 0;
            return {
                ...session,
                occupancy: session.students.length,
                capacity: session.vehicle?.studentCapacity ?? 1,
                tracking: {
                    scheduleId: session.scheduleId,
                    reached: !!visit?.enteredAt,
                    insideNow: !!(visit?.enteredAt && !visit?.exitedAt),
                    enteredAt: visit?.enteredAt?.toISOString() ?? null,
                    exitedAt: visit?.exitedAt?.toISOString() ?? null,
                    dwellSeconds,
                    dwellMinutes: Math.round(dwellSeconds / 60),
                    totalKm: Math.round(((metric?.totalDistanceM ?? 0) / 1000) * 100) / 100,
                    inAreaKm: Math.round(((visit?.inAreaDistanceM ?? 0) / 1000) * 100) / 100,
                    areaName: visit?.practiceArea?.name ?? null,
                },
            };
        });
    }
    async createBooking(organizationId: string, dto: CreateBookingDto, user: JwtPayload, options?: {
        skipAvailability?: boolean;
        allowPast?: boolean;
    }) {
        this.access.assertOrgAccess(user, organizationId);
        if (user.role !== UserRole.STUDENT) {
            const perms = (user.permissions ?? []) as Permission[];
            if (!canManageSchedule(perms)) {
                throw new ForbiddenException('Amaliy darsni faqat jadval tashkilotchilari band qilishi mumkin');
            }
        }
        await this.access.assertBookingStudent(user, dto.studentId);
        const startAt = new Date(dto.startAt);
        const endAt = new Date(dto.endAt);
        if (!Number.isFinite(startAt.getTime()) ||
            !Number.isFinite(endAt.getTime()) ||
            startAt >= endAt) {
            throw new BadRequestException('Dars vaqti noto‘g‘ri');
        }
        if (!options?.allowPast && startAt <= new Date()) {
            throw new BadRequestException('O‘tgan vaqtga dars band qilib bo‘lmaydi');
        }
        if (endAt.getTime() - startAt.getTime() !== 60 * 60 * 1000) {
            throw new BadRequestException('Amaliy dars 60 daqiqa bo‘lishi kerak');
        }
        const [student, instructor, vehicle] = await Promise.all([
            this.prisma.student.findUnique({
                where: { id: dto.studentId },
                select: { id: true, organizationId: true, phone: true },
            }),
            this.assertInstructor(dto.instructorId, organizationId),
            dto.vehicleId
                ? this.prisma.vehicle.findUnique({
                    where: { id: dto.vehicleId },
                    select: {
                        id: true,
                        organizationId: true,
                        status: true,
                        assignedInstructorId: true,
                        studentCapacity: true,
                    },
                })
                : null,
        ]);
        if (!student || student.organizationId !== organizationId) {
            throw new NotFoundException('O‘quvchi topilmadi');
        }
        if (dto.vehicleId &&
            (!vehicle ||
                vehicle.organizationId !== organizationId ||
                vehicle.status !== 'ACTIVE' ||
                (vehicle.assignedInstructorId &&
                    vehicle.assignedInstructorId !== instructor.id))) {
            throw new BadRequestException('Tanlangan avtomobil bu instruktor uchun mavjud emas');
        }
        if (!options?.skipAvailability) {
            const availability = await this.prisma.instructorAvailability.findUnique({
                where: {
                    instructorId_dayOfWeek: {
                        instructorId: dto.instructorId,
                        dayOfWeek: startAt.getDay(),
                    },
                },
            });
            if (!availability?.isActive) {
                throw new BadRequestException('Instruktor bu kuni ishlamaydi');
            }
            const lessonStartMinutes = startAt.getHours() * 60 + startAt.getMinutes();
            const lessonEndMinutes = endAt.getHours() * 60 + endAt.getMinutes();
            if (lessonStartMinutes < this.timeToMinutes(availability.startTime) ||
                lessonEndMinutes > this.timeToMinutes(availability.endTime)) {
                throw new BadRequestException('Vaqt instruktor ish jadvalidan tashqarida');
            }
        }
        if (dto.routeId) {
            const route = await this.prisma.trainingRoute.findFirst({
                where: { id: dto.routeId, organizationId, isActive: true },
                select: { id: true },
            });
            if (!route)
                throw new BadRequestException('Marshrut topilmadi');
        }
        const qrCode = uuidv4().slice(0, 8).toUpperCase();
        const booking = await this.prisma.$transaction(async (tx) => {
            const overlaps = await tx.lessonBooking.findMany({
                where: {
                    organizationId,
                    status: { in: ['PENDING', 'CONFIRMED'] },
                    startAt: { lt: endAt },
                    endAt: { gt: startAt },
                    OR: [
                        { instructorId: dto.instructorId },
                        { studentId: dto.studentId },
                        ...(dto.vehicleId ? [{ vehicleId: dto.vehicleId }] : []),
                    ],
                },
            });
            const studentConflict = overlaps.some((item) => item.studentId === dto.studentId);
            const incompatibleResourceUse = dto.vehicleId
                ? overlaps.some((item) => item.instructorId !== dto.instructorId ||
                    item.vehicleId !== dto.vehicleId ||
                    item.startAt.getTime() !== startAt.getTime() ||
                    item.endAt.getTime() !== endAt.getTime())
                : overlaps.some((item) => item.instructorId === dto.instructorId);
            const sessionOccupancy = dto.vehicleId
                ? overlaps.filter((item) => item.instructorId === dto.instructorId &&
                    item.vehicleId === dto.vehicleId &&
                    item.startAt.getTime() === startAt.getTime() &&
                    item.endAt.getTime() === endAt.getTime()).length
                : 0;
            if (studentConflict ||
                incompatibleResourceUse ||
                (vehicle && sessionOccupancy >= vehicle.studentCapacity)) {
                throw new BadRequestException(vehicle && sessionOccupancy >= vehicle.studentCapacity
                    ? 'Avtomobildagi o‘quvchi joylari to‘lgan'
                    : 'Bu vaqtda instruktor, o‘quvchi yoki mashina band');
            }
            const schedule = await tx.schedule.create({
                data: {
                    branchId: dto.branchId,
                    studentId: dto.studentId,
                    instructorId: dto.instructorId,
                    vehicleId: dto.vehicleId,
                    routeId: dto.routeId,
                    lessonType: 'PRACTICAL',
                    title: 'Amaliy dars',
                    startAt,
                    endAt,
                    bookingStatus: 'CONFIRMED',
                    qrCode,
                },
            });
            return tx.lessonBooking.create({
                data: {
                    organizationId,
                    studentId: dto.studentId,
                    instructorId: dto.instructorId,
                    vehicleId: dto.vehicleId,
                    routeId: dto.routeId,
                    scheduleId: schedule.id,
                    startAt,
                    endAt,
                    status: 'CONFIRMED',
                },
                include: {
                    instructor: {
                        select: { firstName: true, lastName: true, phone: true },
                    },
                    vehicle: { select: { plateNumber: true } },
                    trainingRoute: { select: { id: true, name: true } },
                    schedule: true,
                },
            });
        }, { isolationLevel: 'Serializable' });
        if (student.phone) {
            await this.notifications.sendSms(organizationId, student.phone, SmsTemplate.BOOKING_CONFIRMED, `Amaliy dars: ${startAt.toLocaleString('uz-UZ')}. QR: ${qrCode}`).catch(() => undefined);
        }
        return booking;
    }
    async createPracticalSession(organizationId: string, dto: CreatePracticalSessionDto, user: JwtPayload, options?: {
        skipAvailability?: boolean;
    }) {
        this.access.assertOrgAccess(user, organizationId);
        if (!canManageSchedule((user.permissions ?? []) as Permission[])) {
            throw new ForbiddenException('Amaliy darsni faqat jadval tashkilotchilari yaratishi mumkin');
        }
        const uniqueStudentIds = [...new Set(dto.studentIds)];
        const startAt = new Date(dto.startAt);
        const endAt = dto.endAt
            ? new Date(dto.endAt)
            : new Date(startAt.getTime() + 60 * 60 * 1000);
        const vehicle = await this.prisma.vehicle.findFirst({
            where: { id: dto.vehicleId, organizationId, status: 'ACTIVE' },
            select: { id: true, studentCapacity: true },
        });
        if (!vehicle)
            throw new NotFoundException('Faol avtomobil topilmadi');
        if (uniqueStudentIds.length > vehicle.studentCapacity) {
            throw new BadRequestException(`Bu mashinaga maksimal ${vehicle.studentCapacity} o‘quvchi joylashadi`);
        }
        const created = [];
        for (const studentId of uniqueStudentIds) {
            const booking = await this.createBooking(organizationId, {
                studentId,
                instructorId: dto.instructorId,
                vehicleId: dto.vehicleId,
                routeId: dto.routeId,
                branchId: dto.branchId,
                startAt: startAt.toISOString(),
                endAt: endAt.toISOString(),
            }, user, { skipAvailability: options?.skipAvailability ?? true });
            created.push(booking);
        }
        return {
            created: created.length,
            startAt,
            endAt,
            bookings: created,
        };
    }
    async createMonthlyPlan(organizationId: string, dto: CreateMonthlyPlanDto, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        if (!canManageSchedule((user.permissions ?? []) as Permission[])) {
            throw new ForbiddenException('Oylik grafikni faqat jadval tashkilotchilari yaratishi mumkin');
        }
        const uniqueDays = [...new Set(dto.days)].sort((a, b) => a - b);
        const routeIds = (dto.routeIds ?? []).filter(Boolean);
        const [hours, minutes] = dto.startTime.split(':').map(Number);
        const created: Array<{
            day: number;
            routeId?: string;
            count: number;
        }> = [];
        const skipped: Array<{
            day: number;
            reason: string;
        }> = [];
        for (let index = 0; index < uniqueDays.length; index++) {
            const day = uniqueDays[index];
            const startAt = new Date(dto.year, dto.month - 1, day, hours, minutes, 0, 0);
            if (startAt.getMonth() !== dto.month - 1 || startAt.getDate() !== day) {
                skipped.push({ day, reason: 'Oyda bunday kun yo‘q' });
                continue;
            }
            if (startAt <= new Date()) {
                skipped.push({ day, reason: 'O‘tgan sana' });
                continue;
            }
            const endAt = new Date(startAt.getTime() + 60 * 60 * 1000);
            const routeId = routeIds.length
                ? routeIds[index % routeIds.length]
                : undefined;
            try {
                const result = await this.createPracticalSession(organizationId, {
                    studentIds: dto.studentIds,
                    instructorId: dto.instructorId,
                    vehicleId: dto.vehicleId,
                    routeId,
                    startAt: startAt.toISOString(),
                    endAt: endAt.toISOString(),
                }, user, { skipAvailability: true });
                created.push({ day, routeId, count: result.created });
            }
            catch (error) {
                skipped.push({
                    day,
                    reason: error instanceof Error ? error.message : 'Xatolik',
                });
            }
        }
        return {
            year: dto.year,
            month: dto.month,
            createdDays: created.length,
            createdBookings: created.reduce((sum, item) => sum + item.count, 0),
            created,
            skipped,
        };
    }
    async getStudentLessons(user: JwtPayload, from?: string, to?: string) {
        if (!user.studentId) {
            throw new BadRequestException('O‘quvchi profili topilmadi');
        }
        const student = await this.prisma.student.findUnique({
            where: { id: user.studentId },
            select: { id: true, groupId: true },
        });
        if (!student)
            throw new NotFoundException('O‘quvchi topilmadi');
        const range = {
            ...(from || to
                ? {
                    startAt: {
                        ...(from ? { gte: new Date(from) } : {}),
                        ...(to ? { lte: new Date(to) } : {}),
                    },
                }
                : { startAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }),
        };
        const [practical, theory] = await Promise.all([
            this.prisma.lessonBooking.findMany({
                where: { studentId: student.id, status: { not: 'CANCELLED' }, ...range },
                include: {
                    instructor: { select: { id: true, firstName: true, lastName: true, phone: true } },
                    vehicle: { select: { id: true, plateNumber: true, brand: true, model: true } },
                    trainingRoute: { select: { id: true, name: true } },
                    review: { select: { rating: true, comment: true } },
                    schedule: {
                        select: {
                            id: true,
                            qrCode: true,
                            location: true,
                            attendances: {
                                where: { studentId: student.id },
                                select: {
                                    id: true,
                                    status: true,
                                    checkedInAt: true,
                                    checkedOutAt: true,
                                    markedAt: true,
                                },
                            },
                        },
                    },
                },
                orderBy: { startAt: 'asc' },
            }),
            student.groupId
                ? this.prisma.schedule.findMany({
                    where: {
                        groupId: student.groupId,
                        lessonType: 'THEORY',
                        ...range,
                    },
                    include: {
                        instructor: { select: { id: true, firstName: true, lastName: true } },
                        group: { select: { id: true, name: true } },
                        attendances: {
                            where: { studentId: student.id },
                            select: {
                                id: true,
                                status: true,
                                checkedInAt: true,
                                checkedOutAt: true,
                                markedAt: true,
                            },
                        },
                    },
                    orderBy: { startAt: 'asc' },
                })
                : Promise.resolve([]),
        ]);
        return {
            practical: practical.map((item) => ({
                id: item.id,
                bookingId: item.id,
                type: 'PRACTICAL' as const,
                scheduleId: item.scheduleId,
                title: 'Amaliy dars',
                startAt: item.startAt,
                endAt: item.endAt,
                status: item.status,
                instructor: item.instructor,
                vehicle: item.vehicle,
                route: item.trainingRoute,
                qrCode: item.schedule?.qrCode,
                location: item.schedule?.location,
                attendance: item.schedule?.attendances?.[0] ?? null,
                review: item.review
                    ? { rating: item.review.rating, comment: item.review.comment }
                    : null,
            })),
            theory: theory.map((item) => ({
                id: item.id,
                type: 'THEORY' as const,
                scheduleId: item.id,
                title: item.title || 'Nazariy dars',
                startAt: item.startAt,
                endAt: item.endAt,
                status: item.bookingStatus,
                instructor: item.instructor,
                location: item.location,
                group: item.group,
                attendance: item.attendances?.[0] ?? null,
            })),
        };
    }
    async studentCheckIn(scheduleId: string, user: JwtPayload, dto: StudentLessonCheckDto) {
        const { schedule, studentId } = await this.assertStudentLessonAccess(scheduleId, user);
        const now = new Date();
        const windowStart = new Date(schedule.startAt.getTime() - 30 * 60 * 1000);
        const windowEnd = schedule.endAt;
        if (now < windowStart || now > windowEnd) {
            throw new BadRequestException('Keldi belgilash dars boshlanishidan 30 daqiqa oldin va tugashigacha mumkin');
        }
        return this.prisma.attendance.upsert({
            where: { scheduleId_studentId: { scheduleId, studentId } },
            create: {
                scheduleId,
                studentId,
                status: 'PRESENT',
                markedById: user.sub,
                checkedInAt: now,
                gpsLat: dto.gpsLat,
                gpsLng: dto.gpsLng,
                notes: 'O‘quvchi keldi',
            },
            update: {
                status: 'PRESENT',
                markedById: user.sub,
                checkedInAt: now,
                gpsLat: dto.gpsLat,
                gpsLng: dto.gpsLng,
                notes: 'O‘quvchi keldi',
                markedAt: now,
            },
        });
    }
    async studentCheckOut(scheduleId: string, user: JwtPayload, dto: StudentLessonCheckDto) {
        const { studentId } = await this.assertStudentLessonAccess(scheduleId, user);
        const existing = await this.prisma.attendance.findUnique({
            where: { scheduleId_studentId: { scheduleId, studentId } },
        });
        if (!existing?.checkedInAt) {
            throw new BadRequestException('Avval «Keldi» belgilang');
        }
        if (existing.checkedOutAt) {
            throw new BadRequestException('Ketdi allaqachon belgilangan');
        }
        const now = new Date();
        return this.prisma.attendance.update({
            where: { scheduleId_studentId: { scheduleId, studentId } },
            data: {
                checkedOutAt: now,
                markedById: user.sub,
                gpsLat: dto.gpsLat ?? existing.gpsLat,
                gpsLng: dto.gpsLng ?? existing.gpsLng,
                notes: 'O‘quvchi keldi/ketdi',
                markedAt: now,
            },
        });
    }
    private async assertStudentLessonAccess(scheduleId: string, user: JwtPayload) {
        if (!user.studentId) {
            throw new BadRequestException('O‘quvchi profili topilmadi');
        }
        const schedule = await this.prisma.schedule.findUnique({
            where: { id: scheduleId },
            include: {
                lessonBooking: { select: { studentId: true } },
                group: { select: { id: true } },
            },
        });
        if (!schedule)
            throw new NotFoundException('Dars topilmadi');
        const studentId = user.studentId;
        if (schedule.lessonType === 'PRACTICAL') {
            if (schedule.studentId !== studentId &&
                schedule.lessonBooking?.studentId !== studentId) {
                throw new BadRequestException('Bu dars sizga tegishli emas');
            }
        }
        else {
            const student = await this.prisma.student.findUnique({
                where: { id: studentId },
                select: { groupId: true },
            });
            if (!student?.groupId || student.groupId !== schedule.groupId) {
                throw new BadRequestException('Bu dars sizning guruhingizga tegishli emas');
            }
        }
        return { schedule, studentId };
    }
    async getStudentBookings(studentId: string, user: JwtPayload) {
        await this.access.assertStudentAccess(user, studentId);
        return this.prisma.lessonBooking.findMany({
            where: { studentId },
            include: {
                instructor: { select: { firstName: true, lastName: true } },
                vehicle: { select: { plateNumber: true } },
                trainingRoute: { select: { id: true, name: true } },
                schedule: {
                    select: {
                        id: true,
                        qrCode: true,
                        location: true,
                        attendances: {
                            where: { studentId },
                            select: {
                                status: true,
                                checkedInAt: true,
                                checkedOutAt: true,
                            },
                        },
                    },
                },
                review: { select: { rating: true, comment: true, createdAt: true } },
            },
            orderBy: { startAt: 'desc' },
        });
    }
    async getInstructorBookings(instructorId: string, user: JwtPayload, from?: string, to?: string) {
        this.access.assertInstructorAccess(user, instructorId);
        return this.prisma.lessonBooking.findMany({
            where: {
                instructorId,
                ...(from || to
                    ? {
                        startAt: {
                            ...(from ? { gte: new Date(from) } : {}),
                            ...(to ? { lte: new Date(to) } : {}),
                        },
                    }
                    : { startAt: { gte: new Date() } }),
            },
            include: {
                student: { select: { id: true, firstName: true, lastName: true, phone: true } },
                vehicle: { select: { plateNumber: true } },
                trainingRoute: { select: { id: true, name: true } },
                schedule: {
                    select: {
                        qrCode: true,
                        attendances: {
                            select: {
                                studentId: true,
                                status: true,
                                checkedInAt: true,
                                checkedOutAt: true,
                            },
                        },
                    },
                },
            },
            orderBy: { startAt: 'asc' },
        });
    }
    async getAvailability(instructorId: string, user: JwtPayload) {
        if (user.role !== UserRole.STUDENT) {
            this.access.assertInstructorAccess(user, instructorId);
        }
        const instructor = await this.assertInstructor(instructorId);
        if (user.organizationId &&
            instructor.organizationId !== user.organizationId) {
            throw new BadRequestException('Instruktor boshqa tashkilotga tegishli');
        }
        return this.prisma.instructorAvailability.findMany({
            where: { instructorId },
            orderBy: { dayOfWeek: 'asc' },
        });
    }
    async setAvailability(instructorId: string, dto: SetAvailabilityDto, user: JwtPayload) {
        this.access.assertInstructorAccess(user, instructorId);
        const instructor = await this.assertInstructor(instructorId);
        if (user.organizationId &&
            instructor.organizationId !== user.organizationId) {
            throw new BadRequestException('Instruktor boshqa tashkilotga tegishli');
        }
        if (this.timeToMinutes(dto.startTime) >= this.timeToMinutes(dto.endTime)) {
            throw new BadRequestException('Boshlanish vaqti tugashdan oldin bo‘lishi kerak');
        }
        return this.prisma.instructorAvailability.upsert({
            where: {
                instructorId_dayOfWeek: { instructorId, dayOfWeek: dto.dayOfWeek },
            },
            create: { instructorId, ...dto },
            update: { startTime: dto.startTime, endTime: dto.endTime, isActive: dto.isActive ?? true },
        });
    }
    async submitReview(bookingId: string, dto: SubmitLessonReviewDto, user: JwtPayload) {
        const booking = await this.prisma.lessonBooking.findUnique({
            where: { id: bookingId },
            include: {
                student: { select: { id: true, userId: true } },
                review: true,
            },
        });
        if (!booking)
            throw new NotFoundException('Bandlov topilmadi');
        if (booking.student.userId !== user.sub &&
            booking.studentId !== user.studentId) {
            throw new BadRequestException('Faqat o‘z darsingizni baholashingiz mumkin');
        }
        if (booking.status === 'CANCELLED' || booking.endAt > new Date()) {
            throw new BadRequestException('Faqat yakunlangan darsni baholash mumkin');
        }
        if (booking.review) {
            throw new BadRequestException('Bu dars avval baholangan');
        }
        const review = await this.prisma.$transaction(async (tx) => {
            const created = await tx.lessonReview.create({
                data: {
                    organizationId: booking.organizationId,
                    bookingId: booking.id,
                    studentId: booking.studentId,
                    instructorId: booking.instructorId,
                    rating: dto.rating,
                    comment: dto.comment?.trim() || null,
                },
            });
            if (booking.status !== 'COMPLETED') {
                await tx.lessonBooking.update({
                    where: { id: booking.id },
                    data: { status: 'COMPLETED' },
                });
                if (booking.scheduleId) {
                    await tx.schedule.update({
                        where: { id: booking.scheduleId },
                        data: { bookingStatus: 'COMPLETED' },
                    });
                }
            }
            return created;
        });
        const aggregate = await this.prisma.lessonReview.aggregate({
            where: { instructorId: booking.instructorId },
            _avg: { rating: true },
            _count: { rating: true },
        });
        return {
            ...review,
            instructorRating: aggregate._avg.rating ?? dto.rating,
            reviewCount: aggregate._count.rating,
        };
    }
    async verifyQrAttendance(scheduleId: string, qrCode: string, studentId: string, markedById: string) {
        const schedule = await this.prisma.schedule.findUnique({ where: { id: scheduleId } });
        if (!schedule)
            throw new NotFoundException('Jadval topilmadi');
        if (schedule.qrCode !== qrCode)
            throw new BadRequestException('Noto\'g\'ri QR kod');
        return this.prisma.attendance.upsert({
            where: { scheduleId_studentId: { scheduleId, studentId } },
            create: {
                scheduleId,
                studentId,
                status: 'PRESENT',
                markedById,
                checkedInAt: new Date(),
                notes: 'QR orqali tasdiqlangan',
            },
            update: {
                status: 'PRESENT',
                markedById,
                checkedInAt: new Date(),
                markedAt: new Date(),
            },
        });
    }
}
