import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { PermissionsService } from '../common/permissions.service';
import { UserRole, STAFF_ROLES } from '@schoolhub/shared';
import { StaffOnboardingStatus } from '@prisma/client';
import { StudentAccessService } from '../common/student-access.service';
import { passwordFingerprint } from '../common/password.util';
export interface AuthUserPayload {
    sub: string;
    phone: string;
    role: string;
    organizationId?: string;
    branchId?: string;
    studentId?: string;
    permissions: string[];
    lockedPermissions?: string[];
    isAccessLocked: boolean;
    position?: string;
}
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(config: ConfigService, private prisma: PrismaService, private permissionsService: PermissionsService, private studentAccess: StudentAccessService) {
        super({
            jwtFromRequest: ExtractJwt.fromExtractors([
                ExtractJwt.fromAuthHeaderAsBearerToken(),
                (req: {
                    query?: {
                        token?: string;
                    };
                }) => {
                    const token = req?.query?.token;
                    return typeof token === 'string' ? token : null;
                },
            ]),
            ignoreExpiration: true,
            passReqToCallback: true,
            secretOrKey: (() => {
                const secret = config.get<string>('JWT_SECRET');
                if (!secret || secret === 'secret' || secret.length < 16) {
                    if (process.env.NODE_ENV === 'production') {
                        throw new Error('JWT_SECRET productionda majburiy');
                    }
                    return secret && secret.length >= 8 ? secret : 'dev-only-jwt-secret-change-me';
                }
                return secret;
            })(),
        });
    }
    async validate(req: { method?: string; originalUrl?: string; url?: string }, payload: AuthUserPayload & { exp?: number; pv?: string }): Promise<AuthUserPayload> {
        const expMs = typeof payload.exp === 'number' ? payload.exp * 1000 : 0;
        if (expMs && expMs < Date.now()) {
            const path = String(req?.originalUrl || req?.url || '').split('?')[0];
            const kioskBoard = req?.method === 'GET' && /\/bookings\/practical$/.test(path);
            const graceMs = 180 * 24 * 60 * 60 * 1000;
            if (!kioskBoard || Date.now() - expMs > graceMs) {
                throw new UnauthorizedException('Autentifikatsiya talab qilinadi');
            }
        }
        const user = await this.prisma.user.findUnique({
            where: { id: payload.sub },
            // Har bir so'rovda chaqiriladi — og'ir ustunlarni (rasm, yuz deskriptori) olmaymiz
            omit: { profilePhotoBase64: true, avatarBase64: true, faceDescriptor: true },
            include: {
                organization: { select: { lockedPermissions: true, isActive: true } },
                studentProfile: { select: { id: true } },
            },
        });
        if (!user) {
            throw new UnauthorizedException('Hisob topilmadi');
        }
        const isStaff = STAFF_ROLES.includes(user.role as never);
        const onboarding = user.onboardingStatus ?? StaffOnboardingStatus.APPROVED;
        const staffOnboarding = isStaff && onboarding !== StaffOnboardingStatus.APPROVED;
        if (!user.isActive && !staffOnboarding) {
            throw new UnauthorizedException('Hisob faol emas');
        }
        if (user.isAccessLocked) {
            throw new UnauthorizedException('Hisob bloklangan');
        }
        // Parol o‘zgartirilgan bo‘lsa — undan oldin berilgan tokenlar bekor.
        // `pv` yo‘q eski tokenlar muddati tugaguncha ishlaydi (hammani birdan chiqarib yubormaslik uchun).
        if (payload.pv && payload.pv !== passwordFingerprint(user.passwordHash)) {
            throw new UnauthorizedException('Sessiya bekor qilingan — qayta kiring');
        }
        if (user.organizationId && user.organization && !user.organization.isActive) {
            throw new UnauthorizedException('Tashkilot faol emas');
        }
        if (user.role === UserRole.STUDENT) {
            await this.studentAccess.assertCanAccessByUserId(user.id);
        }
        const permissions = this.permissionsService.effectiveOf(user);
        let branchId = user.branchId ?? undefined;
        if (!branchId && user.organizationId) {
            const sole = await this.prisma.branch.findMany({
                where: { organizationId: user.organizationId, isActive: true },
                select: { id: true },
                take: 2,
            });
            if (sole.length === 1) {
                branchId = sole[0].id;
                await this.prisma.user
                    .update({
                    where: { id: user.id },
                    data: { branchId },
                })
                    .catch(() => undefined);
            }
        }
        return {
            sub: user.id,
            phone: user.phone,
            role: user.role,
            organizationId: user.organizationId ?? undefined,
            branchId,
            studentId: user.studentProfile?.id,
            permissions,
            lockedPermissions: this.permissionsService.parseJsonArray(user.organization?.lockedPermissions),
            isAccessLocked: user.isAccessLocked,
            position: user.position ?? undefined,
        };
    }
}
