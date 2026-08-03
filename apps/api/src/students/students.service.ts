import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException, } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { IntegrationService } from '../integration/integration.service';
import { CreateStudentDto, UpdateStudentDto, EnrollStudentDto, UploadDocumentDto, SetStudentCredentialsDto, StaffReferralStudentDto, } from './students.dto';
import { CreateStudentRequestDto, UpdateStudentRequestStatusDto } from './student-requests.dto';
import { normalizePhone, MAX_GROUP_SIZE } from '@avtomaktab/shared';
import { DocumentType, StaffPayrollAdjustmentType, StudentStatus, UserRole, } from '@prisma/client';
import { hashPassword, normalizeLogin } from '../common/password.util';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { v4 as uuidv4 } from 'uuid';
import * as path from 'path';
import * as fs from 'fs';
function groupNameToSlug(name: string): string {
    const latin = name
        .toLowerCase()
        .replace(/oʻ|o'|ў/g, 'o')
        .replace(/gʻ|g'|ғ/g, 'g')
        .replace(/sh/g, 'sh')
        .replace(/ch/g, 'ch')
        .replace(/[^a-z0-9]+/g, '');
    if (latin.length >= 2)
        return latin.slice(0, 20);
    const digits = name.replace(/\D/g, '');
    return `g${digits || '1'}`.slice(0, 20);
}
export const STAFF_REFERRAL_ROLES: UserRole[] = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.INSTRUCTOR,
    UserRole.REGISTRAR,
    UserRole.GROUP_LEADER,
    UserRole.ACCOUNTANT,
    UserRole.THEORY_TEACHER,
];
@Injectable()
export class StudentsService {
    constructor(private prisma: PrismaService, private integration: IntegrationService, private branchScope: BranchScopeService, private inAppNotifications: InAppNotificationsService) { }
    private async nextGroupLogin(organizationId: string, groupName: string): Promise<string> {
        const slug = groupNameToSlug(groupName);
        const prefix = `${slug}-`;
        const existing = await this.prisma.user.findMany({
            where: {
                organizationId,
                role: UserRole.STUDENT,
                login: { startsWith: prefix },
            },
            select: { login: true },
        });
        let max = 0;
        for (const row of existing) {
            const suffix = row.login?.slice(prefix.length) ?? '';
            const n = parseInt(suffix, 10);
            if (!Number.isNaN(n) && n > max)
                max = n;
        }
        let seq = max + 1;
        for (;;) {
            const candidate = normalizeLogin(`${prefix}${String(seq).padStart(2, '0')}`);
            const taken = await this.prisma.user.findUnique({ where: { login: candidate } });
            if (!taken)
                return candidate;
            seq += 1;
        }
    }
    private async resolveStudentCredentials(organizationId: string, dto: {
        login?: string;
        password?: string;
    }, groupName?: string | null): Promise<{
        login: string;
        password: string;
    }> {
        if (dto.login?.trim()) {
            const login = normalizeLogin(dto.login);
            const taken = await this.prisma.user.findUnique({ where: { login } });
            if (taken)
                throw new ConflictException(`"${login}" login band`);
            const password = dto.password?.trim() || login;
            if (password.length < 6) {
                throw new BadRequestException('Parol kamida 6 belgidan iborat bo‘lishi kerak');
            }
            return { login, password };
        }
        if (groupName) {
            const login = await this.nextGroupLogin(organizationId, groupName);
            const password = dto.password?.trim() || login;
            return { login, password };
        }
        const fallback = normalizeLogin(`oquvchi-${Date.now().toString(36).slice(-6)}`);
        return {
            login: fallback,
            password: dto.password?.trim() || fallback,
        };
    }
    private async assertManagedStudent(user: JwtPayload, studentId: string) {
        const student = await this.prisma.student.findUnique({
            where: { id: studentId },
            select: {
                organizationId: true,
                branchId: true,
                group: { select: { leaderId: true } },
            },
        });
        if (!student)
            throw new NotFoundException('O‘quvchi topilmadi');
        if (user.organizationId && student.organizationId !== user.organizationId) {
            throw new ForbiddenException('Boshqa tashkilot ma’lumotiga ruxsat yo‘q');
        }
        if (user.role === UserRole.GROUP_LEADER && student.group?.leaderId !== user.sub) {
            throw new ForbiddenException('Faqat o‘z guruhingizdagi o‘quvchilarni boshqarishingiz mumkin');
        }
        this.branchScope.assertBranchAccess(user, student.branchId);
        return student;
    }
    private async assertOrgStudentUnique(organizationId: string, phone: string, opts?: {
        pinfl?: string | null;
        firstName?: string;
        lastName?: string;
        middleName?: string | null;
        excludeStudentId?: string;
    }) {
        const excludeStudentId = opts?.excludeStudentId;
        const phoneDup = await this.prisma.student.findFirst({
            where: {
                organizationId,
                phone,
                ...(excludeStudentId ? { id: { not: excludeStudentId } } : {}),
                status: { not: StudentStatus.DROPPED },
            },
            select: { id: true },
        });
        if (phoneDup) {
            throw new ConflictException('Bu o‘quvchi ushbu tashkilotda allaqachon mavjud');
        }
        const firstName = opts?.firstName?.trim();
        const lastName = opts?.lastName?.trim();
        if (firstName && lastName) {
            const middleName = opts?.middleName?.trim() || null;
            const nameDup = await this.prisma.student.findFirst({
                where: {
                    organizationId,
                    status: { not: StudentStatus.DROPPED },
                    ...(excludeStudentId ? { id: { not: excludeStudentId } } : {}),
                    firstName: { equals: firstName, mode: 'insensitive' },
                    lastName: { equals: lastName, mode: 'insensitive' },
                    ...(middleName
                        ? { middleName: { equals: middleName, mode: 'insensitive' } }
                        : { OR: [{ middleName: null }, { middleName: '' }] }),
                },
                select: { id: true },
            });
            if (nameDup) {
                throw new ConflictException('Bir xil ism, familiya va sharif bilan o‘quvchi allaqachon mavjud');
            }
        }
        const pinflNorm = opts?.pinfl?.trim();
        if (pinflNorm) {
            const pinflDup = await this.prisma.student.findFirst({
                where: {
                    organizationId,
                    pinfl: pinflNorm,
                    ...(excludeStudentId ? { id: { not: excludeStudentId } } : {}),
                    status: { not: StudentStatus.DROPPED },
                },
                select: { id: true },
            });
            if (pinflDup) {
                throw new ConflictException('Bu JSHSHIR (PINFL) bilan o‘quvchi ushbu tashkilotda allaqachon mavjud');
            }
        }
    }
    async create(organizationId: string, dto: CreateStudentDto, user: JwtPayload) {
        const phone = normalizePhone(dto.phone);
        const existingUser = await this.prisma.user.findUnique({
            where: { phone },
            select: { id: true, role: true },
        });
        if (existingUser) {
            throw new ConflictException(existingUser.role === UserRole.STUDENT
                ? 'Bu o‘quvchi allaqachon tizimda mavjud'
                : 'Bu telefon boshqa hisobga biriktirilgan');
        }
        await this.assertOrgStudentUnique(organizationId, phone, {
            pinfl: dto.pinfl,
            firstName: dto.firstName,
            lastName: dto.lastName,
            middleName: dto.middleName,
        });
        const group = dto.groupId
            ? await this.prisma.group.findFirst({
                where: {
                    id: dto.groupId,
                    organizationId,
                    isActive: true,
                    ...(user.role === UserRole.GROUP_LEADER ? { leaderId: user.sub } : {}),
                },
                include: { _count: { select: { students: true } } },
            })
            : null;
        if (dto.groupId && !group) {
            throw new ForbiddenException('Guruh topilmadi yoki sizga biriktirilmagan');
        }
        if (user.role === UserRole.GROUP_LEADER && !group) {
            throw new BadRequestException('Guruh rahbari o‘quvchini o‘z guruhiga biriktirishi shart');
        }
        if (group && group._count.students >= group.maxStudents) {
            throw new BadRequestException(`Guruh to‘liq (maksimum ${group.maxStudents} o‘quvchi)`);
        }
        const { login, password } = await this.resolveStudentCredentials(organizationId, { login: dto.login, password: dto.password }, group?.name);
        const passwordHash = await hashPassword(password);
        const branchId = group?.branchId ?? dto.branchId;
        const student = await this.prisma.$transaction(async (tx) => {
            const createdUser = await tx.user.create({
                data: {
                    organizationId,
                    branchId,
                    phone,
                    login,
                    passwordHash,
                    appPasswordPlain: password,
                    firstName: dto.firstName,
                    lastName: dto.lastName,
                    role: UserRole.STUDENT,
                },
            });
            return tx.student.create({
                data: {
                    firstName: dto.firstName,
                    lastName: dto.lastName,
                    middleName: dto.middleName,
                    phone,
                    pinfl: dto.pinfl,
                    category: dto.category ?? group?.category,
                    preferredTransmission: dto.preferredTransmission,
                    preferredFuelType: dto.preferredFuelType,
                    preferredDriverGender: dto.preferredDriverGender,
                    branchId,
                    groupId: group?.id,
                    address: dto.address,
                    birthDate: dto.birthDate ? new Date(dto.birthDate) : undefined,
                    organizationId,
                    userId: createdUser.id,
                    status: group ? StudentStatus.ENROLLED : StudentStatus.LEAD,
                    enrolledAt: group ? new Date() : undefined,
                },
                include: {
                    user: { select: { id: true, login: true, appPasswordPlain: true } },
                    group: true,
                },
            });
        });
        if (group)
            await this.integration.syncStudentEnrolled(organizationId, student);
        return {
            ...student,
            user: student.user
                ? { id: student.user.id, login: student.user.login }
                : null,
            credentials: { login, password },
        };
    }
    async createStaffReferral(user: JwtPayload, dto: StaffReferralStudentDto) {
        if (!user.organizationId) {
            throw new BadRequestException('Tashkilot topilmadi');
        }
        if (!STAFF_REFERRAL_ROLES.includes(user.role as UserRole)) {
            throw new ForbiddenException('Bu amal uchun ruxsat yo‘q');
        }
        const organizationId = user.organizationId;
        const phone = normalizePhone(dto.phone);
        const existingUser = await this.prisma.user.findUnique({
            where: { phone },
            select: { id: true, role: true },
        });
        if (existingUser) {
            throw new ConflictException(existingUser.role === UserRole.STUDENT
                ? 'Bu o‘quvchi allaqachon tizimda mavjud'
                : 'Bu telefon boshqa hisobga biriktirilgan');
        }
        await this.assertOrgStudentUnique(organizationId, phone, {
            pinfl: dto.pinfl,
            firstName: dto.firstName,
            lastName: dto.lastName,
            middleName: dto.middleName,
        });
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { referralBonusAmount: true },
        });
        const bonusAmount = Number(org?.referralBonusAmount ?? 100000);
        const branchId = dto.branchId ??
            (user.branchId && user.role !== UserRole.DIRECTOR ? user.branchId : undefined);
        const { login, password } = await this.resolveStudentCredentials(organizationId, {}, null);
        const passwordHash = await hashPassword(password);
        const now = new Date();
        const result = await this.prisma.$transaction(async (tx) => {
            const createdUser = await tx.user.create({
                data: {
                    organizationId,
                    branchId,
                    phone,
                    login,
                    passwordHash,
                    appPasswordPlain: password,
                    firstName: dto.firstName.trim(),
                    lastName: dto.lastName.trim(),
                    role: UserRole.STUDENT,
                },
            });
            const student = await tx.student.create({
                data: {
                    organizationId,
                    branchId,
                    userId: createdUser.id,
                    referredByUserId: user.sub,
                    firstName: dto.firstName.trim(),
                    lastName: dto.lastName.trim(),
                    middleName: dto.middleName?.trim(),
                    phone,
                    pinfl: dto.pinfl?.trim() || null,
                    category: dto.category ?? undefined,
                    preferredTransmission: dto.preferredTransmission,
                    preferredFuelType: dto.preferredFuelType,
                    preferredDriverGender: dto.preferredDriverGender,
                    address: dto.address,
                    birthDate: dto.birthDate ? new Date(dto.birthDate) : undefined,
                    notes: dto.notes,
                    status: StudentStatus.LEAD,
                },
                include: {
                    documents: {
                        select: {
                            id: true,
                            type: true,
                            fileName: true,
                            uploadedAt: true,
                        },
                    },
                },
            });
            let bonus: {
                amount: number;
                reason: string;
            } | null = null;
            if (bonusAmount > 0) {
                const reason = `O‘qishga olib kelgan: ${student.firstName} ${student.lastName} (${phone})`;
                await tx.staffPayrollAdjustment.create({
                    data: {
                        organizationId,
                        userId: user.sub,
                        type: StaffPayrollAdjustmentType.BONUS,
                        amount: bonusAmount,
                        reason,
                        periodYear: now.getFullYear(),
                        periodMonth: now.getMonth() + 1,
                        createdById: user.sub,
                    },
                });
                bonus = { amount: bonusAmount, reason };
            }
            return { student, bonus, credentials: { login, password } };
        });
        if (result.bonus) {
            try {
                await this.inAppNotifications.notifyUsers({
                    organizationId,
                    userIds: [user.sub],
                    title: 'O‘quvchi uchun bonus',
                    body: `${result.bonus.reason}. Bonus: ${result.bonus.amount.toLocaleString('uz-UZ')} so‘m`,
                    payload: {
                        href: '/students',
                        studentId: result.student.id,
                        type: 'REFERRAL_BONUS',
                    },
                });
            }
            catch {
            }
        }
        return {
            ...result.student,
            bonus: result.bonus,
            credentials: result.credentials,
        };
    }
    async listMyReferrals(user: JwtPayload) {
        if (!user.organizationId)
            return [];
        return this.prisma.student.findMany({
            where: {
                organizationId: user.organizationId,
                referredByUserId: user.sub,
                status: { not: StudentStatus.DROPPED },
            },
            orderBy: { createdAt: 'desc' },
            include: {
                documents: {
                    select: {
                        id: true,
                        type: true,
                        fileName: true,
                        uploadedAt: true,
                    },
                },
                group: { select: { id: true, name: true } },
            },
        });
    }
    async findAll(organizationId: string, user: JwtPayload, filters: {
        status?: string;
        groupId?: string;
        branchId?: string;
        q?: string;
        page?: number;
        limit?: number;
    }) {
        const page = filters.page || 1;
        const limit = filters.limit || 20;
        const skip = (page - 1) * limit;
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, filters.branchId);
        const q = filters.q?.trim();
        const where = {
            organizationId,
            ...(filters.status ? { status: filters.status as StudentStatus } : {}),
            ...(filters.groupId ? { groupId: filters.groupId } : {}),
            ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            ...(user.role === UserRole.GROUP_LEADER ? { group: { leaderId: user.sub } } : {}),
            ...(q
                ? {
                    OR: [
                        { firstName: { contains: q, mode: 'insensitive' as const } },
                        { lastName: { contains: q, mode: 'insensitive' as const } },
                        { phone: { contains: q } },
                    ],
                }
                : {}),
        };
        const [data, total] = await Promise.all([
            this.prisma.student.findMany({
                where,
                skip,
                take: limit,
                include: {
                    group: true,
                    user: { select: { id: true, login: true, appPasswordPlain: true } },
                    referredBy: {
                        select: { id: true, firstName: true, lastName: true, role: true },
                    },
                    documents: {
                        select: {
                            id: true,
                            type: true,
                            fileName: true,
                            mimeType: true,
                            sizeBytes: true,
                            uploadedAt: true,
                            updatedAt: true,
                        },
                    },
                    _count: { select: { payments: true } },
                },
                orderBy: { createdAt: 'desc' },
            }),
            this.prisma.student.count({ where }),
        ]);
        return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
    }
    async findOne(id: string, user?: JwtPayload) {
        const student = await this.prisma.student.findUnique({
            where: { id },
            include: {
                group: { include: { theoryTeacher: true, instructors: { include: { instructor: true } } } },
                documents: {
                    select: {
                        id: true,
                        type: true,
                        fileName: true,
                        mimeType: true,
                        sizeBytes: true,
                        uploadedAt: true,
                        updatedAt: true,
                    },
                },
                contracts: true,
                payments: { orderBy: { createdAt: 'desc' } },
                attendances: { take: 20, orderBy: { markedAt: 'desc' } },
                testAttempts: { take: 10, orderBy: { completedAt: 'desc' } },
                lessonProgress: { include: { module: true } },
                certificates: true,
            },
        });
        if (!student)
            throw new NotFoundException('O\'quvchi topilmadi');
        if (user?.role === UserRole.GROUP_LEADER && student.group?.leaderId !== user.sub) {
            throw new ForbiddenException('Faqat o‘z guruhingizdagi o‘quvchilarni ko‘rishingiz mumkin');
        }
        if (user)
            this.branchScope.assertBranchAccess(user, student.branchId);
        return student;
    }
    async update(id: string, dto: UpdateStudentDto, user: JwtPayload) {
        await this.assertManagedStudent(user, id);
        const existing = await this.prisma.student.findUnique({
            where: { id },
            select: { userId: true, phone: true },
        });
        if (!existing)
            throw new NotFoundException('O‘quvchi topilmadi');
        const phone = dto.phone ? normalizePhone(dto.phone) : undefined;
        const current = await this.prisma.student.findUnique({
            where: { id },
            select: {
                organizationId: true,
                firstName: true,
                lastName: true,
                middleName: true,
                phone: true,
                pinfl: true,
            },
        });
        if (!current)
            throw new NotFoundException('O‘quvchi topilmadi');
        if (phone && phone !== existing.phone) {
            const taken = await this.prisma.user.findFirst({
                where: {
                    phone,
                    ...(existing.userId ? { id: { not: existing.userId } } : {}),
                },
                select: { id: true, role: true },
            });
            if (taken) {
                throw new ConflictException(taken.role === UserRole.STUDENT
                    ? 'Bu o‘quvchi allaqachon tizimda mavjud'
                    : 'Bu telefon boshqa hisobga biriktirilgan');
            }
        }
        if (phone ||
            dto.firstName ||
            dto.lastName ||
            dto.middleName !== undefined ||
            dto.pinfl !== undefined) {
            await this.assertOrgStudentUnique(current.organizationId, phone ?? current.phone, {
                pinfl: dto.pinfl !== undefined ? dto.pinfl : current.pinfl,
                firstName: dto.firstName ?? current.firstName,
                lastName: dto.lastName ?? current.lastName,
                middleName: dto.middleName !== undefined ? dto.middleName : current.middleName,
                excludeStudentId: id,
            });
        }
        return this.prisma.$transaction(async (tx) => {
            const student = await tx.student.update({
                where: { id },
                data: {
                    ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
                    ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
                    ...(dto.middleName !== undefined
                        ? { middleName: dto.middleName?.trim() || null }
                        : {}),
                    ...(phone !== undefined ? { phone } : {}),
                    ...(dto.pinfl !== undefined
                        ? { pinfl: dto.pinfl?.trim() || null }
                        : {}),
                    ...(dto.category !== undefined ? { category: dto.category } : {}),
                    ...(dto.preferredTransmission !== undefined
                        ? { preferredTransmission: dto.preferredTransmission }
                        : {}),
                    ...(dto.preferredFuelType !== undefined
                        ? { preferredFuelType: dto.preferredFuelType }
                        : {}),
                    ...(dto.preferredDriverGender !== undefined
                        ? { preferredDriverGender: dto.preferredDriverGender }
                        : {}),
                    ...(dto.status !== undefined ? { status: dto.status } : {}),
                    ...(dto.address !== undefined
                        ? { address: dto.address?.trim() || null }
                        : {}),
                    ...(dto.birthDate !== undefined
                        ? {
                            birthDate: dto.birthDate && String(dto.birthDate).trim()
                                ? new Date(dto.birthDate)
                                : null,
                        }
                        : {}),
                    ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
                },
            });
            if (existing.userId) {
                await tx.user.update({
                    where: { id: existing.userId },
                    data: {
                        ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
                        ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
                        ...(phone !== undefined ? { phone } : {}),
                    },
                });
            }
            return student;
        });
    }
    async remove(id: string, user: JwtPayload) {
        await this.assertManagedStudent(user, id);
        return this.prisma.student.update({
            where: { id },
            data: { status: StudentStatus.DROPPED, groupId: null },
        });
    }
    async enroll(id: string, dto: EnrollStudentDto, user: JwtPayload) {
        await this.assertManagedStudent(user, id);
        const student = await this.findOne(id, user);
        const group = await this.prisma.group.findUnique({
            where: {
                id: dto.groupId,
                ...(user.role === UserRole.GROUP_LEADER ? { leaderId: user.sub } : {}),
            },
            include: { _count: { select: { students: true } } },
        });
        if (!group)
            throw new NotFoundException('Guruh topilmadi');
        if (group._count.students >= group.maxStudents) {
            throw new BadRequestException(`Guruh to'liq (maksimum ${MAX_GROUP_SIZE} o'quvchi)`);
        }
        const updated = await this.prisma.student.update({
            where: { id },
            data: {
                groupId: dto.groupId,
                status: StudentStatus.ENROLLED,
                enrolledAt: new Date(),
                totalFee: dto.totalFee ?? student.totalFee,
                branchId: group.branchId,
            },
        });
        await this.integration.syncStudentEnrolled(student.organizationId, updated);
        if (dto.createContract) {
            await this.prisma.contract.create({
                data: {
                    studentId: id,
                    number: `CNT-${Date.now()}`,
                },
            });
        }
        return updated;
    }
    async setCredentials(organizationId: string, studentId: string, dto: SetStudentCredentialsDto, user: JwtPayload) {
        await this.assertManagedStudent(user, studentId);
        const student = await this.prisma.student.findFirst({
            where: { id: studentId, organizationId },
        });
        if (!student)
            throw new NotFoundException('O\'quvchi topilmadi');
        const login = normalizeLogin(dto.login);
        const taken = await this.prisma.user.findFirst({
            where: { login, id: student.userId ? { not: student.userId } : undefined },
        });
        if (taken)
            throw new ConflictException(`"${login}" login band`);
        const passwordHash = await hashPassword(dto.password);
        if (student.userId) {
            await this.prisma.user.update({
                where: { id: student.userId },
                data: {
                    login,
                    passwordHash,
                    appPasswordPlain: dto.password,
                    isActive: true,
                },
            });
        }
        else {
            const created = await this.prisma.user.create({
                data: {
                    organizationId,
                    branchId: student.branchId,
                    phone: student.phone,
                    login,
                    passwordHash,
                    appPasswordPlain: dto.password,
                    firstName: student.firstName,
                    lastName: student.lastName,
                    role: UserRole.STUDENT,
                },
            });
            await this.prisma.student.update({
                where: { id: studentId },
                data: { userId: created.id },
            });
        }
        return { studentId, login, password: dto.password };
    }
    async regenerateCredentials(organizationId: string, studentId: string, user: JwtPayload) {
        await this.assertManagedStudent(user, studentId);
        const student = await this.prisma.student.findFirst({
            where: { id: studentId, organizationId },
            include: { group: true, user: true },
        });
        if (!student)
            throw new NotFoundException('O\'quvchi topilmadi');
        let login: string;
        let password: string;
        if (student.user?.login && student.user.appPasswordPlain) {
            login = student.user.login;
            password = student.user.appPasswordPlain;
            return { studentId, login, password };
        }
        if (student.user?.login) {
            login = student.user.login;
            password = login;
        }
        else if (student.group) {
            ({ login, password } = await this.resolveStudentCredentials(organizationId, {}, student.group.name));
        }
        else {
            throw new BadRequestException('Avval o‘quvchini guruhga biriktiring');
        }
        const passwordHash = await hashPassword(password);
        if (student.userId) {
            await this.prisma.user.update({
                where: { id: student.userId },
                data: { login, passwordHash, appPasswordPlain: password, isActive: true },
            });
        }
        else {
            const created = await this.prisma.user.create({
                data: {
                    organizationId,
                    branchId: student.branchId,
                    phone: student.phone,
                    login,
                    passwordHash,
                    appPasswordPlain: password,
                    firstName: student.firstName,
                    lastName: student.lastName,
                    role: UserRole.STUDENT,
                },
            });
            await this.prisma.student.update({
                where: { id: studentId },
                data: { userId: created.id },
            });
        }
        return { studentId, login, password };
    }
    private get uploadRoot() {
        return path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads'));
    }
    private detectImage(file: Express.Multer.File) {
        const bytes = file.buffer;
        if (bytes.length >= 3 &&
            bytes[0] === 0xff &&
            bytes[1] === 0xd8 &&
            bytes[2] === 0xff) {
            return { mimeType: 'image/jpeg', extension: '.jpg' };
        }
        if (bytes.length >= 8 &&
            bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
            return { mimeType: 'image/png', extension: '.png' };
        }
        if (bytes.length >= 12 &&
            bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
            bytes.subarray(8, 12).toString('ascii') === 'WEBP') {
            return { mimeType: 'image/webp', extension: '.webp' };
        }
        throw new BadRequestException('Faqat JPEG, PNG yoki WEBP formatidagi rasm qabul qilinadi');
    }
    private async assertDocumentStudent(studentId: string, user: JwtPayload, organizationId?: string) {
        const student = await this.prisma.student.findUnique({
            where: { id: studentId },
            select: {
                id: true,
                organizationId: true,
                branchId: true,
                referredByUserId: true,
                group: { select: { leaderId: true } },
            },
        });
        if (!student)
            throw new NotFoundException('O‘quvchi topilmadi');
        if (user.role === UserRole.STUDENT) {
            if (user.studentId !== student.id) {
                throw new ForbiddenException('Faqat o‘z hujjatlaringizga ruxsat bor');
            }
        }
        if (organizationId &&
            student.organizationId !== organizationId) {
            throw new ForbiddenException('Boshqa tashkilot ma’lumotiga ruxsat yo‘q');
        }
        if (user.organizationId &&
            student.organizationId !== user.organizationId) {
            throw new ForbiddenException('Boshqa tashkilot ma’lumotiga ruxsat yo‘q');
        }
        const isReferrer = user.role !== UserRole.STUDENT && student.referredByUserId === user.sub;
        if (user.role !== UserRole.STUDENT && !isReferrer) {
            this.branchScope.assertBranchAccess(user, student.branchId);
        }
        if (user.role === UserRole.GROUP_LEADER &&
            !isReferrer &&
            student.group?.leaderId !== user.sub) {
            throw new ForbiddenException('Faqat o‘z guruhingizdagi o‘quvchilarni boshqarishingiz mumkin');
        }
        return student;
    }
    async listDocuments(studentId: string, user: JwtPayload, organizationId?: string) {
        await this.assertDocumentStudent(studentId, user, organizationId);
        return this.prisma.document.findMany({
            where: { studentId },
            select: {
                id: true,
                type: true,
                fileName: true,
                mimeType: true,
                sizeBytes: true,
                uploadedAt: true,
                updatedAt: true,
            },
            orderBy: { uploadedAt: 'desc' },
        });
    }
    async addDocument(studentId: string, dto: UploadDocumentDto, file: Express.Multer.File | undefined, user: JwtPayload, organizationId?: string, selfService = false) {
        const student = await this.assertDocumentStudent(studentId, user, organizationId);
        if (!file?.buffer?.length) {
            throw new BadRequestException('Hujjat rasmi tanlanmagan');
        }
        if (selfService &&
            dto.type !== DocumentType.PASSPORT &&
            dto.type !== DocumentType.MEDICAL_086) {
            throw new ForbiddenException('Bu turdagi hujjatni yuklash mumkin emas');
        }
        const detected = this.detectImage(file);
        const relativePath = [
            student.organizationId,
            student.id,
            dto.type,
            `${uuidv4()}${detected.extension}`,
        ].join('/');
        const absolutePath = path.resolve(this.uploadRoot, ...relativePath.split('/'));
        if (!absolutePath.startsWith(`${this.uploadRoot}${path.sep}`)) {
            throw new BadRequestException('Fayl manzili noto‘g‘ri');
        }
        await fs.promises.mkdir(path.dirname(absolutePath), { recursive: true });
        await fs.promises.writeFile(absolutePath, file.buffer);
        const previous = await this.prisma.document.findFirst({
            where: { studentId, type: dto.type },
            orderBy: { uploadedAt: 'desc' },
        });
        try {
            const document = previous
                ? await this.prisma.document.update({
                    where: { id: previous.id },
                    data: {
                        fileName: file.originalname || dto.fileName || 'document',
                        fileUrl: relativePath,
                        mimeType: detected.mimeType,
                        sizeBytes: file.size,
                        uploadedAt: new Date(),
                    },
                })
                : await this.prisma.document.create({
                    data: {
                        studentId,
                        type: dto.type,
                        fileName: file.originalname || dto.fileName || 'document',
                        fileUrl: relativePath,
                        mimeType: detected.mimeType,
                        sizeBytes: file.size,
                    },
                });
            if (previous?.fileUrl) {
                await this.deleteStoredFile(previous.fileUrl).catch(() => undefined);
            }
            return {
                id: document.id,
                type: document.type,
                fileName: document.fileName,
                mimeType: document.mimeType,
                sizeBytes: document.sizeBytes,
                uploadedAt: document.uploadedAt,
                updatedAt: document.updatedAt,
            };
        }
        catch (error) {
            await fs.promises.unlink(absolutePath).catch(() => undefined);
            throw error;
        }
    }
    private resolveStoredFile(fileUrl: string) {
        const legacyName = fileUrl.startsWith('/uploads/')
            ? path.basename(fileUrl)
            : fileUrl;
        const absolutePath = path.resolve(this.uploadRoot, ...legacyName.split('/'));
        if (absolutePath !== this.uploadRoot &&
            !absolutePath.startsWith(`${this.uploadRoot}${path.sep}`)) {
            throw new BadRequestException('Fayl manzili noto‘g‘ri');
        }
        return absolutePath;
    }
    private async deleteStoredFile(fileUrl: string) {
        const absolutePath = this.resolveStoredFile(fileUrl);
        await fs.promises.unlink(absolutePath).catch(() => undefined);
    }
    async getDocumentContent(studentId: string, documentId: string, user: JwtPayload, organizationId?: string) {
        await this.assertDocumentStudent(studentId, user, organizationId);
        const document = await this.prisma.document.findFirst({
            where: { id: documentId, studentId },
        });
        if (!document)
            throw new NotFoundException('Hujjat topilmadi');
        const absolutePath = this.resolveStoredFile(document.fileUrl);
        try {
            const buffer = await fs.promises.readFile(absolutePath);
            return {
                buffer,
                mimeType: document.mimeType || 'application/octet-stream',
                fileName: document.fileName,
            };
        }
        catch {
            throw new NotFoundException('Hujjat fayli topilmadi');
        }
    }
    async getStudentFinance(user: JwtPayload) {
        if (!user.studentId)
            throw new BadRequestException('O‘quvchi profili topilmadi');
        const student = await this.prisma.student.findUnique({
            where: { id: user.studentId },
            select: {
                id: true,
                totalFee: true,
                paidAmount: true,
                payments: {
                    orderBy: { createdAt: 'desc' },
                    take: 30,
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
        if (!student)
            throw new NotFoundException('O‘quvchi topilmadi');
        const totalFee = Number(student.totalFee);
        const paidAmount = Number(student.paidAmount);
        return {
            totalFee,
            paidAmount,
            debt: Math.max(0, totalFee - paidAmount),
            payments: student.payments.map((p) => ({
                ...p,
                amount: Number(p.amount),
            })),
        };
    }
    async listMyRequests(user: JwtPayload) {
        if (!user.studentId)
            throw new BadRequestException('O‘quvchi profili topilmadi');
        return this.prisma.studentRequest.findMany({
            where: { studentId: user.studentId },
            orderBy: { createdAt: 'desc' },
            take: 50,
        });
    }
    async createMyRequest(user: JwtPayload, dto: CreateStudentRequestDto) {
        if (!user.studentId || !user.organizationId) {
            throw new BadRequestException('O‘quvchi profili topilmadi');
        }
        return this.prisma.studentRequest.create({
            data: {
                organizationId: user.organizationId,
                studentId: user.studentId,
                type: dto.type,
                title: dto.title.trim(),
                message: dto.message.trim(),
            },
        });
    }
    async listOrgRequests(organizationId: string, _user: JwtPayload) {
        return this.prisma.studentRequest.findMany({
            where: { organizationId },
            include: {
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        phone: true,
                        group: { select: { name: true } },
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
    }
    async updateRequestStatus(organizationId: string, requestId: string, dto: UpdateStudentRequestStatusDto) {
        const existing = await this.prisma.studentRequest.findFirst({
            where: { id: requestId, organizationId },
        });
        if (!existing)
            throw new NotFoundException('Ariza topilmadi');
        return this.prisma.studentRequest.update({
            where: { id: requestId },
            data: {
                status: dto.status,
                adminNote: dto.adminNote?.trim() || existing.adminNote,
            },
        });
    }
}
