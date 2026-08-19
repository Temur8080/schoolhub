import { BadRequestException, ForbiddenException, Injectable, NotFoundException, } from '@nestjs/common';
import { AttendanceStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { ConfirmNearbyDto, SetStudentLocationSharingDto, StudentLocationDto, } from './locations.dto';
import { StudentLocationRealtimeService } from './student-location-realtime.service';

const GEOFENCE_RADIUS_M = 150;
const LESSON_TRACK_BEFORE_MS = 30 * 60 * 1000;
const LATE_AFTER_MS = 10 * 60 * 1000;
const GPS_FRESH_SEC = 90;
const GPS_STALE_SEC = 300;

@Injectable()
export class LocationsService {
    constructor(
        private prisma: PrismaService,
        private realtime: StudentLocationRealtimeService,
    ) { }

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

    private lessonWindow(now = new Date()) {
        return {
            startAt: { lte: new Date(now.getTime() + LESSON_TRACK_BEFORE_MS) },
            endAt: { gte: now },
        };
    }

    private async findStudentGpsSession(studentId: string, organizationId: string, now = new Date()) {
        const booking = await this.prisma.lessonBooking.findFirst({
            where: {
                studentId,
                organizationId,
                status: { in: ['PENDING', 'CONFIRMED'] },
                ...this.lessonWindow(now),
            },
            select: {
                id: true,
                scheduleId: true,
                startAt: true,
                endAt: true,
                instructorId: true,
                vehicleId: true,
                vehicle: {
                    select: { id: true, plateNumber: true, brand: true, model: true },
                },
                instructor: {
                    select: { id: true, firstName: true, lastName: true },
                },
                student: {
                    select: { firstName: true, lastName: true },
                },
            },
            orderBy: { startAt: 'asc' },
        });
        if (booking) {
            return {
                trackingRequired: true,
                reason: 'lesson' as const,
                bookingRow: booking,
                booking: {
                    id: booking.id,
                    scheduleId: booking.scheduleId,
                    startAt: booking.startAt,
                    endAt: booking.endAt,
                    instructor: booking.instructor,
                    vehicle: booking.vehicle,
                },
            };
        }
        const student = await this.prisma.student.findUnique({
            where: { id: studentId },
            select: { groupId: true },
        });
        const theory = student?.groupId
            ? await this.prisma.schedule.findFirst({
                where: {
                    groupId: student.groupId,
                    lessonType: 'THEORY',
                    ...this.lessonWindow(now),
                },
                select: { id: true, startAt: true, endAt: true },
                orderBy: { startAt: 'asc' },
            })
            : null;
        if (theory) {
            return {
                trackingRequired: true,
                reason: 'theory' as const,
                bookingRow: null,
                booking: {
                    id: theory.id,
                    scheduleId: theory.id,
                    startAt: theory.startAt,
                    endAt: theory.endAt,
                    instructor: null,
                    vehicle: null,
                },
            };
        }
        return {
            trackingRequired: false,
            reason: 'off' as const,
            bookingRow: null,
            booking: null,
        };
    }
    private requireStudent(user: JwtPayload) {
        if (!user.studentId || !user.organizationId) {
            throw new ForbiddenException('O‘quvchi profili topilmadi');
        }
        return {
            studentId: user.studentId,
            organizationId: user.organizationId,
        };
    }
    async getStudentSharing(user: JwtPayload) {
        const identity = this.requireStudent(user);
        const state = await this.prisma.studentLiveLocation.findUnique({
            where: { studentId: identity.studentId },
            select: {
                sharingEnabled: true,
                recordedAt: true,
                updatedAt: true,
            },
        });
        return {
            sharingEnabled: state?.sharingEnabled ?? false,
            recordedAt: state?.recordedAt ?? null,
            updatedAt: state?.updatedAt ?? null,
        };
    }
    async setStudentSharing(user: JwtPayload, dto: SetStudentLocationSharingDto) {
        const identity = this.requireStudent(user);
        return this.prisma.studentLiveLocation.upsert({
            where: { studentId: identity.studentId },
            create: {
                ...identity,
                sharingEnabled: dto.enabled !== false,
            },
            update: { sharingEnabled: dto.enabled !== false },
            select: { sharingEnabled: true, updatedAt: true },
        });
    }
    async getStudentLessonTracking(user: JwtPayload) {
        const identity = this.requireStudent(user);
        const now = new Date();
        const session = await this.findStudentGpsSession(identity.studentId, identity.organizationId, now);
        return {
            active: session.trackingRequired,
            trackingRequired: session.trackingRequired,
            intervalSeconds: session.trackingRequired ? 10 : 60,
            reason: session.reason,
            booking: session.booking,
            serverTime: now,
        };
    }

    async updateStudentLocation(user: JwtPayload, dto: StudentLocationDto) {
        const identity = this.requireStudent(user);
        if (dto.isMocked) {
            throw new BadRequestException('Soxta GPS joylashuvi qabul qilinmaydi');
        }
        const recordedAt = dto.recordedAt ? new Date(dto.recordedAt) : new Date();
        const nowMs = Date.now();
        if (!Number.isFinite(recordedAt.getTime()) ||
            recordedAt.getTime() > nowMs + 2 * 60 * 1000 ||
            recordedAt.getTime() < nowMs - 24 * 60 * 60 * 1000) {
            throw new BadRequestException('Joylashuv vaqti noto‘g‘ri');
        }
        const now = new Date();
        const session = await this.findStudentGpsSession(identity.studentId, identity.organizationId, now);
        if (!session.trackingRequired) {
            throw new ForbiddenException('GPS faqat dars vaqtida yoqiladi');
        }
        const activeBooking = session.bookingRow;
        const lessonTracking = true;
        await this.prisma.studentLiveLocation.upsert({
            where: { studentId: identity.studentId },
            create: {
                studentId: identity.studentId,
                organizationId: identity.organizationId,
                sharingEnabled: true,
                lat: dto.lat,
                lng: dto.lng,
                accuracyMeters: dto.accuracyMeters,
                recordedAt,
            },
            update: {
                lat: dto.lat,
                lng: dto.lng,
                accuracyMeters: dto.accuracyMeters,
                recordedAt,
            },
        });
        try {
            await this.applyOfficeLessonAttendance({
                organizationId: identity.organizationId,
                studentId: identity.studentId,
                userId: user.sub,
                lat: dto.lat,
                lng: dto.lng,
                accuracyMeters: dto.accuracyMeters,
                recordedAt,
            });
        }
        catch {
        }
        let attendance: {
            status: AttendanceStatus | null;
            distanceMeters: number | null;
            trackStatus: 'NEARBY' | 'FAR' | 'NO_GPS';
        } | null = null;
        if (activeBooking) {
            const evaluated = await this.evaluateAndMaybeMarkAttendance({
                organizationId: identity.organizationId,
                studentId: identity.studentId,
                booking: activeBooking,
                lat: dto.lat,
                lng: dto.lng,
                accuracyMeters: dto.accuracyMeters,
                recordedAt,
                autoMark: true,
            });
            attendance = evaluated;
            this.realtime.emit({
                type: 'student_gps',
                organizationId: identity.organizationId,
                instructorId: activeBooking.instructorId,
                studentId: identity.studentId,
                scheduleId: activeBooking.scheduleId,
                bookingId: activeBooking.id,
                lat: dto.lat,
                lng: dto.lng,
                accuracyMeters: dto.accuracyMeters,
                recordedAt: recordedAt.toISOString(),
                distanceMeters: evaluated.distanceMeters,
                trackStatus: evaluated.trackStatus,
                attendanceStatus: evaluated.status,
                firstName: activeBooking.student.firstName,
                lastName: activeBooking.student.lastName,
            });
        }
        return {
            ok: true,
            recordedAt,
            lessonTracking,
            attendance,
        };
    }

    private async resolveGeofenceCenter(instructorId: string, vehicleId: string | null) {
        const [instructorLoc, vehicle] = await Promise.all([
            this.prisma.instructorLiveLocation.findUnique({
                where: { userId: instructorId },
                select: { lat: true, lng: true, updatedAt: true },
            }),
            vehicleId
                ? this.prisma.vehicle.findUnique({
                    where: { id: vehicleId },
                    select: {
                        gpsDevice: {
                            select: { lastLat: true, lastLng: true, lastSeenAt: true },
                        },
                    },
                })
                : Promise.resolve(null),
        ]);
        const instructorFresh =
            instructorLoc?.updatedAt &&
            Date.now() - instructorLoc.updatedAt.getTime() <= GPS_STALE_SEC * 1000;
        if (instructorFresh && instructorLoc.lat != null && instructorLoc.lng != null) {
            return {
                lat: instructorLoc.lat,
                lng: instructorLoc.lng,
                source: 'instructor' as const,
                recordedAt: instructorLoc.updatedAt,
            };
        }
        const gps = vehicle?.gpsDevice;
        const vehicleFresh =
            gps?.lastSeenAt && Date.now() - gps.lastSeenAt.getTime() <= GPS_STALE_SEC * 1000;
        if (vehicleFresh && gps?.lastLat != null && gps.lastLng != null) {
            return {
                lat: gps.lastLat,
                lng: gps.lastLng,
                source: 'vehicle' as const,
                recordedAt: gps.lastSeenAt,
            };
        }
        if (instructorLoc?.lat != null && instructorLoc.lng != null) {
            return {
                lat: instructorLoc.lat,
                lng: instructorLoc.lng,
                source: 'instructor' as const,
                recordedAt: instructorLoc.updatedAt,
            };
        }
        return null;
    }

    private async evaluateAndMaybeMarkAttendance(input: {
        organizationId: string;
        studentId: string;
        booking: {
            id: string;
            scheduleId: string | null;
            instructorId: string;
            startAt: Date;
            endAt: Date;
            vehicleId: string | null;
        };
        lat: number;
        lng: number;
        accuracyMeters?: number;
        recordedAt: Date;
        autoMark: boolean;
    }) {
        const center = await this.resolveGeofenceCenter(
            input.booking.instructorId,
            input.booking.vehicleId,
        );
        if (!center) {
            return {
                status: null as AttendanceStatus | null,
                distanceMeters: null as number | null,
                trackStatus: 'NO_GPS' as const,
            };
        }
        const distanceMeters = this.distanceMeters(
            input.lat,
            input.lng,
            center.lat,
            center.lng,
        );
        const accuracyOk =
            input.accuracyMeters == null || input.accuracyMeters <= 80;
        const nearby =
            distanceMeters <= GEOFENCE_RADIUS_M && accuracyOk;
        const trackStatus: 'NEARBY' | 'FAR' = nearby ? 'NEARBY' : 'FAR';
        if (!input.autoMark || !nearby || !input.booking.scheduleId) {
            const existing = input.booking.scheduleId
                ? await this.prisma.attendance.findUnique({
                    where: {
                        scheduleId_studentId: {
                            scheduleId: input.booking.scheduleId,
                            studentId: input.studentId,
                        },
                    },
                    select: { status: true },
                })
                : null;
            return {
                status: existing?.status ?? null,
                distanceMeters: Math.round(distanceMeters),
                trackStatus,
            };
        }
        const existing = await this.prisma.attendance.findUnique({
            where: {
                scheduleId_studentId: {
                    scheduleId: input.booking.scheduleId,
                    studentId: input.studentId,
                },
            },
            select: { status: true, notes: true, checkedInAt: true },
        });
        if (existing && (existing.status === 'ABSENT' || existing.status === 'EXCUSED')) {
            return {
                status: existing.status,
                distanceMeters: Math.round(distanceMeters),
                trackStatus,
            };
        }
        if (existing?.checkedInAt) {
            return {
                status: existing.status,
                distanceMeters: Math.round(distanceMeters),
                trackStatus,
            };
        }
        const late =
            Date.now() > input.booking.startAt.getTime() + LATE_AFTER_MS;
        const status: AttendanceStatus = late ? 'LATE' : 'PRESENT';
        const marked = await this.prisma.attendance.upsert({
            where: {
                scheduleId_studentId: {
                    scheduleId: input.booking.scheduleId,
                    studentId: input.studentId,
                },
            },
            create: {
                scheduleId: input.booking.scheduleId,
                studentId: input.studentId,
                status,
                gpsLat: input.lat,
                gpsLng: input.lng,
                checkedInAt: input.recordedAt,
                notes: `GPS geofence (${Math.round(distanceMeters)} m)`,
            },
            update: {
                status,
                gpsLat: input.lat,
                gpsLng: input.lng,
                checkedInAt: input.recordedAt,
                notes: `GPS geofence (${Math.round(distanceMeters)} m)`,
                markedAt: new Date(),
            },
        });
        this.realtime.emit({
            type: 'attendance',
            organizationId: input.organizationId,
            instructorId: input.booking.instructorId,
            studentId: input.studentId,
            scheduleId: input.booking.scheduleId,
            bookingId: input.booking.id,
            distanceMeters: Math.round(distanceMeters),
            trackStatus,
            attendanceStatus: marked.status,
        });
        return {
            status: marked.status,
            distanceMeters: Math.round(distanceMeters),
            trackStatus,
        };
    }

    private async applyOfficeLessonAttendance(input: {
        organizationId: string;
        studentId: string;
        userId: string;
        lat: number;
        lng: number;
        accuracyMeters?: number;
        recordedAt: Date;
    }) {
        const office = await this.prisma.staffWorkSchedule.findFirst({
            where: {
                organizationId: input.organizationId,
                isActive: true,
            },
            orderBy: { updatedAt: 'desc' },
            select: {
                locationLat: true,
                locationLng: true,
                radiusMeters: true,
            },
        });
        if (office?.locationLat == null || office?.locationLng == null)
            return;
        const radius = Math.max(office.radiusMeters ?? 10, 25);
        const distanceMeters = this.distanceMeters(
            input.lat,
            input.lng,
            office.locationLat,
            office.locationLng,
        );
        const accuracyOk =
            input.accuracyMeters == null || input.accuracyMeters <= 80;
        const inside = distanceMeters <= radius && accuracyOk;
        const now = input.recordedAt;
        const window = {
            startAt: { lte: new Date(now.getTime() + 30 * 60 * 1000) },
            endAt: { gte: new Date(now.getTime() - 60 * 60 * 1000) },
        };
        const student = await this.prisma.student.findUnique({
            where: { id: input.studentId },
            select: { groupId: true },
        });
        const [practical, theory] = await Promise.all([
            this.prisma.lessonBooking.findMany({
                where: {
                    studentId: input.studentId,
                    organizationId: input.organizationId,
                    status: { not: 'CANCELLED' },
                    scheduleId: { not: null },
                    ...window,
                },
                select: { scheduleId: true },
            }),
            student?.groupId
                ? this.prisma.schedule.findMany({
                    where: {
                        groupId: student.groupId,
                        lessonType: 'THEORY',
                        ...window,
                    },
                    select: { id: true },
                })
                : Promise.resolve([]),
        ]);
        const scheduleIds = [
            ...practical.map((row) => row.scheduleId).filter((id): id is string => !!id),
            ...theory.map((row) => row.id),
        ];
        const uniqueIds = [...new Set(scheduleIds)];
        if (!uniqueIds.length)
            return;
        const notes = `Ofis GPS (${Math.round(distanceMeters)} m)`;
        await Promise.all(uniqueIds.map(async (scheduleId) => {
            const existing = await this.prisma.attendance.findUnique({
                where: {
                    scheduleId_studentId: {
                        scheduleId,
                        studentId: input.studentId,
                    },
                },
                select: {
                    status: true,
                    checkedInAt: true,
                    checkedOutAt: true,
                },
            });
            if (existing && (existing.status === 'ABSENT' || existing.status === 'EXCUSED')) {
                return;
            }
            if (inside) {
                if (!existing) {
                    await this.prisma.attendance.create({
                        data: {
                            scheduleId,
                            studentId: input.studentId,
                            status: 'PRESENT',
                            markedById: input.userId,
                            checkedInAt: now,
                            gpsLat: input.lat,
                            gpsLng: input.lng,
                            notes,
                        },
                    });
                    return;
                }
                await this.prisma.attendance.update({
                    where: {
                        scheduleId_studentId: {
                            scheduleId,
                            studentId: input.studentId,
                        },
                    },
                    data: {
                        status: existing.checkedInAt ? existing.status : 'PRESENT',
                        markedById: input.userId,
                        checkedInAt: existing.checkedInAt ?? now,
                        checkedOutAt: null,
                        gpsLat: input.lat,
                        gpsLng: input.lng,
                        notes,
                        markedAt: now,
                    },
                });
                return;
            }
            if (!existing?.checkedInAt)
                return;
            await this.prisma.attendance.update({
                where: {
                    scheduleId_studentId: {
                        scheduleId,
                        studentId: input.studentId,
                    },
                },
                data: {
                    checkedOutAt: now,
                    markedById: input.userId,
                    gpsLat: input.lat,
                    gpsLng: input.lng,
                    notes,
                    markedAt: now,
                },
            });
        }));
    }

    async getInstructorLiveLesson(user: JwtPayload) {
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        if (user.role !== UserRole.INSTRUCTOR &&
            user.role !== UserRole.DIRECTOR &&
            user.role !== UserRole.MODERATOR) {
            throw new ForbiddenException('Faqat instruktor uchun');
        }
        const now = new Date();
        const bookings = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId: user.organizationId,
                instructorId: user.sub,
                status: { in: ['PENDING', 'CONFIRMED'] },
                ...this.lessonWindow(now),
            },
            include: {
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        phone: true,
                        liveLocation: true,
                    },
                },
                vehicle: {
                    select: {
                        id: true,
                        plateNumber: true,
                        brand: true,
                        model: true,
                        gpsDevice: {
                            select: {
                                lastLat: true,
                                lastLng: true,
                                lastSeenAt: true,
                            },
                        },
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
                                markedAt: true,
                                notes: true,
                            },
                        },
                    },
                },
            },
            orderBy: { startAt: 'asc' },
        });
        if (bookings.length === 0) {
            return {
                active: false,
                serverTime: now,
                geofenceRadiusMeters: GEOFENCE_RADIUS_M,
                center: null,
                session: null,
                students: [] as unknown[],
            };
        }
        const effectiveInstructorId = user.sub;
        const center = await this.resolveGeofenceCenter(
            effectiveInstructorId,
            bookings[0]?.vehicleId ?? null,
        );
        const students = bookings.map((booking) => {
            const phone = booking.student.liveLocation;
            const att = booking.schedule?.attendances?.find(
                (a) => a.studentId === booking.studentId,
            );
            const hasCoords =
                phone?.lat != null &&
                phone?.lng != null &&
                phone.recordedAt != null;
            const age = phone?.recordedAt
                ? Math.max(0, Math.floor((Date.now() - phone.recordedAt.getTime()) / 1000))
                : null;
            const gpsFresh = age != null && age <= GPS_FRESH_SEC;
            const gpsStale = age != null && age <= GPS_STALE_SEC;
            let distanceMeters: number | null = null;
            let trackStatus: 'NEARBY' | 'FAR' | 'NO_GPS' | 'STALE' = 'NO_GPS';
            if (hasCoords && center && gpsFresh) {
                distanceMeters = Math.round(
                    this.distanceMeters(phone!.lat!, phone!.lng!, center.lat, center.lng),
                );
                trackStatus =
                    distanceMeters <= GEOFENCE_RADIUS_M ? 'NEARBY' : 'FAR';
            }
            else if (hasCoords && gpsStale) {
                trackStatus = 'STALE';
                if (center) {
                    distanceMeters = Math.round(
                        this.distanceMeters(phone!.lat!, phone!.lng!, center.lat, center.lng),
                    );
                }
            }
            return {
                bookingId: booking.id,
                scheduleId: booking.scheduleId,
                studentId: booking.student.id,
                firstName: booking.student.firstName,
                lastName: booking.student.lastName,
                phone: booking.student.phone,
                startAt: booking.startAt,
                endAt: booking.endAt,
                attendanceStatus: att?.status ?? null,
                checkedInAt: att?.checkedInAt ?? null,
                trackStatus,
                distanceMeters,
                location: hasCoords
                    ? {
                        lat: phone!.lat,
                        lng: phone!.lng,
                        accuracyMeters: phone!.accuracyMeters,
                        recordedAt: phone!.recordedAt,
                        ...this.freshness(phone!.recordedAt, GPS_FRESH_SEC, GPS_STALE_SEC),
                    }
                    : {
                        status: phone?.sharingEnabled ? 'NEVER' : 'OFF',
                        ageSeconds: null,
                    },
            };
        });
        const nearbyCount = students.filter((s) => s.trackStatus === 'NEARBY').length;
        const presentCount = students.filter(
            (s) => s.attendanceStatus === 'PRESENT' || s.attendanceStatus === 'LATE',
        ).length;
        return {
            active: true,
            serverTime: now,
            geofenceRadiusMeters: GEOFENCE_RADIUS_M,
            center: center
                ? {
                    lat: center.lat,
                    lng: center.lng,
                    source: center.source,
                    recordedAt: center.recordedAt,
                }
                : null,
            session: {
                instructorId: effectiveInstructorId,
                startAt: bookings[0].startAt,
                endAt: bookings[0].endAt,
                vehicle: bookings[0].vehicle
                    ? {
                        id: bookings[0].vehicle.id,
                        plateNumber: bookings[0].vehicle.plateNumber,
                        brand: bookings[0].vehicle.brand,
                        model: bookings[0].vehicle.model,
                    }
                    : null,
                studentCount: students.length,
                nearbyCount,
                presentCount,
            },
            students,
        };
    }

    async confirmNearbyStudents(user: JwtPayload, dto: ConfirmNearbyDto) {
        const live = await this.getInstructorLiveLesson(user);
        if (!live.active) {
            throw new BadRequestException('Faol dars yo‘q');
        }
        const filterIds = dto.studentIds?.length
            ? new Set(dto.studentIds)
            : null;
        const targets = (live.students as Array<{
            studentId: string;
            scheduleId: string | null;
            trackStatus: string;
            attendanceStatus: string | null;
            location: { lat?: number | null; lng?: number | null };
            distanceMeters: number | null;
        }>).filter((s) => {
            if (filterIds && !filterIds.has(s.studentId))
                return false;
            if (s.trackStatus !== 'NEARBY')
                return false;
            if (!s.scheduleId)
                return false;
            if (s.attendanceStatus === 'PRESENT' || s.attendanceStatus === 'ABSENT' || s.attendanceStatus === 'EXCUSED')
                return false;
            return true;
        });
        let marked = 0;
        for (const s of targets) {
            await this.prisma.attendance.upsert({
                where: {
                    scheduleId_studentId: {
                        scheduleId: s.scheduleId!,
                        studentId: s.studentId,
                    },
                },
                create: {
                    scheduleId: s.scheduleId!,
                    studentId: s.studentId,
                    status: 'PRESENT',
                    markedById: user.sub,
                    gpsLat: s.location.lat ?? undefined,
                    gpsLng: s.location.lng ?? undefined,
                    checkedInAt: new Date(),
                    notes: s.distanceMeters != null
                        ? `Instruktor tasdiqladi (${s.distanceMeters} m)`
                        : 'Instruktor tasdiqladi',
                },
                update: {
                    status: 'PRESENT',
                    markedById: user.sub,
                    gpsLat: s.location.lat ?? undefined,
                    gpsLng: s.location.lng ?? undefined,
                    checkedInAt: new Date(),
                    notes: s.distanceMeters != null
                        ? `Instruktor tasdiqladi (${s.distanceMeters} m)`
                        : 'Instruktor tasdiqladi',
                    markedAt: new Date(),
                },
            });
            marked++;
            this.realtime.emit({
                type: 'attendance',
                organizationId: user.organizationId!,
                instructorId: user.sub,
                studentId: s.studentId,
                scheduleId: s.scheduleId,
                trackStatus: 'NEARBY',
                attendanceStatus: 'PRESENT',
                distanceMeters: s.distanceMeters,
            });
        }
        return { marked, nearby: targets.length };
    }

    getInstructorLiveStream(user: JwtPayload) {
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        if (user.role !== UserRole.INSTRUCTOR &&
            user.role !== UserRole.DIRECTOR &&
            user.role !== UserRole.MODERATOR) {
            throw new ForbiddenException('Faqat instruktor uchun');
        }
        return this.realtime.streamAsSse(user.organizationId, user.sub);
    }
    private freshness(at: Date | null | undefined, freshSeconds: number, staleSeconds: number) {
        if (!at)
            return { status: 'NEVER', ageSeconds: null };
        const ageSeconds = Math.max(0, Math.floor((Date.now() - at.getTime()) / 1000));
        return {
            status: ageSeconds <= freshSeconds
                ? 'FRESH'
                : ageSeconds <= staleSeconds
                    ? 'STALE'
                    : 'OFFLINE',
            ageSeconds,
        };
    }
    async getLeaderLiveStudents(user: JwtPayload) {
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        const now = new Date();
        const [groups, activeBookings] = await Promise.all([
            this.prisma.group.findMany({
                where: {
                    organizationId: user.organizationId,
                    leaderId: user.sub,
                    isActive: true,
                },
                select: {
                    id: true,
                    name: true,
                    students: {
                        where: { status: { notIn: ['DROPPED', 'GRADUATED'] } },
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            status: true,
                            liveLocation: true,
                        },
                        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
                    },
                },
                orderBy: { name: 'asc' },
            }),
            this.prisma.lessonBooking.findMany({
                where: {
                    organizationId: user.organizationId,
                    status: { in: ['PENDING', 'CONFIRMED'] },
                    startAt: { lte: new Date(now.getTime() + 15 * 60 * 1000) },
                    endAt: { gte: new Date(now.getTime() - 15 * 60 * 1000) },
                    vehicleId: { not: null },
                    student: { group: { leaderId: user.sub } },
                },
                select: {
                    studentId: true,
                    startAt: true,
                    endAt: true,
                    instructor: {
                        select: { id: true, firstName: true, lastName: true },
                    },
                    vehicle: {
                        select: {
                            id: true,
                            plateNumber: true,
                            brand: true,
                            model: true,
                            gpsDevice: {
                                select: {
                                    lastLat: true,
                                    lastLng: true,
                                    lastSeenAt: true,
                                },
                            },
                        },
                    },
                },
            }),
        ]);
        const bookingByStudent = new Map(activeBookings.map((booking) => [booking.studentId, booking]));
        return {
            generatedAt: now,
            groups: groups.map((group) => ({
                id: group.id,
                name: group.name,
                students: group.students.map((student) => {
                    const phone = student.liveLocation;
                    const booking = bookingByStudent.get(student.id);
                    const gps = booking?.vehicle?.gpsDevice;
                    return {
                        id: student.id,
                        firstName: student.firstName,
                        lastName: student.lastName,
                        status: student.status,
                        phoneLocation: phone?.sharingEnabled && phone.lat != null && phone.lng != null
                            ? {
                                lat: phone.lat,
                                lng: phone.lng,
                                accuracyMeters: phone.accuracyMeters,
                                recordedAt: phone.recordedAt,
                                ...this.freshness(phone.recordedAt, 120, 900),
                            }
                            : {
                                status: phone?.sharingEnabled ? 'NEVER' : 'PAUSED',
                                ageSeconds: null,
                            },
                        vehicleLocation: booking?.vehicle &&
                            gps?.lastLat != null &&
                            gps.lastLng != null
                            ? {
                                lat: gps.lastLat,
                                lng: gps.lastLng,
                                recordedAt: gps.lastSeenAt,
                                ...this.freshness(gps.lastSeenAt, 60, 300),
                                vehicle: {
                                    id: booking.vehicle.id,
                                    plateNumber: booking.vehicle.plateNumber,
                                    brand: booking.vehicle.brand,
                                    model: booking.vehicle.model,
                                },
                                instructor: booking.instructor,
                                lesson: {
                                    startAt: booking.startAt,
                                    endAt: booking.endAt,
                                },
                            }
                            : null,
                    };
                }),
            })),
        };
    }
    async getLeaderToday(user: JwtPayload) {
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        const now = new Date();
        const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const endOfDay = new Date(startOfDay);
        endOfDay.setDate(endOfDay.getDate() + 1);
        const dayOfWeek = now.getDay();
        const [groups, workSchedules, weekSchedules, todayRecords, theorySchedules, bookings] = await Promise.all([
            this.prisma.group.findMany({
                where: {
                    organizationId: user.organizationId,
                    leaderId: user.sub,
                    isActive: true,
                },
                select: {
                    id: true,
                    name: true,
                    students: {
                        where: { status: { notIn: ['DROPPED', 'GRADUATED'] } },
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            phone: true,
                            status: true,
                            totalFee: true,
                            paidAmount: true,
                            liveLocation: true,
                        },
                        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
                    },
                },
                orderBy: { name: 'asc' },
            }),
            this.prisma.staffWorkSchedule.findMany({
                where: {
                    userId: user.sub,
                    isActive: true,
                    dayOfWeek,
                },
                orderBy: { startTime: 'asc' },
            }),
            this.prisma.staffWorkSchedule.findMany({
                where: { userId: user.sub, isActive: true },
                orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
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
                    userId: user.sub,
                    checkedAt: { gte: startOfDay, lt: endOfDay },
                },
                orderBy: { checkedAt: 'asc' },
                select: {
                    id: true,
                    checkType: true,
                    checkedAt: true,
                    scheduleId: true,
                },
            }),
            this.prisma.schedule.findMany({
                where: {
                    lessonType: 'THEORY',
                    group: {
                        leaderId: user.sub,
                        organizationId: user.organizationId,
                    },
                    startAt: { gte: startOfDay, lt: endOfDay },
                },
                include: {
                    attendances: {
                        select: {
                            studentId: true,
                            status: true,
                            markedAt: true,
                            checkedInAt: true,
                            checkedOutAt: true,
                        },
                    },
                    instructor: {
                        select: { id: true, firstName: true, lastName: true },
                    },
                    group: { select: { id: true, name: true } },
                },
                orderBy: { startAt: 'asc' },
            }),
            this.prisma.lessonBooking.findMany({
                where: {
                    organizationId: user.organizationId,
                    status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED'] },
                    startAt: { gte: startOfDay, lt: endOfDay },
                    student: { group: { leaderId: user.sub } },
                },
                include: {
                    instructor: {
                        select: { id: true, firstName: true, lastName: true },
                    },
                    vehicle: {
                        select: { id: true, plateNumber: true, brand: true, model: true },
                    },
                    trainingRoute: { select: { id: true, name: true } },
                    student: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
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
                                    markedAt: true,
                                    checkedInAt: true,
                                    checkedOutAt: true,
                                },
                            },
                        },
                    },
                },
                orderBy: { startAt: 'asc' },
            }),
        ]);
        const studentIds = groups.flatMap((g) => g.students.map((s) => s.id));
        const attendanceByStudent = new Map<string, {
            status: string;
            scheduleId: string;
            markedAt: Date | null;
            checkedInAt: Date | null;
            checkedOutAt: Date | null;
            lessonType: string;
        }>();
        for (const sch of theorySchedules) {
            for (const att of sch.attendances) {
                attendanceByStudent.set(att.studentId, {
                    status: att.status,
                    scheduleId: sch.id,
                    markedAt: att.markedAt,
                    checkedInAt: att.checkedInAt,
                    checkedOutAt: att.checkedOutAt,
                    lessonType: 'THEORY',
                });
            }
        }
        for (const booking of bookings) {
            const sch = booking.schedule;
            if (!sch)
                continue;
            for (const att of sch.attendances) {
                if (att.studentId !== booking.studentId)
                    continue;
                attendanceByStudent.set(att.studentId, {
                    status: att.status,
                    scheduleId: sch.id,
                    markedAt: att.markedAt,
                    checkedInAt: att.checkedInAt,
                    checkedOutAt: att.checkedOutAt,
                    lessonType: 'PRACTICAL',
                });
            }
        }
        const markableScheduleByStudent = new Map<string, string>();
        for (const sch of theorySchedules) {
            for (const g of groups) {
                if (g.id !== sch.groupId)
                    continue;
                for (const st of g.students) {
                    if (!markableScheduleByStudent.has(st.id)) {
                        markableScheduleByStudent.set(st.id, sch.id);
                    }
                }
            }
        }
        for (const booking of bookings) {
            if (booking.scheduleId) {
                markableScheduleByStudent.set(booking.studentId, booking.scheduleId);
            }
        }
        const inLessonNow = bookings.filter((b) => b.status !== 'COMPLETED' &&
            b.startAt.getTime() <= now.getTime() + 15 * 60 * 1000 &&
            b.endAt.getTime() >= now.getTime() - 15 * 60 * 1000);
        const inLessonIds = new Set(inLessonNow.map((b) => b.studentId));
        const students = groups.flatMap((group) => group.students.map((student) => {
            const att = attendanceByStudent.get(student.id);
            const phone = student.liveLocation;
            const bookingNow = inLessonNow.find((b) => b.studentId === student.id);
            const totalFee = Number(student.totalFee);
            const paidAmount = Number(student.paidAmount);
            const debt = Math.max(0, totalFee - paidAmount);
            return {
                id: student.id,
                firstName: student.firstName,
                lastName: student.lastName,
                phone: student.phone,
                status: student.status,
                groupId: group.id,
                groupName: group.name,
                totalFee,
                paidAmount,
                debt,
                attendanceStatus: att?.status ?? null,
                attendanceMarkedAt: att?.markedAt ?? null,
                checkedInAt: att?.checkedInAt ?? null,
                checkedOutAt: att?.checkedOutAt ?? null,
                scheduleId: att?.scheduleId ?? markableScheduleByStudent.get(student.id) ?? null,
                inLesson: inLessonIds.has(student.id),
                currentLesson: bookingNow
                    ? {
                        startAt: bookingNow.startAt,
                        endAt: bookingNow.endAt,
                        instructor: bookingNow.instructor,
                        vehicle: bookingNow.vehicle,
                        route: bookingNow.trainingRoute,
                    }
                    : null,
                phoneLocation: phone?.sharingEnabled && phone.lat != null && phone.lng != null
                    ? {
                        lat: phone.lat,
                        lng: phone.lng,
                        ...this.freshness(phone.recordedAt, 120, 900),
                    }
                    : {
                        status: phone?.sharingEnabled ? 'NEVER' : 'PAUSED',
                    },
            };
        }));
        let present = 0;
        let absent = 0;
        let late = 0;
        let unmarked = 0;
        let debtors = 0;
        let totalDebt = 0;
        for (const s of students) {
            if (s.attendanceStatus === 'PRESENT')
                present++;
            else if (s.attendanceStatus === 'ABSENT')
                absent++;
            else if (s.attendanceStatus === 'LATE')
                late++;
            else
                unmarked++;
            if (s.debt > 0) {
                debtors++;
                totalDebt += s.debt;
            }
        }
        const lessonsToday = bookings.map((b) => {
            const att = b.schedule?.attendances?.find((a) => a.studentId === b.studentId);
            return {
                bookingId: b.id,
                scheduleId: b.scheduleId,
                startAt: b.startAt,
                endAt: b.endAt,
                status: b.status,
                instructor: b.instructor,
                vehicle: b.vehicle,
                route: b.trainingRoute,
                student: b.student,
                attendanceStatus: att?.status ?? null,
                inProgress: b.startAt.getTime() <= now.getTime() && b.endAt.getTime() >= now.getTime(),
            };
        });
        const theoryToday = theorySchedules.map((sch) => ({
            scheduleId: sch.id,
            startAt: sch.startAt,
            endAt: sch.endAt,
            group: sch.group,
            instructor: sch.instructor,
            presentCount: sch.attendances.filter((a) => a.status === 'PRESENT').length,
            absentCount: sch.attendances.filter((a) => a.status === 'ABSENT').length,
            totalMarked: sch.attendances.length,
        }));
        return {
            serverTime: now,
            work: {
                isWorkDay: workSchedules.length > 0,
                schedules: workSchedules.map((s) => ({
                    id: s.id,
                    startTime: s.startTime,
                    endTime: s.endTime,
                    locationName: s.locationName,
                })),
                weekSchedules,
                todayRecords,
            },
            stats: {
                totalStudents: students.length,
                present,
                absent,
                late,
                unmarked,
                inLesson: inLessonIds.size,
                lessonsToday: lessonsToday.length,
                debtors,
                totalDebt,
            },
            lessonsNow: lessonsToday.filter((l) => l.inProgress),
            lessonsToday,
            theoryToday,
            students,
            groupCount: groups.length,
        };
    }
    async getLeaderStudentFinance(user: JwtPayload, studentId: string) {
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        const student = await this.prisma.student.findFirst({
            where: {
                id: studentId,
                organizationId: user.organizationId,
                group: { leaderId: user.sub },
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                status: true,
                totalFee: true,
                paidAmount: true,
                group: { select: { id: true, name: true } },
                payments: {
                    orderBy: { createdAt: 'desc' },
                    take: 40,
                    select: {
                        id: true,
                        amount: true,
                        provider: true,
                        status: true,
                        description: true,
                        paidAt: true,
                        createdAt: true,
                    },
                },
            },
        });
        if (!student) {
            throw new NotFoundException('O‘quvchi topilmadi yoki ruxsat yo‘q');
        }
        const installments = await this.prisma.paymentInstallment.findMany({
            where: { studentId },
            orderBy: { dueDate: 'asc' },
            take: 40,
            select: {
                id: true,
                amount: true,
                dueDate: true,
                paidAt: true,
                status: true,
            },
        });
        const totalFee = Number(student.totalFee);
        const paidAmount = Number(student.paidAmount);
        const debt = Math.max(0, totalFee - paidAmount);
        return {
            id: student.id,
            firstName: student.firstName,
            lastName: student.lastName,
            phone: student.phone,
            status: student.status,
            group: student.group,
            totalFee,
            paidAmount,
            debt,
            payments: student.payments.map((p) => ({
                ...p,
                amount: Number(p.amount),
            })),
            installments: installments.map((i) => ({
                ...i,
                amount: Number(i.amount),
            })),
        };
    }
}
