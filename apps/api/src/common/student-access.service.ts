import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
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
