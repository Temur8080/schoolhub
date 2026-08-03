import { Controller, Get, Post, Patch, Body, Param } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission, STAFF_ROLES } from '@avtomaktab/shared';
import { OnboardingService } from './onboarding.service';
import { CompleteStaffProfileDto, EnrollBiometricDto, UpdateProfilePhotoDto } from './onboarding.dto';
import { UpdateStaffAuthMethodsDto } from './onboarding.dto';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
const ONBOARDING_STAFF_ROLES = [
    UserRole.DIRECTOR,
    ...(STAFF_ROLES as UserRole[]),
] as UserRole[];
@ApiTags('onboarding')
@ApiBearerAuth()
@Controller()
export class OnboardingController {
    constructor(private service: OnboardingService) { }
    @Get('app/onboarding/status')
    @Roles(...ONBOARDING_STAFF_ROLES)
    status(
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getStatus(user.sub);
    }
    @Post('app/onboarding/profile')
    @Roles(...ONBOARDING_STAFF_ROLES)
    @ApiOperation({ summary: 'Hodim to\'liq ma\'lumotlarini yuborish' })
    completeProfile(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: CompleteStaffProfileDto) {
        return this.service.completeProfile(user.sub, dto);
    }
    @Patch('app/onboarding/profile')
    @Roles(...ONBOARDING_STAFF_ROLES)
    updateProfile(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: CompleteStaffProfileDto) {
        return this.service.updateMyProfile(user.sub, dto);
    }
    @Patch('app/onboarding/profile-photo')
    @Roles(...ONBOARDING_STAFF_ROLES)
    @ApiOperation({ summary: 'Profil rasmini yangilash yoki o\'chirish' })
    updateProfilePhoto(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: UpdateProfilePhotoDto) {
        return this.service.updateMyProfilePhoto(user.sub, dto);
    }
    @Post('app/onboarding/enroll-biometric')
    @Roles(...ONBOARDING_STAFF_ROLES)
    enrollBiometric(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: EnrollBiometricDto) {
        return this.service.enrollBiometric(user.sub, dto);
    }
    @Post('organizations/:organizationId/staff/:staffId/approve')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.STAFF_MANAGE)
    approve(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.approveStaff(organizationId, staffId, user.sub);
    }
    @Patch('organizations/:organizationId/staff/:staffId/auth-methods')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.STAFF_MANAGE)
    authMethods(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @Body()
    dto: UpdateStaffAuthMethodsDto) {
        return this.service.updateAuthMethods(organizationId, staffId, dto);
    }
}
