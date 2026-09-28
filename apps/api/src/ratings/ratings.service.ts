import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { AppNotificationType, SmsTemplate, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotifyStudentsDto, SubmitStaffRatingDto } from './ratings.dto';

/** Direktor/moderator — barcha hodimlarni ko‘radi va baholaydi. */
const MANAGER_RATER_ROLES: UserRole[] = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.SUPER_ADMIN,
];

const TEACHER_NOTIFY_ROLES: UserRole[] = [
    UserRole.INSTRUCTOR,
    UserRole.THEORY_TEACHER,
    UserRole.GROUP_LEADER,
];

const NON_STAFF_ROLES: UserRole[] = [
    UserRole.STUDENT,
    UserRole.PARENT,
];

/** O‘quvchi baholashi mumkin bo‘lgan ustoz rollari. */
const STUDENT_RATEABLE_ROLES: UserRole[] = [
    UserRole.INSTRUCTOR,
    UserRole.THEORY_TEACHER,
    UserRole.GROUP_LEADER,
];

export function scoreBand(rating: number): 'yomon' | 'yaxshi' | 'alo' {
    if (rating <= 4)
        return 'yomon';
    if (rating < 8)
        return 'yaxshi';
    return 'alo';
}

function round1(n: number | null | undefined) {
    if (n == null || !Number.isFinite(n))
        return 0;
    return Math.round(n * 10) / 10;
}

@Injectable()
export class RatingsService {
    constructor(
        private prisma: PrismaService,
        private notifications: InAppNotificationsService,
        private sms: NotificationsService,
    ) { }

    private requireOrg(user: JwtPayload) {
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        return user.organizationId;
    }

    private isManager(user: JwtPayload) {
        return MANAGER_RATER_ROLES.includes(user.role as UserRole);
    }

    private isStudent(user: JwtPayload) {
        return user.role === UserRole.STUDENT;
    }

