import { Injectable, NotFoundException, BadRequestException, ForbiddenException, } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StaffOnboardingStatus, UserRole } from '@prisma/client';
import { normalizePhone, STAFF_ROLES } from '@avtomaktab/shared';
import { CompleteStaffProfileDto, EnrollBiometricDto, UpdateProfilePhotoDto } from './onboarding.dto';
import { JwtPayload } from '../common/current-user.decorator';
import { FaceMatchService } from '../common/face-match.service';
@Injectable()
export class OnboardingService {
    constructor(private prisma: PrismaService, private faceMatch: FaceMatchService) { }
    private normalizeProfilePhoto(base64?: string | null): string | null | undefined {
        if (base64 === undefined)
            return undefined;
        if (base64 === null || base64.trim() === '')
            return null;
        const trimmed = base64.trim();
        if (trimmed.length > 600000) {
            throw new BadRequestException('Profil rasmi juda katta (maks. ~450 KB)');
        }
        return trimmed;
    }
    private async profilePhotoData(dto: {
        profilePhotoBase64?: string | null;
    }) {
        const photo = this.normalizeProfilePhoto(dto.profilePhotoBase64);
        if (photo === undefined)
            return {};
        if (photo === null) {
            return {
                profilePhotoBase64: null,
                faceIdEnrolled: false,
                faceDescriptor: Prisma.DbNull,
            };
        }
        const faceDescriptor = await this.faceMatch.computeDescriptor(photo);
        return {
            profilePhotoBase64: photo,
            faceIdEnrolled: true,
            authAllowFaceId: true,
            faceDescriptor,
        };
    }
    private assertStaff(user: JwtPayload) {
        if (!STAFF_ROLES.includes(user.role as never)) {
            throw new ForbiddenException('Faqat hodimlar uchun');
        }
    }
    async getStatus(userId: string) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user)
            throw new NotFoundException('Foydalanuvchi topilmadi');
        return {
            onboardingStatus: user.onboardingStatus,
            isActive: user.isActive,
            profileComplete: Boolean(user.profileCompletedAt),
            authAllowPassword: user.authAllowPassword,
            authAllowFingerprint: user.authAllowFingerprint,
            authAllowFaceId: user.authAllowFaceId,
            faceIdEnrolled: user.faceIdEnrolled,
            fingerprintEnrolled: user.fingerprintEnrolled,
            requiredFields: {
                firstName: user.firstName,
                lastName: user.lastName,
                middleName: user.middleName,
                phone: user.phone,
                passportSeries: user.passportSeries,
                passportNumber: user.passportNumber,
            },
            profilePhotoBase64: user.profilePhotoBase64,
        };
    }
    async completeProfile(userId: string, dto: CompleteStaffProfileDto) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user)
            throw new NotFoundException('Foydalanuvchi topilmadi');
        if (!STAFF_ROLES.includes(user.role as never)) {
            throw new ForbiddenException('Faqat hodimlar uchun');
        }
        const phone = normalizePhone(dto.phone);
        const digits = phone.replace(/\D/g, '');
        if (digits.length < 12) {
            throw new BadRequestException('Telefon raqam to\'liq emas (+998XXXXXXXXX)');
        }
        const phoneTaken = await this.prisma.user.findFirst({
            where: { phone, id: { not: userId } },
        });
        if (phoneTaken)
            throw new BadRequestException('Telefon raqam band');
        const photo = this.normalizeProfilePhoto(dto.profilePhotoBase64);
        if (!photo) {
            throw new BadRequestException('Davomat uchun yuzingizni kameradan oling — majburiy');
        }
        const photoData = await this.profilePhotoData({ profilePhotoBase64: photo });
        const updated = await this.prisma.user.update({
            where: { id: userId },
            data: {
                firstName: dto.firstName.trim(),
                lastName: dto.lastName.trim(),
                middleName: dto.middleName.trim(),
                phone,
                passportSeries: dto.passportSeries.trim().toUpperCase(),
                passportNumber: dto.passportNumber.trim(),
                ...photoData,
                profileCompletedAt: new Date(),
                onboardingStatus: StaffOnboardingStatus.PENDING_APPROVAL,
                isActive: false,
            },
            select: this.profileSelect(),
        });
        return {
            message: 'Ma\'lumotlar yuborildi. Direktor tasdig\'ini kuting',
            user: updated,
            onboardingStatus: StaffOnboardingStatus.PENDING_APPROVAL,
        };
    }
    async enrollBiometric(userId: string, dto: EnrollBiometricDto) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user)
            throw new NotFoundException('Foydalanuvchi topilmadi');
        if (!STAFF_ROLES.includes(user.role as never)) {
            throw new ForbiddenException('Faqat hodimlar uchun');
        }
        if (dto.type === 'FACE_ID') {
            if (!user.profilePhotoBase64?.trim()) {
                throw new BadRequestException('Avval yuzingizni kameradan oling (profil rasmi)');
            }
            let faceDescriptor = this.faceMatch.parseStored(user.faceDescriptor);
            if (!faceDescriptor) {
                faceDescriptor = await this.faceMatch.computeDescriptor(user.profilePhotoBase64);
            }
            await this.prisma.user.update({
                where: { id: userId },
                data: {
                    faceIdEnrolled: true,
                    authAllowFaceId: true,
                    faceDescriptor,
                },
            });
            return { enrolled: true, type: 'FACE_ID' };
        }
        if (!user.authAllowFingerprint) {
            throw new ForbiddenException('Barmoq izi usuli direktor tomonidan yoqilmagan');
        }
        await this.prisma.user.update({
            where: { id: userId },
            data: { fingerprintEnrolled: true },
        });
        return { enrolled: true, type: 'FINGERPRINT' };
    }
    async updateMyProfile(userId: string, dto: CompleteStaffProfileDto) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user || user.onboardingStatus !== StaffOnboardingStatus.APPROVED) {
            throw new ForbiddenException('Faqat tasdiqlangan hodim profilini tahrirlay oladi');
        }
        const phone = normalizePhone(dto.phone);
        const phoneTaken = await this.prisma.user.findFirst({
            where: { phone, id: { not: userId } },
        });
        if (phoneTaken)
            throw new BadRequestException('Telefon raqam band');
        const photoData = await this.profilePhotoData(dto);
        return this.prisma.user.update({
            where: { id: userId },
            data: {
                firstName: dto.firstName.trim(),
                lastName: dto.lastName.trim(),
                middleName: dto.middleName.trim(),
                phone,
                passportSeries: dto.passportSeries.trim().toUpperCase(),
                passportNumber: dto.passportNumber.trim(),
                ...photoData,
            },
            select: this.profileSelect(),
        });
    }
    async updateMyProfilePhoto(userId: string, dto: UpdateProfilePhotoDto) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user)
            throw new NotFoundException('Foydalanuvchi topilmadi');
        if (!STAFF_ROLES.includes(user.role as never)) {
            throw new ForbiddenException('Faqat hodimlar uchun');
        }
        const photoData = await this.profilePhotoData(dto);
        return this.prisma.user.update({
            where: { id: userId },
            data: photoData,
            select: this.profileSelect(),
        });
    }
    async listPending(organizationId: string) {
        return this.prisma.user.findMany({
            where: {
                organizationId,
                onboardingStatus: StaffOnboardingStatus.PENDING_APPROVAL,
                role: { in: STAFF_ROLES as UserRole[] },
            },
            select: {
                id: true,
                login: true,
                firstName: true,
                lastName: true,
                middleName: true,
                phone: true,
                passportSeries: true,
                passportNumber: true,
                role: true,
                position: true,
                faceIdEnrolled: true,
                fingerprintEnrolled: true,
                profilePhotoBase64: true,
                profileCompletedAt: true,
                createdAt: true,
            },
            orderBy: { profileCompletedAt: 'desc' },
        });
    }
    async approveStaff(organizationId: string, staffId: string, directorId: string) {
        const staff = await this.prisma.user.findFirst({
            where: { id: staffId, organizationId },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        if (staff.onboardingStatus !== StaffOnboardingStatus.PENDING_APPROVAL) {
            throw new BadRequestException('Bu hodim tasdiqlashni kutmayapti');
        }
        return this.prisma.user.update({
            where: { id: staffId },
            data: {
                onboardingStatus: StaffOnboardingStatus.APPROVED,
                isActive: true,
                approvedAt: new Date(),
                approvedById: directorId,
            },
            select: this.profileSelect(),
        });
    }
    async updateAuthMethods(organizationId: string, staffId: string, dto: {
        authAllowPassword: boolean;
        authAllowFingerprint: boolean;
        authAllowFaceId: boolean;
    }) {
        const staff = await this.prisma.user.findFirst({
            where: { id: staffId, organizationId },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        return this.prisma.user.update({
            where: { id: staffId },
            data: {
                authAllowPassword: true,
                authAllowFingerprint: dto.authAllowFingerprint,
                authAllowFaceId: dto.authAllowFaceId,
            },
            select: {
                id: true,
                authAllowPassword: true,
                authAllowFingerprint: true,
                authAllowFaceId: true,
            },
        });
    }
    profileSelect() {
        return {
            id: true,
            login: true,
            firstName: true,
            lastName: true,
            middleName: true,
            phone: true,
            passportSeries: true,
            passportNumber: true,
            role: true,
            position: true,
            onboardingStatus: true,
            isActive: true,
            authAllowPassword: true,
            authAllowFingerprint: true,
            authAllowFaceId: true,
            faceIdEnrolled: true,
            fingerprintEnrolled: true,
            profilePhotoBase64: true,
        } as const;
    }
}
