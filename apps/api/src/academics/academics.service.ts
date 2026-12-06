import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BranchScopeService } from '../common/branch-scope.service';
import {
    CreateAcademicYearDto,
    CreateRoomDto,
    CreateSubjectDto,
    SetClassSubjectsDto,
    TermInputDto,
    UpdateAcademicYearDto,
    UpdateRoomDto,
    UpdateSubjectDto,
} from './academics.dto';
import { assertResponsibleStaff, normalizeEquipment, parseEquipment } from './room-equipment.util';
import { isCameraOnline } from '../cameras/camera-online.util';

/** Fan o‘qitishi mumkin bo‘lgan rollar. */
const TEACHING_ROLES: UserRole[] = [
    UserRole.TEACHER,
    UserRole.CLASS_TEACHER,
    UserRole.HEAD_TEACHER,
    UserRole.DIRECTOR,
];

const DAY_MS = 86_400_000;

const ROOM_INCLUDE = {
    branch: { select: { id: true, name: true } },
    classes: { where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } },
    responsibleStaff: { select: { id: true, firstName: true, lastName: true, middleName: true, role: true, position: true } },
    camera: {
        select: {
            id: true,
            name: true,
            ipAddress: true,
            status: true,
            lastSeenAt: true,
            credentialsSet: true,
            agent: { select: { lastSeenAt: true, isActive: true } },
        },
    },
    _count: { select: { classes: true } },
} satisfies Prisma.RoomInclude;

@Injectable()
export class AcademicsService {
    constructor(
        private prisma: PrismaService,
        private branchScope: BranchScopeService,
    ) {}

    // ───────────── O‘quv yili ─────────────

    private parseDate(value: string, label: string): Date {
        const d = new Date(value);
        if (Number.isNaN(d.getTime()))
            throw new BadRequestException(`${label} noto‘g‘ri`);
        return d;
    }

    private assertRange(start: Date, end: Date, label = 'O‘quv yili') {
        if (end <= start)
            throw new BadRequestException(`${label}: tugash sanasi boshlanishdan keyin bo‘lishi kerak`);
    }

    /** Berilgan choraklarni tekshiradi; berilmasa — yilni 4 ta teng chorakka bo‘ladi. */
    private buildTerms(start: Date, end: Date, input?: TermInputDto[]) {
        if (input?.length) {
            const terms = input.map((t, i) => {
                const s = this.parseDate(t.startDate, `${t.name} boshlanishi`);
                const e = this.parseDate(t.endDate, `${t.name} tugashi`);
                this.assertRange(s, e, t.name);
                if (s < start || e > end)
                    throw new BadRequestException(`${t.name} o‘quv yili oralig‘idan tashqarida`);
                return { number: i + 1, name: t.name.trim(), startDate: s, endDate: e };
            });
            for (let i = 1; i < terms.length; i++) {
                if (terms[i].startDate < terms[i - 1].endDate)
                    throw new BadRequestException(`${terms[i].name} oldingi chorak bilan ustma-ust`);
            }
            return terms;
        }
        const total = end.getTime() - start.getTime();
        return [1, 2, 3, 4].map((n) => {
            const s = new Date(start.getTime() + Math.round((total * (n - 1)) / 4));
            const e = n === 4 ? end : new Date(start.getTime() + Math.round((total * n) / 4) - DAY_MS);
            return { number: n, name: `${n}-chorak`, startDate: s, endDate: e };
        });
    }

    listYears(organizationId: string) {
        return this.prisma.academicYear.findMany({
            where: { organizationId },
            include: {
                terms: { orderBy: { number: 'asc' } },
                _count: { select: { classes: true } },
            },
            orderBy: { startDate: 'desc' },
        });
    }

    async currentYear(organizationId: string) {
        return this.prisma.academicYear.findFirst({
            where: { organizationId, isCurrent: true },
            include: { terms: { orderBy: { number: 'asc' } } },
        });
    }

    private async findYear(organizationId: string, id: string) {
        const year = await this.prisma.academicYear.findFirst({ where: { id, organizationId } });
        if (!year)
            throw new NotFoundException('O‘quv yili topilmadi');
        return year;
    }

