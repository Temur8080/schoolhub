import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MarkAttendanceDto, BulkAttendanceDto } from './attendance.dto';
import { JwtPayload } from '../common/current-user.decorator';
@Injectable()
export class AttendanceService {
    constructor(private prisma: PrismaService) { }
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
    async getBySchedule(scheduleId: string) {
        return this.prisma.attendance.findMany({
            where: { scheduleId },
            include: {
                student: { select: { id: true, firstName: true, lastName: true } },
                markedBy: { select: { id: true, firstName: true, lastName: true } },
            },
        });
    }
    async getStudentStats(studentId: string) {
        const student = await this.prisma.student.findUnique({ where: { id: studentId } });
        if (!student)
            throw new NotFoundException('O\'quvchi topilmadi');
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

        const lessonType =
            opts.lessonType === 'THEORY' || opts.lessonType === 'PRACTICAL'
                ? opts.lessonType
                : undefined;

        const rows = await this.prisma.attendance.findMany({
            where: {
                studentId,
                schedule: {
                    ...(lessonType ? { lessonType } : {}),
                    ...(Object.keys(startAt).length ? { startAt } : {}),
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
            orderBy: { schedule: { startAt: 'desc' } },
            take: 500,
        });

        const theory = rows.filter((r) => r.schedule.lessonType === 'THEORY');
        const practical = rows.filter((r) => r.schedule.lessonType === 'PRACTICAL');
        const presentCount = (list: typeof rows) =>
            list.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;

        return {
            student: {
                id: student.id,
                firstName: student.firstName,
                lastName: student.lastName,
                middleName: student.middleName,
            },
            summary: {
                total: rows.length,
                present: presentCount(rows),
                absent: rows.filter((r) => r.status === 'ABSENT').length,
                theoryTotal: theory.length,
                theoryPresent: presentCount(theory),
                practicalTotal: practical.length,
                practicalPresent: presentCount(practical),
            },
            items: rows.map((r) => ({
                id: r.id,
                status: r.status,
                markedAt: r.markedAt,
                notes: r.notes,
                scheduleId: r.schedule.id,
                lessonType: r.schedule.lessonType,
                title: r.schedule.title,
                startAt: r.schedule.startAt,
                endAt: r.schedule.endAt,
                location: r.schedule.location,
                group: r.schedule.group,
                instructor: r.schedule.instructor,
                markedBy: r.markedBy,
            })),
        };
    }
}
