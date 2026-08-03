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
}
