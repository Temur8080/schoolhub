import { BadRequestException, ForbiddenException, Injectable, NotFoundException, } from '@nestjs/common';
import { AttendanceStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';

const GEOFENCE_RADIUS_M = 150;
const LESSON_TRACK_BEFORE_MS = 30 * 60 * 1000;
const LATE_AFTER_MS = 10 * 60 * 1000;
const GPS_FRESH_SEC = 90;
const GPS_STALE_SEC = 300;

@Injectable()
export class LocationsService {
    constructor(
        private prisma: PrismaService,
    ) { }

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
            Promise.resolve([] as any[]),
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
            // O‘quvchi telefon joylashuvi maktab versiyasida yig‘ilmaydi.
            const phone = null as null | { sharingEnabled: boolean; lat: number | null; lng: number | null; recordedAt: Date | null };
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
            const att = b.schedule?.attendances?.find((a: { studentId: string }) => a.studentId === b.studentId);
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