    async myRating(user: JwtPayload) {
        if (!user.organizationId) {
            return {
                overall: { average: 0, count: 0, band: scoreBand(0) },
                staff: { average: 0, count: 0, band: scoreBand(0), items: [] },
                lessons: { average: 0, count: 0, band: scoreBand(0), items: [] },
                summary: {
                    studentCount: 0,
                    uniqueStudents: 0,
                    managerCount: 0,
                },
            };
        }
        const organizationId = user.organizationId;
        const [staffRows, lessonRows] = await Promise.all([
            this.prisma.staffRating.findMany({
                where: { organizationId, subjectUserId: user.sub },
                include: {
                    rater: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            role: true,
                        },
                    },
                },
                orderBy: { updatedAt: 'desc' },
                take: 100,
            }),
            this.prisma.lessonReview.findMany({
                where: { organizationId, instructorId: user.sub },
                include: {
                    student: {
                        select: { id: true, firstName: true, lastName: true },
                    },
                    schedule: {
                        select: { id: true, title: true, lessonType: true, startAt: true },
                    },
                },
                orderBy: { createdAt: 'desc' },
                take: 100,
            }),
        ]);

        const studentStaffRatings = staffRows.filter((r) => r.rater.role === UserRole.STUDENT);
        const managerStaffRatings = staffRows.filter((r) => r.rater.role !== UserRole.STUDENT);
        const uniqueStudentIds = new Set<string>([
            ...lessonRows.map((r) => r.student.id),
            ...studentStaffRatings.map((r) => r.rater.id),
        ]);

        const staffAvg = staffRows.length
            ? staffRows.reduce((s, r) => s + r.rating, 0) / staffRows.length
            : 0;
        const lessonAvg = lessonRows.length
            ? lessonRows.reduce((s, r) => s + r.rating, 0) / lessonRows.length
            : 0;
        const all = [...staffRows.map((r) => r.rating), ...lessonRows.map((r) => r.rating)];
        const overall = all.length
            ? all.reduce((s, n) => s + n, 0) / all.length
            : 0;

        return {
            overall: {
                average: round1(overall),
                count: all.length,
                band: scoreBand(overall || 0),
            },
            staff: {
                average: round1(staffAvg),
                count: staffRows.length,
                band: scoreBand(staffAvg || 0),
                items: staffRows.map((row) => ({
                    id: row.id,
                    rating: row.rating,
                    band: scoreBand(row.rating),
                    comment: row.comment,
                    createdAt: row.createdAt,
                    updatedAt: row.updatedAt,
                    rater: row.rater,
                    source: row.rater.role === UserRole.STUDENT ? 'student' : 'manager',
                })),
            },
            lessons: {
                average: round1(lessonAvg),
                count: lessonRows.length,
                band: scoreBand(lessonAvg || 0),
                items: lessonRows.map((row) => ({
                    id: row.id,
                    rating: row.rating,
                    band: scoreBand(row.rating),
                    comment: row.comment,
                    createdAt: row.createdAt,
                    lessonType: row.schedule?.lessonType ?? 'PRACTICAL',
                    title: row.schedule?.title ?? null,
                    startAt: row.schedule?.startAt ?? null,
                    student: row.student,
                })),
            },
            summary: {
                /** Dars baholari + o‘quvchi bergan umumiy baholar */
                studentCount: lessonRows.length + studentStaffRatings.length,
                uniqueStudents: uniqueStudentIds.size,
                managerCount: managerStaffRatings.length,
                lessonCount: lessonRows.length,
                overallStaffCount: studentStaffRatings.length,
            },
        };
    }

    /** O‘quvchining guruh/dars orqali bog‘langan ustozlari. */
    private async studentTeacherIds(user: JwtPayload): Promise<string[]> {
        const organizationId = this.requireOrg(user);
        const student = await this.prisma.student.findFirst({
            where: {
                organizationId,
                OR: [
                    { userId: user.sub },
                    ...(user.studentId ? [{ id: user.studentId }] : []),
                ],
                status: { not: 'DROPPED' },
            },
            select: {
                id: true,
                group: {
                    select: {
                        leaderId: true,
                        theoryTeacherId: true,
                        instructors: { select: { instructorId: true } },
                    },
                },
            },
        });
        if (!student)
            return [];

        const ids = new Set<string>();
        if (student.group?.leaderId)
            ids.add(student.group.leaderId);
        if (student.group?.theoryTeacherId)
            ids.add(student.group.theoryTeacherId);
        for (const row of student.group?.instructors ?? []) {
            ids.add(row.instructorId);
        }

        const [bookingInstructors, scheduleInstructors] = await Promise.all([
            this.prisma.lessonBooking.findMany({
                where: {
                    organizationId,
                    studentId: student.id,
                    status: { not: 'CANCELLED' },
                },
                select: { instructorId: true },
                distinct: ['instructorId'],
                take: 50,
            }),
            this.prisma.schedule.findMany({
                where: {
                    instructorId: { not: null },
                    OR: [
                        { studentId: student.id },
                        { group: { students: { some: { id: student.id } } } },
                        { lessonBooking: { studentId: student.id } },
                    ],
                },
                select: { instructorId: true },
                distinct: ['instructorId'],
                take: 50,
            }),
        ]);
        for (const b of bookingInstructors)
            ids.add(b.instructorId);
        for (const s of scheduleInstructors) {
            if (s.instructorId)
                ids.add(s.instructorId);
        }

        ids.delete(user.sub);
        return [...ids];
    }

    private async mapStaffWithScores(
        organizationId: string,
        staff: Array<{
            id: string;
            firstName: string | null;
            lastName: string | null;
            role: UserRole;
            position: string | null;
            profilePhotoBase64: string | null;
        }>,
        user: JwtPayload,
        opts: { canRate: boolean },
    ) {
        if (!staff.length)
            return [];
        const ids = staff.map((s) => s.id);
        const [staffGrouped, lessonGrouped, mine] = await Promise.all([
            this.prisma.staffRating.groupBy({
                by: ['subjectUserId'],
                where: { organizationId, subjectUserId: { in: ids } },
                _avg: { rating: true },
                _count: { rating: true },
            }),
            this.prisma.lessonReview.groupBy({
                by: ['instructorId'],
                where: { organizationId, instructorId: { in: ids } },
                _avg: { rating: true },
                _count: { rating: true },
            }),
            opts.canRate
                ? this.prisma.staffRating.findMany({
                    where: {
                        organizationId,
                        raterUserId: user.sub,
                        subjectUserId: { in: ids },
                    },
                    select: { subjectUserId: true, rating: true, comment: true },
                })
                : Promise.resolve([]),
        ]);
        const staffMap = new Map(staffGrouped.map((g) => [g.subjectUserId, g]));
        const lessonMap = new Map(lessonGrouped.map((g) => [g.instructorId, g]));
        const mineMap = new Map(mine.map((m) => [m.subjectUserId, m]));
        return staff.map((person) => {
            const staffAgg = staffMap.get(person.id);
            const lessonAgg = lessonMap.get(person.id);
            const staffCount = staffAgg?._count.rating ?? 0;
            const lessonCount = lessonAgg?._count.rating ?? 0;
            const total = staffCount + lessonCount;
            const sum =
                (staffAgg?._avg.rating ?? 0) * staffCount +
                (lessonAgg?._avg.rating ?? 0) * lessonCount;
            const average = total ? sum / total : 0;
            const my = mineMap.get(person.id);
            return {
                ...person,
                average: round1(average),
                count: total,
                band: scoreBand(average || 0),
                staffCount,
                lessonCount,
                myRating: my
                    ? { rating: my.rating, comment: my.comment, band: scoreBand(my.rating) }
                    : null,
                canRate: opts.canRate && person.id !== user.sub,
            };
        });
    }

    /**
     * - O‘quvchi: faqat o‘z ustozlari (baholash uchun)
     * - Direktor/moderator: barcha hodimlar
     * - Oddiy hodim: bo‘sh (faqat /me orqali o‘z ballini ko‘radi)
     */
    async listStaff(user: JwtPayload) {
        if (!user.organizationId)
            return [];
        const organizationId = user.organizationId;

        if (this.isStudent(user)) {
            const teacherIds = await this.studentTeacherIds(user);
            if (!teacherIds.length)
                return [];
            const staff = await this.prisma.user.findMany({
                where: {
                    organizationId,
                    isActive: true,
                    id: { in: teacherIds },
                    role: { in: STUDENT_RATEABLE_ROLES },
                },
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    role: true,
                    position: true,
                    profilePhotoBase64: true,
                },
                orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
            });
            return this.mapStaffWithScores(organizationId, staff, user, { canRate: true });
        }

        if (!this.isManager(user)) {
            return [];
        }

        const staff = await this.prisma.user.findMany({
            where: {
                organizationId,
                isActive: true,
                role: { notIn: NON_STAFF_ROLES },
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                role: true,
                position: true,
                profilePhotoBase64: true,
            },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        });
        return this.mapStaffWithScores(organizationId, staff, user, { canRate: true });
    }

    async rateStaff(subjectUserId: string, dto: SubmitStaffRatingDto, user: JwtPayload) {
        const organizationId = this.requireOrg(user);
        if (subjectUserId === user.sub) {
            throw new BadRequestException('O‘zingizni baholab bo‘lmaydi');
        }

        const subject = await this.prisma.user.findFirst({
            where: {
                id: subjectUserId,
                organizationId,
                isActive: true,
                role: { notIn: NON_STAFF_ROLES },
            },
            select: { id: true, firstName: true, lastName: true, role: true },
        });
        if (!subject)
            throw new NotFoundException('Hodim topilmadi');

        if (this.isStudent(user)) {
            if (!STUDENT_RATEABLE_ROLES.includes(subject.role)) {
                throw new ForbiddenException('Faqat o‘z ustozlaringizni baholashingiz mumkin');
            }
            const allowed = await this.studentTeacherIds(user);
            if (!allowed.includes(subjectUserId)) {
                throw new ForbiddenException('Bu ustoz sizga biriktirilmagan');
            }
        }
        else if (!this.isManager(user)) {
            throw new ForbiddenException('Hodimlarni baholash huquqi yo‘q');
        }

        const row = await this.prisma.staffRating.upsert({
            where: {
                subjectUserId_raterUserId: {
                    subjectUserId,
                    raterUserId: user.sub,
                },
            },
            create: {
                organizationId,
                subjectUserId,
                raterUserId: user.sub,
                rating: dto.rating,
                comment: dto.comment?.trim() || null,
            },
            update: {
                rating: dto.rating,
                comment: dto.comment?.trim() || null,
            },
        });
        return {
            ...row,
            band: scoreBand(row.rating),
        };
    }

    async myStudents(user: JwtPayload) {
        const organizationId = this.requireOrg(user);
        const role = user.role as UserRole;
        if (!TEACHER_NOTIFY_ROLES.includes(role) &&
            role !== UserRole.DIRECTOR &&
            role !== UserRole.MODERATOR &&
            role !== UserRole.SUPER_ADMIN) {
            throw new ForbiddenException('O‘quvchilar ro‘yxati faqat o‘qituvchi uchun');
        }
        const whereStudents: {
            organizationId: string;
            userId: { not: null };
            status?: { not: 'DROPPED' };
            OR?: Array<Record<string, unknown>>;
        } = {
            organizationId,
            userId: { not: null },
            status: { not: 'DROPPED' },
        };
        if (role === UserRole.INSTRUCTOR) {
            whereStudents.OR = [
                { lessonBookings: { some: { instructorId: user.sub } } },
                { group: { instructors: { some: { instructorId: user.sub } } } },
            ];
        }
        else if (role === UserRole.THEORY_TEACHER) {
            whereStudents.OR = [
                { group: { theoryTeacherId: user.sub } },
            ];
        }
        else if (role === UserRole.GROUP_LEADER) {
            whereStudents.OR = [
                { group: { leaderId: user.sub } },
            ];
        }
        const students = await this.prisma.student.findMany({
            where: whereStudents,
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                userId: true,
                group: { select: { id: true, name: true } },
            },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
            take: 500,
        });
        return students.map((s) => ({
            id: s.id,
            userId: s.userId,
            firstName: s.firstName,
            lastName: s.lastName,
            phone: s.phone,
            group: s.group,
        }));
    }

    async notifyStudents(dto: NotifyStudentsDto, user: JwtPayload) {
        const organizationId = this.requireOrg(user);
        const role = user.role as UserRole;
        if (!TEACHER_NOTIFY_ROLES.includes(role) &&
            role !== UserRole.DIRECTOR &&
            role !== UserRole.MODERATOR &&
            role !== UserRole.SUPER_ADMIN) {
            throw new ForbiddenException('Bildirishnoma yuborish faqat o‘qituvchi uchun');
        }
        const title = dto.title.trim();
        const body = dto.body.trim();
        if (!title || !body) {
            throw new BadRequestException('Sarlavha va matn majburiy');
        }
        const sendInApp = dto.sendInApp !== false;
        const sendSms = dto.sendSms === true;
        if (!sendInApp && !sendSms) {
            throw new BadRequestException('Bildirishnoma yoki SMS tanlang');
        }
        const allowed = await this.myStudents(user);
        const allowedIds = new Set(allowed.map((s) => s.id));
        let targets = allowed;
        if (dto.all) {
            targets = allowed;
        }
        else if (dto.groupId) {
            targets = allowed.filter((s) => s.group?.id === dto.groupId);
            if (!targets.length) {
                throw new BadRequestException('Bu guruhda yuboriladigan o‘quvchi yo‘q');
            }
        }
        else {
            const ids = [...new Set(dto.studentIds ?? [])];
            if (!ids.length) {
                throw new BadRequestException('O‘quvchi, guruh yoki barcha o‘quvchilarni tanlang');
            }
            const unknown = ids.filter((id) => !allowedIds.has(id));
            if (unknown.length) {
                throw new BadRequestException('Ba’zi o‘quvchilar sizga tegishli emas');
            }
            targets = allowed.filter((s) => ids.includes(s.id));
        }
        const userIds = targets.map((s) => s.userId).filter((id): id is string => !!id);
        const sender = `${user.role === UserRole.THEORY_TEACHER ? 'Nazariy ustoz' : 'Ustoz'}`;
        let inAppSent = 0;
        if (sendInApp) {
            const result = await this.notifications.notifyUsers({
                organizationId,
                userIds,
                title,
                body: `${body}`,
                type: AppNotificationType.TEACHER_MESSAGE,
                payload: {
                    href: '/notifications',
                    fromUserId: user.sub,
                    sender,
                },
            });
            inAppSent = result.created;
        }
        let smsSent = 0;
        let skippedNoPhone = 0;
        let smsError = '';
        if (sendSms) {
            const smsText = body.slice(0, 640);
            for (const student of targets) {
                const phone = student.phone?.trim();
                if (!phone) {
                    skippedNoPhone += 1;
                    continue;
                }
                try {
                    await this.sms.sendSms(organizationId, phone, SmsTemplate.GENERAL, smsText);
                    smsSent += 1;
                }
                catch (e) {
                    smsError = e instanceof Error ? e.message : 'SMS yuborilmadi';
                }
            }
            if (smsSent === 0 && targets.length > skippedNoPhone) {
                throw new BadRequestException(smsError || 'SMS yuborilmadi');
            }
        }
        return {
            sent: sendInApp ? inAppSent : smsSent,
            inAppSent,
            smsSent,
            skippedNoPhone,
            total: targets.length,
        };
    }
}
