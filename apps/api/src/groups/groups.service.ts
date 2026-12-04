import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateGroupDto, ExamReminderDto, UpdateGroupDto } from './groups.dto';
import { MAX_GROUP_SIZE } from '@schoolhub/shared';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { OfficialExamStatus, OfficialExamType, SmsTemplate, StudentStatus, UserRole } from '@prisma/client';

const EXAM_TYPES: OfficialExamType[] = [
    OfficialExamType.THEORY,
    OfficialExamType.AREA,
];

export type GroupExamTypeProgress = {
    passed: number;
    awaiting: number;
    failed: number;
};

export type GroupExamProgress = {
    studentCount: number;
    completeCount: number;
    percent: number;
    byType: Record<OfficialExamType, GroupExamTypeProgress>;
};
@Injectable()
export class GroupsService {
    private readonly logger = new Logger(GroupsService.name);
    constructor(
        private prisma: PrismaService,
        private branchScope: BranchScopeService,
        private notifications: NotificationsService,
    ) { }
    /** Sinf maydonlari: o‘quv yili (yo‘q bo‘lsa joriysi), xona, nom ("5-A"). */
    private async resolveSchoolFields(
        organizationId: string,
        dto: { name?: string; gradeLevel?: number; letter?: string; academicYearId?: string; roomId?: string },
        existing?: { name: string; gradeLevel: number | null; letter: string | null },
    ) {
        const out: {
            name?: string;
            letter?: string | null;
            academicYearId?: string | null;
            roomId?: string | null;
            year?: { startDate: Date; endDate: Date } | null;
        } = {};
        if (dto.academicYearId !== undefined) {
            if (dto.academicYearId === '') {
                out.academicYearId = null;
                out.year = null;
            }
            else {
                const year = await this.prisma.academicYear.findFirst({
                    where: { id: dto.academicYearId, organizationId },
                    select: { id: true, startDate: true, endDate: true },
                });
                if (!year)
                    throw new BadRequestException('O‘quv yili topilmadi');
                out.academicYearId = year.id;
                out.year = year;
            }
        }
        else if (!existing) {
            const current = await this.prisma.academicYear.findFirst({
                where: { organizationId, isCurrent: true },
                select: { id: true, startDate: true, endDate: true },
            });
            out.academicYearId = current?.id ?? null;
            out.year = current ?? null;
        }
        if (dto.roomId !== undefined) {
            if (dto.roomId === '') {
                out.roomId = null;
            }
            else {
                const room = await this.prisma.room.findFirst({ where: { id: dto.roomId, organizationId }, select: { id: true } });
                if (!room)
                    throw new BadRequestException('Xona topilmadi');
                out.roomId = room.id;
            }
        }
        if (dto.letter !== undefined)
            out.letter = dto.letter.trim().toUpperCase() || null;
        const grade = dto.gradeLevel ?? existing?.gradeLevel ?? null;
        const letter = out.letter !== undefined ? out.letter : existing?.letter ?? null;
        const explicitName = dto.name?.trim();
        if (explicitName)
            out.name = explicitName;
        else if (grade && (dto.gradeLevel !== undefined || dto.letter !== undefined || !existing))
            out.name = letter ? `${grade}-${letter}` : `${grade}-sinf`;
        else if (!existing)
            throw new BadRequestException('Sinf nomi yoki sinf darajasi kerak');
        return out;
    }
    /** Bitta o‘quv yilida bir xil sinf (masalan ikkita faol "7-A") bo‘lmasin. */
    private async assertUniqueClass(organizationId: string, academicYearId: string | null | undefined, name: string, exceptId?: string) {
        if (!academicYearId)
            return;
        const dup = await this.prisma.group.findFirst({
            where: {
                organizationId,
                academicYearId,
                isActive: true,
                name: { equals: name, mode: 'insensitive' },
                ...(exceptId ? { id: { not: exceptId } } : {}),
            },
            select: { id: true },
        });
        if (dup)
            throw new BadRequestException(`«${name}» sinfi bu o‘quv yilida allaqachon bor`);
    }
    private async assertLeader(organizationId: string, leaderId?: string) {
        if (!leaderId)
            return;
        const leader = await this.prisma.user.findFirst({
            where: {
                id: leaderId,
                organizationId,
                role: UserRole.CLASS_TEACHER,
                isActive: true,
            },
            select: { id: true },
        });
        if (!leader)
            throw new BadRequestException('Faol sinf rahbari topilmadi');
    }
    private parseDate(value: string, label: string): Date {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
        if (m) {
            return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
        }
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) {
            throw new BadRequestException(`${label} noto‘g‘ri`);
        }
        return d;
    }
    private assertDateRange(start: Date, end: Date) {
        if (end.getTime() < start.getTime()) {
            throw new BadRequestException('Tugash sanasi boshlanishidan oldin bo‘lmasligi kerak');
        }
    }
    private async graduateGroupStudents(groupId: string, at = new Date()) {
        await this.prisma.student.updateMany({
            where: {
                groupId,
                status: { notIn: [StudentStatus.DROPPED, StudentStatus.GRADUATED] },
            },
            data: { status: StudentStatus.GRADUATED, graduatedAt: at },
        });
    }
    async create(organizationId: string, dto: CreateGroupDto) {
        const maxStudents = Math.min(dto.maxStudents || MAX_GROUP_SIZE, MAX_GROUP_SIZE);
        await this.assertLeader(organizationId, dto.leaderId);
        await this.assertTheoryTeacher(organizationId, dto.theoryTeacherId);
        await this.assertInstructors(organizationId, dto.instructorIds);
        if (dto.branchId) {
            await this.branchScope.assertBranchInOrg(organizationId, dto.branchId);
        }
        const school = await this.resolveSchoolFields(organizationId, dto);
        await this.assertUniqueClass(organizationId, school.academicYearId, school.name!);
        const startDate = dto.startDate ? this.parseDate(dto.startDate, 'Boshlanish sanasi') : school.year?.startDate ?? null;
        const endDate = dto.endDate ? this.parseDate(dto.endDate, 'Tugash sanasi') : school.year?.endDate ?? null;
        if (startDate && endDate)
            this.assertDateRange(startDate, endDate);
        const { instructorIds, startDate: _s, endDate: _e, name: _n, letter: _l, academicYearId: _y, roomId: _r, ...groupData } = dto;
        const group = await this.prisma.group.create({
            data: {
                ...groupData,
                name: school.name!,
                letter: school.letter ?? null,
                academicYearId: school.academicYearId ?? null,
                roomId: school.roomId ?? null,
                category: dto.category ?? '',
                kind: dto.kind ?? 'STANDARD',
                startDate,
                endDate,
                organizationId,
                maxStudents,
                isActive: true,
                // Maktab sinfi (daraja berilgan) darhol faol; aks holda eski "yig‘ish → tasdiqlash" oqimi.
                confirmedAt: dto.gradeLevel ? new Date() : null,
                confirmedById: null,
                instructors: instructorIds?.length
                    ? {
                        create: instructorIds.map((instructorId) => ({ instructorId })),
                    }
                    : undefined,
            },
            include: {
                theoryTeacher: { select: { id: true, firstName: true, lastName: true } },
                leader: { select: { id: true, firstName: true, lastName: true } },
                instructors: { include: { instructor: { select: { id: true, firstName: true, lastName: true } } } },
                _count: { select: { students: true } },
            },
        });
        return group;
    }
    async findAll(organizationId: string, user: JwtPayload, branchId?: string, status?: string, kind?: string, fields?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        const normalized = (status ?? 'active').toLowerCase();
        /** forming = yig‘ilayotgan; active = tasdiqlangan faol; confirmed = katalog; open = yig‘ish+faol */
        let statusWhere: Record<string, unknown> = { confirmedAt: { not: null }, isActive: true };
        if (normalized === 'all') {
            statusWhere = {};
        }
        else if (normalized === 'forming' || normalized === 'pending' || normalized === 'intake') {
            statusWhere = { confirmedAt: null, isActive: true };
        }
        else if (normalized === 'confirmed' || normalized === 'catalog') {
            statusWhere = { confirmedAt: { not: null } };
        }
        else if (normalized === 'inactive' || normalized === 'completed') {
            statusWhere = { isActive: false };
        }
        else if (normalized === 'open' || normalized === 'enrollable') {
            statusWhere = { isActive: true };
        }
        else if (normalized === 'active') {
            statusWhere = { confirmedAt: { not: null }, isActive: true };
        }
        const kindNorm = (kind ?? '').trim().toUpperCase();
        const kindWhere = kindNorm === 'STANDARD' || kindNorm === 'RETRAINING'
            ? { kind: kindNorm as 'STANDARD' | 'RETRAINING' }
            : {};
        const where = {
            organizationId,
            ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            ...(user.role === UserRole.CLASS_TEACHER ? { leaderId: user.sub } : {}),
            ...statusWhere,
            ...kindWhere,
        };
        if ((fields ?? '').toLowerCase() === 'minimal') {
            return this.prisma.group.findMany({
                where,
                select: { id: true, name: true },
                orderBy: { createdAt: 'desc' },
            });
        }
        return this.prisma.group.findMany({
            where,
            include: {
                theoryTeacher: { select: { id: true, firstName: true, lastName: true } },
                leader: { select: { id: true, firstName: true, lastName: true } },
                instructors: { include: { instructor: { select: { id: true, firstName: true, lastName: true } } } },
                confirmedBy: { select: { id: true, firstName: true, lastName: true } },
                academicYear: { select: { id: true, name: true, isCurrent: true } },
                room: { select: { id: true, name: true } },
                _count: { select: { students: true, subjects: true } },
            },
            orderBy: [{ gradeLevel: { sort: 'asc', nulls: 'last' } }, { letter: 'asc' }, { createdAt: 'desc' }],
        });
    }

    private emptyExamProgress(studentCount: number): GroupExamProgress {
        const emptyType = (): GroupExamTypeProgress => ({ passed: 0, awaiting: 0, failed: 0 });
        return {
            studentCount,
            completeCount: 0,
            percent: 0,
            byType: {
                THEORY: emptyType(),
                AREA: emptyType(),
                ROAD: emptyType(),
            },
        };
    }

    private async examProgressForGroups(
        organizationId: string,
        groupIds: string[],
    ): Promise<Map<string, GroupExamProgress>> {
        const map = new Map<string, GroupExamProgress>();
        if (!groupIds.length) return map;

        const students = await this.prisma.student.findMany({
            where: {
                organizationId,
                groupId: { in: groupIds },
                status: { in: [StudentStatus.ACTIVE, StudentStatus.ENROLLED] },
            },
            select: { id: true, groupId: true },
        });
        const byGroup = new Map<string, string[]>();
        for (const id of groupIds) byGroup.set(id, []);
        for (const s of students) {
            if (!s.groupId) continue;
            byGroup.get(s.groupId)?.push(s.id);
        }
        for (const [gid, ids] of byGroup) {
            map.set(gid, this.emptyExamProgress(ids.length));
        }

        const studentIds = students.map((s) => s.id);
        if (!studentIds.length) return map;

        const results = await this.prisma.examResult.findMany({
            where: {
                organizationId,
                studentId: { in: studentIds },
            },
            select: {
                studentId: true,
                examType: true,
                status: true,
                examinedAt: true,
                createdAt: true,
            },
            orderBy: [{ examinedAt: 'desc' }, { createdAt: 'desc' }],
        });

        /** studentId -> examType -> latest status */
        const latest = new Map<string, Map<OfficialExamType, OfficialExamStatus>>();
        for (const r of results) {
            let perType = latest.get(r.studentId);
            if (!perType) {
                perType = new Map();
                latest.set(r.studentId, perType);
            }
            if (!perType.has(r.examType)) {
                perType.set(r.examType, r.status);
            }
        }

        const studentGroup = new Map(students.map((s) => [s.id, s.groupId!]));

        for (const [studentId, perType] of latest) {
            const gid = studentGroup.get(studentId);
            if (!gid) continue;
            const prog = map.get(gid);
            if (!prog) continue;
            for (const type of EXAM_TYPES) {
                const st = perType.get(type);
                if (!st) continue;
                if (st === OfficialExamStatus.PASSED) prog.byType[type].passed += 1;
                else if (st === OfficialExamStatus.FAILED || st === OfficialExamStatus.NO_SHOW) {
                    prog.byType[type].failed += 1;
                }
                else if (st === OfficialExamStatus.PLANNED || st === OfficialExamStatus.ATTENDED) {
                    prog.byType[type].awaiting += 1;
                }
            }
            if (EXAM_TYPES.every((t) => perType.get(t) === OfficialExamStatus.PASSED)) {
                prog.completeCount += 1;
            }
        }

        for (const prog of map.values()) {
            if (prog.studentCount > 0) {
                const sumPassed = prog.byType.THEORY.passed + prog.byType.AREA.passed;
                const denom = prog.studentCount * EXAM_TYPES.length;
                prog.percent = denom > 0 ? Math.round((sumPassed / denom) * 100) : 0;
            }
        }
        return map;
    }

    async getExamProgress(organizationId: string, groupId: string, user: JwtPayload) {
        const group = await this.findOne(groupId, organizationId, user);
        const map = await this.examProgressForGroups(organizationId, [group.id]);
        return map.get(group.id) ?? this.emptyExamProgress(group.students?.length ?? 0);
    }

    private examTypeLabel(type: OfficialExamType): string {
        switch (type) {
            case OfficialExamType.THEORY:
                return 'nazariy';
            case OfficialExamType.AREA:
                return 'amaliy';
            case OfficialExamType.ROAD:
                return 'amaliy';
            default:
                return type;
        }
    }

    async sendExamReminder(
        organizationId: string,
        groupId: string,
        dto: ExamReminderDto,
        user: JwtPayload,
    ) {
        const group = await this.prisma.group.findFirst({
            where: {
                id: groupId,
                organizationId,
                ...(user.role === UserRole.CLASS_TEACHER ? { leaderId: user.sub } : {}),
            },
            select: { id: true, name: true, branchId: true },
        });
        if (!group) throw new NotFoundException('Sinf topilmadi');
        this.branchScope.assertBranchAccess(user, group.branchId);

        const onlyNotPassed = dto.onlyNotPassed !== false;
        const students = await this.prisma.student.findMany({
            where: {
                organizationId,
                groupId,
                status: { in: [StudentStatus.ACTIVE, StudentStatus.ENROLLED] },
            },
            select: { id: true, firstName: true, lastName: true, phone: true },
        });
        if (!students.length) {
            throw new BadRequestException('Sinfda faol o‘quvchi yo‘q');
        }

        let targets = students;
        if (onlyNotPassed) {
            const passed = await this.prisma.examResult.findMany({
                where: {
                    organizationId,
                    examType: dto.examType,
                    status: OfficialExamStatus.PASSED,
                    studentId: { in: students.map((s) => s.id) },
                },
                select: { studentId: true },
                distinct: ['studentId'],
            });
            const passedSet = new Set(passed.map((p) => p.studentId));
            targets = students.filter((s) => !passedSet.has(s.id));
        }
        if (!targets.length) {
            throw new BadRequestException('SMS uchun o‘quvchi yo‘q (hammasi o‘tgan)');
        }

        const when = dto.examinedAt
            ? this.formatSmsDate(this.parseDate(dto.examinedAt, 'Imtihon sanasi'))
            : null;
        const typeLabel = this.examTypeLabel(dto.examType);
        const custom = dto.message?.trim();
        const defaultText = when
            ? `Hurmatli o‘quvchi, "${group.name}" sinfi — ${typeLabel} imtihoni ${when}. Vaqtida yetib keling!`
            : `Hurmatli o‘quvchi, "${group.name}" sinfi — ${typeLabel} imtihoniga tayyorlaning. Batafsil ma’lumot uchun maktabga murojaat qiling.`;
        const smsText = custom || defaultText;

        let smsSent = 0;
        let skippedNoPhone = 0;
        const phones = new Set<string>();
        for (const s of targets) {
            const phone = (s.phone ?? '').trim();
            if (!phone) {
                skippedNoPhone += 1;
                continue;
            }
            if (phones.has(phone)) continue;
            phones.add(phone);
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

        return {
            groupId: group.id,
            examType: dto.examType,
            targets: targets.length,
            smsSent,
            skippedNoPhone,
            smsText,
        };
    }
    async findOne(id: string, organizationId?: string, user?: JwtPayload) {
        const group = await this.prisma.group.findFirst({
            where: {
                id,
                ...(organizationId ? { organizationId } : {}),
                ...(user?.role === UserRole.CLASS_TEACHER ? { leaderId: user.sub } : {}),
            },
            include: {
                students: true,
                theoryTeacher: true,
                leader: { select: { id: true, firstName: true, lastName: true } },
                instructors: { include: { instructor: true } },
                schedules: { orderBy: { startAt: 'asc' }, take: 20 },
                course: true,
                academicYear: { select: { id: true, name: true, isCurrent: true } },
                room: { select: { id: true, name: true } },
            },
        });
        if (!group)
            throw new NotFoundException('Sinf topilmadi');
        if (user)
            this.branchScope.assertBranchAccess(user, group.branchId);
        return group;
    }
    async update(organizationId: string, id: string, dto: UpdateGroupDto) {
        const existing = await this.findOne(id, organizationId);
        await this.assertLeader(organizationId, dto.leaderId);
        await this.assertTheoryTeacher(organizationId, dto.theoryTeacherId);
        await this.assertInstructors(organizationId, dto.instructorIds);
        if (dto.maxStudents && dto.maxStudents > MAX_GROUP_SIZE) {
            throw new BadRequestException(`Maksimum sinf hajmi: ${MAX_GROUP_SIZE}`);
        }
        const school = await this.resolveSchoolFields(organizationId, dto, existing);
        if (school.name !== undefined || school.academicYearId !== undefined) {
            await this.assertUniqueClass(
                organizationId,
                school.academicYearId !== undefined ? school.academicYearId : existing.academicYearId,
                school.name ?? existing.name,
                id,
            );
        }
        const { instructorIds, startDate, endDate, name: _n, letter: _l, academicYearId: _y, roomId: _r, ...rest } = dto;
        const data: Record<string, unknown> = { ...rest };
        if (school.name !== undefined)
            data.name = school.name;
        if (school.letter !== undefined)
            data.letter = school.letter;
        if (school.academicYearId !== undefined)
            data.academicYearId = school.academicYearId;
        if (school.roomId !== undefined)
            data.roomId = school.roomId;
        if (dto.leaderId === '')
            data.leaderId = null;
        if (dto.theoryTeacherId === '')
            data.theoryTeacherId = null;
        const nextStart = startDate ? this.parseDate(startDate, 'Boshlanish sanasi') : existing.startDate;
        const nextEnd = endDate ? this.parseDate(endDate, 'Tugash sanasi') : existing.endDate;
        if (startDate)
            data.startDate = nextStart;
        if (endDate)
            data.endDate = nextEnd;
        if (nextStart && nextEnd)
            this.assertDateRange(nextStart, nextEnd);
        const becomingInactive = dto.isActive === false && existing.isActive;
        const group = await this.prisma.group.update({
            where: { id },
            data: data as never,
            include: {
                theoryTeacher: { select: { id: true, firstName: true, lastName: true } },
                leader: { select: { id: true, firstName: true, lastName: true } },
                instructors: { include: { instructor: { select: { id: true, firstName: true, lastName: true } } } },
                _count: { select: { students: true } },
            },
        });
        if (instructorIds) {
            await this.prisma.groupInstructor.deleteMany({ where: { groupId: id } });
            if (instructorIds.length) {
                await this.prisma.groupInstructor.createMany({
                    data: instructorIds.map((instructorId) => ({ groupId: id, instructorId })),
                });
            }
        }
        if (becomingInactive) {
            await this.graduateGroupStudents(id);
        }
        return group;
    }
    async remove(organizationId: string, id: string) {
        const group = await this.findOne(id, organizationId);
        const now = new Date();
        await this.graduateGroupStudents(id, now);
        return this.prisma.group.update({
            where: { id },
            data: {
                isActive: false,
                endDate: group.endDate && group.endDate.getTime() < now.getTime()
                    ? group.endDate
                    : now,
            },
        });
    }

    private formatSmsDate(value?: Date | null) {
        if (!value || Number.isNaN(value.getTime())) return '';
        const local = new Date(value.getTime() + 5 * 60 * 60 * 1000);
        const dd = local.getUTCDate().toString().padStart(2, '0');
        const mm = (local.getUTCMonth() + 1).toString().padStart(2, '0');
        const yyyy = local.getUTCFullYear();
        return `${dd}.${mm}.${yyyy}`;
    }

    async confirm(organizationId: string, id: string, user: JwtPayload) {
        const [group, organization] = await Promise.all([
            this.prisma.group.findFirst({
                where: { id, organizationId, isActive: true },
                include: {
                    students: {
                        where: {
                            status: { in: [StudentStatus.ENROLLED, StudentStatus.ACTIVE] },
                        },
                        select: { id: true, phone: true },
                    },
                },
            }),
            this.prisma.organization.findUnique({
                where: { id: organizationId },
                select: { name: true },
            }),
        ]);
        if (!group) throw new NotFoundException('Sinf topilmadi');
        const orgName = organization?.name?.trim();
        if (!orgName) {
            throw new BadRequestException('Tashkilot nomi topilmadi — sozlamalarda to‘ldiring');
        }
        this.branchScope.assertBranchAccess(user, group.branchId);
        if (group.confirmedAt) {
            throw new BadRequestException('Sinf allaqachon tasdiqlangan');
        }
        if (group.students.length < 1) {
            throw new BadRequestException('Sinfda o‘quvchi yo‘q');
        }
        if (!group.startDate) {
            throw new BadRequestException('Sinf boshlanish sanasi kiritilmagan');
        }

        const now = new Date();
        const updated = await this.prisma.group.update({
            where: { id },
            data: {
                confirmedAt: now,
                confirmedById: user.sub,
                isActive: true,
            },
            include: {
                theoryTeacher: { select: { id: true, firstName: true, lastName: true } },
                leader: { select: { id: true, firstName: true, lastName: true } },
                instructors: { include: { instructor: { select: { id: true, firstName: true, lastName: true } } } },
                confirmedBy: { select: { id: true, firstName: true, lastName: true } },
                _count: { select: { students: true } },
            },
        });

        const when = this.formatSmsDate(group.startDate);
        const smsText =
            `Assalomu alaykum, siz "${orgName}"ga qabul qilindingiz. ${when} sanasi, soat 9:00 da o‘qishga yetib kelishingiz kerak.`;

        let smsSent = 0;
        const phones = new Set<string>();
        for (const student of group.students) {
            const phone = (student.phone ?? '').trim();
            if (!phone || phones.has(phone)) continue;
            phones.add(phone);
            try {
                await this.notifications.sendSms(
                    organizationId,
                    phone,
                    SmsTemplate.GROUP_ACCEPTED,
                    smsText,
                );
                smsSent += 1;
            } catch (e) {
                this.logger.warn(
                    `Sinf qabul SMS yuborilmadi (${phone}): ${e instanceof Error ? e.message : e}`,
                );
            }
        }

        return { ...updated, smsSent, smsText };
    }
    async removeStudent(organizationId: string, groupId: string, studentId: string, user: JwtPayload) {
        const group = await this.findOne(groupId, organizationId, user);
        if (user.role === UserRole.CLASS_TEACHER && group.leaderId !== user.sub) {
            throw new ForbiddenException('Faqat o‘z sinfingizni boshqarishingiz mumkin');
        }
        if (!group.students.find((s) => s.id === studentId)) {
            throw new NotFoundException('O\'quvchi bu sinfda emas');
        }
        return this.prisma.student.update({
            where: { id: studentId },
            data: { groupId: null, status: 'SUSPENDED' },
        });
    }
    async leaderCandidates(organizationId: string, user: JwtPayload, branchId?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        return this.prisma.user.findMany({
            where: {
                organizationId,
                role: UserRole.CLASS_TEACHER,
                isActive: true,
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            },
            select: { id: true, firstName: true, lastName: true, branchId: true },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        });
    }
    async teacherCandidates(organizationId: string, user: JwtPayload, branchId?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        return this.prisma.user.findMany({
            where: {
                organizationId,
                role: { in: [UserRole.TEACHER, UserRole.DRIVER] },
                isActive: true,
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            },
            select: { id: true, firstName: true, lastName: true, role: true, branchId: true },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        });
    }
    private async assertTheoryTeacher(organizationId: string, theoryTeacherId?: string | null) {
        if (!theoryTeacherId)
            return;
        const teacher = await this.prisma.user.findFirst({
            where: {
                id: theoryTeacherId,
                organizationId,
                role: { in: [UserRole.TEACHER, UserRole.DRIVER] },
                isActive: true,
            },
            select: { id: true },
        });
        if (!teacher)
            throw new BadRequestException('Faol o‘qituvchi topilmadi');
    }
    private async assertInstructors(organizationId: string, instructorIds?: string[]) {
        if (!instructorIds?.length)
            return;
        const found = await this.prisma.user.findMany({
            where: {
                id: { in: instructorIds },
                organizationId,
                role: UserRole.DRIVER,
                isActive: true,
            },
            select: { id: true },
        });
        if (found.length !== instructorIds.length)
            throw new BadRequestException('Ba’zi instruktorlar topilmadi yoki faol emas');
    }
}
