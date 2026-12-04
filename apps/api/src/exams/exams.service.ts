import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import {
    OfficialExamStatus,
    OfficialExamType,
    Prisma,
    SmsTemplate,
    StudentStatus,
    UserRole,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateExamBatchDto, ScheduleExamDto, UpdateExamDto } from './exams.dto';

const OPEN_STATUSES: OfficialExamStatus[] = [
    OfficialExamStatus.PLANNED,
    OfficialExamStatus.ATTENDED,
];

const RESULT_STATUSES: OfficialExamStatus[] = [
    OfficialExamStatus.PASSED,
    OfficialExamStatus.FAILED,
    OfficialExamStatus.NO_SHOW,
];

/** Rasmiy imtihon: faqat Nazariy + Amaliy (AREA). ROAD legacy — yangi yozuvda ishlatilmaydi. */
const ALL_TYPES: OfficialExamType[] = [
    OfficialExamType.THEORY,
    OfficialExamType.AREA,
];

@Injectable()
export class ExamsService {
    private readonly logger = new Logger(ExamsService.name);

    constructor(
        private prisma: PrismaService,
        private notifications: NotificationsService,
    ) {}

    assertCanAccessOrg(user: JwtPayload, organizationId: string) {
        if (user.organizationId && user.organizationId !== organizationId) {
            throw new ForbiddenException('Tashkilotga ruxsat yo‘q');
        }
    }

    private parseDay(value?: string): Date {
        if (!value) {
            const d = new Date();
            d.setHours(12, 0, 0, 0);
            return d;
        }
        const d = new Date(value);
        if (!Number.isFinite(d.getTime())) {
            throw new BadRequestException('Sana noto‘g‘ri');
        }
        return d;
    }

    private syncPassed(status: OfficialExamStatus): boolean {
        return status === OfficialExamStatus.PASSED;
    }

    private async leaderGroupIds(organizationId: string, userId: string): Promise<string[]> {
        const groups = await this.prisma.group.findMany({
            where: { organizationId, leaderId: userId },
            select: { id: true },
        });
        return groups.map((g) => g.id);
    }

    private async scopeGroupIds(user: JwtPayload, organizationId: string): Promise<string[] | undefined> {
        if (user.role === UserRole.CLASS_TEACHER) {
            const ids = await this.leaderGroupIds(organizationId, user.sub);
            if (!ids.length) return [];
            return ids;
        }
        return undefined;
    }

    async summary(
        organizationId: string,
        query: { from?: string; to?: string; groupId?: string; branchId?: string },
        user: JwtPayload,
    ) {
        const scoped = await this.scopeGroupIds(user, organizationId);
        if (scoped && scoped.length === 0) {
            return {
                total: 0,
                byStatus: {} as Record<string, number>,
                byType: {} as Record<string, number>,
                awaitingResult: 0,
                passed: 0,
                failed: 0,
            };
        }

        const where: Prisma.ExamResultWhereInput = {
            organizationId,
            ...(query.groupId ? { groupId: query.groupId } : {}),
            ...(scoped ? { groupId: { in: scoped } } : {}),
            ...(query.branchId
                ? { student: { branchId: query.branchId } }
                : {}),
            ...(query.from || query.to
                ? {
                      examinedAt: {
                          ...(query.from ? { gte: this.parseDay(query.from) } : {}),
                          ...(query.to
                              ? {
                                    lt: (() => {
                                        const t = this.parseDay(query.to);
                                        t.setDate(t.getDate() + 1);
                                        return t;
                                    })(),
                                }
                              : {}),
                      },
                  }
                : {}),
        };

        const rows = await this.prisma.examResult.groupBy({
            by: ['status', 'examType'],
            where,
            _count: { _all: true },
        });

        const byStatus: Record<string, number> = {};
        const byType: Record<string, number> = {};
        let total = 0;
        for (const r of rows) {
            const n = r._count._all;
            total += n;
            byStatus[r.status] = (byStatus[r.status] ?? 0) + n;
            byType[r.examType] = (byType[r.examType] ?? 0) + n;
        }

        return {
            total,
            byStatus,
            byType,
            awaitingResult:
                (byStatus[OfficialExamStatus.PLANNED] ?? 0) +
                (byStatus[OfficialExamStatus.ATTENDED] ?? 0),
            passed: byStatus[OfficialExamStatus.PASSED] ?? 0,
            failed: byStatus[OfficialExamStatus.FAILED] ?? 0,
        };
    }

