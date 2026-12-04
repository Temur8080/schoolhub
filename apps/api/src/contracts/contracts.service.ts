import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AppNotificationType, ContractStatus, DocumentType, StudentStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { RespondContractDto, SendContractDto, SendGroupContractDto, SignContractDto } from './contracts.dto';
import { isGroupFinished } from '../common/student-access.service';
import { parsePngBase64, previewDocumentPage, stampSignature } from './contract-sign.util';
import { v4 as uuidv4 } from 'uuid';
import * as path from 'path';
import * as fs from 'fs';

const STAFF_SEND_ROLES: UserRole[] = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.CLASS_TEACHER,
    UserRole.SUPER_ADMIN,
];

@Injectable()
export class ContractsService {
    constructor(
        private prisma: PrismaService,
        private notifications: InAppNotificationsService,
    ) { }

    private assertSender(user: JwtPayload) {
        if (!STAFF_SEND_ROLES.includes(user.role as UserRole)) {
            throw new ForbiddenException('Shartnoma yuborish huquqi yo‘q');
        }
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        return user.organizationId;
    }

    defaultTitle() {
        return 'O‘qish shartnomasi';
    }

    private map(row: {
        id: string;
        number: string;
        title: string;
        body: string;
        status: ContractStatus;
        signedAt: Date | null;
        viewedAt: Date | null;
        studentNote: string | null;
        createdAt: Date;
        student?: { id: string; firstName: string; lastName: string; phone: string | null } | null;
        sentBy?: { id: string; firstName: string; lastName: string } | null;
        group?: { id: string; name: string } | null;
    }, file?: { id: string; fileName: string; mimeType: string | null } | null) {
        return {
            id: row.id,
            number: row.number,
            title: row.title,
            body: row.body,
            status: row.status,
            signedAt: row.signedAt,
            viewedAt: row.viewedAt,
            studentNote: row.studentNote,
            createdAt: row.createdAt,
            student: row.student ?? undefined,
            sentBy: row.sentBy ?? undefined,
            group: row.group ?? undefined,
            documentId: file?.id,
            fileName: file?.fileName,
            mimeType: file?.mimeType ?? undefined,
        };
    }

    private contractFile(studentId: string) {
        return this.prisma.document.findFirst({
            where: { studentId, type: DocumentType.CONTRACT },
            orderBy: { uploadedAt: 'desc' },
            select: { id: true, fileName: true, mimeType: true, fileUrl: true },
        });
    }

    async sendToStudent(organizationId: string, studentId: string, user: JwtPayload, dto: SendContractDto = {}) {
        this.assertSender(user);
        if (user.organizationId !== organizationId && user.role !== UserRole.SUPER_ADMIN) {
            throw new ForbiddenException('Ruxsat yo‘q');
        }
        const student = await this.prisma.student.findFirst({
            where: { id: studentId, organizationId },
            include: {
                group: { select: { id: true, leaderId: true, startDate: true, endDate: true, isActive: true } },
                user: { select: { id: true } },
            },
        });
        if (!student)
            throw new NotFoundException('O‘quvchi topilmadi');
        if (user.role === UserRole.CLASS_TEACHER && student.group?.leaderId !== user.sub) {
            throw new ForbiddenException('Faqat o‘z guruhingiz o‘quvchisiga yuborishingiz mumkin');
        }
        if (student.status === StudentStatus.GRADUATED || isGroupFinished(student.group)) {
            throw new BadRequestException('Tugatilgan o‘qish uchun shartnoma yuborib bo‘lmaydi');
        }
        const file = await this.contractFile(studentId);
        if (!file)
            throw new BadRequestException('Avval o‘quvchi hujjatlariga shartnoma faylini yuklang');
        const pending = await this.prisma.contract.findFirst({
            where: { studentId, status: ContractStatus.SENT },
            select: { id: true },
        });
        if (pending)
            throw new BadRequestException('O‘quvchida tasdiqlanmagan shartnoma bor');

        const title = dto.title?.trim() || this.defaultTitle();
        const body = dto.body?.trim() || '';
        const row = await this.prisma.contract.create({
            data: {
                organizationId,
                studentId,
                groupId: student.groupId,
                sentByUserId: user.sub,
                number: `CNT-${Date.now().toString(36).toUpperCase()}`,
                title,
                body,
                fileUrl: file.fileUrl,
                status: ContractStatus.SENT,
            },
            include: {
                student: { select: { id: true, firstName: true, lastName: true, phone: true } },
                sentBy: { select: { id: true, firstName: true, lastName: true } },
                group: { select: { id: true, name: true } },
            },
        });
        if (student.userId) {
            await this.notifications.notifyUsers({
                organizationId,
                userIds: [student.userId],
                type: AppNotificationType.CONTRACT,
                title: 'O‘qish shartnomasi',
                body: 'Sizga o‘qish shartnomasi yuborildi. Iltimos, tanishib tasdiqlang.',
                payload: { contractId: row.id },
            });
        }
        return this.map(row, file);
    }

