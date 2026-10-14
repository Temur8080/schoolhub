import { Injectable, NotFoundException, ConflictException, ForbiddenException, BadRequestException, } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto, UpdateUserDto } from './users.dto';
import { CreateStaffDto, UpdateStaffDto } from '../platform/platform.dto';
import { normalizePhone, UserRole, Permission, STAFF_ROLES, ROLE_DEFAULT_PERMISSIONS, hasPermission } from '@avtomaktab/shared';
import { PermissionsService } from '../common/permissions.service';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { StaffOnboardingStatus } from '@prisma/client';
import { hashPassword, normalizeLogin } from '../common/password.util';
@Injectable()
export class UsersService {
    constructor(private prisma: PrismaService, private permissionsService: PermissionsService, private branchScope: BranchScopeService) { }
    async create(organizationId: string, dto: CreateUserDto) {
        const phone = normalizePhone(dto.phone);
        const existing = await this.prisma.user.findUnique({ where: { phone } });
        if (existing)
            throw new ConflictException('Telefon raqam allaqachon ro\'yxatdan o\'tgan');
        const data: Record<string, unknown> = { ...dto, phone, organizationId };
        if (dto.password) {
            data.passwordHash = await hashPassword(dto.password);
            data.appPasswordPlain = dto.password;
        }
        return this.prisma.user.create({ data: data as never });
    }
    async createStaff(organizationId: string, directorId: string, dto: CreateStaffDto) {
        if (!STAFF_ROLES.includes(dto.role as UserRole)) {
            throw new BadRequestException('Bu rol uchun hodim yaratib bo\'lmaydi');
        }
        const director = await this.prisma.user.findUnique({
            where: { id: directorId },
            include: { organization: true },
        });
        if (!director || director.organizationId !== organizationId) {
            throw new ForbiddenException('Ruxsat yo\'q');
        }
        if (dto.branchId) {
            await this.branchScope.assertBranchInOrg(organizationId, dto.branchId);
        }
        const directorPerms = this.permissionsService.resolve(director.role as UserRole, this.permissionsService.parseJsonArray(director.permissions), this.permissionsService.parseJsonArray(director.organization?.lockedPermissions));
        const assignedPerms = dto.permissions?.length
            ? dto.permissions
            : ROLE_DEFAULT_PERMISSIONS[dto.role as UserRole] ?? [];
        for (const p of assignedPerms) {
            if (!hasPermission(directorPerms, p as Permission)) {
                throw new ForbiddenException(`Sizda ${p} huquqi yo'q — berib bo'lmaydi`);
            }
        }
        const login = normalizeLogin(dto.login);
        const taken = await this.prisma.user.findUnique({ where: { login } });
        if (taken)
            throw new ConflictException(`"${login}" login band`);
        const passwordHash = await hashPassword(dto.password);
        const phone = dto.phone?.trim()
            ? normalizePhone(dto.phone)
            : `+99890${Date.now().toString().slice(-7)}`;
        if (dto.phone?.trim()) {
            const phoneTaken = await this.prisma.user.findUnique({ where: { phone } });
            if (phoneTaken)
                throw new ConflictException('Telefon raqam band');
        }
        const firstName = dto.firstName.trim();
        const lastName = dto.lastName.trim();
        if (!firstName || !lastName) {
            throw new BadRequestException('Ism va familiya majburiy');
        }
        const orgDefaults = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: {
                defaultBaseSalary: true,
                defaultSalaryPeriod: true,
                defaultLatePenaltyPerMinute: true,
                defaultLateGraceMinutes: true,
                defaultMaxLatePenalty: true,
                defaultOvertimeBonusPerMinute: true,
                defaultOvertimeGraceMinutes: true,
                overtimeBonusEnabled: true,
                positionSalaryRates: true,
            },
        });
        const positionName = (dto.position ?? dto.role ?? '').trim();
        let positionRate: { amount: number; period: string } | null = null;
        const ratesRaw = orgDefaults?.positionSalaryRates;
        if (ratesRaw && typeof ratesRaw === 'object' && !Array.isArray(ratesRaw)) {
            const key = positionName.toLowerCase();
            for (const [name, value] of Object.entries(ratesRaw as Record<string, unknown>)) {
                if (String(name).trim().toLowerCase() !== key) continue;
                if (typeof value === 'number') {
                    positionRate = { amount: value, period: 'MONTH' };
                } else if (value && typeof value === 'object') {
                    const obj = value as Record<string, unknown>;
                    positionRate = {
                        amount: Number(obj.amount ?? obj.salary ?? 0) || 0,
                        period: String(obj.period ?? 'MONTH').toUpperCase(),
                    };
                }
                break;
            }
        }
        return this.prisma.user.create({
            data: {
                organizationId,
                branchId: dto.branchId ?? null,
                phone,
                firstName,
                lastName,
                login,
                passwordHash,
                appPasswordPlain: dto.password,
                role: dto.role,
                position: dto.position ?? dto.role,
                permissions: assignedPerms,
                isActive: true,
                onboardingStatus: StaffOnboardingStatus.APPROVED,
                authAllowPassword: true,
                authAllowFingerprint: dto.authAllowFingerprint ?? false,
                authAllowFaceId: dto.authAllowFaceId ?? true,
                baseSalary: positionRate?.amount ?? orgDefaults?.defaultBaseSalary ?? 0,
                salaryPeriod: (positionRate?.period as never) ?? orgDefaults?.defaultSalaryPeriod ?? 'MONTH',
                hasCustomSalaryRate: false,
                latePenaltyPerMinute: orgDefaults?.defaultLatePenaltyPerMinute ?? 0,
                lateGraceMinutes: orgDefaults?.defaultLateGraceMinutes ?? 5,
                maxLatePenalty: orgDefaults?.defaultMaxLatePenalty ?? 0,
                overtimeBonusPerMinute: orgDefaults?.defaultOvertimeBonusPerMinute ?? 0,
                overtimeGraceMinutes: orgDefaults?.defaultOvertimeGraceMinutes ?? 0,
                overtimeBonusEnabled: orgDefaults?.overtimeBonusEnabled ?? false,
            },
            select: {
                ...this.staffSelect(),
                branch: { select: { id: true, name: true } },
            },
        });
    }
    async findStaffMember(organizationId: string, staffId: string, user?: JwtPayload) {
        const staff = await this.prisma.user.findFirst({
            where: { id: staffId, organizationId },
            select: {
                ...this.staffSelect(),
                branch: { select: { id: true, name: true } },
            },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        if (user)
            this.branchScope.assertBranchAccess(user, staff.branchId);
        return staff;
    }
    async updateStaff(organizationId: string, staffId: string, directorId: string, dto: UpdateStaffDto) {
        const staff = await this.prisma.user.findFirst({
            where: { id: staffId, organizationId },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        if (staff.role === UserRole.DIRECTOR) {
            throw new BadRequestException('Direktorni bu yerda tahrirlab bo\'lmaydi');
        }
        if (dto.role && !STAFF_ROLES.includes(dto.role as UserRole)) {
            throw new BadRequestException('Bu rolga o\'zgartirib bo\'lmaydi');
        }
        if (dto.phone) {
            const phone = normalizePhone(dto.phone);
            const phoneTaken = await this.prisma.user.findFirst({
                where: { phone, id: { not: staffId } },
            });
            if (phoneTaken)
                throw new ConflictException('Telefon raqam band');
        }
        if (dto.branchId) {
            await this.branchScope.assertBranchInOrg(organizationId, dto.branchId);
        }
        if (dto.permissions) {
            const director = await this.prisma.user.findUnique({
                where: { id: directorId },
                include: { organization: true },
            });
            const directorPerms = this.permissionsService.resolve(director!.role as UserRole, this.permissionsService.parseJsonArray(director!.permissions), this.permissionsService.parseJsonArray(director!.organization?.lockedPermissions));
            for (const p of dto.permissions) {
                if (!hasPermission(directorPerms, p)) {
                    throw new ForbiddenException(`Sizda ${p} huquqi yo'q`);
                }
            }
        }
        const data: Record<string, unknown> = {
            position: dto.position,
            permissions: dto.permissions,
            isActive: dto.isActive,
            isAccessLocked: dto.isAccessLocked,
            role: dto.role,
            firstName: dto.firstName?.trim(),
            lastName: dto.lastName?.trim(),
            middleName: dto.middleName?.trim(),
        };
        if (dto.authAllowFingerprint !== undefined) {
            data.authAllowFingerprint = dto.authAllowFingerprint;
        }
        if (dto.phone) {
            data.phone = normalizePhone(dto.phone);
        }
        if (dto.password) {
            data.passwordHash = await hashPassword(dto.password);
            data.appPasswordPlain = dto.password;
        }
        if (dto.branchId !== undefined) {
            data.branchId = dto.branchId;
        }
        if (dto.baseSalary !== undefined) {
            data.baseSalary = dto.baseSalary;
        }
        if (dto.latePenaltyPerMinute !== undefined) {
            data.latePenaltyPerMinute = dto.latePenaltyPerMinute;
        }
        if (dto.isActive === true && staff.onboardingStatus !== StaffOnboardingStatus.APPROVED) {
            data.onboardingStatus = StaffOnboardingStatus.APPROVED;
        }
        return this.prisma.user.update({
            where: { id: staffId },
            data: data as never,
            select: {
                ...this.staffSelect(),
                branch: { select: { id: true, name: true } },
            },
        });
    }
    async deleteStaff(organizationId: string, staffId: string, directorId: string) {
        if (staffId === directorId) {
            throw new BadRequestException('O\'zingizni o\'chirib bo\'lmaydi');
        }
        const staff = await this.prisma.user.findFirst({
            where: { id: staffId, organizationId },
            select: { id: true, role: true, firstName: true, lastName: true },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        if (staff.role === UserRole.DIRECTOR) {
            throw new BadRequestException('Direktorni o\'chirib bo\'lmaydi');
        }
        if (staff.role === UserRole.STUDENT || staff.role === UserRole.PARENT) {
            throw new BadRequestException('Bu foydalanuvchi hodim emas');
        }
        await this.prisma.$transaction(async (tx) => {
            await tx.group.updateMany({
                where: { theoryTeacherId: staffId },
                data: { theoryTeacherId: null },
            });
            await tx.group.updateMany({
                where: { leaderId: staffId },
                data: { leaderId: null },
            });
            await tx.schedule.updateMany({
                where: { instructorId: staffId },
                data: { instructorId: null },
            });
            await tx.attendance.updateMany({
                where: { markedById: staffId },
                data: { markedById: null },
            });
            await tx.crmLead.updateMany({
                where: { assignedToId: staffId },
                data: { assignedToId: null },
            });
            await tx.vehicle.updateMany({
                where: { assignedInstructorId: staffId },
                data: { assignedInstructorId: null },
            });
            await tx.vehicleEvent.updateMany({
                where: { userId: staffId },
                data: { userId: null },
            });
            await tx.auditLog.updateMany({
                where: { userId: staffId },
                data: { userId: null },
            });
            await tx.student.updateMany({
                where: { userId: staffId },
                data: { userId: null },
            });
            await tx.lessonReview.deleteMany({ where: { instructorId: staffId } });
            await tx.staffRating.deleteMany({
                where: { OR: [{ subjectUserId: staffId }, { raterUserId: staffId }] },
            });
            await tx.lessonBooking.deleteMany({ where: { instructorId: staffId } });
            await tx.instructorAvailability.deleteMany({ where: { instructorId: staffId } });
            await tx.groupInstructor.deleteMany({ where: { instructorId: staffId } });
            await tx.staffAttendanceRecord.deleteMany({ where: { userId: staffId } });
            await tx.staffWorkSchedule.deleteMany({ where: { userId: staffId } });
            await tx.instructorLiveLocation.deleteMany({ where: { userId: staffId } });
            await tx.otpCode.deleteMany({ where: { userId: staffId } });
            await tx.user.delete({ where: { id: staffId } });
        });
        return {
            deleted: true,
            id: staffId,
            message: `${staff.firstName} ${staff.lastName} va bog'liq ma'lumotlar o'chirildi`,
        };
    }
    async findStaff(organizationId: string, user: JwtPayload, branchId?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        return this.prisma.user.findMany({
            where: {
                organizationId,
                role: { notIn: [UserRole.STUDENT, UserRole.PARENT] },
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            },
            select: {
                ...this.staffListSelect(),
                branch: { select: { id: true, name: true } },
            },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        });
    }
    async findInstructorsForApp(organizationId: string, user: JwtPayload) {
        const where: {
            organizationId: string;
            role: typeof UserRole.INSTRUCTOR;
            isActive: boolean;
            id?: string;
            branchId?: string;
        } = {
            organizationId,
            role: UserRole.INSTRUCTOR,
            isActive: true,
        };
        if (user.role === UserRole.INSTRUCTOR) {
            where.id = user.sub;
        }
        else if (user.role === UserRole.STUDENT) {
            const student = await this.prisma.student.findFirst({
                where: { userId: user.sub },
                select: { branchId: true },
            });
            const branchId = student?.branchId ?? user.branchId;
            if (branchId)
                where.branchId = branchId;
        }
        else if (!this.branchScope.isOrgWide(user)) {
            const scoped = await this.branchScope.resolveListBranchIdForOrg(organizationId, user);
            if (scoped)
                where.branchId = scoped;
        }
        const instructors = await this.prisma.user.findMany({
            where,
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                position: true,
                branchId: true,
            },
            orderBy: { firstName: 'asc' },
        });
        if (instructors.length === 0)
            return instructors;
        const ratings = await this.prisma.lessonReview.groupBy({
            by: ['instructorId'],
            where: { instructorId: { in: instructors.map((item) => item.id) } },
            _avg: { rating: true },
            _count: { rating: true },
        });
        const ratingByInstructor = new Map(ratings.map((item) => [
            item.instructorId,
            {
                rating: item._avg.rating ?? 0,
                reviewCount: item._count.rating,
            },
        ]));
        return instructors.map((instructor) => ({
            ...instructor,
            rating: ratingByInstructor.get(instructor.id)?.rating ?? 0,
            reviewCount: ratingByInstructor.get(instructor.id)?.reviewCount ?? 0,
        }));
    }
    async findTheoryTeachersForApp(organizationId: string, user: JwtPayload) {
        const where: {
            organizationId: string;
            role: typeof UserRole.THEORY_TEACHER;
            isActive: boolean;
            id?: string;
            branchId?: string;
        } = {
            organizationId,
            role: UserRole.THEORY_TEACHER,
            isActive: true,
        };
        if (user.role === UserRole.THEORY_TEACHER) {
            where.id = user.sub;
        }
        else if (!this.branchScope.isOrgWide(user)) {
            const scoped = await this.branchScope.resolveListBranchIdForOrg(organizationId, user);
            if (scoped)
                where.branchId = scoped;
        }
        return this.prisma.user.findMany({
            where,
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                branchId: true,
            },
            orderBy: { firstName: 'asc' },
        });
    }
    async findByOrg(organizationId: string, role?: string) {
        return this.prisma.user.findMany({
            where: {
                organizationId,
                ...(role ? { role: role as never } : {}),
                isActive: true,
            },
            select: {
                ...this.staffListSelect(),
                branch: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
    }
    async findOne(id: string) {
        const user = await this.prisma.user.findUnique({ where: { id } });
        if (!user)
            throw new NotFoundException('Foydalanuvchi topilmadi');
        const { passwordHash: _, ...rest } = user;
        return rest;
    }
    async update(id: string, dto: UpdateUserDto) {
        await this.findOne(id);
        return this.prisma.user.update({
            where: { id },
            data: dto,
            select: {
                ...this.staffSelect(),
                branch: { select: { id: true, name: true } },
            },
        });
    }
    private staffListSelect() {
        return {
            id: true,
            phone: true,
            login: true,
            appPasswordPlain: true,
            email: true,
            firstName: true,
            lastName: true,
            middleName: true,
            role: true,
            position: true,
            permissions: true,
            isActive: true,
            isAccessLocked: true,
            onboardingStatus: true,
            authAllowPassword: true,
            authAllowFingerprint: true,
            authAllowFaceId: true,
            faceIdEnrolled: true,
            fingerprintEnrolled: true,
            passportSeries: true,
            passportNumber: true,
            branchId: true,
            baseSalary: true,
            salaryPeriod: true,
            hasCustomSalaryRate: true,
            latePenaltyPerMinute: true,
            lateGraceMinutes: true,
            maxLatePenalty: true,
            createdAt: true,
        } as const;
    }
    private staffSelect() {
        return {
            ...this.staffListSelect(),
            profilePhotoBase64: true,
        } as const;
    }
}