    async createYear(organizationId: string, dto: CreateAcademicYearDto) {
        const start = this.parseDate(dto.startDate, 'Boshlanish sanasi');
        const end = this.parseDate(dto.endDate, 'Tugash sanasi');
        this.assertRange(start, end);
        const terms = this.buildTerms(start, end, dto.terms);
        const hasCurrent = await this.prisma.academicYear.count({ where: { organizationId, isCurrent: true } });
        const makeCurrent = dto.isCurrent ?? hasCurrent === 0;
        try {
            return await this.prisma.$transaction(async (tx) => {
                if (makeCurrent)
                    await tx.academicYear.updateMany({ where: { organizationId }, data: { isCurrent: false } });
                return tx.academicYear.create({
                    data: {
                        organizationId,
                        name: dto.name.trim(),
                        startDate: start,
                        endDate: end,
                        isCurrent: makeCurrent,
                        terms: { create: terms },
                    },
                    include: { terms: { orderBy: { number: 'asc' } } },
                });
            });
        }
        catch (e) {
            this.rethrowUnique(e, 'Bunday nomli o‘quv yili bor');
        }
    }

    async updateYear(organizationId: string, id: string, dto: UpdateAcademicYearDto) {
        const year = await this.findYear(organizationId, id);
        const start = dto.startDate ? this.parseDate(dto.startDate, 'Boshlanish sanasi') : year.startDate;
        const end = dto.endDate ? this.parseDate(dto.endDate, 'Tugash sanasi') : year.endDate;
        this.assertRange(start, end);
        const terms = dto.terms ? this.buildTerms(start, end, dto.terms) : null;
        try {
            return await this.prisma.$transaction(async (tx) => {
                if (dto.isCurrent)
                    await tx.academicYear.updateMany({ where: { organizationId, id: { not: id } }, data: { isCurrent: false } });
                if (terms) {
                    await tx.term.deleteMany({ where: { academicYearId: id } });
                    await tx.term.createMany({ data: terms.map((t) => ({ ...t, academicYearId: id })) });
                }
                return tx.academicYear.update({
                    where: { id },
                    data: {
                        name: dto.name?.trim(),
                        startDate: start,
                        endDate: end,
                        isCurrent: dto.isCurrent,
                    },
                    include: { terms: { orderBy: { number: 'asc' } } },
                });
            });
        }
        catch (e) {
            this.rethrowUnique(e, 'Bunday nomli o‘quv yili bor');
        }
    }

    async deleteYear(organizationId: string, id: string) {
        await this.findYear(organizationId, id);
        const classes = await this.prisma.group.count({ where: { academicYearId: id } });
        if (classes > 0)
            throw new BadRequestException(`Bu o‘quv yiliga ${classes} ta sinf bog‘langan — avval ularni boshqa yilga o‘tkazing`);
        await this.prisma.academicYear.delete({ where: { id } });
        return { deleted: true, id };
    }

    // ───────────── Fanlar ─────────────

    listSubjects(organizationId: string, includeInactive = false) {
        return this.prisma.subject.findMany({
            where: { organizationId, ...(includeInactive ? {} : { isActive: true }) },
            include: { _count: { select: { classes: true } } },
            orderBy: { name: 'asc' },
        });
    }

    async createSubject(organizationId: string, dto: CreateSubjectDto) {
        try {
            return await this.prisma.subject.create({
                data: {
                    organizationId,
                    name: dto.name.trim(),
                    shortName: dto.shortName?.trim() || null,
                    color: dto.color ?? null,
                },
            });
        }
        catch (e) {
            this.rethrowUnique(e, 'Bunday fan allaqachon bor');
        }
    }

    async updateSubject(organizationId: string, id: string, dto: UpdateSubjectDto) {
        await this.findSubject(organizationId, id);
        try {
            return await this.prisma.subject.update({
                where: { id },
                data: {
                    name: dto.name?.trim(),
                    shortName: dto.shortName === undefined ? undefined : dto.shortName.trim() || null,
                    color: dto.color,
                    isActive: dto.isActive,
                },
            });
        }
        catch (e) {
            this.rethrowUnique(e, 'Bunday fan allaqachon bor');
        }
    }

