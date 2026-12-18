import { BadRequestException, ForbiddenException, Injectable, NotFoundException, } from '@nestjs/common';
import { AttendanceStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { tashkentParts } from '../common/geo.util';


@Injectable()
export class LocationsService {
    constructor(
        private prisma: PrismaService,
    ) { }

    async getLeaderToday(user: JwtPayload) {
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        const now = new Date();
        const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const endOfDay = new Date(startOfDay);
        endOfDay.setDate(endOfDay.getDate() + 1);
        const dayOfWeek = now.getDay();
        const [groups, workSchedules, weekSchedules, todayRecords] = await Promise.all([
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
                        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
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
        ]);
        // Bugungi darslar davomati (Lesson / LessonAttendance)
        const p = tashkentParts(now);
        const today = new Date(Date.UTC(p.year, p.month - 1, p.day));
        const groupIds = groups.map((g) => g.id);
        const lessons = groupIds.length
            ? await this.prisma.lesson.findMany({
                where: { groupId: { in: groupIds }, date: today },
                include: {
                    subject: { select: { id: true, name: true } },
                    teacher: { select: { id: true, firstName: true, lastName: true } },
                    group: { select: { id: true, name: true } },
                    attendances: { select: { studentId: true, status: true, markedAt: true } },
                },
                orderBy: { periodNumber: 'asc' },
            })
            : [];
        /** O‘quvchining bugungi eng “yomon” holati: kelmadi > kechikdi > sababli > keldi. */
        const RANK: Record<string, number> = { ABSENT: 4, LATE: 3, EXCUSED: 2, PRESENT: 1 };
        const attendanceByStudent = new Map<string, { status: AttendanceStatus; markedAt: Date }>();
        for (const l of lessons) {
            for (const a of l.attendances) {
                const prev = attendanceByStudent.get(a.studentId);
                if (!prev || RANK[a.status] > RANK[prev.status])
                    attendanceByStudent.set(a.studentId, { status: a.status, markedAt: a.markedAt });
            }
        }
        const students = groups.flatMap((group) => group.students.map((student) => {
            const att = attendanceByStudent.get(student.id);
            const totalFee = Number(student.totalFee);
            const paidAmount = Number(student.paidAmount);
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
                debt: Math.max(0, totalFee - paidAmount),
                attendanceStatus: att?.status ?? null,
                attendanceMarkedAt: att?.markedAt ?? null,
            };
        }));
        let present = 0;
        let absent = 0;
        let late = 0;
        let unmarked = 0;
        let debtors = 0;
        let totalDebt = 0;
        for (const s of students) {
            if (s.attendanceStatus === 'PRESENT' || s.attendanceStatus === 'EXCUSED')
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
        const lessonsToday = lessons.map((l) => ({
            lessonId: l.id,
            periodNumber: l.periodNumber,
            group: l.group,
            subject: l.subject,
            teacher: l.teacher,
            presentCount: l.attendances.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length,
            absentCount: l.attendances.filter((a) => a.status === 'ABSENT').length,
            totalMarked: l.attendances.length,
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
                lessonsToday: lessonsToday.length,
                debtors,
                totalDebt,
            },
            lessonsToday,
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
