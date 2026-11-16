import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { StudentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { tashkentDayBounds } from './geo.util';

export const STUDY_ENDED_CODE = 'STUDY_ENDED';
export const STUDY_ENDED_MESSAGE = `${STUDY_ENDED_CODE}: Sizda o‘qish tugagan. Kirish mumkin emas.`;

export function isGroupFinished(group: {
    isActive: boolean;
    endDate?: Date | null;
} | null | undefined, now = new Date()): boolean {
    if (!group)
        return false;
    if (!group.isActive)
        return true;
    if (!group.endDate)
        return false;
    return now.getTime() > tashkentDayBounds(group.endDate).end.getTime();
}

/** O‘qishi tugagan o‘quvchi: guruhi tugagan yoki holati «Tugatgan». */
export function isStudyFinished(student: {
    status: StudentStatus | string;
    group?: { isActive: boolean; endDate?: Date | null } | null;
}): boolean {
    return student.status === StudentStatus.GRADUATED || isGroupFinished(student.group);
}

/**
 * Tugagan guruh o‘quvchisini nazariy/amaliy darsga qo‘yib bo‘lmaydi —
 * avval Direktor/Moderator uni «Qayta tayyorlash»ga o‘tkazishi kerak.
 */
export async function assertStudentsCanBeScheduled(prisma: PrismaService, studentIds: string[]) {
    const ids = [...new Set(studentIds.filter(Boolean))];
    if (!ids.length)
        return;
    const rows = await prisma.student.findMany({
        where: { id: { in: ids } },
        select: {
            firstName: true,
            lastName: true,
            status: true,
            group: { select: { isActive: true, endDate: true } },
        },
    });
    const blocked = rows.filter(isStudyFinished);
    if (!blocked.length)
        return;
    const names = blocked.map((s) => `${s.lastName} ${s.firstName}`.trim()).join(', ');
    throw new BadRequestException(
        `${names}: o‘qish muddati tugagan. Darsga qo‘yish uchun avval «Qayta tayyorlash»ga o‘tkazing (direktor yoki moderator).`,
    );
}

@Injectable()
export class StudentAccessService {
    constructor(private prisma: PrismaService) { }

    async assertCanAccessByUserId(userId: string) {
        const student = await this.prisma.student.findUnique({
            where: { userId },
            select: {
                id: true,
                status: true,
                graduatedAt: true,
                group: { select: { isActive: true, endDate: true } },
            },
        });
        if (!student)
            return;
        this.assertStudent(student);
    }

    assertStudent(student: {
        status: StudentStatus;
        graduatedAt?: Date | null;
        group?: { isActive: boolean; endDate?: Date | null } | null;
    }) {
        if (student.status === StudentStatus.GRADUATED || student.graduatedAt) {
            throw new UnauthorizedException(STUDY_ENDED_MESSAGE);
        }
        if (isGroupFinished(student.group)) {
            throw new UnauthorizedException(STUDY_ENDED_MESSAGE);
        }
    }

    throwIfFinished(student: {
        status: StudentStatus;
        graduatedAt?: Date | null;
        group?: { isActive: boolean; endDate?: Date | null } | null;
    }) {
        try {
            this.assertStudent(student);
        }
        catch (e) {
            if (e instanceof UnauthorizedException) {
                throw new ForbiddenException(STUDY_ENDED_MESSAGE);
            }
            throw e;
        }
    }
}