    async deleteSubject(organizationId: string, id: string) {
        await this.findSubject(organizationId, id);
        const used = await this.prisma.classSubject.count({ where: { subjectId: id } });
        if (used > 0)
            throw new BadRequestException(`Fan ${used} ta sinfda o‘qitiladi — o‘chirish o‘rniga nofaol qiling`);
        const taught = await this.prisma.lesson.count({ where: { subjectId: id } });
        if (taught > 0)
            throw new BadRequestException('Bu fan bo‘yicha darslar o‘tilgan (davomat bor) — o‘chirish o‘rniga nofaol qiling');
        await this.prisma.subject.delete({ where: { id } });
        return { deleted: true, id };
    }

    private async findSubject(organizationId: string, id: string) {
        const subject = await this.prisma.subject.findFirst({ where: { id, organizationId } });
        if (!subject)
            throw new NotFoundException('Fan topilmadi');
        return subject;
    }

    // ───────────── Xonalar ─────────────

    async listRooms(organizationId: string, branchId?: string) {
        const rooms = await this.prisma.room.findMany({
            where: {
                organizationId,
                ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
            },
            include: ROOM_INCLUDE,
            orderBy: { name: 'asc' },
        });
        return rooms.map((r) => this.presentRoom(r));
    }

    async createRoom(organizationId: string, dto: CreateRoomDto) {
        if (dto.branchId)
            await this.branchScope.assertBranchInOrg(organizationId, dto.branchId);
        const cameraId = await this.assertRoomCamera(organizationId, dto.cameraId);
        const responsibleStaffId = await assertResponsibleStaff(this.prisma, organizationId, dto.responsibleStaffId);
        try {
            const room = await this.prisma.room.create({
                data: {
                    organizationId,
                    name: dto.name.trim(),
                    capacity: dto.capacity ?? null,
                    kind: dto.kind,
                    branchId: dto.branchId || null,
                    cameraId: cameraId ?? null,
                    responsibleStaffId: responsibleStaffId ?? null,
                    ...(dto.equipment !== undefined ? { equipment: normalizeEquipment(dto.equipment as Record<string, unknown>) } : {}),
                },
                include: ROOM_INCLUDE,
            });
            return this.presentRoom(room);
        }
        catch (e) {
            this.rethrowUnique(e, 'Bunday nomli xona bor');
        }
    }

    async updateRoom(organizationId: string, id: string, dto: UpdateRoomDto) {
        await this.findRoom(organizationId, id);
        if (dto.branchId)
            await this.branchScope.assertBranchInOrg(organizationId, dto.branchId);
        const cameraId = await this.assertRoomCamera(organizationId, dto.cameraId, id);
        const responsibleStaffId = await assertResponsibleStaff(this.prisma, organizationId, dto.responsibleStaffId);
        try {
            const room = await this.prisma.room.update({
                where: { id },
                data: {
                    name: dto.name?.trim(),
                    capacity: dto.capacity,
                    kind: dto.kind,
                    branchId: dto.branchId === undefined ? undefined : dto.branchId || null,
                    isActive: dto.isActive,
                    cameraId,
                    responsibleStaffId,
                    ...(dto.equipment !== undefined ? { equipment: normalizeEquipment(dto.equipment as Record<string, unknown>) } : {}),
                },
                include: ROOM_INCLUDE,
            });
            return this.presentRoom(room);
        }
        catch (e) {
            this.rethrowUnique(e, 'Bunday nomli xona bor');
        }
    }

    /** undefined — o‘zgarmaydi; '' — kamerani olib tashlash; aks holda kamera shu tashkilotniki va boshqa xonada emas. */
    private async assertRoomCamera(organizationId: string, cameraId: string | undefined, roomId?: string) {
        if (cameraId === undefined)
            return undefined;
        if (!cameraId)
            return null;
        const cam = await this.prisma.securityCamera.findFirst({
            where: { id: cameraId, organizationId },
            select: { id: true, room: { select: { id: true, name: true } } },
        });
        if (!cam)
            throw new NotFoundException('Kamera topilmadi');
        if (cam.room && cam.room.id !== roomId)
            throw new BadRequestException(`Kamera «${cam.room.name}» xonasiga biriktirilgan`);
        return cam.id;
    }

