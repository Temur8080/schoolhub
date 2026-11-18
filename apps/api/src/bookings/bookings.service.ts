import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { assertStudentsCanBeScheduled } from '../common/student-access.service';
import { PrismaService } from '../prisma/prisma.service';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { ResourceAccessService } from '../common/resource-access.service';
import { BranchScopeService } from '../common/branch-scope.service';
import { CreateBookingDto, CreateMonthlyPlanDto, CreatePracticalSessionDto, PracticalLessonsQueryDto, SetAvailabilityDto, StudentLessonCheckDto, SubmitLessonReviewDto, MechanicSwapStudentDto, MechanicClearDepartureDto, MechanicDeparturesQueryDto, } from './bookings.dto';
import { AppNotificationType, Prisma, UserRole, StudentStatus, VehicleEventType } from '@prisma/client';
import { canOrganizePracticalSchedule, canManageWalkIn, Permission, hasPermission } from '@avtomaktab/shared';
import { JwtPayload } from '../common/current-user.decorator';
import { isPracticalCreateClosed, practicalCreateClosedMessage, tashkentParts } from '../common/geo.util';
import { v4 as uuidv4 } from 'uuid';
import { assertLessonReviewWindow, lessonReviewState } from '../common/lesson-review.util';
@Injectable()
export class BookingsService {
    constructor(private prisma: PrismaService, private inAppNotifications: InAppNotificationsService, private access: ResourceAccessService, private branchScope: BranchScopeService) { }
    private canOrganizePractical(user: JwtPayload) {
        return canOrganizePracticalSchedule(user.role, (user.permissions ?? []) as Permission[]);
    }

    private timeToMinutes(value: string) {
        const [hours, minutes] = value.split(':').map(Number);
        return hours * 60 + minutes;
    }

    /** Soniyalarni nolga tushirib solishtirish (turli akkauntlar dublikatini oldini olish) */
    private floorToMinute(value: Date): Date {
        const d = new Date(value);
        d.setSeconds(0, 0);
        return d;
    }

    private sameMinuteSlot(
        aStart: Date,
        aEnd: Date,
        bStart: Date,
        bEnd: Date,
    ): boolean {
        return (
            this.floorToMinute(aStart).getTime() === this.floorToMinute(bStart).getTime() &&
            this.floorToMinute(aEnd).getTime() === this.floorToMinute(bEnd).getTime()
        );
    }

    /** Tashqi amaliyot instruktor va mashinani butun oralig‘iga band qiladi. */
    private async assertNoWalkInOverlap(
        db: Prisma.TransactionClient | PrismaService,
        organizationId: string,
        startAt: Date,
        endAt: Date,
        instructorId: string,
        vehicleId?: string | null,
    ) {
        const conflicts = await db.practicalWalkIn.findMany({
            where: {
                organizationId,
                status: { not: 'CANCELLED' },
                schedule: {
                    is: {
                        startAt: { lt: endAt },
                        endAt: { gt: startAt },
                    },
                },
                OR: [
                    { instructorId },
                    ...(vehicleId ? [{ vehicleId }] : []),
                ],
            },
            select: { instructorId: true, vehicleId: true },
            take: 8,
        });
        if (!conflicts.length)
            return;
        const instructorBusy = conflicts.some((item) => item.instructorId === instructorId);
        const vehicleBusy = Boolean(vehicleId) && conflicts.some((item) => item.vehicleId === vehicleId);
        if (instructorBusy && vehicleBusy) {
            throw new BadRequestException('Bu vaqtda instruktor va mashina tashqi amaliyotga band');
        }
        if (vehicleBusy) {
            throw new BadRequestException('Bu mashina shu vaqtda tashqi amaliyotga band');
        }
        throw new BadRequestException('Bu vaqtda instruktor tashqi amaliyotga band');
    }

