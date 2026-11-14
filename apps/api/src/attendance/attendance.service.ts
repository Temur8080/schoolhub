import { ResourceAccessService } from '../common/resource-access.service';
import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MarkAttendanceDto, BulkAttendanceDto } from './attendance.dto';
import { JwtPayload } from '../common/current-user.decorator';
@Injectable()
export class AttendanceService {
    constructor(private prisma: PrismaService, private access: ResourceAccessService) { }
    async mark(dto: MarkAttendanceDto, user: JwtPayload) {
        await this.prisma.schedule.findUniqueOrThrow({ where: { id: dto.scheduleId } });
        if (user.role === UserRole.GROUP_LEADER) {
            const student = await this.prisma.student.findFirst({
                where: {
                    id: dto.studentId,
                    organizationId: user.organizationId ?? undefined,
                    group: { leaderId: user.sub },
                },
                select: { id: true },
            });
            if (!student) {
                throw new ForbiddenException('Bu o‘quvchi sizning guruhingizda emas');
            }
        }
        return this.prisma.attendance.upsert({
            where: {
                scheduleId_studentId: {
                    scheduleId: dto.scheduleId,
                    studentId: dto.studentId,
                },
            },
            create: {
                scheduleId: dto.scheduleId,
                studentId: dto.studentId,
                status: dto.status,
                markedById: user.sub,
                gpsLat: dto.gpsLat,
                gpsLng: dto.gpsLng,
                notes: dto.notes,
            },
            update: {
                status: dto.status,
                markedById: user.sub,
                gpsLat: dto.gpsLat,
                gpsLng: dto.gpsLng,
                notes: dto.notes,
                markedAt: new Date(),
            },
        });
    }
    async markBulk(dto: BulkAttendanceDto, user: JwtPayload) {
        const results = await Promise.all(dto.records.map((record) => this.mark({
            scheduleId: dto.scheduleId,
            studentId: record.studentId,
            status: record.status,
            gpsLat: record.gpsLat,
            gpsLng: record.gpsLng,
        }, user)));
        return { marked: results.length };
    }
    async getBySchedule(scheduleId: string, user: JwtPayload) {
        // Dars foydalanuvchi tashkilotiga tegishli bo'lishi shart
        const schedule = await this.prisma.schedule.findUnique({
            where: { id: scheduleId },
            select: {
                group: { select: { organizationId: true } },
                student: { select: { organizationId: true } },
                instructor: { select: { organizationId: true } },
            },
        });
        if (!schedule)
            throw new NotFoundException('Dars topilmadi');
        const orgId = schedule.group?.organizationId ?? schedule.student?.organizationId ?? schedule.instructor?.organizationId;
        if (!orgId)
            throw new NotFoundException('Dars topilmadi');
        this.access.assertOrgAccess(user, orgId);
        return this.prisma.attendance.findMany({
            where: { scheduleId },
            include: {
                student: { select: { id: true, firstName: true, lastName: true } },
                markedBy: { select: { id: true, firstName: true, lastName: true } },
            },
        });
    }
    async getStudentStats(studentId: string, user: JwtPayload) {
        // O'quvchi faqat o'zini, xodim faqat o'z tashkilotidagini ko'radi
        await this.access.assertStudentAccess(user, studentId);
        const [total, present, absent] = await Promise.all([
            this.prisma.attendance.count({ where: { studentId } }),
            this.prisma.attendance.count({ where: { studentId, status: 'PRESENT' } }),
            this.prisma.attendance.count({ where: { studentId, status: 'ABSENT' } }),
        ]);
        return {
            total,
            present,
            absent,
            attendanceRate: total > 0 ? Math.round((present / total) * 100) : 0,
        };
    }