    async sendToGroup(organizationId: string, groupId: string, user: JwtPayload, dto: SendGroupContractDto = {}) {
        this.assertSender(user);
        const group = await this.prisma.group.findFirst({
            where: { id: groupId, organizationId },
            include: {
                organization: { select: { name: true } },
                students: {
                    where: {
                        status: { notIn: [StudentStatus.GRADUATED, StudentStatus.DROPPED] },
                        ...(dto.studentIds?.length ? { id: { in: dto.studentIds } } : {}),
                    },
                    include: { user: { select: { id: true } } },
                },
            },
        });
        if (!group)
            throw new NotFoundException('Guruh topilmadi');
        if (user.role === UserRole.CLASS_TEACHER && group.leaderId !== user.sub) {
            throw new ForbiddenException('Faqat o‘z guruhingizga yuborishingiz mumkin');
        }
        if (isGroupFinished(group)) {
            throw new BadRequestException('Tugatilgan guruhga shartnoma yuborib bo‘lmaydi');
        }
        let sent = 0;
        let skipped = 0;
        for (const student of group.students) {
            try {
                await this.sendToStudent(organizationId, student.id, user, {
                    title: dto.title,
                    body: dto.body,
                });
                sent += 1;
            }
            catch (e) {
                if (e instanceof BadRequestException)
                    skipped += 1;
                else
                    throw e;
            }
        }
        return { sent, skipped, total: group.students.length };
    }

