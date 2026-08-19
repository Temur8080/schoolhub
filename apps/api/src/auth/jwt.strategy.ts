import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { PermissionsService } from '../common/permissions.service';
import { UserRole, STAFF_ROLES } from '@avtomaktab/shared';
import { StaffOnboardingStatus } from '@prisma/client';
import { StudentAccessService } from '../common/student-access.service';
export interface AuthUserPayload {
    sub: string;
    phone: string;
    role: string;
    organizationId?: string;
    branchId?: string;
    studentId?: string;
    permissions: string[];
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
            ignoreExpiration: false,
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
    async validate(payload: AuthUserPayload): Promise<AuthUserPayload> {
        const user = await this.prisma.user.findUnique({
            where: { id: payload.sub },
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
        if (user.role === UserRole.STUDENT) {
            await this.studentAccess.assertCanAccessByUserId(user.id);
        }
        const permissions = this.permissionsService.resolve(user.role as UserRole, this.permissionsService.parseJsonArray(user.permissions), this.permissionsService.parseJsonArray(user.organization?.lockedPermissions));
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
            isAccessLocked: user.isAccessLocked,
            position: user.position ?? undefined,
        };
    }
}
