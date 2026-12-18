import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { BadRequestException, HttpException, HttpStatus, Injectable, UnauthorizedException, } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { PermissionsService } from '../common/permissions.service';
import { verifyPassword, normalizeLogin, passwordFingerprint } from '../common/password.util';
import { normalizePhone, UserRole } from '@schoolhub/shared';
import { User, UserRole as PrismaUserRole, StaffOnboardingStatus, SmsTemplate } from '@prisma/client';
import { STAFF_ROLES } from '@schoolhub/shared';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformSettingsService } from '../platform/platform-settings.service';
import { StudentAccessService } from '../common/student-access.service';
const PANEL_ROLES: PrismaUserRole[] = [
    PrismaUserRole.SUPER_ADMIN,
    PrismaUserRole.SUPPORT,
    PrismaUserRole.DIRECTOR,
    PrismaUserRole.MODERATOR,
    PrismaUserRole.REGISTRAR,
    PrismaUserRole.CLASS_TEACHER,
    PrismaUserRole.ACCOUNTANT,
    PrismaUserRole.TEACHER,
    PrismaUserRole.DRIVER,
    PrismaUserRole.MECHANIC,
    PrismaUserRole.MARKETOLOG,
    PrismaUserRole.HEAD_TEACHER,
];
const APP_ROLES: PrismaUserRole[] = [
    PrismaUserRole.PARENT,
    PrismaUserRole.STUDENT,
    PrismaUserRole.DRIVER,
    PrismaUserRole.MECHANIC,
    PrismaUserRole.REGISTRAR,
    PrismaUserRole.ACCOUNTANT,
    PrismaUserRole.TEACHER,
    PrismaUserRole.MODERATOR,
    PrismaUserRole.CLASS_TEACHER,
    PrismaUserRole.DIRECTOR,
    PrismaUserRole.SUPER_ADMIN,
    PrismaUserRole.SUPPORT,
    PrismaUserRole.HEAD_TEACHER,
];
type LoginClient = 'panel' | 'app';
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_PER_HOUR = 5;
const OTP_MAX_ATTEMPTS = 5;