    async listForOrg(organizationId: string, user: JwtPayload, studentId?: string) {
        this.assertSender(user);
        return this.prisma.contract.findMany({
            where: {
                organizationId,
                ...(studentId ? { studentId } : {}),
                ...(user.role === UserRole.CLASS_TEACHER
                    ? { group: { leaderId: user.sub } }
                    : {}),
            },
            include: {
                student: { select: { id: true, firstName: true, lastName: true, phone: true } },
                sentBy: { select: { id: true, firstName: true, lastName: true } },
                group: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 200,
        }).then((rows) => rows.map((r) => this.map(r)));
    }

    async listMine(user: JwtPayload) {
        if (!user.studentId)
            throw new ForbiddenException('O‘quvchi profili topilmadi');
        const [rows, file] = await Promise.all([
            this.prisma.contract.findMany({
                where: { studentId: user.studentId },
                include: {
                    sentBy: { select: { id: true, firstName: true, lastName: true } },
                    group: { select: { id: true, name: true } },
                },
                orderBy: { createdAt: 'desc' },
            }),
            this.contractFile(user.studentId),
        ]);
        return rows.map((r) => this.map(r, file));
    }

    async getMine(user: JwtPayload, id: string) {
        if (!user.studentId)
            throw new ForbiddenException('O‘quvchi profili topilmadi');
        const row = await this.prisma.contract.findFirst({
            where: { id, studentId: user.studentId },
            include: {
                sentBy: { select: { id: true, firstName: true, lastName: true } },
                group: { select: { id: true, name: true } },
            },
        });
        if (!row)
            throw new NotFoundException('Shartnoma topilmadi');
        if (row.status === ContractStatus.SENT && !row.viewedAt) {
            await this.prisma.contract.update({
                where: { id },
                data: { viewedAt: new Date() },
            });
            row.viewedAt = new Date();
        }
        return this.map(row, await this.contractFile(user.studentId));
    }

    private get uploadRoot() {
        return path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads'));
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

    private async loadPending(user: JwtPayload, id: string) {
        if (!user.studentId)
            throw new ForbiddenException('O‘quvchi profili topilmadi');
        const row = await this.prisma.contract.findFirst({
            where: { id, studentId: user.studentId },
        });
        if (!row)
            throw new NotFoundException('Shartnoma topilmadi');
        const file = await this.contractFile(user.studentId);
        if (!file?.fileUrl)
            throw new NotFoundException('Shartnoma fayli topilmadi');
        const absolutePath = this.resolveStoredFile(file.fileUrl);
        let buffer: Buffer;
        try {
            buffer = await fs.promises.readFile(absolutePath);
        }
        catch {
            throw new NotFoundException('Shartnoma fayli topilmadi');
        }
        return { row, file, buffer };
    }

    async previewPage(user: JwtPayload, id: string, page = 1) {
        const { row, file, buffer } = await this.loadPending(user, id);
        if (row.status === ContractStatus.SENT && !row.viewedAt) {
            await this.prisma.contract.update({
                where: { id },
                data: { viewedAt: new Date() },
            });
        }
        return previewDocumentPage(buffer, file.mimeType || '', page);
    }

    async sign(user: JwtPayload, id: string, dto: SignContractDto) {
        const { row, file, buffer } = await this.loadPending(user, id);
        if (row.status !== ContractStatus.SENT) {
            throw new BadRequestException('Bu shartnoma allaqachon ko‘rib chiqilgan');
        }
        let signature: Buffer;
        try {
            signature = parsePngBase64(dto.signaturePng);
        }
        catch (error) {
            throw new BadRequestException(error instanceof Error ? error.message : 'Imzo noto‘g‘ri');
        }
        let stamped: { buffer: Buffer; mimeType: string; extension: string };
        try {
            stamped = await stampSignature(buffer, file.mimeType || '', signature, {
                page: dto.page || 1,
                x: dto.x,
                y: dto.y,
                width: dto.width,
                height: dto.height,
            });
        }
        catch (error) {
            throw new BadRequestException(
                error instanceof Error ? error.message : 'Imzoni hujjatga qo‘yib bo‘lmadi',
            );
        }
        const student = await this.prisma.student.findFirst({
            where: { id: row.studentId },
            select: { organizationId: true },
        });
        const relativePath = [
            student?.organizationId || row.organizationId,
            row.studentId,
            DocumentType.CONTRACT,
            `${uuidv4()}-signed${stamped.extension}`,
        ].join('/');
        const absolutePath = path.resolve(this.uploadRoot, ...relativePath.split('/'));
        if (!absolutePath.startsWith(`${this.uploadRoot}${path.sep}`)) {
            throw new BadRequestException('Fayl manzili noto‘g‘ri');
        }
        await fs.promises.mkdir(path.dirname(absolutePath), { recursive: true });
        await fs.promises.writeFile(absolutePath, stamped.buffer);
        const signedName = (file.fileName || 'shartnoma').replace(/\.[^.]+$/, '') + `-imzo${stamped.extension}`;
        await this.prisma.document.update({
            where: { id: file.id },
            data: {
                fileName: signedName,
                fileUrl: relativePath,
                mimeType: stamped.mimeType,
                sizeBytes: stamped.buffer.length,
                uploadedAt: new Date(),
            },
        });
        if (file.fileUrl && file.fileUrl !== relativePath) {
            await fs.promises.unlink(this.resolveStoredFile(file.fileUrl)).catch(() => undefined);
        }
        const updated = await this.prisma.contract.update({
            where: { id },
            data: {
                status: ContractStatus.ACCEPTED,
                signedAt: new Date(),
                viewedAt: row.viewedAt ?? new Date(),
                fileUrl: relativePath,
            },
            include: {
                sentBy: { select: { id: true, firstName: true, lastName: true } },
                group: { select: { id: true, name: true, leaderId: true } },
                student: { select: { id: true, firstName: true, lastName: true, phone: true } },
            },
        });
        await this.notifySigned(user, row, updated);
        return this.map(updated, await this.contractFile(user.studentId!));
    }

    async accept(user: JwtPayload, id: string, _dto: RespondContractDto = {}) {
        void id;
        void _dto;
        if (!user.studentId)
            throw new ForbiddenException('O‘quvchi profili topilmadi');
        throw new BadRequestException('Shartnomani imzolab tasdiqlang');
    }

    async reject(user: JwtPayload, id: string, dto: RespondContractDto = {}) {
        if (!user.studentId)
            throw new ForbiddenException('O‘quvchi profili topilmadi');
        const row = await this.prisma.contract.findFirst({
            where: { id, studentId: user.studentId },
            include: {
                sentBy: { select: { id: true, firstName: true, lastName: true } },
                group: { select: { id: true, name: true, leaderId: true } },
                student: { select: { id: true, firstName: true, lastName: true, phone: true } },
            },
        });
        if (!row)
            throw new NotFoundException('Shartnoma topilmadi');
        if (row.status !== ContractStatus.SENT) {
            throw new BadRequestException('Bu shartnoma allaqachon ko‘rib chiqilgan');
        }
        const note = dto.note?.trim() || null;
        const updated = await this.prisma.contract.update({
            where: { id },
            data: {
                status: ContractStatus.REJECTED,
                studentNote: note,
                viewedAt: row.viewedAt ?? new Date(),
            },
            include: {
                sentBy: { select: { id: true, firstName: true, lastName: true } },
                group: { select: { id: true, name: true, leaderId: true } },
                student: { select: { id: true, firstName: true, lastName: true, phone: true } },
            },
        });
        const staff = await this.prisma.user.findMany({
            where: {
                organizationId: row.organizationId,
                isActive: true,
                role: { in: [UserRole.DIRECTOR, UserRole.MODERATOR] },
            },
            select: { id: true },
        });
        const recipientIds = new Set<string>(staff.map((u) => u.id));
        if (row.sentByUserId)
            recipientIds.add(row.sentByUserId);
        if (updated.group?.leaderId)
            recipientIds.add(updated.group.leaderId);
        recipientIds.delete(user.sub);
        if (recipientIds.size) {
            await this.notifications.notifyUsers({
                organizationId: row.organizationId,
                userIds: [...recipientIds],
                type: AppNotificationType.CONTRACT,
                title: 'Shartnoma rad etildi',
                body: `${updated.student.firstName} ${updated.student.lastName} o‘qish shartnomasini rad etdi${note ? `: ${note}` : ''}.`,
                payload: { contractId: row.id, studentId: row.studentId },
            });
        }
        return this.map(updated, await this.contractFile(user.studentId));
    }

    private async notifySigned(
        user: JwtPayload,
        row: { organizationId: string; sentByUserId: string | null; id: string; studentId: string },
        updated: {
            group?: { leaderId: string | null } | null;
            student: { firstName: string; lastName: string };
        },
    ) {
        const staff = await this.prisma.user.findMany({
            where: {
                organizationId: row.organizationId,
                isActive: true,
                role: { in: [UserRole.DIRECTOR, UserRole.MODERATOR] },
            },
            select: { id: true },
        });
        const recipientIds = new Set<string>(staff.map((u) => u.id));
        if (row.sentByUserId)
            recipientIds.add(row.sentByUserId);
        if (updated.group?.leaderId)
            recipientIds.add(updated.group.leaderId);
        recipientIds.delete(user.sub);
        if (!recipientIds.size)
            return;
        await this.notifications.notifyUsers({
            organizationId: row.organizationId,
            userIds: [...recipientIds],
            type: AppNotificationType.CONTRACT,
            title: 'Shartnoma imzolandi',
            body: `${updated.student.firstName} ${updated.student.lastName} o‘qish shartnomasini imzolab qayta yubordi.`,
            payload: { contractId: row.id, studentId: row.studentId },
        });
    }
}