    async getStudentHistory(
        studentId: string,
        opts: { from?: string; to?: string; lessonType?: string; organizationId?: string | null },
    ) {
        const student = await this.prisma.student.findFirst({
            where: {
                id: studentId,
                ...(opts.organizationId ? { organizationId: opts.organizationId } : {}),
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                middleName: true,
                organizationId: true,
                groupId: true,
            },
        });
        if (!student)
            throw new NotFoundException('O\'quvchi topilmadi');

        const startAt: { gte?: Date; lte?: Date } = {};
        if (opts.from) {
            const d = new Date(opts.from);
            if (!Number.isNaN(d.getTime()))
                startAt.gte = d;
        }
        if (opts.to) {
            const d = new Date(opts.to);
            if (!Number.isNaN(d.getTime()))
                startAt.lte = d;
        }
        const hasRange = Object.keys(startAt).length > 0;

        const lessonType =
            opts.lessonType === 'THEORY' || opts.lessonType === 'PRACTICAL'
                ? opts.lessonType
                : undefined;

        type HistoryItem = {
            id: string;
            status: string;
            markedAt: Date | null;
            notes: string | null;
            scheduleId: string | null;
            bookingId?: string | null;
            lessonType: 'THEORY' | 'PRACTICAL';
            title: string | null;
            startAt: Date;
            endAt: Date;
            location: string | null;
            group: { id: string; name: string } | null;
            instructor: { id: string; firstName: string; lastName: string } | null;
            markedBy: { id: string; firstName: string; lastName: string } | null;
        };

        const byKey = new Map<string, HistoryItem>();
        const put = (key: string, item: HistoryItem) => {
            const prev = byKey.get(key);
            if (!prev) {
                byKey.set(key, item);
                return;
            }
            // Davomat qaydi bandlovdan ustun: holatni yangilaymiz, meta saqlanadi
            byKey.set(key, {
                ...prev,
                ...item,
                title: item.title ?? prev.title,
                location: item.location ?? prev.location,
                group: item.group ?? prev.group,
                instructor: item.instructor ?? prev.instructor,
                bookingId: item.bookingId ?? prev.bookingId,
            });
        };

        const [attendanceRows, practicalBookings, theorySchedules] = await Promise.all([
            this.prisma.attendance.findMany({
                where: {
                    studentId,
                    schedule: {
                        ...(lessonType ? { lessonType } : {}),
                        ...(hasRange ? { startAt } : {}),
                    },
                },
                include: {
                    schedule: {
                        select: {
                            id: true,
                            lessonType: true,
                            title: true,
                            startAt: true,
                            endAt: true,
                            location: true,
                            group: { select: { id: true, name: true } },
                            instructor: { select: { id: true, firstName: true, lastName: true } },
                        },
                    },
                    markedBy: { select: { id: true, firstName: true, lastName: true } },
                },
                take: 500,
            }),
            lessonType === 'THEORY'
                ? Promise.resolve([])
                : this.prisma.lessonBooking.findMany({
                    where: {
                        studentId,
                        status: { not: 'CANCELLED' },
                        ...(opts.organizationId ? { organizationId: opts.organizationId } : {}),
                        ...(hasRange ? { startAt } : {}),
                    },
                    include: {
                        instructor: { select: { id: true, firstName: true, lastName: true } },
                        schedule: {
                            select: {
                                id: true,
                                title: true,
                                location: true,
                                group: { select: { id: true, name: true } },
                            },
                        },
                    },
                    take: 500,
                }),
            lessonType === 'PRACTICAL' || !student.groupId
                ? Promise.resolve([])
                : this.prisma.schedule.findMany({
                    where: {
                        groupId: student.groupId,
                        lessonType: 'THEORY',
                        OR: [
                            { bookingStatus: null },
                            { bookingStatus: { not: 'CANCELLED' } },
                        ],
                        ...(hasRange ? { startAt } : {}),
                    },
                    include: {
                        instructor: { select: { id: true, firstName: true, lastName: true } },
                        group: { select: { id: true, name: true } },
                    },
                    take: 500,
                }),
        ]);

        for (const booking of practicalBookings) {
            const key = booking.scheduleId
                ? `schedule:${booking.scheduleId}`
                : `booking:${booking.id}`;
            put(key, {
                id: booking.scheduleId ? `booking-${booking.id}` : booking.id,
                status: 'UNMARKED',
                markedAt: null,
                notes: booking.notes,
                scheduleId: booking.scheduleId,
                bookingId: booking.id,
                lessonType: 'PRACTICAL',
                title: booking.schedule?.title ?? 'Amaliy dars',
                startAt: booking.startAt,
                endAt: booking.endAt,
                location: booking.schedule?.location ?? null,
                group: booking.schedule?.group ?? null,
                instructor: booking.instructor,
                markedBy: null,
            });
        }

        for (const schedule of theorySchedules) {
            put(`schedule:${schedule.id}`, {
                id: `theory-${schedule.id}`,
                status: 'UNMARKED',
                markedAt: null,
                notes: null,
                scheduleId: schedule.id,
                bookingId: null,
                lessonType: 'THEORY',
                title: schedule.title ?? 'Nazariy dars',
                startAt: schedule.startAt,
                endAt: schedule.endAt,
                location: schedule.location,
                group: schedule.group,
                instructor: schedule.instructor,
                markedBy: null,
            });
        }

        for (const row of attendanceRows) {
            put(`schedule:${row.schedule.id}`, {
                id: row.id,
                status: row.status,
                markedAt: row.markedAt,
                notes: row.notes,
                scheduleId: row.schedule.id,
                bookingId: null,
                lessonType: row.schedule.lessonType,
                title: row.schedule.title,
                startAt: row.schedule.startAt,
                endAt: row.schedule.endAt,
                location: row.schedule.location,
                group: row.schedule.group,
                instructor: row.schedule.instructor,
                markedBy: row.markedBy,
            });
        }

        const items = Array.from(byKey.values())
            .sort((a, b) => b.startAt.getTime() - a.startAt.getTime())
            .slice(0, 500);

        const theory = items.filter((r) => r.lessonType === 'THEORY');
        const practical = items.filter((r) => r.lessonType === 'PRACTICAL');
        const presentCount = (list: typeof items) =>
            list.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;

        return {
            student: {
                id: student.id,
                firstName: student.firstName,
                lastName: student.lastName,
                middleName: student.middleName,
            },
            summary: {
                total: items.length,
                present: presentCount(items),
                absent: items.filter((r) => r.status === 'ABSENT').length,
                theoryTotal: theory.length,
                theoryPresent: presentCount(theory),
                practicalTotal: practical.length,
                practicalPresent: presentCount(practical),
            },
            items,
        };
    }
}