@Injectable()
export class AuthService {
    constructor(private prisma: PrismaService, private jwt: JwtService, private config: ConfigService, private permissionsService: PermissionsService, private notifications: NotificationsService, private settings: PlatformSettingsService, private studentAccess: StudentAccessService) { }
    private async isSmsMock(organizationId?: string | null) {
        const raw = await this.settings.resolve('SMS_MOCK', organizationId ? { organizationId } : {});
        if (raw == null || raw === '')
            return true;
        return raw === 'true' || raw === '1' || raw === 'yes';
    }
    private hashOtp(phone: string, code: string) {
        const secret = this.config.get<string>('JWT_SECRET') || 'dev-only-otp-secret';
        return createHmac('sha256', secret).update(`${phone}:${code}`).digest('hex');
    }
    async requestOtp(phone: string) {
        const normalized = normalizePhone(phone);
        const genericResponse = {
            message: 'Agar raqam ro‘yxatdan o‘tgan bo‘lsa, OTP yuborildi',
            phone: normalized,
            expiresIn: OTP_TTL_MS / 1000,
        };
        // Hisob faqat qabul / CRM orqali yaratiladi. Raqam mavjudligini oshkor qilmaymiz.
        const user = await this.prisma.user.findUnique({ where: { phone: normalized } });
        if (!user || !user.isActive || user.isAccessLocked) {
            return genericResponse;
        }
        const now = Date.now();
        const recent = await this.prisma.otpCode.findMany({
            where: { phone: normalized, createdAt: { gt: new Date(now - 60 * 60 * 1000) } },
            select: { createdAt: true },
            orderBy: { createdAt: 'desc' },
        });
        if (recent[0] && now - recent[0].createdAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
            throw new HttpException('OTP qayta so‘rashdan oldin 1 daqiqa kuting', HttpStatus.TOO_MANY_REQUESTS);
        }
        if (recent.length >= OTP_MAX_PER_HOUR) {
            throw new HttpException('OTP so‘rovlari limiti tugadi. 1 soatdan keyin urinib ko‘ring', HttpStatus.TOO_MANY_REQUESTS);
        }
        const smsMock = await this.isSmsMock(user.organizationId);
        if (smsMock && this.config.get('NODE_ENV') === 'production') {
            // Productionda mock kod (123456) bilan kirishga yo‘l qo‘ymaymiz.
            throw new BadRequestException('SMS xizmati sozlanmagan — OTP orqali kirish o‘chirilgan');
        }
        const code = smsMock
            ? (await this.settings.get('OTP_MOCK_CODE')) || '123456'
            : String(randomInt(100000, 1000000));
        // Oldingi ishlatilmagan kodlarni yaroqsiz qilamiz — faqat oxirgisi amal qiladi.
        await this.prisma.otpCode.updateMany({
            where: { phone: normalized, used: false },
            data: { used: true },
        });
        await this.prisma.otpCode.create({
            data: {
                userId: user.id,
                phone: normalized,
                code: this.hashOtp(normalized, code),
                expiresAt: new Date(now + OTP_TTL_MS),
            },
        });
        if (!smsMock) {
            await this.notifications.sendSms(user.organizationId, normalized, SmsTemplate.GENERAL, `SchoolHub kodingiz: ${code}. 5 daqiqa amal qiladi.`);
        }
        return smsMock ? { ...genericResponse, message: `OTP yuborildi (mock: ${code})` } : genericResponse;
    }
    async verifyOtp(phone: string, code: string) {
        const normalized = normalizePhone(phone);
        const otp = await this.prisma.otpCode.findFirst({
            where: {
                phone: normalized,
                used: false,
                expiresAt: { gt: new Date() },
            },
            orderBy: { createdAt: 'desc' },
        });
        if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) {
            throw new UnauthorizedException("Noto'g'ri yoki muddati o'tgan OTP");
        }
        const expected = Buffer.from(otp.code, 'hex');
        const actual = Buffer.from(this.hashOtp(normalized, String(code ?? '').trim()), 'hex');
        const ok = expected.length === actual.length && timingSafeEqual(expected, actual);
        if (!ok) {
            const attempts = otp.attempts + 1;
            await this.prisma.otpCode.update({
                where: { id: otp.id },
                data: { attempts, used: attempts >= OTP_MAX_ATTEMPTS },
            });
            throw new UnauthorizedException("Noto'g'ri yoki muddati o'tgan OTP");
        }
        // Atomik: parallel so‘rovda bitta kod ikki marta ishlatilmasin.
        const consumed = await this.prisma.otpCode.updateMany({
            where: { id: otp.id, used: false },
            data: { used: true },
        });
        if (consumed.count !== 1) {
            throw new UnauthorizedException("Noto'g'ri yoki muddati o'tgan OTP");
        }
        const user = await this.prisma.user.findUnique({
            where: { phone: normalized },
            include: {
                studentProfile: true,
                organization: { select: { lockedPermissions: true, isActive: true } },
            },
        });
        if (!user)
            throw new UnauthorizedException('Foydalanuvchi topilmadi');
        return this.finishLogin(user, 'app');
    }
    async loginWithPassword(login: string, password: string, client: LoginClient = 'panel') {
        const normalizedLogin = normalizeLogin(login);
        let phoneCandidate: string | null = null;
        try {
            phoneCandidate = normalizePhone(login);
        }
        catch {
            phoneCandidate = null;
        }
        const include = {
            studentProfile: true,
            organization: { select: { lockedPermissions: true, isActive: true, name: true, subscriptionEndDate: true, subscriptionNote: true } },
        } as const;
        // Prefer exact login match so invalid/partial phone normalization cannot hijack another account.
        const user = (await this.prisma.user.findFirst({
            where: { login: normalizedLogin },
            include,
        })) ?? (phoneCandidate
            ? await this.prisma.user.findFirst({
                where: { phone: phoneCandidate },
                include,
            })
            : null);
        if (!user?.passwordHash) {
            throw new UnauthorizedException('Login yoki parol noto\'g\'ri');
        }
        const valid = await verifyPassword(password, user.passwordHash);
        if (!valid) {
            throw new UnauthorizedException('Login yoki parol noto\'g\'ri');
        }
        return this.finishLogin(user, client);
    }
    private assertRoleForClient(role: PrismaUserRole, client: LoginClient) {
        if (client === 'panel' && !PANEL_ROLES.includes(role)) {
            throw new UnauthorizedException('Boshqaruv paneli uchun ruxsat yo\'q');
        }
        if (client === 'app' && !APP_ROLES.includes(role)) {
            throw new UnauthorizedException('Mobil ilova uchun ruxsat yo\'q');
        }
    }
    private async finishLogin(user: User & {
        studentProfile?: {
            id: string;
        } | null;
        organization?: {
            lockedPermissions: unknown;
            isActive: boolean;
            name?: string;
            subscriptionEndDate?: Date | null;
            subscriptionNote?: string | null;
        } | null;
    }, client: LoginClient) {
        if (user.isAccessLocked)
            throw new UnauthorizedException('Hisob bloklangan');
        this.assertRoleForClient(user.role, client);
        const isStaff = STAFF_ROLES.includes(user.role as never);
        const onboarding = user.onboardingStatus ?? StaffOnboardingStatus.APPROVED;
        const staffOnboarding = isStaff && client === 'app' && onboarding !== StaffOnboardingStatus.APPROVED;
        if (!user.isActive && !staffOnboarding) {
            throw new UnauthorizedException('Hisob faol emas');
        }
        if (user.organizationId && user.organization && !user.organization.isActive) {
            throw new UnauthorizedException('Tashkilot faol emas');
        }
        if (user.role === PrismaUserRole.STUDENT) {
            await this.studentAccess.assertCanAccessByUserId(user.id);
        }
        await this.prisma.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date() },
        });
        return this.generateTokens(user);
    }
    async oneIdCallback(oneIdSub: string, profile: {
        firstName: string;
        lastName: string;
        pinfl?: string;
    }, mockSecret?: string) {
        const oneIdMock = await this.settings.getBool('ONEID_MOCK', true);
        const isProd = this.config.get('NODE_ENV') === 'production';
        if (isProd && oneIdMock) {
            throw new BadRequestException('OneID mock productionda o‘chirilgan');
        }
        if (oneIdMock) {
            const expected = (await this.settings.get('ONEID_MOCK_SECRET')) || 'dev-oneid-mock';
            if (!mockSecret || mockSecret !== expected) {
                throw new UnauthorizedException('OneID mock secret noto‘g‘ri');
            }
        }
        else if (!oneIdSub) {
            throw new UnauthorizedException('OneID autentifikatsiyasi muvaffaqiyatsiz');
        }
        if (!oneIdMock) {
            throw new BadRequestException('OneID real integratsiya hali ulanmagan. Super Admin sozlamalarida ONEID_MOCK=true (faqat lokal) yoki keyinroq real provider.');
        }
        let user = await this.prisma.user.findFirst({ where: { oneIdSub } });
        if (!user) {
            user = await this.prisma.user.create({
                data: {
                    phone: `+998${Date.now().toString().slice(-9)}`,
                    firstName: profile.firstName,
                    lastName: profile.lastName,
                    pinfl: profile.pinfl,
                    oneIdSub,
                    role: 'STUDENT',
                },
            });
        }
        const full = await this.prisma.user.findUnique({
            where: { id: user.id },
            include: {
                studentProfile: true,
                organization: { select: { lockedPermissions: true, isActive: true } },
            },
        });
        if (!full)
            throw new UnauthorizedException('Foydalanuvchi topilmadi');
        if (full.role === PrismaUserRole.STUDENT) {
            await this.studentAccess.assertCanAccessByUserId(full.id);
        }
        return this.generateTokens(full);
    }
    private generateTokens(user: User & {
        studentProfile?: {
            id: string;
        } | null;
        organization?: {
            lockedPermissions: unknown;
            name?: string;
            subscriptionEndDate?: Date | null;
            subscriptionNote?: string | null;
        } | null;
    }) {
        const permissions = this.permissionsService.effectiveOf(user);
        const payload = {
            sub: user.id,
            phone: user.phone,
            role: user.role,
            organizationId: user.organizationId,
            branchId: user.branchId,
            studentId: user.studentProfile?.id,
            permissions,
            position: user.position,
            login: user.login,
            pv: passwordFingerprint(user.passwordHash),
        };
        let subscriptionWarning: {
            daysLeft: number;
            endDate: string;
            note?: string;
        } | null = null;
        if (user.organization?.subscriptionEndDate) {
            const end = new Date(user.organization.subscriptionEndDate);
            const daysLeft = Math.ceil((end.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
            if (daysLeft <= 5) {
                subscriptionWarning = {
                    daysLeft: Math.max(daysLeft, 0),
                    endDate: end.toISOString(),
                    note: user.organization.subscriptionNote ?? undefined,
                };
            }
        }
        return {
            accessToken: this.jwt.sign(payload),
            subscriptionWarning,
            user: {
                id: user.id,
                phone: user.phone,
                login: user.login,
                firstName: user.firstName,
                lastName: user.lastName,
                role: user.role,
                organizationId: user.organizationId,
                organizationName: user.organization?.name,
                branchId: user.branchId,
                studentId: user.studentProfile?.id,
                permissions,
                position: user.position,
                onboardingStatus: user.onboardingStatus,
                isActive: user.isActive,
                authAllowPassword: user.authAllowPassword,
                authAllowFingerprint: user.authAllowFingerprint,
                authAllowFaceId: user.authAllowFaceId,
                faceIdEnrolled: user.faceIdEnrolled,
                fingerprintEnrolled: user.fingerprintEnrolled,
            },
        };
    }
    async getProfile(userId: string) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            include: {
                studentProfile: true,
                organization: { select: { lockedPermissions: true, name: true } },
            },
        });
        if (!user)
            throw new UnauthorizedException('Foydalanuvchi topilmadi');
        if (user.role === UserRole.STUDENT) {
            await this.studentAccess.assertCanAccessByUserId(user.id);
        }
        const permissions = this.permissionsService.effectiveOf(user);
        return {
            id: user.id,
            phone: user.phone,
            login: user.login,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            middleName: user.middleName,
            role: user.role,
            position: user.position,
            permissions,
            lockedPermissions: this.permissionsService.parseJsonArray(user.organization?.lockedPermissions),
            organizationId: user.organizationId,
            organizationName: user.organization?.name,
            branchId: user.branchId,
            pinfl: user.pinfl,
            studentProfile: user.studentProfile,
            isAccessLocked: user.isAccessLocked,
            onboardingStatus: user.onboardingStatus,
            authAllowPassword: user.authAllowPassword,
            authAllowFingerprint: user.authAllowFingerprint,
            authAllowFaceId: user.authAllowFaceId,
            faceIdEnrolled: user.faceIdEnrolled,
            fingerprintEnrolled: user.fingerprintEnrolled,
            profilePhotoBase64: user.profilePhotoBase64,
            avatarBase64: user.avatarBase64,
        };
    }
    async updateAvatar(userId: string, avatarBase64: string | null | undefined) {
        await this.prisma.user.update({ where: { id: userId }, data: { avatarBase64: avatarBase64 || null } });
        return { avatarBase64: avatarBase64 || null };
    }
}