    async list(
        organizationId: string,
        query: {
            from?: string;
            to?: string;
            groupId?: string;
            branchId?: string;
            examType?: string;
            status?: string;
            q?: string;
            page?: string;
            limit?: string;
        },
        user: JwtPayload,
    ) {
        const scoped = await this.scopeGroupIds(user, organizationId);
        if (scoped && scoped.length === 0) {
            return { data: [], total: 0, page: 1, limit: 50 };
        }

        const page = Math.max(1, Number(query.page) || 1);
        const limit = Math.min(200, Math.max(1, Number(query.limit) || 50));
        const examType = query.examType && Object.values(OfficialExamType).includes(query.examType as OfficialExamType)
            ? (query.examType as OfficialExamType)
            : undefined;
        const status = query.status && Object.values(OfficialExamStatus).includes(query.status as OfficialExamStatus)
            ? (query.status as OfficialExamStatus)
            : undefined;
        const q = query.q?.trim();

        const where: Prisma.ExamResultWhereInput = {
            organizationId,
            ...(examType ? { examType } : {}),
            ...(status ? { status } : {}),
            ...(query.groupId ? { groupId: query.groupId } : {}),
            ...(scoped ? { groupId: { in: scoped } } : {}),
            ...(query.branchId ? { student: { branchId: query.branchId } } : {}),
            ...(query.from || query.to
                ? {
                      examinedAt: {
                          ...(query.from ? { gte: this.parseDay(query.from) } : {}),
                          ...(query.to
                              ? {
                                    lt: (() => {
                                        const t = this.parseDay(query.to);
                                        t.setDate(t.getDate() + 1);
                                        return t;
                                    })(),
                                }
                              : {}),
                      },
                  }
                : {}),
            ...(q
                ? {
                      OR: [
                          { protocolNo: { contains: q, mode: 'insensitive' } },
                          { notes: { contains: q, mode: 'insensitive' } },
                          { student: { firstName: { contains: q, mode: 'insensitive' } } },
                          { student: { lastName: { contains: q, mode: 'insensitive' } } },
                          { student: { phone: { contains: q, mode: 'insensitive' } } },
                      ],
                  }
                : {}),
        };

        const [total, rows] = await Promise.all([
            this.prisma.examResult.count({ where }),
            this.prisma.examResult.findMany({
                where,
                include: {
                    student: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            middleName: true,
                            phone: true,
                            status: true,
                            category: true,
                            branchId: true,
                            groupId: true,
                        },
                    },
                    group: { select: { id: true, name: true } },
                    recordedBy: {
                        select: { id: true, firstName: true, lastName: true },
                    },
                },
                orderBy: [{ examinedAt: 'desc' }, { createdAt: 'desc' }],
                skip: (page - 1) * limit,
                take: limit,
            }),
        ]);

        return { data: rows, total, page, limit };
    }

    /** Imtihonga yozish uchun nomzodlar (shu turda hali o‘tmagan) */
    async candidates(
        organizationId: string,
        query: { groupId?: string; examType?: string; branchId?: string; q?: string },
        user: JwtPayload,
    ) {
        const scoped = await this.scopeGroupIds(user, organizationId);
        if (scoped && scoped.length === 0) return { data: [] };

        const examType = query.examType && Object.values(OfficialExamType).includes(query.examType as OfficialExamType)
            ? (query.examType as OfficialExamType)
            : OfficialExamType.THEORY;
        const q = query.q?.trim();
        const groupId = query.groupId || undefined;

        if (scoped && groupId && !scoped.includes(groupId)) {
            throw new ForbiddenException('Bu guruhga ruxsat yo‘q');
        }

        const passedIds = await this.prisma.examResult.findMany({
            where: {
                organizationId,
                examType,
                status: OfficialExamStatus.PASSED,
                ...(groupId || scoped
                    ? { groupId: groupId ?? { in: scoped } }
                    : {}),
            },
            select: { studentId: true },
            distinct: ['studentId'],
        });
        const exclude = new Set(passedIds.map((p) => p.studentId));

        const students = await this.prisma.student.findMany({
            where: {
                organizationId,
                status: { in: [StudentStatus.ACTIVE, StudentStatus.ENROLLED] },
                ...(groupId ? { groupId } : {}),
                ...(scoped ? { groupId: { in: scoped } } : {}),
                ...(query.branchId ? { branchId: query.branchId } : {}),
                ...(q
                    ? {
                          OR: [
                              { firstName: { contains: q, mode: 'insensitive' } },
                              { lastName: { contains: q, mode: 'insensitive' } },
                              { phone: { contains: q, mode: 'insensitive' } },
                          ],
                      }
                    : {}),
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                middleName: true,
                phone: true,
                status: true,
                category: true,
                groupId: true,
                group: { select: { id: true, name: true } },
            },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
            take: 300,
        });

        const open = await this.prisma.examResult.findMany({
            where: {
                organizationId,
                examType,
                status: { in: OPEN_STATUSES },
                studentId: { in: students.map((s) => s.id) },
            },
            select: { studentId: true, id: true, status: true, examinedAt: true },
        });
        const openByStudent = new Map(open.map((o) => [o.studentId, o]));

        return {
            data: students
                .filter((s) => !exclude.has(s.id))
                .map((s) => ({
                    ...s,
                    openAttempt: openByStudent.get(s.id) ?? null,
                })),
        };
    }

    async createBatch(organizationId: string, dto: CreateExamBatchDto, user: JwtPayload) {
        const status = dto.status ?? OfficialExamStatus.ATTENDED;
        if (status !== OfficialExamStatus.PLANNED && status !== OfficialExamStatus.ATTENDED) {
            throw new BadRequestException('Yangi yozuv uchun faqat Yozilgan yoki Ketgan holati');
        }

        const scoped = await this.scopeGroupIds(user, organizationId);
        const examinedAt = this.parseDay(dto.examinedAt);
        const uniqueIds = [...new Set(dto.studentIds.filter(Boolean))];
        if (!uniqueIds.length) {
            throw new BadRequestException('O‘quvchi tanlang');
        }

        const students = await this.prisma.student.findMany({
            where: {
                organizationId,
                id: { in: uniqueIds },
                status: { in: [StudentStatus.ACTIVE, StudentStatus.ENROLLED, StudentStatus.SUSPENDED] },
            },
            select: { id: true, groupId: true, firstName: true, lastName: true },
        });
        if (students.length !== uniqueIds.length) {
            throw new BadRequestException('Ba’zi o‘quvchilar topilmadi yoki faol emas');
        }
        if (scoped) {
            for (const s of students) {
                if (!s.groupId || !scoped.includes(s.groupId)) {
                    throw new ForbiddenException('Faqat o‘z guruhingizdagi o‘quvchini yozishingiz mumkin');
                }
            }
        }

        const existingOpen = await this.prisma.examResult.findMany({
            where: {
                organizationId,
                examType: dto.examType,
                studentId: { in: uniqueIds },
                status: { in: OPEN_STATUSES },
            },
            select: { id: true, studentId: true },
        });
        const openMap = new Map(existingOpen.map((e) => [e.studentId, e.id]));

        const created: string[] = [];
        const updated: string[] = [];

        await this.prisma.$transaction(async (tx) => {
            for (const s of students) {
                const openId = openMap.get(s.id);
                if (openId) {
                    await tx.examResult.update({
                        where: { id: openId },
                        data: {
                            status,
                            passed: this.syncPassed(status),
                            examinedAt,
                            notes: dto.notes?.trim() || undefined,
                            recordedById: user.sub,
                            groupId: s.groupId,
                        },
                    });
                    updated.push(openId);
                } else {
                    const row = await tx.examResult.create({
                        data: {
                            organizationId,
                            studentId: s.id,
                            groupId: s.groupId,
                            examType: dto.examType,
                            status,
                            passed: this.syncPassed(status),
                            examinedAt,
                            notes: dto.notes?.trim() || null,
                            recordedById: user.sub,
                        },
                    });
                    created.push(row.id);
                }
            }
        });

        return { created: created.length, updated: updated.length, ids: [...created, ...updated] };
    }

    /**
     * Imtihonga yozish: guruh o‘quvchilari + kun.
     * Har biriga Nazariy / Amaliy uchun PLANNED yozuv; ixtiyoriy SMS.
     */
    async schedule(organizationId: string, dto: ScheduleExamDto, user: JwtPayload) {
        const scoped = await this.scopeGroupIds(user, organizationId);
        const examinedAt = this.parseDay(dto.examinedAt);
        const uniqueIds = [...new Set(dto.studentIds.filter(Boolean))];
        if (!uniqueIds.length) {
            throw new BadRequestException('O‘quvchi tanlang');
        }

        const students = await this.prisma.student.findMany({
            where: {
                organizationId,
                id: { in: uniqueIds },
                status: { in: [StudentStatus.ACTIVE, StudentStatus.ENROLLED, StudentStatus.SUSPENDED] },
                ...(dto.groupId ? { groupId: dto.groupId } : {}),
            },
            select: {
                id: true,
                groupId: true,
                firstName: true,
                lastName: true,
                phone: true,
                group: { select: { id: true, name: true, kind: true } },
            },
        });
        if (students.length !== uniqueIds.length) {
            throw new BadRequestException('Ba’zi o‘quvchilar topilmadi yoki faol emas');
        }
        if (scoped) {
            for (const s of students) {
                if (!s.groupId || !scoped.includes(s.groupId)) {
                    throw new ForbiddenException('Faqat o‘z guruhingizdagi o‘quvchini yozishingiz mumkin');
                }
            }
        }

        const existingOpen = await this.prisma.examResult.findMany({
            where: {
                organizationId,
                studentId: { in: uniqueIds },
                examType: { in: ALL_TYPES },
                status: { in: OPEN_STATUSES },
            },
            select: { id: true, studentId: true, examType: true },
        });
        const openKey = (studentId: string, examType: OfficialExamType) => `${studentId}:${examType}`;
        const openMap = new Map(existingOpen.map((e) => [openKey(e.studentId, e.examType), e.id]));

        let created = 0;
        let updated = 0;
        await this.prisma.$transaction(async (tx) => {
            for (const s of students) {
                for (const examType of ALL_TYPES) {
                    const key = openKey(s.id, examType);
                    const openId = openMap.get(key);
                    if (openId) {
                        await tx.examResult.update({
                            where: { id: openId },
                            data: {
                                status: OfficialExamStatus.PLANNED,
                                passed: false,
                                examinedAt,
                                recordedById: user.sub,
                                groupId: s.groupId,
                            },
                        });
                        updated += 1;
                    } else {
                        await tx.examResult.create({
                            data: {
                                organizationId,
                                studentId: s.id,
                                groupId: s.groupId,
                                examType,
                                status: OfficialExamStatus.PLANNED,
                                passed: false,
                                examinedAt,
                                recordedById: user.sub,
                            },
                        });
                        created += 1;
                    }
                }
            }
        });

        const sendSms = dto.sendSms !== false;
        let smsSent = 0;
        let skippedNoPhone = 0;
        const when = examinedAt.toLocaleDateString('uz-UZ', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
        const custom = dto.message?.trim();
        const phones = new Set<string>();
        if (sendSms) {
            for (const s of students) {
                const phone = (s.phone ?? '').trim();
                if (!phone) {
                    skippedNoPhone += 1;
                    continue;
                }
                if (phones.has(phone)) continue;
                phones.add(phone);
                const groupName = s.group?.name ?? 'guruh';
                const smsText =
                    custom ||
                    `Hurmatli o‘quvchi, ${when} kuni "${groupName}" guruhi imtihoniga yozildingiz. Vaqtida yetib keling!`;
                try {
                    await this.notifications.sendSms(
                        organizationId,
                        phone,
                        SmsTemplate.EXAM_REMINDER,
                        smsText,
                    );
                    smsSent += 1;
                } catch (e) {
                    this.logger.warn(
                        `Imtihon SMS yuborilmadi (${phone}): ${e instanceof Error ? e.message : e}`,
                    );
                }
            }
        }

        return {
            students: students.length,
            created,
            updated,
            smsSent,
            skippedNoPhone,
            examinedAt: examinedAt.toISOString(),
        };
    }

    async update(organizationId: string, id: string, dto: UpdateExamDto, user: JwtPayload) {
        const row = await this.prisma.examResult.findFirst({
            where: { id, organizationId },
            include: { student: { select: { id: true, groupId: true, status: true } } },
        });
        if (!row) throw new NotFoundException('Yozuv topilmadi');

        const scoped = await this.scopeGroupIds(user, organizationId);
        if (scoped) {
            if (!row.groupId || !scoped.includes(row.groupId)) {
                throw new ForbiddenException('Bu yozuvga ruxsat yo‘q');
            }
        }

        const status = dto.status ?? row.status;
        if (dto.status && RESULT_STATUSES.includes(dto.status) === false && OPEN_STATUSES.includes(dto.status) === false) {
            throw new BadRequestException('Holat noto‘g‘ri');
        }

        const updated = await this.prisma.examResult.update({
            where: { id },
            data: {
                ...(dto.examType ? { examType: dto.examType } : {}),
                ...(dto.status ? { status: dto.status, passed: this.syncPassed(dto.status) } : {}),
                ...(dto.score !== undefined ? { score: dto.score } : {}),
                ...(dto.protocolNo !== undefined ? { protocolNo: dto.protocolNo?.trim() || null } : {}),
                ...(dto.examinedAt ? { examinedAt: this.parseDay(dto.examinedAt) } : {}),
                ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
                recordedById: user.sub,
            },
            include: {
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        phone: true,
                        status: true,
                        groupId: true,
                    },
                },
                group: { select: { id: true, name: true } },
            },
        });

        let graduated = false;
        if (
            dto.graduateIfComplete !== false &&
            status === OfficialExamStatus.PASSED
        ) {
            graduated = await this.tryGraduateStudent(organizationId, row.studentId);
        }

        return { ...updated, graduated };
    }

    private async tryGraduateStudent(organizationId: string, studentId: string): Promise<boolean> {
        const student = await this.prisma.student.findFirst({
            where: { id: studentId, organizationId },
            select: {
                status: true,
                group: { select: { kind: true } },
            },
        });
        // Qayta tayyorlash guruhiga avto-bitirish ta’sir qilmasin
        if (!student || student.group?.kind === 'RETRAINING') return false;
        if (student.status === StudentStatus.GRADUATED || student.status === StudentStatus.DROPPED) {
            return false;
        }

        const passed = await this.prisma.examResult.findMany({
            where: {
                organizationId,
                studentId,
                status: OfficialExamStatus.PASSED,
            },
            select: { examType: true },
            distinct: ['examType'],
        });
        const types = new Set(passed.map((p) => p.examType));
        if (!ALL_TYPES.every((t) => types.has(t))) return false;

        await this.prisma.student.update({
            where: { id: studentId },
            data: { status: StudentStatus.GRADUATED, graduatedAt: new Date() },
        });
        return true;
    }

    async remove(organizationId: string, id: string, user: JwtPayload) {
        const row = await this.prisma.examResult.findFirst({
            where: { id, organizationId },
            include: { certificate: { select: { id: true } } },
        });
        if (!row) throw new NotFoundException('Yozuv topilmadi');

        const scoped = await this.scopeGroupIds(user, organizationId);
        if (scoped) {
            if (!row.groupId || !scoped.includes(row.groupId)) {
                throw new ForbiddenException('Bu yozuvga ruxsat yo‘q');
            }
        }
        if (row.certificate) {
            throw new BadRequestException('Sertifikat bog‘langan — o‘chirib bo‘lmaydi');
        }

        await this.prisma.examResult.delete({ where: { id } });
        return { ok: true };
    }
}
