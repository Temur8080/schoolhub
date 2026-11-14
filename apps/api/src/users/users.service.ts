import { Injectable, NotFoundException, ConflictException, ForbiddenException, BadRequestException, } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateStaffDto, UpdateStaffDto } from '../platform/platform.dto';
import { normalizePhone, UserRole, Permission, STAFF_ROLES, ROLE_DEFAULT_PERMISSIONS, ORG_PERMISSIONS, DIRECTOR_ONLY_PERMISSIONS, DIRECTOR_ONLY_ROLES, PERMISSION_LABELS, ROLE_LABELS, isPlatformRole } from '@avtomaktab/shared';
import { PermissionsService } from '../common/permissions.service';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { StaffOnboardingStatus } from '@prisma/client';
import { hashPassword, normalizeLogin } from '../common/password.util';
@Injectable()
export class UsersService {
    constructor(private prisma: PrismaService, private permissionsService: PermissionsService, private branchScope: BranchScopeService) { }
    async createStaff(organizationId: string, directorId: string, dto: CreateStaffDto) {
        if (!STAFF_ROLES.includes(dto.role as UserRole)) {
            throw new BadRequestException('Bu rol uchun hodim yaratib bo\'lmaydi');
        }
        const { actor, perms: actorPerms, isTop } = await this.loadActor(directorId);
        if (!isTop && actor.organizationId !== organizationId) {
            throw new ForbiddenException('Ruxsat yo\'q');
        }
        if (dto.branchId) {
            await this.branchScope.assertBranchInOrg(organizationId, dto.branchId);
        }
        if (!isTop && DIRECTOR_ONLY_ROLES.includes(dto.role as UserRole)) {
            throw new ForbiddenException(`${ROLE_LABELS[dto.role as UserRole] ?? dto.role} rolini faqat direktor tayinlaydi`);
        }
        // Huquqlar yuborilgan bo'lsa — aniq ro'yxat; aks holda rol standarti.
        const explicitPerms = !!dto.permissions?.length;
        const assignedPerms: Permission[] = explicitPerms
            ? this.cleanPerms(dto.permissions as string[])
            : [...(ROLE_DEFAULT_PERMISSIONS[dto.role as UserRole] ?? [])];
        const orgLocked = await this.orgLocked(organizationId);
        const targetEffective = this.permissionsService.resolve(dto.role as UserRole, assignedPerms, orgLocked, explicitPerms);
        this.assertCanGrant(actorPerms, isTop, targetEffective, []);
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
        const created = await this.prisma.user.create({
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
                permissionsExplicit: explicitPerms,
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
        await this.audit(organizationId, actor.id, created.id, 'STAFF_CREATED', null, {
            role: dto.role,
            permissions: targetEffective,
        });
        return this.withEffective(created, orgLocked);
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
        return this.withEffective(staff, await this.orgLocked(organizationId));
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
        const { actor, perms: actorPerms, isTop } = await this.loadActor(directorId);
        if (!isTop && actor.organizationId !== organizationId) {
            throw new ForbiddenException('Ruxsat yo\'q');
        }
        const orgLocked = await this.orgLocked(organizationId);
        const isSelf = staff.id === actor.id;
        const currentEffective = this.permissionsService.resolve(staff.role as UserRole, this.permissionsService.parseJsonArray(staff.permissions), orgLocked, staff.permissionsExplicit === true);
        // Tengdosh va yuqori darajadagilar: moderator / xodimlarni boshqaruvchini faqat direktor tahrirlaydi
        const targetIsManager = DIRECTOR_ONLY_ROLES.includes(staff.role as UserRole) ||
            currentEffective.some((p) => DIRECTOR_ONLY_PERMISSIONS.includes(p));
        if (!isTop && !isSelf && targetIsManager) {
            throw new ForbiddenException('Bu xodimni faqat direktor tahrirlay oladi');
        }
        const nextRole = (dto.role ?? staff.role) as UserRole;
        const roleChanged = !!dto.role && dto.role !== staff.role;
        if (roleChanged && !isTop && DIRECTOR_ONLY_ROLES.includes(nextRole)) {
            throw new ForbiddenException(`${ROLE_LABELS[nextRole] ?? nextRole} rolini faqat direktor tayinlaydi`);
        }
        let nextPermissions: Permission[] | undefined;
        let nextExplicit: boolean | undefined;
        if (dto.permissions) {
            // Tahrirlovchi ko'rmaydigan / bera olmaydigan huquqlar o'zgarishsiz qoladi (yashirin huquqlar o'chib ketmasin).
            const submitted = this.cleanPerms(dto.permissions as string[]);
            const hidden = isTop ? [] : currentEffective.filter((p) => !actorPerms.includes(p));
            nextPermissions = Array.from(new Set([...hidden, ...submitted.filter((p) => isTop || actorPerms.includes(p) || currentEffective.includes(p))]));
            const escalated = submitted.filter((p) => !isTop && !actorPerms.includes(p) && !currentEffective.includes(p));
            if (escalated.length) {
                throw new ForbiddenException(`Sizda «${PERMISSION_LABELS[escalated[0]] ?? escalated[0]}» huquqi yo'q — berib bo'lmaydi`);
            }
            nextExplicit = true;
        }
        else if (roleChanged) {
            // Rol o'zgardi, huquqlar yuborilmadi — yangi rol standarti
            nextPermissions = [];
            nextExplicit = false;
        }
        const nextEffective = nextPermissions !== undefined
            ? this.permissionsService.resolve(nextRole, nextPermissions, orgLocked, nextExplicit === true)
            : roleChanged
                ? this.permissionsService.resolve(nextRole, this.permissionsService.parseJsonArray(staff.permissions), orgLocked, staff.permissionsExplicit === true)
                : currentEffective;
        const added = nextEffective.filter((p) => !currentEffective.includes(p));
        const removed = currentEffective.filter((p) => !nextEffective.includes(p));
        this.assertCanGrant(actorPerms, isTop, added, currentEffective);
        if (isSelf && (roleChanged || added.length || removed.length ||
            (dto.isAccessLocked !== undefined && dto.isAccessLocked !== staff.isAccessLocked) ||
            (dto.isActive !== undefined && dto.isActive !== staff.isActive))) {
            throw new ForbiddenException('O‘z rolingiz, huquqlaringiz va holatingizni o‘zgartira olmaysiz');
        }
        const data: Record<string, unknown> = {
            position: dto.position,
            permissions: nextPermissions,
            permissionsExplicit: nextExplicit,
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
        const updated = await this.prisma.user.update({
            where: { id: staffId },
            data: data as never,
            select: {
                ...this.staffSelect(),
                branch: { select: { id: true, name: true } },
            },
        });
        if (roleChanged || added.length || removed.length) {
            await this.audit(organizationId, actor.id, staffId, 'PERMISSIONS_CHANGED', { role: staff.role, permissions: currentEffective }, { role: nextRole, permissions: nextEffective, added, removed });
        }
        if (dto.isAccessLocked !== undefined && dto.isAccessLocked !== staff.isAccessLocked) {
            await this.audit(organizationId, actor.id, staffId, dto.isAccessLocked ? 'ACCESS_LOCKED' : 'ACCESS_UNLOCKED', null, null);
        }
        if (dto.isActive !== undefined && dto.isActive !== staff.isActive) {
            await this.audit(organizationId, actor.id, staffId, dto.isActive ? 'ACTIVATED' : 'DEACTIVATED', null, null);
        }
        if (dto.password) {
            await this.audit(organizationId, actor.id, staffId, 'PASSWORD_RESET', null, null);
        }
        return this.withEffective(updated, orgLocked);
    }
    async deleteStaff(organizationId: string, staffId: string, directorId: string) {
        if (staffId === directorId) {
            throw new BadRequestException('O\'zingizni o\'chirib bo\'lmaydi');
        }
        const staff = await this.prisma.user.findFirst({
            where: { id: staffId, organizationId },
            select: { id: true, role: true, firstName: true, lastName: true, permissions: true, permissionsExplicit: true },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        if (staff.role === UserRole.DIRECTOR) {
            throw new BadRequestException('Direktorni o\'chirib bo\'lmaydi');
        }
        const { actor, isTop } = await this.loadActor(directorId);
        if (!isTop && actor.organizationId !== organizationId) {
            throw new ForbiddenException('Ruxsat yo\'q');
        }
        const targetEffective = this.permissionsService.resolve(staff.role as UserRole, this.permissionsService.parseJsonArray(staff.permissions), [], staff.permissionsExplicit === true);
        if (!isTop && (DIRECTOR_ONLY_ROLES.includes(staff.role as UserRole) || targetEffective.some((p) => DIRECTOR_ONLY_PERMISSIONS.includes(p)))) {
            throw new ForbiddenException('Bu xodimni faqat direktor o‘chira oladi');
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
        await this.audit(organizationId, actor.id, staffId, 'STAFF_DELETED', { role: staff.role, name: `${staff.lastName} ${staff.firstName}` }, null);
        return {
            deleted: true,
            id: staffId,
            message: `${staff.firstName} ${staff.lastName} va bog'liq ma'lumotlar o'chirildi`,
        };
    }
    async findStaff(organizationId: string, user: JwtPayload, branchId?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        const orgLocked = await this.orgLocked(organizationId);
        const rows = await this.prisma.user.findMany({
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
        return rows.map((r) => this.withEffective(r, orgLocked));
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
            permissionsExplicit: true,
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

    /* ------------------------------------------------------------ huquq yordamchilari */
    private async loadActor(actorId: string) {
        const actor = await this.prisma.user.findUnique({
            where: { id: actorId },
            include: { organization: { select: { lockedPermissions: true } } },
        });
        if (!actor)
            throw new ForbiddenException('Ruxsat yo\'q');
        const perms = this.permissionsService.effectiveOf(actor);
        const isTop = actor.role === UserRole.DIRECTOR || isPlatformRole(actor.role);
        return { actor, perms, isTop };
    }
    private async orgLocked(organizationId: string): Promise<string[]> {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { lockedPermissions: true },
        });
        return this.permissionsService.parseJsonArray(org?.lockedPermissions);
    }
    private cleanPerms(list: string[]): Permission[] {
        return Array.from(new Set(list.filter((p): p is Permission => ORG_PERMISSIONS.includes(p as Permission))));
    }
    /**
     * Berish qoidalari: tahrirlovchi faqat o'zida bor huquqni bera oladi; "Xodimlar" huquqini faqat direktor beradi.
     * `alreadyHad` — xodimda allaqachon bor huquqlar (ularni qayta tekshirmaymiz).
     */
    private assertCanGrant(actorPerms: Permission[], isTop: boolean, granted: Permission[], alreadyHad: Permission[]) {
        if (isTop)
            return;
        for (const p of granted) {
            if (alreadyHad.includes(p))
                continue;
            if (DIRECTOR_ONLY_PERMISSIONS.includes(p)) {
                throw new ForbiddenException(`«${PERMISSION_LABELS[p] ?? p}» huquqini faqat direktor beradi`);
            }
            if (!actorPerms.includes(p)) {
                throw new ForbiddenException(`Sizda «${PERMISSION_LABELS[p] ?? p}» huquqi yo'q — berib bo'lmaydi`);
            }
        }
    }
    /** Javobga amaldagi huquqlarni qo'shadi (ro'yxat va oyna aynan shuni ko'rsatadi). */
    private withEffective<T extends { role: unknown; permissions?: unknown; permissionsExplicit?: boolean | null }>(row: T, orgLocked: string[]) {
        return {
            ...row,
            effectivePermissions: this.permissionsService.resolve(row.role as UserRole, this.permissionsService.parseJsonArray(row.permissions), orgLocked, row.permissionsExplicit === true),
        };
    }
    private async audit(organizationId: string | null, actorId: string | null, targetId: string, action: string, before: unknown, after: unknown) {
        try {
            await this.prisma.permissionAudit.create({
                data: {
                    organizationId,
                    actorId,
                    targetId,
                    action,
                    before: (before ?? undefined) as never,
                    after: (after ?? undefined) as never,
                },
            });
        }
        catch {
            // Jurnal yozilmasa ham asosiy amal bekor qilinmasin
        }
    }
    async permissionHistory(organizationId: string, staffId: string) {
        const rows = await this.prisma.permissionAudit.findMany({
            where: { organizationId, targetId: staffId },
            orderBy: { createdAt: 'desc' },
            take: 30,
        });
        const actorIds = Array.from(new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x)));
        const actors = actorIds.length
            ? await this.prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, firstName: true, lastName: true } })
            : [];
        const byId = new Map(actors.map((a) => [a.id, `${a.lastName} ${a.firstName}`.trim()]));
        return rows.map((r) => ({ ...r, actorName: r.actorId ? byId.get(r.actorId) ?? null : null }));
    }
}
