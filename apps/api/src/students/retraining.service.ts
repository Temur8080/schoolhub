import { Injectable } from '@nestjs/common';
import { GroupKind, Prisma, StudentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { StudentsService } from './students.service';
import { CreateStudentDto } from './students.dto';

/** Yashirin "qayta tayyorlash" guruhi nomi (foydalanuvchi guruh yaratmaydi). */
export const RETRAINING_POOL_NAME = 'Qayta tayyorlash';
/** Pool guruh hech qachon "to‘lmasin". */
const POOL_CAPACITY = 100_000;

/**
 * Qayta tayyorlash — guruhsiz oqim.
 * O‘quvchi to‘g‘ridan-to‘g‘ri qo‘shiladi; texnik jihatdan u har filial uchun
 * bitta avtomatik yaratiladigan, darhol tasdiqlangan RETRAINING guruhiga
 * biriktiriladi. Shu tufayli amaliy darslar jadvalida oddiy o‘quvchilar kabi
 * tanlanadi, «Guruhlar» va imtihon ro‘yxatlariga esa aralashmaydi.
 */
@Injectable()
export class RetrainingService {
    constructor(
        private prisma: PrismaService,
        private branchScope: BranchScopeService,
        private students: StudentsService,
    ) { }

    async list(organizationId: string, user: JwtPayload, branchId?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        const where: Prisma.StudentWhereInput = {
            organizationId,
            status: { notIn: [StudentStatus.DROPPED] },
            group: { kind: GroupKind.RETRAINING },
            ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
        };
        return this.prisma.student.findMany({
            where,
            select: {
                id: true,
                firstName: true,
                lastName: true,
                middleName: true,
                phone: true,
                category: true,
                status: true,
                totalFee: true,
                paidAmount: true,
                enrolledAt: true,
                createdAt: true,
                branch: { select: { id: true, name: true } },
                _count: {
                    select: {
                        lessonBookings: { where: { status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED'] } } },
                    },
                },
            },
            orderBy: [{ enrolledAt: 'desc' }, { createdAt: 'desc' }],
        });
    }

    async add(organizationId: string, dto: CreateStudentDto, user: JwtPayload) {
        const branchId = await this.resolveBranchId(organizationId, user, dto.branchId);
        const pool = await this.ensurePool(organizationId, branchId, user);
        return this.students.create(organizationId, { ...dto, branchId: branchId ?? undefined, groupId: pool.id }, user);
    }

    private async resolveBranchId(organizationId: string, user: JwtPayload, requested?: string) {
        if (!this.branchScope.isOrgWide(user) && user.branchId) {
            return user.branchId;
        }
        const id = requested?.trim();
        if (id) {
            await this.branchScope.assertBranchInOrg(organizationId, id);
            return id;
        }
        // Bitta filialli tashkilot — o‘sha filialga biriktiramiz
        const branches = await this.prisma.branch.findMany({
            where: { organizationId, isActive: true },
            select: { id: true },
            take: 2,
        });
        return branches.length === 1 ? branches[0].id : null;
    }

    /** Filial uchun pool guruhni topadi yoki yaratadi (parallel so‘rovlarda bitta bo‘lishi uchun lock bilan). */
    private async ensurePool(organizationId: string, branchId: string | null, user: JwtPayload) {
        const where: Prisma.GroupWhereInput = {
            organizationId,
            branchId,
            kind: GroupKind.RETRAINING,
            name: RETRAINING_POOL_NAME,
            isActive: true,
            confirmedAt: { not: null },
            endDate: null,
        };
        const pool = (await this.prisma.group.findFirst({ where, select: { id: true } }))
            ?? await this.prisma.$transaction(async (tx) => {
                const key = `retraining-pool:${organizationId}:${branchId ?? '-'}`;
                await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
                const again = await tx.group.findFirst({ where, select: { id: true } });
                if (again) return again;
                const now = new Date();
                return tx.group.create({
                    data: {
                        organizationId,
                        branchId,
                        name: RETRAINING_POOL_NAME,
                        category: 'B',
                        kind: GroupKind.RETRAINING,
                        maxStudents: POOL_CAPACITY,
                        startDate: now,
                        isActive: true,
                        confirmedAt: now,
                        confirmedById: user.sub,
                    },
                    select: { id: true },
                });
            });
        await this.absorbFormingGroups(organizationId, branchId, pool.id);
        return pool;
    }

    /**
     * Eski oqimda yaratilib, tasdiqlanmay qolgan qayta tayyorlash guruhlari
     * o‘quvchilarini pool'ga o‘tkazadi — aks holda ular amaliy darsga tanlanmay
     * qolardi. Bunday guruh qolmagach, so‘rov bo‘sh o‘tadi.
     */
    private async absorbFormingGroups(organizationId: string, branchId: string | null, poolId: string) {
        const forming = await this.prisma.group.findMany({
            where: {
                organizationId,
                kind: GroupKind.RETRAINING,
                confirmedAt: null,
                isActive: true,
                id: { not: poolId },
                // Filialsiz pool — barcha filialsiz guruhlar; filialli — shu filial + filialsizlar
                ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : { branchId: null }),
            },
            select: { id: true },
        });
        if (!forming.length) return;
        const ids = forming.map((g) => g.id);
        await this.prisma.$transaction([
            this.prisma.student.updateMany({
                where: { organizationId, groupId: { in: ids } },
                data: { groupId: poolId, ...(branchId ? { branchId } : {}) },
            }),
            this.prisma.group.updateMany({
                where: { id: { in: ids } },
                data: { isActive: false },
            }),
        ]);
    }
}
