import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException, } from '@nestjs/common';
import { Prisma, DocumentType, StaffPayrollAdjustmentType, StudentStatus, UserRole, AttendanceStatus, LessonType, ContractStatus, } from '@prisma/client';
import { Permission, hasPermission, isPlatformRole, normalizePhone, MAX_GROUP_SIZE, ROLE_LABELS } from '@avtomaktab/shared';
import { PrismaService } from '../prisma/prisma.service';
import { recordStudentBalanceAdjustment } from '../payments/student-balance.util';
import { IntegrationService } from '../integration/integration.service';
import { CreateStudentDto, UpdateStudentDto, EnrollStudentDto, UploadDocumentDto, SetStudentCredentialsDto, StaffReferralStudentDto, } from './students.dto';
import { hashPassword, normalizeLogin } from '../common/password.util';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ContractsService } from '../contracts/contracts.service';
import { isGroupFinished, isStudyFinished } from '../common/student-access.service';
import { v4 as uuidv4 } from 'uuid';
import * as path from 'path';
import * as fs from 'fs';
const SEARCH_APOSTROPHES = `'‘’\`ʼʻ´`;

function searchTokens(q: string): string[] {
    return q
        .trim()
        .split(/\s+/)
        .map((token) => token.toLowerCase().replace(/[''‘’`ʼʻ´]/g, '').replace(/[%_\\]/g, ''))
        .filter((token) => token.length > 0);
}

function phoneSearchDigits(token: string): string {
    let digits = token.replace(/\D/g, '');
    if (digits.startsWith('998') && digits.length > 3)
        digits = digits.slice(3);
    if (digits.length > 9)
        digits = digits.slice(-9);
    return digits.length >= 3 ? digits : '';
}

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
    UserRole.MECHANIC,
    UserRole.MARKETOLOG,
];

const REFERRAL_ASSIGN_ROLES: UserRole[] = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.SUPER_ADMIN,
];

@Injectable()
export class StudentsService {
    constructor(
        private prisma: PrismaService,
        private integration: IntegrationService,
        private branchScope: BranchScopeService,
        private inAppNotifications: InAppNotificationsService,
        private notifications: NotificationsService,
        private contracts: ContractsService,
    ) { }
    private canAssignReferrer(role?: string | null): boolean {
        return !!role && REFERRAL_ASSIGN_ROLES.includes(role as UserRole);
    }

    private canSeeReferrer(role?: string | null): boolean {
        return this.canAssignReferrer(role);
    }

    /** Olib kelgan hodimni tekshiradi (ixtiyoriy). */
    private async resolveReferrerUserId(
        organizationId: string,
        referredByUserId: string | null | undefined,
        actor: JwtPayload,
    ): Promise<string | null | undefined> {
        if (referredByUserId === undefined)
            return undefined;
        if (!this.canAssignReferrer(actor.role)) {
            return undefined;
        }
        const id = referredByUserId?.trim() || null;
        if (!id)
            return null;
        const staff = await this.prisma.user.findFirst({
            where: {
                id,
                organizationId,
                isActive: true,
                role: { in: STAFF_REFERRAL_ROLES },
            },
            select: { id: true },
        });
        if (!staff)
            throw new BadRequestException('Olib kelgan hodim topilmadi yoki ruxsat etilmagan rol');
        return staff.id;
    }

    private async grantReferralBonus(params: {
        organizationId: string;
        referrerUserId: string;
        student: { id: string; firstName: string; lastName: string; phone?: string | null };
        actorId: string;
        tx?: Prisma.TransactionClient;
    }) {
        const db = params.tx ?? this.prisma;
        const org = await db.organization.findUnique({
            where: { id: params.organizationId },
            select: { referralBonusAmount: true },
        });
        const bonusAmount = Number(org?.referralBonusAmount ?? 100000);
        if (!(bonusAmount > 0))
            return null;
        const now = new Date();
        const phone = params.student.phone?.trim();
        const reason = `O‘qishga olib kelgan: ${params.student.firstName} ${params.student.lastName}${phone ? ` (${phone})` : ''}`;
        await db.staffPayrollAdjustment.create({
            data: {
                organizationId: params.organizationId,
                userId: params.referrerUserId,
                type: StaffPayrollAdjustmentType.BONUS,
                amount: bonusAmount,
                reason,
                periodYear: now.getFullYear(),
                periodMonth: now.getMonth() + 1,
                createdById: params.actorId,
            },
        });
        return { amount: bonusAmount, reason };
    }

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

    /** To‘liq ro‘yxat yoki faqat hodimga bog‘langan o‘quvchilar. */
    private studentListScope(user: JwtPayload): Prisma.StudentWhereInput | 'ALL' {
        const perms = (user.permissions ?? []) as Permission[];
        if (isPlatformRole(user.role as UserRole) || hasPermission(perms, Permission.STUDENTS_MANAGE)) {
            return 'ALL';
        }
        // Jadval tashkilotchilari (mexanik va hokazo) — biriktirish uchun to‘liq ro‘yxat
        if (hasPermission(perms, Permission.SCHEDULE_MANAGE)) {
            return 'ALL';
        }
        if (user.role === UserRole.GROUP_LEADER) {
            return { group: { leaderId: user.sub } };
        }
        if (user.role === UserRole.THEORY_TEACHER) {
            return { group: { theoryTeacherId: user.sub } };
        }
        if (user.role === UserRole.INSTRUCTOR) {
            return {
                OR: [
                    { group: { instructors: { some: { instructorId: user.sub } } } },
                    { lessonBookings: { some: { instructorId: user.sub } } },
                    { schedules: { some: { instructorId: user.sub } } },
                    {
                        lessonBookings: {
                            some: { vehicle: { assignedInstructorId: user.sub } },
                        },
                    },
                    {
                        schedules: {
                            some: { vehicle: { assignedInstructorId: user.sub } },
                        },
                    },
                ],
            };
        }
        throw new ForbiddenException('O‘quvchilar ro‘yxatiga ruxsat yo‘q');
    }

    private parseOptionalPhone(raw?: string | null): string | null {
        const trimmed = raw?.trim();
        if (!trimmed)
            return null;
        try {
            return normalizePhone(trimmed);
        }
        catch {
            throw new BadRequestException('Telefon raqami noto‘g‘ri');
        }
    }

    private placeholderUserPhone(): string {
        return `__nophone_${uuidv4().replace(/-/g, '')}`;
    }

    private formatPersonName(parts: {
        firstName?: string | null;
        lastName?: string | null;
        middleName?: string | null;
    }) {
        return [parts.lastName, parts.firstName, parts.middleName]
            .map((part) => part?.trim())
            .filter(Boolean)
            .join(' ') || 'Nomsiz';
    }

    private studentStatusLabel(status: StudentStatus) {
        switch (status) {
            case StudentStatus.LEAD:
                return 'lead';
            case StudentStatus.ENROLLED:
            case StudentStatus.ACTIVE:
                return 'o‘qimoqda';
            case StudentStatus.GRADUATED:
                return 'bitirgan';
            case StudentStatus.DROPPED:
                return 'o‘chirilgan';
            case StudentStatus.SUSPENDED:
                return 'to‘xtatilgan';
            default:
                return status;
        }
    }

    private formatStudentConflictDetail(student: {
        firstName?: string | null;
        lastName?: string | null;
        middleName?: string | null;
        status: StudentStatus;
        phone?: string | null;
        group?: { name?: string | null } | null;
    }) {
        const name = this.formatPersonName(student);
        const group = student.group?.name?.trim() || 'guruh biriktirilmagan';
        const status = this.studentStatusLabel(student.status);
        const phone = student.phone?.trim();
        return phone
            ? `${name} · guruh: ${group} · holat: ${status} · tel: ${phone}`
            : `${name} · guruh: ${group} · holat: ${status}`;
    }

    private async conflictMessageForPhone(phone: string, opts?: {
        excludeUserId?: string;
        organizationId?: string;
    }) {
        const owner = await this.prisma.user.findFirst({
            where: {
                phone,
                ...(opts?.excludeUserId ? { id: { not: opts.excludeUserId } } : {}),
            },
            select: {
                id: true,
                role: true,
                firstName: true,
                lastName: true,
                middleName: true,
            },
        });
        if (!owner) {
            return 'Bu telefon boshqa hisobga biriktirilgan';
        }
        if (owner.role === UserRole.STUDENT) {
            const studentWhere = {
                OR: [{ userId: owner.id }, { phone }],
                ...(opts?.organizationId ? { organizationId: opts.organizationId } : {}),
            };
            const student = await this.prisma.student.findFirst({
                where: {
                    ...studentWhere,
                    status: { not: StudentStatus.DROPPED },
                },
                orderBy: { createdAt: 'desc' },
                select: {
                    firstName: true,
                    lastName: true,
                    middleName: true,
                    status: true,
                    phone: true,
                    group: { select: { name: true } },
                },
            }) ?? await this.prisma.student.findFirst({
                where: studentWhere,
                orderBy: { createdAt: 'desc' },
                select: {
                    firstName: true,
                    lastName: true,
                    middleName: true,
                    status: true,
                    phone: true,
                    group: { select: { name: true } },
                },
            });
            if (student) {
                return `Bu telefon allaqachon o‘quvchiga biriktirilgan: ${this.formatStudentConflictDetail(student)}`;
            }
            return `Bu telefon allaqachon o‘quvchiga biriktirilgan: ${this.formatPersonName(owner)}`;
        }
        const roleLabel = ROLE_LABELS[owner.role] ?? owner.role;
        return `Bu telefon boshqa hisobga biriktirilgan: ${this.formatPersonName(owner)} · rol: ${roleLabel}`;
    }

    private async assertOrgStudentUnique(organizationId: string, phone: string | null, opts?: {
        pinfl?: string | null;
        firstName?: string;
        lastName?: string;
        middleName?: string | null;
        excludeStudentId?: string;
    }) {
        const excludeStudentId = opts?.excludeStudentId;
        const studentConflictSelect = {
            firstName: true,
            lastName: true,
            middleName: true,
            status: true,
            phone: true,
            group: { select: { name: true } },
        } as const;
        if (phone) {
            const phoneDup = await this.prisma.student.findFirst({
                where: {
                    organizationId,
                    phone,
                    ...(excludeStudentId ? { id: { not: excludeStudentId } } : {}),
                    status: { not: StudentStatus.DROPPED },
                },
                select: studentConflictSelect,
            });
            if (phoneDup) {
                throw new ConflictException(
                    `Bu telefon ushbu tashkilotda allaqachon band: ${this.formatStudentConflictDetail(phoneDup)}`,
                );
            }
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
                select: studentConflictSelect,
            });
            if (nameDup) {
                throw new ConflictException(
                    `Bir xil ism, familiya va sharif bilan o‘quvchi allaqachon mavjud: ${this.formatStudentConflictDetail(nameDup)}`,
                );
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
                select: studentConflictSelect,
            });
            if (pinflDup) {
                throw new ConflictException(
                    `Bu JSHSHIR (PINFL) bilan o‘quvchi allaqachon mavjud: ${this.formatStudentConflictDetail(pinflDup)}`,
                );
            }
        }
    }
    async create(organizationId: string, dto: CreateStudentDto, user: JwtPayload) {
        const phone = this.parseOptionalPhone(dto.phone);
        let reviveStudentId: string | null = null;
        if (phone) {
            const existingUser = await this.prisma.user.findUnique({
                where: { phone },
                select: { id: true, role: true, organizationId: true },
            });
            if (existingUser) {
                if (existingUser.role === UserRole.STUDENT) {
                    const rejoinable = await this.prisma.student.findFirst({
                        where: {
                            userId: existingUser.id,
                            organizationId,
                            status: {
                                in: [
                                    StudentStatus.DROPPED,
                                    StudentStatus.GRADUATED,
                                    StudentStatus.SUSPENDED,
                                ],
                            },
                        },
                        select: { id: true },
                    });
                    if (rejoinable) {
                        reviveStudentId = rejoinable.id;
                    }
                    else {
                        throw new ConflictException(await this.conflictMessageForPhone(phone, { organizationId }));
                    }
                }
                else {
                    throw new ConflictException(await this.conflictMessageForPhone(phone, { organizationId }));
                }
            }
        }
        await this.assertOrgStudentUnique(organizationId, phone, {
            pinfl: dto.pinfl,
            firstName: dto.firstName,
            lastName: dto.lastName,
            middleName: dto.middleName,
            ...(reviveStudentId ? { excludeStudentId: reviveStudentId } : {}),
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
        if (group && isGroupFinished(group)) {
            throw new BadRequestException('Tugatilgan guruhga o‘quvchi qo‘shib bo‘lmaydi');
        }
        const referrerId = await this.resolveReferrerUserId(
            organizationId,
            dto.referredByUserId,
            user,
        );
        if (reviveStudentId) {
            const prevRef = await this.prisma.student.findUnique({
                where: { id: reviveStudentId },
                select: { referredByUserId: true },
            });
            const revived = await this.prisma.$transaction(async (tx) => {
                const student = await tx.student.update({
                    where: { id: reviveStudentId! },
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
                        branchId: group?.branchId ?? dto.branchId,
                        groupId: group?.id ?? null,
                        address: dto.address,
                        birthDate: dto.birthDate ? new Date(dto.birthDate) : undefined,
                        status: group ? StudentStatus.ENROLLED : StudentStatus.LEAD,
                        enrolledAt: group ? new Date() : null,
                        graduatedAt: group ? null : undefined,
                        ...(dto.totalFee != null ? { totalFee: dto.totalFee } : {}),
                        ...(dto.paidAmount != null ? { paidAmount: dto.paidAmount } : {}),
                        ...(referrerId !== undefined ? { referredByUserId: referrerId } : {}),
                    },
                    include: {
                        user: { select: { id: true, login: true, appPasswordPlain: true } },
                        group: true,
                        referredBy: { select: { id: true, firstName: true, lastName: true, role: true } },
                    },
                });
                if (student.userId) {
                    await tx.user.update({
                        where: { id: student.userId },
                        data: {
                            firstName: dto.firstName,
                            lastName: dto.lastName,
                            isActive: true,
                            ...(group?.branchId || dto.branchId
                                ? { branchId: group?.branchId ?? dto.branchId }
                                : {}),
                        },
                    });
                }
                if (dto.paidAmount != null) {
                    // Qo‘lda kiritilgan "To‘langan" summa to‘lov tarixida ham bo‘lsin — keyingi to‘lovda yo‘qolmaydi
                    await recordStudentBalanceAdjustment(tx, {
                        organizationId: organizationId,
                        studentId: student.id,
                        increaseLabel: 'Balans (qo‘lda kiritilgan)',
                    });
                }
                let bonus: { amount: number; reason: string } | null = null;
                const newRef = referrerId !== undefined ? referrerId : prevRef?.referredByUserId;
                if (newRef && !prevRef?.referredByUserId) {
                    bonus = await this.grantReferralBonus({
                        organizationId,
                        referrerUserId: newRef,
                        student,
                        actorId: user.sub,
                        tx,
                    });
                }
                return { student, bonus };
            });
            if (group) {
                await this.integration.syncStudentEnrolled(organizationId, revived.student);
                await this.notifications
                    .notifyAdminsIfGroupFull(organizationId, group.id)
                    .catch(() => undefined);
            }
            if (revived.bonus) {
                try {
                    await this.inAppNotifications.notifyUsers({
                        organizationId,
                        userIds: [revived.student.referredByUserId!],
                        title: 'O‘quvchi uchun bonus',
                        body: `${revived.bonus.reason}. Bonus: ${revived.bonus.amount.toLocaleString('uz-UZ')} so‘m`,
                        payload: { href: '/students', studentId: revived.student.id, type: 'REFERRAL_BONUS' },
                    });
                }
                catch { /* ignore */ }
            }
            return {
                ...revived.student,
                user: revived.student.user
                    ? { id: revived.student.user.id, login: revived.student.user.login }
                    : null,
                credentials: revived.student.user?.login && revived.student.user.appPasswordPlain
                    ? { login: revived.student.user.login, password: revived.student.user.appPasswordPlain }
                    : undefined,
                revived: true,
                bonus: revived.bonus,
            };
        }
        const { login, password } = await this.resolveStudentCredentials(organizationId, { login: dto.login, password: dto.password }, group?.name);
        const passwordHash = await hashPassword(password);
        const branchId = group?.branchId ?? dto.branchId;
        const userPhone = phone ?? this.placeholderUserPhone();
        const created = await this.prisma.$transaction(async (tx) => {
            const createdUser = await tx.user.create({
                data: {
                    organizationId,
                    branchId,
                    phone: userPhone,
                    login,
                    passwordHash,
                    appPasswordPlain: password,
                    firstName: dto.firstName,
                    lastName: dto.lastName,
                    role: UserRole.STUDENT,
                },
            });
            const student = await tx.student.create({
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
                    ...(dto.totalFee != null ? { totalFee: dto.totalFee } : {}),
                    ...(dto.paidAmount != null ? { paidAmount: dto.paidAmount } : {}),
                    ...(referrerId ? { referredByUserId: referrerId } : {}),
                },
                include: {
                    user: { select: { id: true, login: true, appPasswordPlain: true } },
                    group: true,
                    referredBy: { select: { id: true, firstName: true, lastName: true, role: true } },
                },
            });
            if (dto.paidAmount != null) {
                // Qo‘lda kiritilgan "To‘langan" summa to‘lov tarixida ham bo‘lsin — keyingi to‘lovda yo‘qolmaydi
                await recordStudentBalanceAdjustment(tx, {
                    organizationId: organizationId,
                    studentId: student.id,
                    increaseLabel: 'Balans (qo‘lda kiritilgan)',
                });
            }
            let bonus: { amount: number; reason: string } | null = null;
            if (referrerId) {
                bonus = await this.grantReferralBonus({
                    organizationId,
                    referrerUserId: referrerId,
                    student,
                    actorId: user.sub,
                    tx,
                });
            }
            return { student, bonus };
        });
        if (group) {
            await this.integration.syncStudentEnrolled(organizationId, created.student);
            await this.notifications
                .notifyAdminsIfGroupFull(organizationId, group.id)
                .catch(() => undefined);
        }
        if (created.bonus && referrerId) {
            try {
                await this.inAppNotifications.notifyUsers({
                    organizationId,
                    userIds: [referrerId],
                    title: 'O‘quvchi uchun bonus',
                    body: `${created.bonus.reason}. Bonus: ${created.bonus.amount.toLocaleString('uz-UZ')} so‘m`,
                    payload: { href: '/students', studentId: created.student.id, type: 'REFERRAL_BONUS' },
                });
            }
            catch { /* ignore */ }
        }
        return {
            ...created.student,
            user: created.student.user
                ? { id: created.student.user.id, login: created.student.user.login }
                : null,
            credentials: { login, password },
            bonus: created.bonus,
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
        const phone = this.parseOptionalPhone(dto.phone);
        if (phone) {
            const existingUser = await this.prisma.user.findUnique({
                where: { phone },
                select: { id: true, role: true },
            });
            if (existingUser) {
                throw new ConflictException(await this.conflictMessageForPhone(phone, { organizationId }));
            }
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
        const userPhone = phone ?? this.placeholderUserPhone();
        const result = await this.prisma.$transaction(async (tx) => {
            const createdUser = await tx.user.create({
                data: {
                    organizationId,
                    branchId,
                    phone: userPhone,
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
                const reason = `O‘qishga olib kelgan: ${student.firstName} ${student.lastName}${phone ? ` (${phone})` : ''}`;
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
    private async studentIdsMatchingQuery(organizationId: string, q: string): Promise<string[]> {
        const tokens = searchTokens(q);
        if (!tokens.length)
            return [];
        const hay = Prisma.sql`translate(lower(
            coalesce(s."firstName", '') || ' ' || coalesce(s."lastName", '') || ' ' || coalesce(s."middleName", '')
            || ' ' || coalesce(s.phone, '') || ' ' || coalesce(u.login, '') || ' ' || coalesce(g.name, '')
        ), ${SEARCH_APOSTROPHES}, '')`;
        const parts = tokens.map((token) => {
            const like = `%${token}%`;
            const digits = phoneSearchDigits(token);
            if (!digits)
                return Prisma.sql`${hay} LIKE ${like}`;
            return Prisma.sql`(
                ${hay} LIKE ${like}
                OR regexp_replace(coalesce(s.phone, ''), '[^0-9]', '', 'g') LIKE ${'%' + digits + '%'}
            )`;
        });
        const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
            SELECT s.id
            FROM "Student" s
            LEFT JOIN "User" u ON u.id = s."userId"
            LEFT JOIN "Group" g ON g.id = s."groupId"
            WHERE s."organizationId" = ${organizationId}
              AND ${Prisma.join(parts, ' AND ')}
        `);
        return rows.map((row) => row.id);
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
        const staffScope = this.studentListScope(user);
        const andParts: Prisma.StudentWhereInput[] = [{ organizationId }];
        if (filters.status)
            andParts.push({ status: filters.status as StudentStatus });
        else
            andParts.push({ status: { not: StudentStatus.DROPPED } });
        if (filters.groupId)
            andParts.push({ groupId: filters.groupId });
        if (scopedBranchId)
            andParts.push(this.branchScope.listBranchWhere(scopedBranchId));
        if (staffScope !== 'ALL')
            andParts.push(staffScope);
        if (q) {
            const ids = await this.studentIdsMatchingQuery(organizationId, q);
            andParts.push({ id: { in: ids } });
        }
        const where: Prisma.StudentWhereInput = { AND: andParts };
        const canSeeAppPassword =
            hasPermission((user.permissions ?? []) as Permission[], Permission.STUDENTS_MANAGE) ||
            user.role === UserRole.GROUP_LEADER;
        const canSeeReferrer = this.canSeeReferrer(user.role);
        const [data, total] = await Promise.all([
            this.prisma.student.findMany({
                where,
                skip,
                take: limit,
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    middleName: true,
                    phone: true,
                    birthDate: true,
                    address: true,
                    category: true,
                    preferredTransmission: true,
                    preferredFuelType: true,
                    preferredDriverGender: true,
                    status: true,
                    totalFee: true,
                    paidAmount: true,
                    groupId: true,
                    organizationId: true,
                    branchId: true,
                    referredByUserId: true,
                    createdAt: true,
                    updatedAt: true,
                    group: { select: { id: true, name: true } },
                    user: {
                        select: {
                            id: true,
                            login: true,
                            ...(canSeeAppPassword ? { appPasswordPlain: true } : {}),
                        },
                    },
                    ...(canSeeReferrer
                        ? {
                            referredBy: {
                                select: { id: true, firstName: true, lastName: true, role: true },
                            },
                        }
                        : {}),
                    documents: {
                        select: {
                            id: true,
                            type: true,
                            fileName: true,
                            uploadedAt: true,
                        },
                    },
                    contracts: {
                        select: { id: true, status: true, createdAt: true, signedAt: true },
                        orderBy: { createdAt: 'desc' as const },
                        take: 1,
                    },
                },
                orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
            }),
            this.prisma.student.count({ where }),
        ]);
        return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
    }
    async findOne(id: string, user?: JwtPayload) {
        const canSeeReferrer = this.canSeeReferrer(user?.role);
        const student = await this.prisma.student.findUnique({
            where: { id },
            include: {
                group: {
                    include: {
                        theoryTeacher: { select: { id: true, firstName: true, lastName: true, phone: true } },
                        instructors: {
                            include: { instructor: { select: { id: true, firstName: true, lastName: true, phone: true } } },
                        },
                    },
                },
                ...(canSeeReferrer
                    ? {
                        referredBy: {
                            select: { id: true, firstName: true, lastName: true, role: true },
                        },
                    }
                    : {}),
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
                lessonBookings: {
                    select: {
                        instructorId: true,
                        vehicle: { select: { assignedInstructorId: true } },
                    },
                    take: 50,
                    orderBy: { startAt: 'desc' },
                },
                schedules: {
                    select: {
                        instructorId: true,
                        vehicle: { select: { assignedInstructorId: true } },
                    },
                    take: 50,
                    orderBy: { startAt: 'desc' },
                },
            },
        });
        if (!student)
            throw new NotFoundException('O\'quvchi topilmadi');
        if (user?.organizationId && student.organizationId !== user.organizationId) {
            throw new ForbiddenException('Boshqa tashkilot ma’lumotiga ruxsat yo‘q');
        }
        if (user) {
            const scope = this.studentListScope(user);
            if (scope !== 'ALL') {
                if (user.role === UserRole.GROUP_LEADER && student.group?.leaderId !== user.sub) {
                    throw new ForbiddenException('Faqat o‘z guruhingizdagi o‘quvchilarni ko‘rishingiz mumkin');
                }
                else if (user.role === UserRole.THEORY_TEACHER && student.group?.theoryTeacherId !== user.sub) {
                    throw new ForbiddenException('Faqat o‘z guruhingizdagi o‘quvchilarni ko‘rishingiz mumkin');
                }
                else if (user.role === UserRole.INSTRUCTOR) {
                    const inGroup = student.group?.instructors?.some((i) => i.instructorId === user.sub);
                    const inBooking = student.lessonBookings?.some(
                        (b) => b.instructorId === user.sub || b.vehicle?.assignedInstructorId === user.sub,
                    );
                    const inSchedule = student.schedules?.some(
                        (s) => s.instructorId === user.sub || s.vehicle?.assignedInstructorId === user.sub,
                    );
                    if (!inGroup && !inBooking && !inSchedule) {
                        throw new ForbiddenException('Faqat sizga biriktirilgan o‘quvchilarni ko‘rishingiz mumkin');
                    }
                }
            }
            this.branchScope.assertBranchAccess(user, student.branchId);
        }
        if (!canSeeReferrer) {
            const { referredByUserId: _hide, ...rest } = student;
            return rest;
        }
        return student;
    }
    /**
     * O‘quvchi kartasi uchun yig‘ma ma’lumot (web/mobil «O‘quvchi kartasi»).
     * Kirish huquqi `findOne` dagi bilan bir xil tekshiriladi.
     */
    async getProfile(id: string, user: JwtPayload) {
        await this.findOne(id, user);
        const person = { select: { id: true, firstName: true, lastName: true, phone: true } } as const;
        const student = await this.prisma.student.findUnique({
            where: { id },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                middleName: true,
                phone: true,
                pinfl: true,
                birthDate: true,
                address: true,
                category: true,
                status: true,
                enrolledAt: true,
                graduatedAt: true,
                createdAt: true,
                totalFee: true,
                paidAmount: true,
                disciplineScore: true,
                notes: true,
                preferredTransmission: true,
                branch: { select: { id: true, name: true } },
                user: { select: { login: true } },
                group: {
                    select: {
                        id: true,
                        name: true,
                        category: true,
                        kind: true,
                        startDate: true,
                        endDate: true,
                        isActive: true,
                        theoryTeacher: person,
                        leader: person,
                        instructors: { select: { instructor: person } },
                    },
                },
                documents: {
                    select: { id: true, type: true, fileName: true, mimeType: true, uploadedAt: true },
                    orderBy: { uploadedAt: 'desc' },
                },
                contracts: {
                    select: { id: true, number: true, status: true, signedAt: true, createdAt: true },
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                },
                examResults: {
                    select: {
                        id: true,
                        examType: true,
                        status: true,
                        score: true,
                        passed: true,
                        protocolNo: true,
                        examinedAt: true,
                        notes: true,
                    },
                    orderBy: { examinedAt: 'desc' },
                },
                disciplineEvents: {
                    select: { id: true, type: true, points: true, reason: true, createdAt: true, revokedAt: true },
                    orderBy: { createdAt: 'desc' },
                    take: 30,
                },
            },
        });
        if (!student)
            throw new NotFoundException('O‘quvchi topilmadi');

        const now = new Date();
        const groupId = student.group?.id;
        const [theorySchedules, attendanceByStatus, bookings] = await Promise.all([
            groupId
                ? this.prisma.schedule.findMany({
                    where: { groupId, lessonType: LessonType.THEORY },
                    select: { startAt: true, endAt: true },
                    orderBy: { startAt: 'desc' },
                    take: 120,
                })
                : Promise.resolve([] as Array<{ startAt: Date; endAt: Date }>),
            this.prisma.attendance.groupBy({
                by: ['status'],
                where: { studentId: id, schedule: { lessonType: LessonType.THEORY } },
                _count: { _all: true },
            }),
            this.prisma.lessonBooking.findMany({
                where: { studentId: id },
                select: { startAt: true, endAt: true, status: true },
                orderBy: { startAt: 'desc' },
                take: 200,
            }),
        ]);

        const attendance = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 } as Record<string, number>;
        for (const row of attendanceByStatus)
            attendance[row.status] = row._count._all;
        const theoryPast = theorySchedules.filter((s) => s.startAt < now).length;
        const attended = attendance.PRESENT + attendance.LATE;
        const practical = {
            total: bookings.filter((b) => b.status !== 'CANCELLED').length,
            completed: bookings.filter((b) => b.status === 'COMPLETED').length,
            upcoming: bookings.filter((b) => b.status !== 'CANCELLED' && b.status !== 'COMPLETED' && b.startAt >= now).length,
            cancelled: bookings.filter((b) => b.status === 'CANCELLED').length,
        };

        const totalFee = Number(student.totalFee) || 0;
        const paid = Number(student.paidAmount) || 0;
        const { user: account, contracts, ...rest } = student;
        return {
            student: {
                ...rest,
                totalFee,
                paidAmount: paid,
                login: account?.login ?? null,
                group: undefined,
                documents: undefined,
                examResults: undefined,
                disciplineEvents: undefined,
            },
            group: student.group
                ? {
                    ...student.group,
                    instructors: student.group.instructors.map((i) => i.instructor),
                }
                : null,
            schedule: {
                theory: StudentsService.weeklyPattern(theorySchedules),
                practical: StudentsService.weeklyPattern(
                    bookings.filter((b) => b.status !== 'CANCELLED'),
                ),
            },
            finance: { totalFee, paid, debt: Math.max(0, totalFee - paid) },
            contract: contracts[0] ?? null,
            documents: student.documents,
            exams: student.examResults,
            stats: {
                theory: {
                    lessonsHeld: theoryPast,
                    marked: attendance.PRESENT + attendance.ABSENT + attendance.LATE + attendance.EXCUSED,
                    present: attendance.PRESENT,
                    late: attendance.LATE,
                    absent: attendance.ABSENT,
                    excused: attendance.EXCUSED,
                    rate: theoryPast > 0 ? Math.round((attended / theoryPast) * 100) : 0,
                },
                practical,
            },
            discipline: {
                score: student.disciplineScore,
                events: student.disciplineEvents,
            },
            /** O‘qishi tugagan — darsga qo‘yib bo‘lmaydi, avval qayta tayyorlashga o‘tkaziladi */
            studyFinished: student.group?.kind !== 'RETRAINING' && isStudyFinished(student),
        };
    }

    /** Darslardan haftalik naqsh: hafta kunlari (1=Du…7=Ya) va eng ko‘p uchragan vaqt (Toshkent). */
    private static weeklyPattern(rows: Array<{ startAt: Date; endAt: Date }>) {
        if (!rows.length)
            return null;
        const TZ_MS = 5 * 60 * 60 * 1000;
        const days = new Set<number>();
        const slots = new Map<string, number>();
        const hm = (d: Date) => {
            const t = new Date(d.getTime() + TZ_MS);
            return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
        };
        for (const r of rows) {
            const local = new Date(r.startAt.getTime() + TZ_MS);
            days.add(local.getUTCDay() === 0 ? 7 : local.getUTCDay());
            const key = `${hm(r.startAt)}-${hm(r.endAt)}`;
            slots.set(key, (slots.get(key) ?? 0) + 1);
        }
        const [top] = [...slots.entries()].sort((a, b) => b[1] - a[1]);
        const [startTime, endTime] = top[0].split('-');
        return { days: [...days].sort((a, b) => a - b), startTime, endTime };
    }

    async update(id: string, dto: UpdateStudentDto, user: JwtPayload) {
        await this.assertManagedStudent(user, id);
        const existing = await this.prisma.student.findUnique({
            where: { id },
            select: { userId: true, phone: true, referredByUserId: true },
        });
        if (!existing)
            throw new NotFoundException('O‘quvchi topilmadi');
        const phone = dto.phone !== undefined ? this.parseOptionalPhone(dto.phone) : undefined;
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
                throw new ConflictException(await this.conflictMessageForPhone(phone, {
                    excludeUserId: existing.userId ?? undefined,
                    organizationId: current.organizationId,
                }));
            }
        }
        if (phone !== undefined ||
            dto.firstName ||
            dto.lastName ||
            dto.middleName !== undefined ||
            dto.pinfl !== undefined) {
            await this.assertOrgStudentUnique(current.organizationId, phone !== undefined ? phone : current.phone, {
                pinfl: dto.pinfl !== undefined ? dto.pinfl : current.pinfl,
                firstName: dto.firstName ?? current.firstName,
                lastName: dto.lastName ?? current.lastName,
                middleName: dto.middleName !== undefined ? dto.middleName : current.middleName,
                excludeStudentId: id,
            });
        }
        const referrerId = await this.resolveReferrerUserId(
            current.organizationId,
            dto.referredByUserId,
            user,
        );
        const updated = await this.prisma.$transaction(async (tx) => {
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
                    ...(dto.totalFee !== undefined ? { totalFee: dto.totalFee } : {}),
                    ...(dto.paidAmount !== undefined ? { paidAmount: dto.paidAmount } : {}),
                    ...(referrerId !== undefined ? { referredByUserId: referrerId } : {}),
                },
                include: {
                    referredBy: { select: { id: true, firstName: true, lastName: true, role: true } },
                },
            });
            if (existing.userId) {
                const userPhoneUpdate = phone !== undefined
                    ? (phone ?? this.placeholderUserPhone())
                    : undefined;
                await tx.user.update({
                    where: { id: existing.userId },
                    data: {
                        ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
                        ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
                        ...(userPhoneUpdate !== undefined ? { phone: userPhoneUpdate } : {}),
                    },
                });
            }
            if (dto.paidAmount !== undefined) {
                // Qo‘lda kiritilgan "To‘langan" summa to‘lov tarixida ham bo‘lsin — keyingi to‘lovda yo‘qolmaydi
                await recordStudentBalanceAdjustment(tx, {
                    organizationId: current.organizationId,
                    studentId: student.id,
                    increaseLabel: 'Balans tuzatish (qo‘lda oshirildi)',
                });
            }
            let bonus: { amount: number; reason: string } | null = null;
            if (referrerId && !existing.referredByUserId) {
                bonus = await this.grantReferralBonus({
                    organizationId: current.organizationId,
                    referrerUserId: referrerId,
                    student,
                    actorId: user.sub,
                    tx,
                });
            }
            return { student, bonus };
        });
        if (updated.bonus && referrerId) {
            try {
                await this.inAppNotifications.notifyUsers({
                    organizationId: current.organizationId,
                    userIds: [referrerId],
                    title: 'O‘quvchi uchun bonus',
                    body: `${updated.bonus.reason}. Bonus: ${updated.bonus.amount.toLocaleString('uz-UZ')} so‘m`,
                    payload: { href: '/students', studentId: updated.student.id, type: 'REFERRAL_BONUS' },
                });
            }
            catch { /* ignore */ }
        }
        if (!this.canSeeReferrer(user.role)) {
            const { referredBy: _r, referredByUserId: _id, ...rest } = updated.student as typeof updated.student & {
                referredBy?: unknown;
                referredByUserId?: unknown;
            };
            return rest;
        }
        return { ...updated.student, bonus: updated.bonus };
    }
    async remove(id: string, user: JwtPayload) {
        await this.assertManagedStudent(user, id);
        const prev = await this.prisma.student.findUnique({
            where: { id },
            select: { organizationId: true, groupId: true },
        });
        const updated = await this.prisma.student.update({
            where: { id },
            data: { status: StudentStatus.DROPPED, groupId: null },
        });
        if (prev?.groupId) {
            await this.notifications
                .clearGroupFullNotice(prev.organizationId, prev.groupId)
                .catch(() => undefined);
        }
        return updated;
    }
    async enroll(id: string, dto: EnrollStudentDto, user: JwtPayload) {
        await this.assertManagedStudent(user, id);
        const student = await this.findOne(id, user);
        const group = await this.prisma.group.findFirst({
            where: {
                id: dto.groupId,
                organizationId: student.organizationId,
                ...(user.role === UserRole.GROUP_LEADER ? { leaderId: user.sub } : {}),
            },
            include: { _count: { select: { students: true } } },
        });
        if (!group)
            throw new NotFoundException('Guruh topilmadi');
        if (isGroupFinished(group)) {
            throw new BadRequestException('Tugatilgan guruhga o‘quvchi qo‘shib bo‘lmaydi');
        }
        if (group._count.students >= group.maxStudents) {
            throw new BadRequestException(`Guruh to'liq (maksimum ${MAX_GROUP_SIZE} o'quvchi)`);
        }
        const previousGroupId = student.groupId ?? student.group?.id ?? null;
        const updated = await this.prisma.student.update({
            where: { id },
            data: {
                groupId: dto.groupId,
                status: StudentStatus.ENROLLED,
                enrolledAt: new Date(),
                graduatedAt: null,
                totalFee: dto.totalFee ?? student.totalFee,
                branchId: group.branchId,
            },
        });
        await this.integration.syncStudentEnrolled(student.organizationId, updated);
        if (previousGroupId && previousGroupId !== group.id) {
            await this.notifications
                .clearGroupFullNotice(student.organizationId, previousGroupId)
                .catch(() => undefined);
        }
        await this.notifications
            .notifyAdminsIfGroupFull(student.organizationId, group.id)
            .catch(() => undefined);
        if (dto.createContract) {
            try {
                await this.contracts.sendToStudent(student.organizationId, id, user, {});
            }
            catch (error) {
                const message = error instanceof Error ? error.message : 'Shartnoma yuborilmadi';
                throw new BadRequestException(
                    `O‘quvchi guruhga qo‘shildi, lekin shartnoma yuborilmadi: ${message}`,
                );
            }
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
                    phone: student.phone ?? this.placeholderUserPhone(),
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
                    phone: student.phone ?? this.placeholderUserPhone(),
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
    private detectOfficeDocument(file: Express.Multer.File) {
        const bytes = file.buffer;
        const name = (file.originalname || '').toLowerCase();
        const head = bytes.subarray(0, Math.min(bytes.length, 16)).toString('latin1');
        if (head.includes('%PDF') || name.endsWith('.pdf')) {
            return { mimeType: 'application/pdf', extension: '.pdf' };
        }
        const ole = bytes.length >= 8 &&
            bytes[0] === 0xd0 &&
            bytes[1] === 0xcf &&
            bytes[2] === 0x11 &&
            bytes[3] === 0xe0;
        if (name.endsWith('.doc') || (ole && !name.endsWith('.xls') && !name.endsWith('.ppt'))) {
            return { mimeType: 'application/msword', extension: '.doc' };
        }
        const zip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
        const zipHint = zip
            ? bytes.subarray(0, Math.min(bytes.length, 8000)).toString('latin1')
            : '';
        if (name.endsWith('.docx') ||
            (zip && (zipHint.includes('word/') || zipHint.includes('wordprocessingml')))) {
            return {
                mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                extension: '.docx',
            };
        }
        return null;
    }
    private detectUpload(file: Express.Multer.File, selfService = false) {
        try {
            return this.detectImage(file);
        }
        catch (error) {
            if (selfService)
                throw error;
            const document = this.detectOfficeDocument(file);
            if (document)
                return document;
            throw new BadRequestException('JPEG, PNG, WEBP, PDF yoki Word (DOC, DOCX) qabul qilinadi');
        }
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
        const hideUnsentContract = user.role === UserRole.STUDENT &&
            !(await this.prisma.contract.findFirst({
                where: {
                    studentId,
                    status: { in: [ContractStatus.SENT, ContractStatus.ACCEPTED] },
                },
                select: { id: true },
            }));
        return this.prisma.document.findMany({
            where: {
                studentId,
                ...(hideUnsentContract ? { type: { not: DocumentType.CONTRACT } } : {}),
            },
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
    /** Admin modal polling — findOne o‘rniga yengil payload */
    async listDocumentsPanel(studentId: string, user: JwtPayload, organizationId?: string) {
        const documents = await this.listDocuments(studentId, user, organizationId);
        const contracts = await this.prisma.contract.findMany({
            where: { studentId },
            select: { id: true, status: true, createdAt: true, signedAt: true },
            orderBy: { createdAt: 'desc' },
            take: 1,
        });
        return { documents, contracts };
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
        const detected = this.detectUpload(file, selfService);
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
        if (document.type === DocumentType.CONTRACT && user.role === UserRole.STUDENT) {
            const sent = await this.prisma.contract.findFirst({
                where: {
                    studentId,
                    status: { in: [ContractStatus.SENT, ContractStatus.ACCEPTED] },
                },
                select: { id: true },
            });
            if (!sent)
                throw new ForbiddenException('Shartnoma hali yuborilmagan');
        }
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
    async getStudySummary(user: JwtPayload) {
        if (!user.studentId)
            throw new BadRequestException('O‘quvchi profili topilmadi');
        const student = await this.prisma.student.findUnique({
            where: { id: user.studentId },
            include: {
                group: {
                    select: {
                        id: true,
                        name: true,
                        category: true,
                        startDate: true,
                        endDate: true,
                        isActive: true,
                    },
                },
            },
        });
        if (!student)
            throw new NotFoundException('O‘quvchi topilmadi');
        const finished = student.status === StudentStatus.GRADUATED
            || Boolean(student.graduatedAt)
            || isGroupFinished(student.group);
        const attendances = await this.prisma.attendance.findMany({
            where: {
                studentId: student.id,
                status: { in: [AttendanceStatus.PRESENT, AttendanceStatus.LATE] },
            },
            select: {
                schedule: { select: { lessonType: true } },
            },
        });
        let theoryAttended = 0;
        let practicalAttended = 0;
        for (const row of attendances) {
            if (row.schedule.lessonType === LessonType.THEORY)
                theoryAttended += 1;
            else if (row.schedule.lessonType === LessonType.PRACTICAL)
                practicalAttended += 1;
        }
        const pendingContracts = await this.prisma.contract.count({
            where: { studentId: student.id, status: ContractStatus.SENT },
        });
        return {
            studentId: student.id,
            status: student.status,
            groupId: student.group?.id ?? null,
            groupName: student.group?.name ?? null,
            category: student.category,
            startDate: student.group?.startDate ?? student.enrolledAt ?? null,
            endDate: student.group?.endDate ?? student.graduatedAt ?? null,
            finished,
            lessonsAttended: theoryAttended + practicalAttended,
            theoryAttended,
            practicalAttended,
            pendingContracts,
            disciplineScore: student.disciplineScore,
            expelledAt: student.expelledAt,
            expelReason: student.expelReason,
        };
    }
}
