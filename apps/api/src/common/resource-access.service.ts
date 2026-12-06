import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { isPlatformRole } from '@schoolhub/shared';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from './current-user.decorator';
@Injectable()
export class ResourceAccessService {
    constructor(private prisma: PrismaService) { }
    async assertStudentAccess(user: JwtPayload, studentId: string) {
        const student = await this.prisma.student.findUnique({
            where: { id: studentId },
            select: {
                id: true,
                organizationId: true,
                userId: true,
                group: { select: { leaderId: true } },
            },
        });
        if (!student)
            throw new NotFoundException('O\'quvchi topilmadi');
        if (user.role === UserRole.STUDENT) {
            if (user.studentId !== studentId) {
                throw new ForbiddenException('Faqat o\'z ma\'lumotlaringizni ko\'rishingiz mumkin');
            }
            return student;
        }
        if (user.role === UserRole.PARENT) {
            const link = await this.prisma.studentGuardian.findUnique({
                where: { studentId_guardianId: { studentId, guardianId: user.sub } },
                select: { id: true },
            });
            if (!link)
                throw new ForbiddenException('Faqat o‘z farzandingiz ma’lumotlarini ko‘rishingiz mumkin');
            return student;
        }
        if (isPlatformRole(user.role))
            return student;
        if (user.organizationId && student.organizationId !== user.organizationId) {
            throw new ForbiddenException('Boshqa tashkilot ma\'lumotlariga ruxsat yo\'q');
        }
        if (user.role === UserRole.CLASS_TEACHER && student.group?.leaderId !== user.sub) {
            throw new ForbiddenException('Faqat o‘z sinfingizdagi o‘quvchilarga ruxsat bor');
        }
        return student;
    }
    assertInstructorAccess(user: JwtPayload, instructorId: string) {
        if (user.role === UserRole.DRIVER && user.sub !== instructorId) {
            throw new ForbiddenException('Faqat o\'z jadvalingizni ko\'rishingiz mumkin');
        }
        if (!isPlatformRole(user.role) &&
            user.role !== UserRole.DRIVER &&
            user.role !== UserRole.DIRECTOR &&
            user.role !== UserRole.MODERATOR &&
            user.role !== UserRole.REGISTRAR) {
            throw new ForbiddenException('Ruxsat yo\'q');
        }
    }
    assertOrgAccess(user: JwtPayload, organizationId: string) {
        if (isPlatformRole(user.role))
            return;
        if (user.organizationId && user.organizationId !== organizationId) {
            throw new ForbiddenException('Boshqa tashkilot ma\'lumotlariga ruxsat yo\'q');
        }
    }
    async assertBookingStudent(user: JwtPayload, studentId: string) {
        if (user.role === UserRole.STUDENT && user.studentId !== studentId) {
            throw new ForbiddenException('Faqat o\'z nomingizga dars band qilishingiz mumkin');
        }
        if (user.role === UserRole.CLASS_TEACHER) {
            await this.assertStudentAccess(user, studentId);
        }
    }
}