    private presentRoom(r: Prisma.RoomGetPayload<{ include: typeof ROOM_INCLUDE }>) {
        const { camera, equipment, ...rest } = r;
        return {
            ...rest,
            equipment: parseEquipment(equipment),
            camera: camera
                ? {
                    id: camera.id,
                    name: camera.name,
                    ipAddress: camera.ipAddress,
                    credentialsSet: camera.credentialsSet,
                    isOnline: isCameraOnline(camera),
                }
                : null,
        };
    }

    async deleteRoom(organizationId: string, id: string) {
        await this.findRoom(organizationId, id);
        // Sinflardagi bog‘lanish onDelete: SetNull — sinf xonasiz qoladi.
        await this.prisma.room.delete({ where: { id } });
        return { deleted: true, id };
    }

    private async findRoom(organizationId: string, id: string) {
        const room = await this.prisma.room.findFirst({ where: { id, organizationId } });
        if (!room)
            throw new NotFoundException('Xona topilmadi');
        return room;
    }

    // ───────────── Sinf fanlari ─────────────

    private async findClass(organizationId: string, groupId: string) {
        const group = await this.prisma.group.findFirst({ where: { id: groupId, organizationId } });
        if (!group)
            throw new NotFoundException('Sinf topilmadi');
        return group;
    }

    async listClassSubjects(organizationId: string, groupId: string) {
        await this.findClass(organizationId, groupId);
        return this.prisma.classSubject.findMany({
            where: { groupId },
            include: {
                subject: { select: { id: true, name: true, shortName: true, color: true } },
                teacher: { select: { id: true, firstName: true, lastName: true, role: true } },
            },
            orderBy: { subject: { name: 'asc' } },
        });
    }

    /** Sinf fanlari ro‘yxatini to‘liq almashtiradi (yo‘qlari o‘chiriladi). */
    async setClassSubjects(organizationId: string, groupId: string, dto: SetClassSubjectsDto) {
        await this.findClass(organizationId, groupId);
        const subjectIds = dto.subjects.map((s) => s.subjectId);
        if (new Set(subjectIds).size !== subjectIds.length)
            throw new BadRequestException('Bir fan ikki marta berilgan');
        const subjects = await this.prisma.subject.count({ where: { organizationId, id: { in: subjectIds } } });
        if (subjects !== subjectIds.length)
            throw new BadRequestException('Fanlardan biri topilmadi');
        const teacherIds = [...new Set(dto.subjects.map((s) => s.teacherId).filter((x): x is string => !!x))];
        if (teacherIds.length) {
            const ok = await this.prisma.user.count({
                where: { id: { in: teacherIds }, organizationId, role: { in: TEACHING_ROLES }, isActive: true },
            });
            if (ok !== teacherIds.length)
                throw new BadRequestException('O‘qituvchi topilmadi yoki fan o‘qita olmaydi');
        }
        await this.prisma.$transaction([
            // Sinfdan olib tashlangan fanning jadvaldagi darslari ham o‘chadi.
            this.prisma.timetableEntry.deleteMany({ where: { groupId, subjectId: { notIn: subjectIds } } }),
            this.prisma.classSubject.deleteMany({ where: { groupId, subjectId: { notIn: subjectIds } } }),
            ...dto.subjects.map((s) => this.prisma.classSubject.upsert({
                where: { groupId_subjectId: { groupId, subjectId: s.subjectId } },
                update: { teacherId: s.teacherId || null, hoursPerWeek: s.hoursPerWeek ?? 1 },
                create: { groupId, subjectId: s.subjectId, teacherId: s.teacherId || null, hoursPerWeek: s.hoursPerWeek ?? 1 },
            })),
        ]);
        return this.listClassSubjects(organizationId, groupId);
    }

    /** Fan o‘qita oladigan xodimlar (sinf fanlari formasi uchun). */
    teacherOptions(organizationId: string) {
        return this.prisma.user.findMany({
            where: { organizationId, role: { in: TEACHING_ROLES }, isActive: true },
            select: { id: true, firstName: true, lastName: true, role: true },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        });
    }

    private rethrowUnique(e: unknown, message: string): never {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
            throw new ConflictException(message);
        throw e;
    }
}