    /** Jadval/jadval-monitor: bir mashina + bir vaqt = bitta sessiya */
    private practicalSessionKey(booking: {
        vehicleId?: string | null;
        instructorId: string;
        startAt: Date;
        endAt: Date;
    }): string {
        const start = this.floorToMinute(booking.startAt).toISOString();
        const end = this.floorToMinute(booking.endAt).toISOString();
        if (booking.vehicleId) {
            return `v:${booking.vehicleId}:${start}:${end}`;
        }
        return `i:${booking.instructorId}:${start}:${end}`;
    }
    private distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number) {
        const toRad = (d: number) => (d * Math.PI) / 180;
        const dLat = toRad(bLat - aLat);
        const dLng = toRad(bLng - aLng);
        const lat1 = toRad(aLat);
        const lat2 = toRad(bLat);
        const h =
            Math.sin(dLat / 2) ** 2 +
                Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
        return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    private fullName(person: {
        firstName?: string | null;
        lastName?: string | null;
    } | null | undefined) {
        const name = `${person?.firstName ?? ''} ${person?.lastName ?? ''}`.trim();
        return name || 'O‘quvchi';
    }
    private async getOfficePresence(
        organizationId: string,
        branchId?: string,
    ) {
        const office = await this.prisma.staffWorkSchedule.findFirst({
            where: { organizationId, isActive: true },
            orderBy: { updatedAt: 'desc' },
            select: {
                locationLat: true,
                locationLng: true,
                radiusMeters: true,
            },
        });
        if (office?.locationLat == null || office.locationLng == null) {
            return new Map<string, {
                id: string;
                firstName: string;
                lastName: string;
                phone: string | null;
                group: { id: string; name: string; } | null;
                recordedAt: Date | null;
                distanceMeters: number;
            }>();
        }
        const radius = Math.max(office.radiusMeters ?? 10, 25);
        const rows = await this.prisma.studentLiveLocation.findMany({
            where: {
                organizationId,
                recordedAt: { gte: new Date(Date.now() - 10 * 60 * 1000) },
                lat: { not: null },
                lng: { not: null },
                student: {
                    status: { in: [StudentStatus.ACTIVE, StudentStatus.ENROLLED] },
                    ...(branchId ? this.branchScope.listBranchWhere(branchId) : {}),
                },
            },
            select: {
                studentId: true,
                lat: true,
                lng: true,
                accuracyMeters: true,
                recordedAt: true,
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
        });
        const present = new Map<string, {
            id: string;
            firstName: string;
            lastName: string;
            phone: string | null;
            group: { id: string; name: string; } | null;
            recordedAt: Date | null;
            distanceMeters: number;
        }>();
        for (const row of rows) {
            if (row.lat == null || row.lng == null)
                continue;
            if (row.accuracyMeters != null && row.accuracyMeters > 80)
                continue;
            const distance = this.distanceMeters(row.lat, row.lng, office.locationLat, office.locationLng);
            if (distance > radius)
                continue;
            present.set(row.studentId, {
                id: row.student.id,
                firstName: row.student.firstName,
                lastName: row.student.lastName,
                phone: row.student.phone,
                group: row.student.group,
                recordedAt: row.recordedAt,
                distanceMeters: Math.round(distance),
            });
        }
        return present;
    }
    private async notifyMechanicAlert(params: {
        organizationId: string;
        vehicleId: string | null;
        title: string;
        body: string;
        payload?: Record<string, unknown>;
    }) {
        const recipients = await this.prisma.user.findMany({
            where: {
                organizationId: params.organizationId,
                isActive: true,
                role: { in: [UserRole.MECHANIC, UserRole.DIRECTOR, UserRole.MODERATOR] },
            },
            select: { id: true },
        });
        await this.inAppNotifications.notifyUsers({
            organizationId: params.organizationId,
            userIds: recipients.map((r) => r.id),
            title: params.title,
            body: params.body,
            type: AppNotificationType.SYSTEM,
            payload: {
                href: '/notifications',
                vehicleId: params.vehicleId,
                kind: 'mechanic_departure_alert',
                ...(params.payload ?? {}),
            },
        });
    }
    private async addVehicleHistory(params: {
        organizationId: string;
        vehicleId: string | null;
        userId?: string | null;
        message: string;
        metadata?: Record<string, unknown>;
    }) {
        if (!params.vehicleId)
            return;
        await this.prisma.vehicleEvent.create({
            data: {
                organizationId: params.organizationId,
                vehicleId: params.vehicleId,
                userId: params.userId ?? undefined,
                eventType: VehicleEventType.IN_VEHICLE,
                message: params.message,
                metadata: params.metadata as Prisma.InputJsonValue | undefined,
            },
        });
    }
    private async buildMechanicInsights(params: {
        organizationId: string;
        branchId?: string;
        sessions: Array<{
            id: string;
            bookingIds: string[];
            startAt: Date;
            endAt: Date;
            vehicle: { id: string; plateNumber: string; brand: string | null; model: string | null; studentCapacity: number; } | null;
            students: Array<{
                bookingId: string;
                scheduleId: string | null;
                id: string;
                firstName: string;
                lastName: string;
                phone: string | null;
                status: string;
                group: { id: string; name: string; } | null;
                boarded: boolean;
                attendanceStatus: string | null;
            }>;
        }>;
    }) {
        const officePresence = await this.getOfficePresence(params.organizationId, params.branchId);
        const vehicleIds = [...new Set(params.sessions.map((s) => s.vehicle?.id).filter(Boolean))] as string[];
        const historyRows = vehicleIds.length
            ? await this.prisma.vehicleEvent.findMany({
                where: {
                    organizationId: params.organizationId,
                    vehicleId: { in: vehicleIds },
                    eventType: VehicleEventType.IN_VEHICLE,
                },
                orderBy: { createdAt: 'desc' },
                take: Math.min(vehicleIds.length * 8, 80),
            })
            : [];
        const historyByVehicle = new Map<string, typeof historyRows>();
        for (const row of historyRows) {
            const list = historyByVehicle.get(row.vehicleId) ?? [];
            list.push(row);
            historyByVehicle.set(row.vehicleId, list);
        }
        const overlappingBusyIds = new Set<string>();
        for (const session of params.sessions) {
            for (const student of session.students) {
                overlappingBusyIds.add(student.id);
            }
        }
        return params.sessions.map((session) => {
            const assignedIds = new Set(session.students.map((s) => s.id));
            const assignedInOffice = session.students
                .map((student) => {
                const present = officePresence.get(student.id);
                if (!present)
                    return null;
                return {
                    id: student.id,
                    firstName: student.firstName,
                    lastName: student.lastName,
                    phone: student.phone,
                    group: student.group,
                    distanceMeters: present.distanceMeters,
                    recordedAt: present.recordedAt?.toISOString() ?? null,
                };
            })
                .filter(Boolean);
            const extraOfficeStudents = [...officePresence.values()]
                .filter((student) => !assignedIds.has(student.id) && !overlappingBusyIds.has(student.id))
                .slice(0, 6)
                .map((student) => ({
                id: student.id,
                firstName: student.firstName,
                lastName: student.lastName,
                phone: student.phone,
                group: student.group,
                distanceMeters: student.distanceMeters,
                recordedAt: student.recordedAt?.toISOString() ?? null,
            }));
            const alerts = [];
            if (assignedInOffice.length > 0) {
                alerts.push({
                    kind: 'ASSIGNED_STILL_IN_OFFICE',
                    severity: 'warning',
                    message: `${assignedInOffice.map((s) => this.fullName(s)).join(', ')} ofis hududida qolgan`,
                });
            }
            if (extraOfficeStudents.length > 0) {
                alerts.push({
                    kind: 'UNASSIGNED_STUDENT_AVAILABLE',
                    severity: 'info',
                    message: `${extraOfficeStudents.map((s) => this.fullName(s)).join(', ')} bu mashinaga belgilanmagan, lekin ofisda bor`,
                });
            }
            return {
                sessionId: session.id,
                alerts,
                assignedInOffice,
                extraOfficeStudents,
                vehicleHistory: (historyByVehicle.get(session.vehicle?.id ?? '') ?? []).slice(0, 6).map((row) => ({
                    id: row.id,
                    message: row.message,
                    createdAt: row.createdAt.toISOString(),
                    metadata: row.metadata,
                })),
            };
        });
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
        const [booked, walkInBlocks] = await Promise.all([
            this.prisma.lessonBooking.findMany({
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
            }),
            this.prisma.practicalWalkIn.findMany({
                where: {
                    organizationId,
                    status: { not: 'CANCELLED' },
                    schedule: {
                        is: {
                            startAt: { lt: dayEnd },
                            endAt: { gt: dayStart },
                        },
                    },
                    OR: [
                        { instructorId },
                        ...(vehicleId ? [{ vehicleId }] : []),
                    ],
                },
                select: {
                    schedule: { select: { startAt: true, endAt: true } },
                },
            }),
        ]);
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
            const vehicleOverlaps = vehicleId
                ? overlaps.filter((booking) => booking.vehicleId === vehicleId)
                : [];
            const exactSession = vehicleId
                ? vehicleOverlaps.filter((booking) =>
                    this.sameMinuteSlot(booking.startAt, booking.endAt, slotStart, slotEnd))
                : [];
            // Bir mashinada bir vaqtda turli instruktorlarning o‘quvchilari birga
            // bo‘lishi mumkin (joy bo‘sh bo‘lsa) — shuning uchun boshqa instruktor
            // bandligi o‘zi bo‘yicha bu slotni "band" qilmaydi. Faqat so‘ralgan
            // instruktorning o‘zi ayni vaqtda boshqa mashinada band bo‘lishi bloklaydi.
            const instructorElsewhere = vehicleId
                ? overlaps.some((booking) => booking.instructorId === instructorId && booking.vehicleId !== vehicleId)
                : false;
            const incompatible = vehicleId
                ? vehicleOverlaps.some((booking) =>
                    !this.sameMinuteSlot(booking.startAt, booking.endAt, slotStart, slotEnd)) ||
                    instructorElsewhere
                : overlaps.some((booking) => booking.instructorId === instructorId);
            const capacity = vehicle?.studentCapacity ?? 1;
            const walkInOverlap = walkInBlocks.some((row) => {
                const start = row.schedule?.startAt;
                const end = row.schedule?.endAt;
                return !!start && !!end && start < slotEnd && end > slotStart;
            });
            const occupancy = walkInOverlap
                ? capacity
                : new Set(exactSession.map((b) => b.studentId)).size;
            const students = walkInOverlap
                ? []
                : exactSession.map((b) => ({
                    id: b.student.id,
                    firstName: b.student.firstName,
                    lastName: b.student.lastName,
                }));
            slots.push({
                startAt: slotStart.toISOString(),
                endAt: slotEnd.toISOString(),
                available: !walkInOverlap && !incompatible && occupancy < capacity && slotStart > new Date(),
                occupancy,
                capacity,
                freeSeats: walkInOverlap ? 0 : Math.max(0, capacity - occupancy),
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
        const [bookings, walkIns] = await Promise.all([
            this.prisma.lessonBooking.findMany({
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
            }),
            this.prisma.practicalWalkIn.findMany({
                where: {
                    organizationId,
                    vehicleId,
                    status: { not: 'CANCELLED' },
                    schedule: {
                        is: {
                            startAt: { lt: dayEnd },
                            endAt: { gt: dayStart },
                        },
                    },
                },
                select: {
                    customerName: true,
                    instructor: { select: { id: true, firstName: true, lastName: true } },
                    schedule: { select: { startAt: true, endAt: true } },
                },
            }),
        ]);
        const sessionsMap = new Map<string, {
            startAt: string;
            endAt: string;
            instructor: {
                id: string;
                firstName: string;
                lastName: string;
            };
            instructors: Map<string, {
                id: string;
                firstName: string;
                lastName: string;
            }>;
            students: Array<{
                id: string;
                firstName: string;
                lastName: string;
                phone: string | null;
                instructor: {
                    id: string;
                    firstName: string;
                    lastName: string;
                };
            }>;
        }>();
        for (const b of bookings) {
            const key = this.practicalSessionKey(b);
            const existing = sessionsMap.get(key);
            if (existing) {
                if (!existing.students.some((s) => s.id === b.student.id)) {
                    existing.students.push({ ...b.student, instructor: b.instructor });
                }
                existing.instructors.set(b.instructor.id, b.instructor);
            }
            else {
                sessionsMap.set(key, {
                    startAt: this.floorToMinute(b.startAt).toISOString(),
                    endAt: this.floorToMinute(b.endAt).toISOString(),
                    instructor: b.instructor,
                    instructors: new Map([[b.instructor.id, b.instructor]]),
                    students: [{ ...b.student, instructor: b.instructor }],
                });
            }
        }
        const capacity = vehicle.studentCapacity;
        const sessions = [...sessionsMap.values()].map((s) => {
            const instructors = [...s.instructors.values()];
            return {
                ...s,
                instructors,
                mixedInstructors: instructors.length > 1,
                occupancy: s.students.length,
                capacity,
                freeSeats: Math.max(0, capacity - s.students.length),
                studentsLabel: s.students.map((st) => `${st.firstName} ${st.lastName}`.trim()).join(', '),
            };
        });
        for (const walkIn of walkIns) {
            if (!walkIn.schedule)
                continue;
            sessions.push({
                startAt: this.floorToMinute(walkIn.schedule.startAt).toISOString(),
                endAt: this.floorToMinute(walkIn.schedule.endAt).toISOString(),
                instructor: walkIn.instructor,
                instructors: [walkIn.instructor],
                mixedInstructors: false,
                students: [],
                occupancy: capacity,
                capacity,
                freeSeats: 0,
                studentsLabel: `Tashqi amaliy · ${walkIn.customerName}`,
            });
        }
        sessions.sort((a, b) => a.startAt.localeCompare(b.startAt));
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
    /**
     * Berilgan vaqt oralig‘ida qaysi instruktor va mashina bo‘shligini qaytaradi.
     * Jadval oynalarida avval vaqt tanlanadi, keyin ro‘yxatda faqat bo‘shlari
     * ko‘rsatiladi — saqlashda "band" xatosiga urilmaslik uchun.
     *
     * Amaliy dars uchun: bir mashina + aynan bir xil vaqt = bitta sessiya, unga
     * joy bo‘lsa (turli instruktorlar bilan ham) qo‘shish mumkin. Tashqi amaliy
     * esa mashinani va instruktorni to‘liq band qiladi.
     */
    async getResourceAvailability(organizationId: string, query: {
        startAt?: string;
        endAt?: string;
        excludeBookingIds?: string;
        excludeWalkInId?: string;
    }, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const effective = (user.permissions ?? []) as Permission[];
        if (!this.canOrganizePractical(user) && !canManageWalkIn(user.role, effective)) {
            throw new ForbiddenException('Jadvalni boshqarish huquqi yo‘q');
        }
        const startAt = this.floorToMinute(new Date(query.startAt ?? ''));
        const endAt = this.floorToMinute(new Date(query.endAt ?? ''));
        if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || startAt >= endAt) {
            throw new BadRequestException('Vaqt oralig‘i noto‘g‘ri');
        }
        if (endAt.getTime() - startAt.getTime() > 12 * 60 * 60 * 1000) {
            throw new BadRequestException('Vaqt oralig‘i 12 soatdan oshmasin');
        }
        const excludeBookingIds = (query.excludeBookingIds ?? '')
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean);
        const excludeWalkInId = query.excludeWalkInId?.trim() || undefined;
        const [instructors, vehicles, bookings, walkIns] = await Promise.all([
            this.prisma.user.findMany({
                where: { organizationId, role: UserRole.INSTRUCTOR, isActive: true },
                select: { id: true },
            }),
            this.prisma.vehicle.findMany({
                where: { organizationId, status: 'ACTIVE' },
                select: { id: true, studentCapacity: true },
            }),
            this.prisma.lessonBooking.findMany({
                where: {
                    organizationId,
                    status: { in: ['PENDING', 'CONFIRMED'] },
                    startAt: { lt: endAt },
                    endAt: { gt: startAt },
                    ...(excludeBookingIds.length ? { id: { notIn: excludeBookingIds } } : {}),
                },
                select: { id: true, instructorId: true, vehicleId: true, studentId: true, startAt: true, endAt: true },
            }),
            this.prisma.practicalWalkIn.findMany({
                where: {
                    organizationId,
                    status: { not: 'CANCELLED' },
                    ...(excludeWalkInId ? { id: { not: excludeWalkInId } } : {}),
                    schedule: {
                        is: {
                            startAt: { lt: endAt },
                            endAt: { gt: startAt },
                        },
                    },
                },
                select: {
                    id: true,
                    instructorId: true,
                    vehicleId: true,
                    schedule: { select: { startAt: true, endAt: true } },
                },
            }),
        ]);
        type Conflict = { kind: 'PRACTICAL' | 'WALK_IN'; startAt: string; endAt: string; vehicleId: string | null };
        const toConflict = (kind: Conflict['kind'], s: Date, e: Date, vehicleId: string | null): Conflict => ({
            kind,
            startAt: s.toISOString(),
            endAt: e.toISOString(),
            vehicleId,
        });
        const sameSlot = (b: { startAt: Date; endAt: Date }) => this.sameMinuteSlot(b.startAt, b.endAt, startAt, endAt);

        const instructorMap: Record<string, {
            freeForPractical: boolean;
            freeForWalkIn: boolean;
            practicalOnlyVehicleId: string | null;
            conflicts: Conflict[];
        }> = {};
        for (const ins of instructors) {
            const own = bookings.filter((b) => b.instructorId === ins.id);
            const ownWalkIns = walkIns.filter((w) => w.instructorId === ins.id && w.schedule);
            const sameSlotVehicles = new Set(
                own.filter((b) => sameSlot(b) && b.vehicleId).map((b) => b.vehicleId as string),
            );
            const blocked = ownWalkIns.length > 0
                || own.some((b) => !sameSlot(b) || !b.vehicleId)
                || sameSlotVehicles.size > 1;
            instructorMap[ins.id] = {
                freeForWalkIn: own.length === 0 && ownWalkIns.length === 0,
                freeForPractical: !blocked && sameSlotVehicles.size === 0,
                practicalOnlyVehicleId: !blocked && sameSlotVehicles.size === 1 ? [...sameSlotVehicles][0] : null,
                conflicts: [
                    ...own.map((b) => toConflict('PRACTICAL', b.startAt, b.endAt, b.vehicleId)),
                    ...ownWalkIns.map((w) => toConflict('WALK_IN', w.schedule!.startAt, w.schedule!.endAt, w.vehicleId)),
                ],
            };
        }

        const vehicleMap: Record<string, {
            capacity: number;
            occupancy: number;
            freeSeats: number;
            freeForPractical: boolean;
            freeForWalkIn: boolean;
            sessionInstructorIds: string[];
            conflicts: Conflict[];
        }> = {};
        for (const v of vehicles) {
            const own = bookings.filter((b) => b.vehicleId === v.id);
            const ownWalkIns = walkIns.filter((w) => w.vehicleId === v.id && w.schedule);
            const partial = own.some((b) => !sameSlot(b));
            const sessionBookings = own.filter((b) => sameSlot(b));
            const occupancy = new Set(sessionBookings.map((b) => b.studentId)).size;
            const capacity = v.studentCapacity;
            vehicleMap[v.id] = {
                capacity,
                occupancy,
                freeSeats: Math.max(0, capacity - occupancy),
                freeForWalkIn: own.length === 0 && ownWalkIns.length === 0,
                freeForPractical: ownWalkIns.length === 0 && !partial && occupancy < capacity,
                sessionInstructorIds: [...new Set(sessionBookings.map((b) => b.instructorId))],
                conflicts: [
                    ...own.map((b) => toConflict('PRACTICAL', b.startAt, b.endAt, b.vehicleId)),
                    ...ownWalkIns.map((w) => toConflict('WALK_IN', w.schedule!.startAt, w.schedule!.endAt, w.vehicleId)),
                ],
            };
        }
        return {
            startAt: startAt.toISOString(),
            endAt: endAt.toISOString(),
            instructors: instructorMap,
            vehicles: vehicleMap,
        };
    }
    async getPracticalLessons(organizationId: string, query: PracticalLessonsQueryDto, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, query.branchId);
        // Umumiy avtopark: mashinadagi bo‘sh joyni har qanday instruktor ko‘rib,
        // o‘z o‘quvchisini qo‘shib to‘ldira olishi kerak — shuning uchun instruktor
        // ham faqat o‘zinikiga emas, butun tashkilot jadvaliga qamrab qaraydi.
        // `mine` maydoni faqat UI’da ajratib ko‘rsatish (highlight) uchun ishlatiladi.
        const instructorScopeId = query.instructorId ? query.instructorId : undefined;
        const bookings = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId,
                ...(query.status ? { status: query.status } : {}),
                ...(instructorScopeId ? { instructorId: instructorScopeId } : {}),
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
                    ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
                },
            },
            include: {
                instructor: { select: { id: true, firstName: true, lastName: true } },
                createdBy: { select: { id: true, firstName: true, lastName: true, role: true } },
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
                practiceArea: { select: { id: true, name: true } },
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        phone: true,
                        group: { select: { id: true, name: true, leaderId: true } },
                    },
                },
            },
            orderBy: { startAt: 'asc' },
        });
        const highlightGroupId = query.groupId || undefined;
        const sessions = new Map<string, {
            id: string;
            scheduleId: string | null;
            startAt: Date;
            endAt: Date;
            status: string;
            instructor: typeof bookings[number]['instructor'];
            createdBy: typeof bookings[number]['createdBy'];
            createdAt: Date | null;
            vehicle: typeof bookings[number]['vehicle'];
            route: typeof bookings[number]['trainingRoute'];
            practiceArea: typeof bookings[number]['practiceArea'];
            departureClearedAt: Date | null;
            departureClearedById: string | null;
            instructors: Map<string, typeof bookings[number]['instructor']>;
            students: Array<typeof bookings[number]['student'] & {
                bookingId: string;
                mine: boolean;
                instructor: typeof bookings[number]['instructor'];
            }>;
        }>();
        for (const booking of bookings) {
            const key = this.practicalSessionKey(booking);
            const mine = highlightGroupId
                ? booking.student.group?.id === highlightGroupId
                : user.role === UserRole.GROUP_LEADER
                    ? booking.student.group?.leaderId === user.sub
                    : true;
            const existing = sessions.get(key);
            if (existing) {
                if (!existing.students.some((s) => s.id === booking.student.id)) {
                    existing.students.push({ ...booking.student, bookingId: booking.id, mine, instructor: booking.instructor });
                }
                existing.instructors.set(booking.instructor.id, booking.instructor);
                if (!existing.scheduleId && booking.scheduleId)
                    existing.scheduleId = booking.scheduleId;
                if (!existing.departureClearedAt && booking.departureClearedAt) {
                    existing.departureClearedAt = booking.departureClearedAt;
                    existing.departureClearedById = booking.departureClearedById;
                }
                // Eng erta yaratilgan bookingdagi qo‘shuvchini saqlaymiz
                if (booking.createdBy && (!existing.createdAt || booking.createdAt < existing.createdAt)) {
                    existing.createdBy = booking.createdBy;
                    existing.createdAt = booking.createdAt;
                }
                if (!existing.route && booking.trainingRoute)
                    existing.route = booking.trainingRoute;
                if (!existing.practiceArea && booking.practiceArea)
                    existing.practiceArea = booking.practiceArea;
            }
            else {
                sessions.set(key, {
                    id: key,
                    scheduleId: booking.scheduleId,
                    startAt: this.floorToMinute(booking.startAt),
                    endAt: this.floorToMinute(booking.endAt),
                    status: booking.status,
                    instructor: booking.instructor,
                    createdBy: booking.createdBy,
                    createdAt: booking.createdAt,
                    vehicle: booking.vehicle,
                    route: booking.trainingRoute,
                    practiceArea: booking.practiceArea,
                    departureClearedAt: booking.departureClearedAt,
                    departureClearedById: booking.departureClearedById,
                    instructors: new Map([[booking.instructor.id, booking.instructor]]),
                    students: [{ ...booking.student, bookingId: booking.id, mine, instructor: booking.instructor }],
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
            const capacity = session.vehicle?.studentCapacity ?? 1;
            const occupancy = session.students.length;
            const freeSeats = Math.max(0, capacity - occupancy);
            const instructors = [...session.instructors.values()];
            return {
                ...session,
                instructors,
                mixedInstructors: instructors.length > 1,
                bookingIds: session.students.map((s) => s.bookingId),
                occupancy,
                capacity,
                freeSeats,
                departureCleared: !!session.departureClearedAt,
                departureClearedAt: session.departureClearedAt?.toISOString() ?? null,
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
                    areaName: visit?.practiceArea?.name ?? session.practiceArea?.name ?? null,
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
            if (!this.canOrganizePractical(user)) {
                throw new ForbiddenException('Amaliy darsni faqat jadval tashkilotchilari band qilishi mumkin');
            }
        }
        await this.access.assertBookingStudent(user, dto.studentId);
        await assertStudentsCanBeScheduled(this.prisma, [dto.studentId]);
        const startAt = this.floorToMinute(new Date(dto.startAt));
        const endAt = this.floorToMinute(new Date(dto.endAt));
        if (!Number.isFinite(startAt.getTime()) ||
            !Number.isFinite(endAt.getTime()) ||
            startAt >= endAt) {
            throw new BadRequestException('Dars vaqti noto‘g‘ri');
        }
        if (!options?.allowPast && startAt <= new Date()) {
            throw new BadRequestException('O‘tgan vaqtga dars band qilib bo‘lmaydi');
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
        const fleetCanReassign = this.canOrganizePractical(user) && user.role !== UserRole.INSTRUCTOR;
        if (dto.vehicleId &&
            (!vehicle ||
                vehicle.organizationId !== organizationId ||
                vehicle.status !== 'ACTIVE' ||
                (!fleetCanReassign &&
                    vehicle.assignedInstructorId &&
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
        if (dto.practiceAreaId) {
            const area = await this.prisma.practiceArea.findFirst({
                where: { id: dto.practiceAreaId, organizationId, isActive: true },
                select: { id: true },
            });
            if (!area)
                throw new BadRequestException('Poligon topilmadi');
        }
        const qrCode = uuidv4().slice(0, 8).toUpperCase();
        const booking = await this.prisma.$transaction(async (tx) => {
            await this.assertNoWalkInOverlap(
                tx,
                organizationId,
                startAt,
                endAt,
                dto.instructorId,
                dto.vehicleId,
            );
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
            if (studentConflict) {
                throw new BadRequestException('Bu o‘quvchi shu vaqtda boshqa amaliy darsga band');
            }
            if (dto.vehicleId) {
                const vehicleOverlaps = overlaps.filter((item) => item.vehicleId === dto.vehicleId);
                const slotConflict = vehicleOverlaps.some(
                    (item) => !this.sameMinuteSlot(item.startAt, item.endAt, startAt, endAt),
                );
                if (slotConflict) {
                    throw new BadRequestException('Bu mashina shu vaqt oralig‘ida boshqa jadvalga band');
                }
                // Bir mashinada bir vaqtda turli instruktorlarning o‘quvchilari birga
                // bo‘lishi mumkin (joy bo‘sh bo‘lsa) — faqat shu instruktorning o‘zi
                // ayni vaqtda BOSHQA mashinada band bo‘lmasligi tekshiriladi.
                const instructorElsewhere = overlaps.some(
                    (item) => item.instructorId === dto.instructorId && item.vehicleId !== dto.vehicleId,
                );
                if (instructorElsewhere) {
                    throw new BadRequestException('Bu vaqtda instruktor boshqa mashinada band');
                }
                const occupied = new Set(
                    vehicleOverlaps
                        .filter((item) => this.sameMinuteSlot(item.startAt, item.endAt, startAt, endAt))
                        .map((item) => item.studentId),
                );
                if (vehicle && occupied.size >= vehicle.studentCapacity) {
                    throw new BadRequestException(
                        `Avtomobildagi o‘quvchi joylari to‘lgan (${occupied.size}/${vehicle.studentCapacity})`,
                    );
                }
            }
            else if (overlaps.some((item) => item.instructorId === dto.instructorId)) {
                throw new BadRequestException('Bu vaqtda instruktor band');
            }
            const schedule = await tx.schedule.create({
                data: {
                    branchId: dto.branchId,
                    studentId: dto.studentId,
                    instructorId: dto.instructorId,
                    vehicleId: dto.vehicleId,
                    routeId: dto.routeId,
                    practiceAreaId: dto.practiceAreaId,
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
                    practiceAreaId: dto.practiceAreaId,
                    scheduleId: schedule.id,
                    startAt,
                    endAt,
                    status: 'CONFIRMED',
                    createdById: user.sub,
                },
                include: {
                    instructor: {
                        select: { firstName: true, lastName: true, phone: true },
                    },
                    createdBy: {
                        select: { id: true, firstName: true, lastName: true, role: true },
                    },
                    vehicle: { select: { plateNumber: true } },
                    trainingRoute: { select: { id: true, name: true } },
                    practiceArea: { select: { id: true, name: true } },
                    schedule: true,
                },
            });
        }, { isolationLevel: 'Serializable' });
        return booking;
    }
    /** Tashkilot sozlamasidagi amaliy dars qo‘shish chegarasi (HH:mm) — null bo‘lsa cheklov yo‘q. */
    private async getPracticalCreateDeadline(organizationId: string): Promise<string | null> {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { practicalCreateDeadline: true },
        });
        return org?.practicalCreateDeadline ?? null;
    }
    /** Hamma uchun: chegaradan keyin yangi amaliy dars qo‘shib bo‘lmaydi. */
    private async assertPracticalCreateOpen(organizationId: string) {
        const deadline = await this.getPracticalCreateDeadline(organizationId);
        if (deadline && isPracticalCreateClosed(deadline)) {
            throw new BadRequestException(practicalCreateClosedMessage(deadline));
        }
    }
    /** Mijoz «+ Amaliy dars» bosilganda shuni so‘raydi (server vaqti — Toshkent). */
    async getPracticalCreateWindow(organizationId: string, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const deadline = await this.getPracticalCreateDeadline(organizationId);
        const p = tashkentParts();
        return {
            deadline,
            closed: isPracticalCreateClosed(deadline),
            nowTashkent: `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`,
        };
    }
    async createPracticalSession(organizationId: string, dto: CreatePracticalSessionDto, user: JwtPayload, options?: {
        skipAvailability?: boolean;
    }) {
        this.access.assertOrgAccess(user, organizationId);
        if (!this.canOrganizePractical(user)) {
            throw new ForbiddenException('Amaliy darsni faqat jadval tashkilotchilari yaratishi mumkin');
        }
        await this.assertPracticalCreateOpen(organizationId);
        const uniqueStudentIds = [...new Set(dto.studentIds)];
        const startAt = this.floorToMinute(new Date(dto.startAt));
        const endAt = this.floorToMinute(
            dto.endAt
                ? new Date(dto.endAt)
                : new Date(startAt.getTime() + 60 * 60 * 1000),
        );
        if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || startAt >= endAt) {
            throw new BadRequestException('Dars vaqti noto‘g‘ri');
        }
        const vehicle = await this.prisma.vehicle.findFirst({
            where: { id: dto.vehicleId, organizationId, status: 'ACTIVE' },
            select: { id: true, studentCapacity: true },
        });
        if (!vehicle)
            throw new NotFoundException('Faol avtomobil topilmadi');
        if (!dto.practiceAreaId) {
            throw new BadRequestException('Amaliy mashg‘ulot uchun poligon tanlang');
        }
        let routeId = dto.routeId;
        if (!routeId) {
            const linked = await this.prisma.trainingRoute.findFirst({
                where: {
                    organizationId,
                    practiceAreaId: dto.practiceAreaId,
                    isActive: true,
                },
                orderBy: { createdAt: 'desc' },
                select: { id: true },
            });
            routeId = linked?.id;
        }
        if (!routeId) {
            throw new BadRequestException('Poligon uchun yo‘nalish tanlang');
        }
        const existingOnVehicle = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId,
                vehicleId: dto.vehicleId,
                status: { in: ['PENDING', 'CONFIRMED'] },
                startAt: { lt: endAt },
                endAt: { gt: startAt },
            },
            select: {
                studentId: true,
                instructorId: true,
                startAt: true,
                endAt: true,
            },
        });
        if (existingOnVehicle.some((b) => !this.sameMinuteSlot(b.startAt, b.endAt, startAt, endAt))) {
            throw new BadRequestException('Bu mashina shu vaqt oralig‘ida boshqa jadvalga band');
        }
        // Bir mashinada bir vaqtda turli instruktorlarning o‘quvchilari birga
        // bo‘lishi mumkin — createBooking o‘zi dto.instructorId boshqa mashinada
        // band emasligini tekshiradi.
        const occupiedIds = new Set(existingOnVehicle.map((b) => b.studentId));
        const toAdd = uniqueStudentIds.filter((id) => !occupiedIds.has(id));
        if (occupiedIds.size + toAdd.length > vehicle.studentCapacity) {
            const free = Math.max(0, vehicle.studentCapacity - occupiedIds.size);
            throw new BadRequestException(
                `Bu mashinaga maksimal ${vehicle.studentCapacity} o‘quvchi. Hozir ${occupiedIds.size} ta band, bo‘sh joy: ${free}`,
            );
        }
        await assertStudentsCanBeScheduled(this.prisma, toAdd);
        if (!toAdd.length) {
            return {
                created: 0,
                startAt,
                endAt,
                bookings: [],
                alreadyAssigned: uniqueStudentIds.length,
            };
        }
        const created = [];
        for (const studentId of toAdd) {
            const booking = await this.createBooking(organizationId, {
                studentId,
                instructorId: dto.instructorId,
                vehicleId: dto.vehicleId,
                routeId,
                practiceAreaId: dto.practiceAreaId,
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
    async deletePracticalSession(organizationId: string, bookingIds: string[], user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        if (!this.canOrganizePractical(user)) {
            throw new ForbiddenException('Amaliy darsni faqat jadval tashkilotchilari o‘chira oladi');
        }
        const uniqueIds = [...new Set(bookingIds.filter(Boolean))];
        if (!uniqueIds.length)
            throw new BadRequestException('Bandlovlar topilmadi');
        const bookings = await this.prisma.lessonBooking.findMany({
            where: { id: { in: uniqueIds }, organizationId },
            select: { id: true, scheduleId: true },
        });
        if (!bookings.length)
            throw new NotFoundException('Mashg‘ulot topilmadi');
        const scheduleIds = bookings
            .map((b) => b.scheduleId)
            .filter((id): id is string => !!id);
        await this.prisma.$transaction(async (tx) => {
            await tx.lessonBooking.deleteMany({
                where: { id: { in: bookings.map((b) => b.id) }, organizationId },
            });
            if (scheduleIds.length) {
                await tx.practicalVisit.deleteMany({ where: { scheduleId: { in: scheduleIds } } });
                await tx.practicalLessonMetric.deleteMany({ where: { scheduleId: { in: scheduleIds } } });
                await tx.attendance.deleteMany({ where: { scheduleId: { in: scheduleIds } } });
                await tx.gpsAlert.deleteMany({ where: { scheduleId: { in: scheduleIds } } });
                await tx.schedule.deleteMany({ where: { id: { in: scheduleIds } } });
            }
        });
        return { deleted: bookings.length };
    }
    async updatePracticalSession(organizationId: string, dto: {
        bookingIds: string[];
        studentIds: string[];
        instructorId: string;
        vehicleId: string;
        startAt: string;
        endAt?: string;
        routeId?: string;
        practiceAreaId?: string;
        branchId?: string;
    }, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        if (!this.canOrganizePractical(user)) {
            throw new ForbiddenException('Amaliy darsni faqat jadval tashkilotchilari tahrirlashi mumkin');
        }
        const existing = await this.prisma.lessonBooking.findMany({
            where: { id: { in: [...new Set(dto.bookingIds)] }, organizationId },
            select: {
                id: true,
                studentId: true,
                scheduleId: true,
                startAt: true,
                endAt: true,
                instructorId: true,
                vehicleId: true,
                routeId: true,
                practiceAreaId: true,
            },
        });
        if (!existing.length)
            throw new NotFoundException('Mashg‘ulot topilmadi');

        const uniqueStudentIds = [...new Set(dto.studentIds)];
        const startAt = this.floorToMinute(new Date(dto.startAt));
        const endAt = this.floorToMinute(
            dto.endAt
                ? new Date(dto.endAt)
                : new Date(startAt.getTime() + 60 * 60 * 1000),
        );
        if (!dto.practiceAreaId) {
            throw new BadRequestException('Amaliy mashg‘ulot uchun poligon tanlang');
        }
        const vehicle = await this.prisma.vehicle.findFirst({
            where: { id: dto.vehicleId, organizationId, status: 'ACTIVE' },
            select: { id: true, studentCapacity: true },
        });
        if (!vehicle)
            throw new NotFoundException('Faol avtomobil topilmadi');
        if (uniqueStudentIds.length > vehicle.studentCapacity) {
            throw new BadRequestException(`Bu mashinaga maksimal ${vehicle.studentCapacity} o‘quvchi joylashadi`);
        }
        const otherOnVehicle = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId,
                vehicleId: dto.vehicleId,
                status: { in: ['PENDING', 'CONFIRMED'] },
                id: { notIn: existing.map((b) => b.id) },
                startAt: { lt: endAt },
                endAt: { gt: startAt },
            },
            select: { studentId: true, instructorId: true, startAt: true, endAt: true },
        });
        if (otherOnVehicle.some((b) => !this.sameMinuteSlot(b.startAt, b.endAt, startAt, endAt))) {
            throw new BadRequestException('Bu mashina shu vaqt oralig‘ida boshqa jadvalga band');
        }
        // Bir mashinada bir vaqtda turli instruktorlarning o‘quvchilari birga
        // bo‘lishi mumkin — faqat tanlangan instruktor ayni vaqtda boshqa
        // mashinada band emasligini tekshiramiz.
        const instructorElsewhere = await this.prisma.lessonBooking.findFirst({
            where: {
                organizationId,
                instructorId: dto.instructorId,
                vehicleId: { not: dto.vehicleId },
                status: { in: ['PENDING', 'CONFIRMED'] },
                id: { notIn: existing.map((b) => b.id) },
                startAt: { lt: endAt },
                endAt: { gt: startAt },
            },
            select: { id: true },
        });
        if (instructorElsewhere) {
            throw new BadRequestException('Bu vaqtda instruktor boshqa mashinada band');
        }
        const occupiedElsewhere = new Set(otherOnVehicle.map((b) => b.studentId));
        const mergedCount = new Set([...uniqueStudentIds, ...occupiedElsewhere]).size;
        if (mergedCount > vehicle.studentCapacity) {
            const free = Math.max(0, vehicle.studentCapacity - occupiedElsewhere.size);
            throw new BadRequestException(
                `Bu mashinaga maksimal ${vehicle.studentCapacity} o‘quvchi. Boshqa xodimdan ham o‘quvchilar bor — bo‘sh joy: ${free}`,
            );
        }
        await this.assertNoWalkInOverlap(
            this.prisma,
            organizationId,
            startAt,
            endAt,
            dto.instructorId,
            dto.vehicleId,
        );
        let routeId = dto.routeId;
        if (!routeId) {
            const linked = await this.prisma.trainingRoute.findFirst({
                where: {
                    organizationId,
                    practiceAreaId: dto.practiceAreaId,
                    isActive: true,
                },
                orderBy: { createdAt: 'desc' },
                select: { id: true },
            });
            routeId = linked?.id;
        }
        if (!routeId) {
            throw new BadRequestException('Poligon uchun yo‘nalish tanlang');
        }

        const keepByStudent = new Map(existing
            .filter((b) => uniqueStudentIds.includes(b.studentId))
            .map((b) => [b.studentId, b]));
        const removeIds = existing
            .filter((b) => !uniqueStudentIds.includes(b.studentId))
            .map((b) => b.id);
        const addStudentIds = uniqueStudentIds.filter((id) => !keepByStudent.has(id));
        await assertStudentsCanBeScheduled(this.prisma, addStudentIds);

        if (removeIds.length) {
            await this.deletePracticalSession(organizationId, removeIds, user);
        }

        const patch = {
            instructorId: dto.instructorId,
            vehicleId: dto.vehicleId,
            routeId,
            practiceAreaId: dto.practiceAreaId,
            startAt,
            endAt,
        };
        for (const booking of keepByStudent.values()) {
            await this.prisma.lessonBooking.update({
                where: { id: booking.id },
                data: patch,
            });
            if (booking.scheduleId) {
                await this.prisma.schedule.update({
                    where: { id: booking.scheduleId },
                    data: {
                        instructorId: dto.instructorId,
                        vehicleId: dto.vehicleId,
                        routeId,
                        practiceAreaId: dto.practiceAreaId,
                        startAt,
                        endAt,
                        ...(dto.branchId ? { branchId: dto.branchId } : {}),
                    },
                });
            }
        }

        const created = [];
        for (const studentId of addStudentIds) {
            const booking = await this.createBooking(organizationId, {
                studentId,
                instructorId: dto.instructorId,
                vehicleId: dto.vehicleId,
                routeId,
                practiceAreaId: dto.practiceAreaId,
                branchId: dto.branchId,
                startAt: startAt.toISOString(),
                endAt: endAt.toISOString(),
            }, user, { skipAvailability: true });
            created.push(booking);
        }

        return {
            updated: keepByStudent.size,
            created: created.length,
            removed: removeIds.length,
            startAt,
            endAt,
        };
    }
    async createMonthlyPlan(organizationId: string, dto: CreateMonthlyPlanDto, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        if (!this.canOrganizePractical(user)) {
            throw new ForbiddenException('Oylik grafikni faqat jadval tashkilotchilari yaratishi mumkin');
        }
        if (!dto.practiceAreaId) {
            throw new BadRequestException('Amaliy mashg‘ulot uchun poligon tanlang');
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
                    practiceAreaId: dto.practiceAreaId,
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
                : { startAt: { gte: new Date(Date.now() - 730 * 24 * 60 * 60 * 1000) } }),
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
                        lessonReviews: {
                            where: { studentId: student.id },
                            select: { rating: true, comment: true },
                            take: 1,
                        },
                    },
                    orderBy: { startAt: 'asc' },
                })
                : Promise.resolve([]),
        ]);
        return {
            practical: practical.map((item) => {
                const reviewState = lessonReviewState(item.endAt);
                return {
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
                canRate: reviewState.canRate && Boolean(item.instructor),
                rateUntil: reviewState.rateUntil,
                };
            }),
            theory: theory.map((item) => {
                const reviewState = lessonReviewState(item.endAt);
                return {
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
                review: item.lessonReviews?.[0]
                    ? {
                        rating: item.lessonReviews[0].rating,
                        comment: item.lessonReviews[0].comment,
                    }
                    : null,
                canRate: reviewState.canRate && Boolean(item.instructor),
                rateUntil: reviewState.rateUntil,
                };
            }),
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
                lessonBooking: { select: { id: true, studentId: true } },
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
        assertLessonReviewWindow(booking.endAt);
        const review = await this.prisma.$transaction(async (tx) => {
            const data = {
                organizationId: booking.organizationId,
                bookingId: booking.id,
                scheduleId: booking.scheduleId,
                studentId: booking.studentId,
                instructorId: booking.instructorId,
                rating: dto.rating,
                comment: dto.comment?.trim() || null,
            };
            const saved = booking.review
                ? await tx.lessonReview.update({
                    where: { id: booking.review.id },
                    data: {
                        rating: data.rating,
                        comment: data.comment,
                        scheduleId: data.scheduleId,
                    },
                })
                : booking.scheduleId
                    ? await tx.lessonReview.upsert({
                        where: {
                            studentId_scheduleId: {
                                studentId: booking.studentId,
                                scheduleId: booking.scheduleId,
                            },
                        },
                        create: data,
                        update: {
                            rating: data.rating,
                            comment: data.comment,
                            bookingId: booking.id,
                        },
                    })
                    : await tx.lessonReview.create({ data });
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
            return saved;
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

    async submitScheduleReview(scheduleId: string, dto: SubmitLessonReviewDto, user: JwtPayload) {
        const { schedule, studentId } = await this.assertStudentLessonAccess(scheduleId, user);
        assertLessonReviewWindow(schedule.endAt);
        const instructorId = schedule.instructorId;
        if (!instructorId) {
            throw new BadRequestException('Bu darsda ustoz biriktirilmagan');
        }
        const bookingId = schedule.lessonBooking?.id ?? null;
        if (schedule.lessonType === 'PRACTICAL' && bookingId) {
            return this.submitReview(bookingId, dto, user);
        }
        const student = await this.prisma.student.findUnique({
            where: { id: studentId },
            select: { organizationId: true },
        });
        const organizationId = student?.organizationId ?? user.organizationId;
        if (!organizationId) {
            throw new BadRequestException('Tashkilot topilmadi');
        }
        const review = await this.prisma.lessonReview.upsert({
            where: {
                studentId_scheduleId: { studentId, scheduleId },
            },
            create: {
                organizationId,
                bookingId,
                scheduleId,
                studentId,
                instructorId,
                rating: dto.rating,
                comment: dto.comment?.trim() || null,
            },
            update: {
                rating: dto.rating,
                comment: dto.comment?.trim() || null,
            },
        });
        const aggregate = await this.prisma.lessonReview.aggregate({
            where: { instructorId },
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

    private assertMechanicDepartureAccess(user: JwtPayload) {
        const role = user.role as UserRole;
        if (role === UserRole.MECHANIC ||
            role === UserRole.DIRECTOR ||
            role === UserRole.MODERATOR ||
            role === UserRole.SUPER_ADMIN) {
            return;
        }
        const perms = (user.permissions ?? []) as Permission[];
        if (hasPermission(perms, [Permission.VEHICLES_MANAGE]))
            return;
        throw new ForbiddenException('Faqat mexanik yoki avtopark mas\'uli amaliy chiqishni tekshira oladi');
    }

    async getMechanicDepartures(
        organizationId: string,
        query: MechanicDeparturesQueryDto,
        user: JwtPayload,
    ) {
        this.access.assertOrgAccess(user, organizationId);
        this.assertMechanicDepartureAccess(user);

        const day = query.date ? new Date(query.date) : new Date();
        if (!Number.isFinite(day.getTime())) {
            throw new BadRequestException('Sana noto‘g‘ri');
        }
        day.setHours(0, 0, 0, 0);
        const dayEnd = new Date(day);
        dayEnd.setHours(23, 59, 59, 999);

        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(
            organizationId,
            user,
            query.branchId,
        );

        const bookings = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId,
                status: { in: ['PENDING', 'CONFIRMED'] },
                startAt: { gte: day, lte: dayEnd },
                ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
                student: scopedBranchId
                    ? this.branchScope.listBranchWhere(scopedBranchId)
                    : undefined,
            },
            include: {
                instructor: { select: { id: true, firstName: true, lastName: true, phone: true } },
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
                practiceArea: { select: { id: true, name: true } },
                departureClearedBy: {
                    select: { id: true, firstName: true, lastName: true },
                },
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        phone: true,
                        status: true,
                        group: { select: { id: true, name: true } },
                    },
                },
                schedule: {
                    select: {
                        id: true,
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

        type Session = {
            id: string;
            bookingIds: string[];
            startAt: Date;
            endAt: Date;
            status: string;
            instructor: (typeof bookings)[number]['instructor'];
            vehicle: (typeof bookings)[number]['vehicle'];
            route: (typeof bookings)[number]['trainingRoute'];
            practiceArea: (typeof bookings)[number]['practiceArea'];
            departureClearedAt: Date | null;
            departureClearedBy: (typeof bookings)[number]['departureClearedBy'];
            students: Array<{
                bookingId: string;
                scheduleId: string | null;
                id: string;
                firstName: string;
                lastName: string;
                phone: string | null;
                status: string;
                group: { id: string; name: string } | null;
                boarded: boolean;
                attendanceStatus: string | null;
            }>;
        };

        const sessions = new Map<string, Session>();
        for (const booking of bookings) {
            const key = this.practicalSessionKey(booking);
            const att = booking.schedule?.attendances?.find(
                (a) => a.studentId === booking.studentId,
            );
            const boarded = !!att?.checkedInAt && !att?.checkedOutAt;
            const studentRow = {
                bookingId: booking.id,
                scheduleId: booking.scheduleId,
                id: booking.student.id,
                firstName: booking.student.firstName,
                lastName: booking.student.lastName,
                phone: booking.student.phone,
                status: booking.student.status,
                group: booking.student.group,
                boarded,
                attendanceStatus: att?.status ?? null,
            };
            const existing = sessions.get(key);
            if (existing) {
                existing.bookingIds.push(booking.id);
                if (!existing.students.some((s) => s.id === studentRow.id)) {
                    existing.students.push(studentRow);
                }
                if (!existing.departureClearedAt && booking.departureClearedAt) {
                    existing.departureClearedAt = booking.departureClearedAt;
                    existing.departureClearedBy = booking.departureClearedBy;
                }
                if (!existing.route && booking.trainingRoute)
                    existing.route = booking.trainingRoute;
                if (!existing.practiceArea && booking.practiceArea)
                    existing.practiceArea = booking.practiceArea;
            }
            else {
                sessions.set(key, {
                    id: key,
                    bookingIds: [booking.id],
                    startAt: this.floorToMinute(booking.startAt),
                    endAt: this.floorToMinute(booking.endAt),
                    status: booking.status,
                    instructor: booking.instructor,
                    vehicle: booking.vehicle,
                    route: booking.trainingRoute,
                    practiceArea: booking.practiceArea,
                    departureClearedAt: booking.departureClearedAt,
                    departureClearedBy: booking.departureClearedBy,
                    students: [studentRow],
                });
            }
        }

        const now = new Date();
        const windowStart = new Date(now.getTime() - 30 * 60 * 1000);
        const windowEnd = new Date(now.getTime() + 6 * 60 * 60 * 1000);

        const sessionList = [...sessions.values()];
        const busyStudentIds = new Set(
            bookings
                .filter((b) => b.startAt < windowEnd && b.endAt > windowStart)
                .map((b) => b.studentId),
        );

        const candidates = await this.prisma.student.findMany({
            where: {
                organizationId,
                status: { in: [StudentStatus.ACTIVE, StudentStatus.ENROLLED] },
                ...(scopedBranchId
                    ? this.branchScope.listBranchWhere(scopedBranchId)
                    : {}),
                id: { notIn: [...busyStudentIds] },
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                status: true,
                group: { select: { id: true, name: true } },
            },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
            take: 300,
        });

        const sessionInsights = await this.buildMechanicInsights({
            organizationId,
            branchId: scopedBranchId,
            sessions: sessionList,
        });
        const insightMap = new Map(sessionInsights.map((item) => [item.sessionId, item]));
        return {
            date: day.toISOString().slice(0, 10),
            sessions: sessionList.map((s) => ({
                id: s.id,
                bookingIds: s.bookingIds,
                startAt: s.startAt.toISOString(),
                endAt: s.endAt.toISOString(),
                status: s.status,
                instructor: s.instructor,
                vehicle: s.vehicle,
                route: s.route,
                practiceArea: s.practiceArea,
                occupancy: s.students.length,
                capacity: s.vehicle?.studentCapacity ?? s.students.length,
                departureCleared: !!s.departureClearedAt,
                departureClearedAt: s.departureClearedAt?.toISOString() ?? null,
                departureClearedBy: s.departureClearedBy,
                students: s.students,
                isUpcoming:
                    s.startAt <= windowEnd && s.endAt >= windowStart,
                alerts: insightMap.get(s.id)?.alerts ?? [],
                assignedInOffice: insightMap.get(s.id)?.assignedInOffice ?? [],
                extraOfficeStudents: insightMap.get(s.id)?.extraOfficeStudents ?? [],
                vehicleHistory: insightMap.get(s.id)?.vehicleHistory ?? [],
            })),
            swapCandidates: candidates,
        };
    }

    private async leaderGroupIds(organizationId: string, userId: string) {
        const groups = await this.prisma.group.findMany({
            where: { organizationId, leaderId: userId, isActive: true },
            select: { id: true },
        });
        return groups.map((g) => g.id);
    }

    private async swapPracticalStudent(params: {
        organizationId: string;
        dto: MechanicSwapStudentDto;
        user: JwtPayload;
        mode: 'mechanic' | 'group_leader';
        requireSameGroup?: boolean;
        allowedGroupIds?: string[];
        /** true = faqat startAt dan oldin (guruh rahbari) */
        onlyBeforeStart: boolean;
    }) {
        const { organizationId, dto, user } = params;
        const booking = await this.prisma.lessonBooking.findFirst({
            where: { id: dto.bookingId, organizationId },
            include: {
                vehicle: { select: { id: true, plateNumber: true, studentCapacity: true } },
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        phone: true,
                        groupId: true,
                        group: { select: { id: true, name: true, leaderId: true } },
                        userId: true,
                    },
                },
                instructor: { select: { id: true, firstName: true, lastName: true } },
            },
        });
        if (!booking)
            throw new NotFoundException('Bandlov topilmadi');

        const now = new Date();
        if (params.onlyBeforeStart) {
            if (booking.startAt <= now) {
                throw new BadRequestException('Dars boshlangan — almashtirish mumkin emas');
            }
        }
        else if (booking.endAt < now) {
            throw new BadRequestException('Dars allaqachon tugagan');
        }

        if (params.mode === 'group_leader') {
            const groupId = booking.student.groupId;
            if (!groupId) {
                throw new ForbiddenException('Bu bandlov guruhga biriktirilmagan');
            }
            const allowed = params.allowedGroupIds ?? [];
            const isLeaderOfGroup = booking.student.group?.leaderId === user.sub;
            if (user.role === UserRole.GROUP_LEADER && !isLeaderOfGroup && !allowed.includes(groupId)) {
                throw new ForbiddenException('Faqat o‘z guruhingizdagi o‘quvchini almashtira olasiz');
            }
        }

        if (dto.newStudentId === booking.studentId) {
            return {
                ok: true,
                bookingId: booking.id,
                studentId: booking.studentId,
                unchanged: true,
            };
        }

        const newStudent = await this.prisma.student.findFirst({
            where: {
                id: dto.newStudentId,
                organizationId,
                status: { in: [StudentStatus.ACTIVE, StudentStatus.ENROLLED] },
                ...(params.requireSameGroup && booking.student.groupId
                    ? { groupId: booking.student.groupId }
                    : {}),
                ...(params.mode === 'group_leader' && params.allowedGroupIds?.length
                    ? { groupId: { in: params.allowedGroupIds } }
                    : {}),
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                userId: true,
                groupId: true,
                group: { select: { id: true, name: true } },
            },
        });
        if (!newStudent)
            throw new NotFoundException('O‘quvchi topilmadi, faol emas yoki boshqa guruhda');
        await assertStudentsCanBeScheduled(this.prisma, [newStudent.id]);

        if (params.requireSameGroup && booking.student.groupId && newStudent.groupId !== booking.student.groupId) {
            throw new BadRequestException('Faqat shu guruhdagi o‘quvchini qo‘yish mumkin');
        }

        const conflict = await this.prisma.lessonBooking.findFirst({
            where: {
                organizationId,
                studentId: dto.newStudentId,
                id: { not: booking.id },
                status: { in: ['PENDING', 'CONFIRMED'] },
                startAt: { lt: booking.endAt },
                endAt: { gt: booking.startAt },
            },
            select: { id: true, startAt: true },
        });
        if (conflict) {
            throw new BadRequestException(
                'Bu o‘quvchi shu vaqtda boshqa amaliy darsga band',
            );
        }

        const sameSession = await this.prisma.lessonBooking.findFirst({
            where: {
                organizationId,
                id: { not: booking.id },
                studentId: dto.newStudentId,
                instructorId: booking.instructorId,
                vehicleId: booking.vehicleId,
                startAt: booking.startAt,
                endAt: booking.endAt,
                status: { in: ['PENDING', 'CONFIRMED'] },
            },
            select: { id: true },
        });
        if (sameSession) {
            throw new BadRequestException('Bu o‘quvchi allaqachon shu mashinada');
        }

        const prevName = this.fullName(booking.student);
        const updated = await this.prisma.$transaction(async (tx) => {
            const next = await tx.lessonBooking.update({
                where: { id: booking.id },
                data: {
                    studentId: dto.newStudentId,
                    departureClearedAt: null,
                    departureClearedById: null,
                },
                include: {
                    student: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            phone: true,
                            userId: true,
                            group: { select: { id: true, name: true } },
                        },
                    },
                },
            });
            if (booking.scheduleId) {
                await tx.attendance.deleteMany({
                    where: {
                        scheduleId: booking.scheduleId,
                        studentId: booking.studentId,
                    },
                });
                await tx.schedule.update({
                    where: { id: booking.scheduleId },
                    data: { studentId: dto.newStudentId },
                });
            }
            return next;
        });

        const nextName = this.fullName(updated.student);
        const actorLabel = params.mode === 'group_leader' ? 'guruh rahbari' : 'mexanik';
        const kind = params.mode === 'group_leader' ? 'group_leader_student_swapped' : 'mechanic_student_swapped';
        const when = booking.startAt.toLocaleString('uz-UZ', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        });
        const plate = booking.vehicle?.plateNumber ?? '—';

        await this.addVehicleHistory({
            organizationId,
            vehicleId: booking.vehicleId,
            userId: user.sub,
            message: `${prevName} → ${nextName} (${actorLabel} almashtirdi)`,
            metadata: {
                kind,
                bookingId: updated.id,
                previousStudentId: booking.studentId,
                newStudentId: dto.newStudentId,
            },
        });

        const notifyIds = new Set<string>();
        if (booking.instructorId)
            notifyIds.add(booking.instructorId);
        if (updated.student.userId)
            notifyIds.add(updated.student.userId);
        if (booking.student.userId)
            notifyIds.add(booking.student.userId);
        const staff = await this.prisma.user.findMany({
            where: {
                organizationId,
                isActive: true,
                role: { in: [UserRole.MECHANIC, UserRole.DIRECTOR, UserRole.MODERATOR] },
            },
            select: { id: true },
        });
        for (const s of staff)
            notifyIds.add(s.id);
        notifyIds.delete(user.sub);

        await this.inAppNotifications.notifyUsers({
            organizationId,
            userIds: [...notifyIds],
            title: 'Amaliy darsda o‘quvchi almashtirildi',
            body: `${prevName} o‘rniga ${nextName} · ${when} · ${plate}`,
            type: AppNotificationType.LESSON_REMINDER,
            payload: {
                href: '/schedules',
                kind,
                bookingId: updated.id,
                previousStudentId: booking.studentId,
                newStudentId: dto.newStudentId,
                vehicleId: booking.vehicleId,
                startAt: booking.startAt.toISOString(),
            },
        });

        return {
            ok: true,
            bookingId: updated.id,
            previousStudentId: booking.studentId,
            previousStudentName: prevName,
            student: updated.student,
            departureCleared: false,
            scheduleUpdated: !!booking.scheduleId,
        };
    }

    async mechanicSwapStudent(
        organizationId: string,
        dto: MechanicSwapStudentDto,
        user: JwtPayload,
    ) {
        this.access.assertOrgAccess(user, organizationId);
        this.assertMechanicDepartureAccess(user);
        return this.swapPracticalStudent({
            organizationId,
            dto,
            user,
            mode: 'mechanic',
            onlyBeforeStart: false,
        });
    }

    async groupLeaderSwapStudent(
        organizationId: string,
        dto: MechanicSwapStudentDto,
        user: JwtPayload,
    ) {
        this.access.assertOrgAccess(user, organizationId);
        const role = user.role as UserRole;
        let allowedGroupIds: string[] | undefined;
        if (role === UserRole.GROUP_LEADER) {
            allowedGroupIds = await this.leaderGroupIds(organizationId, user.sub);
            if (!allowedGroupIds.length) {
                throw new ForbiddenException('Sizga biriktirilgan guruh yo‘q');
            }
        }
        return this.swapPracticalStudent({
            organizationId,
            dto,
            user,
            mode: 'group_leader',
            requireSameGroup: role === UserRole.GROUP_LEADER,
            allowedGroupIds,
            onlyBeforeStart: true,
        });
    }

    async getGroupLeaderSwaps(
        organizationId: string,
        query: MechanicDeparturesQueryDto,
        user: JwtPayload,
    ) {
        this.access.assertOrgAccess(user, organizationId);
        const role = user.role as UserRole;
        let groupIds: string[] | undefined;
        if (role === UserRole.GROUP_LEADER) {
            groupIds = await this.leaderGroupIds(organizationId, user.sub);
            if (!groupIds.length) {
                return { date: query.date ?? null, sessions: [], swapCandidates: [] };
            }
        }

        const day = query.date ? new Date(query.date) : new Date();
        if (!Number.isFinite(day.getTime())) {
            throw new BadRequestException('Sana noto‘g‘ri');
        }
        day.setHours(0, 0, 0, 0);
        const dayEnd = new Date(day);
        dayEnd.setHours(23, 59, 59, 999);
        const now = new Date();

        const bookings = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId,
                status: { in: ['PENDING', 'CONFIRMED'] },
                startAt: { gte: day, lt: dayEnd, gt: now },
                student: groupIds?.length ? { groupId: { in: groupIds } } : undefined,
            },
            include: {
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        phone: true,
                        groupId: true,
                        group: { select: { id: true, name: true } },
                    },
                },
                instructor: { select: { id: true, firstName: true, lastName: true } },
                vehicle: { select: { id: true, plateNumber: true, model: true } },
            },
            orderBy: { startAt: 'asc' },
        });

        type Sess = {
            key: string;
            startAt: Date;
            endAt: Date;
            instructor: (typeof bookings)[number]['instructor'];
            vehicle: (typeof bookings)[number]['vehicle'];
            students: Array<(typeof bookings)[number]['student'] & { bookingId: string; groupId: string | null }>;
        };
        const map = new Map<string, Sess>();
        for (const b of bookings) {
            const key = `${b.instructorId}|${b.vehicleId}|${b.startAt.toISOString()}|${b.endAt.toISOString()}`;
            let s = map.get(key);
            if (!s) {
                s = {
                    key,
                    startAt: b.startAt,
                    endAt: b.endAt,
                    instructor: b.instructor,
                    vehicle: b.vehicle,
                    students: [],
                };
                map.set(key, s);
            }
            s.students.push({
                ...b.student,
                bookingId: b.id,
                groupId: b.student.groupId,
            });
        }

        const swapCandidates = await this.prisma.student.findMany({
            where: {
                organizationId,
                status: { in: [StudentStatus.ACTIVE, StudentStatus.ENROLLED] },
                ...(groupIds?.length ? { groupId: { in: groupIds } } : {}),
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                group: { select: { id: true, name: true } },
            },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
            take: 500,
        });

        return {
            date: day.toISOString().slice(0, 10),
            sessions: [...map.values()].map((s) => ({
                key: s.key,
                startAt: s.startAt.toISOString(),
                endAt: s.endAt.toISOString(),
                instructor: s.instructor,
                vehicle: s.vehicle,
                students: s.students,
                canSwap: s.startAt > now,
            })),
            swapCandidates,
        };
    }

    async mechanicClearDeparture(
        organizationId: string,
        dto: MechanicClearDepartureDto,
        user: JwtPayload,
    ) {
        this.access.assertOrgAccess(user, organizationId);
        this.assertMechanicDepartureAccess(user);

        const uniqueIds = [...new Set(dto.bookingIds.filter(Boolean))];
        const bookings = await this.prisma.lessonBooking.findMany({
            where: { id: { in: uniqueIds }, organizationId },
            select: {
                id: true,
                endAt: true,
                startAt: true,
                instructorId: true,
                vehicleId: true,
                routeId: true,
                practiceAreaId: true,
            },
        });
        if (!bookings.length)
            throw new NotFoundException('Mashg‘ulot topilmadi');
        if (bookings.some((b) => b.endAt < new Date())) {
            throw new BadRequestException('Tugagan darsga ruxsat berib bo‘lmaydi');
        }

        // Expand to full session peers if caller sent partial ids
        const seed = bookings[0];
        const sessionBookings = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId,
                instructorId: seed.instructorId,
                vehicleId: seed.vehicleId,
                routeId: seed.routeId,
                practiceAreaId: seed.practiceAreaId,
                startAt: seed.startAt,
                endAt: seed.endAt,
                status: { in: ['PENDING', 'CONFIRMED'] },
            },
            select: { id: true },
        });
        const ids = sessionBookings.map((b) => b.id);
        const now = new Date();
        await this.prisma.lessonBooking.updateMany({
            where: { id: { in: ids }, organizationId },
            data: {
                departureClearedAt: now,
                departureClearedById: user.sub,
                status: 'CONFIRMED',
            },
        });
        const detailedSession = await this.prisma.lessonBooking.findMany({
            where: { id: { in: ids }, organizationId },
            select: {
                id: true,
                studentId: true,
                vehicleId: true,
                startAt: true,
                endAt: true,
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        phone: true,
                        group: { select: { id: true, name: true } },
                    },
                },
                vehicle: { select: { plateNumber: true } },
            },
        });
        const officePresence = await this.getOfficePresence(organizationId);
        const assignedInOffice = detailedSession
            .filter((row) => officePresence.has(row.studentId))
            .map((row) => ({
            id: row.student.id,
            firstName: row.student.firstName,
            lastName: row.student.lastName,
        }));
        const sessionStudentIds = new Set(detailedSession.map((row) => row.studentId));
        const extraOfficeStudents = [...officePresence.values()]
            .filter((row) => !sessionStudentIds.has(row.id))
            .slice(0, 6);
        const plate = detailedSession[0]?.vehicle?.plateNumber ?? 'Mashina';
        await this.addVehicleHistory({
            organizationId,
            vehicleId: seed.vehicleId,
            userId: user.sub,
            message: `${plate} uchun chiqishga ruxsat berildi`,
            metadata: {
                kind: 'mechanic_departure_cleared',
                bookingIds: ids,
                assignedCount: detailedSession.length,
            },
        });
        if (assignedInOffice.length) {
            const names = assignedInOffice.map((s) => this.fullName(s)).join(', ');
            await this.addVehicleHistory({
                organizationId,
                vehicleId: seed.vehicleId,
                userId: user.sub,
                message: `${names} ofis hududida qolgan`,
                metadata: {
                    kind: 'mechanic_missing_assigned_student',
                    bookingIds: ids,
                    studentIds: assignedInOffice.map((s) => s.id),
                },
            });
            await this.notifyMechanicAlert({
                organizationId,
                vehicleId: seed.vehicleId,
                title: 'O‘quvchi ofisda qoldi',
                body: `${plate}: ${names} mashinaga belgilangani bilan ofis hududida qolgan.`,
                payload: {
                    bookingIds: ids,
                    studentIds: assignedInOffice.map((s) => s.id),
                },
            });
        }
        if (extraOfficeStudents.length) {
            const names = extraOfficeStudents.map((s) => this.fullName(s)).join(', ');
            await this.addVehicleHistory({
                organizationId,
                vehicleId: seed.vehicleId,
                userId: user.sub,
                message: `${names} bu mashinaga belgilanmagan, lekin ofisda bor`,
                metadata: {
                    kind: 'mechanic_unassigned_student_available',
                    bookingIds: ids,
                    studentIds: extraOfficeStudents.map((s) => s.id),
                },
            });
            await this.notifyMechanicAlert({
                organizationId,
                vehicleId: seed.vehicleId,
                title: 'Qo‘shimcha o‘quvchi bor',
                body: `${plate}: ${names} ofis hududida bor, lekin bu chiqishga belgilanmagan.`,
                payload: {
                    bookingIds: ids,
                    studentIds: extraOfficeStudents.map((s) => s.id),
                },
            });
        }

        return {
            ok: true,
            cleared: ids.length,
            bookingIds: ids,
            departureClearedAt: now.toISOString(),
            assignedInOffice,
            extraOfficeStudents: extraOfficeStudents.map((s) => ({
                id: s.id,
                firstName: s.firstName,
                lastName: s.lastName,
                phone: s.phone,
                group: s.group,
                distanceMeters: s.distanceMeters,
                recordedAt: s.recordedAt?.toISOString() ?? null,
            })),
        };
    }
}
