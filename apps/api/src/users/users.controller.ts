import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { UsersService } from './users.service';
import { OnboardingService } from '../onboarding/onboarding.service';
import { CreateStaffDto, UpdateStaffDto } from '../platform/platform.dto';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
@ApiTags('users')
@ApiBearerAuth()
@Controller('organizations/:organizationId')
export class UsersController {
    constructor(private service: UsersService, private onboarding: OnboardingService) { }
    @Get('staff')
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Hodimlar ro\'yxati' })
    findStaff(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string) {
        return this.service.findStaff(organizationId, user, branchId);
    }
    @Get('staff/pending-approval')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Tasdiqlash kutilayotgan hodimlar' })
    pendingApproval(
    @Param('organizationId')
    organizationId: string) {
        return this.onboarding.listPending(organizationId);
    }
    @Post('staff')
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Yangi hodim (lavozim + huquqlar)' })
    createStaff(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateStaffDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.createStaff(organizationId, user.sub, dto);
    }
    @Get('staff/:staffId')
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Bitta hodim' })
    findStaffMember(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.findStaffMember(organizationId, staffId, user);
    }
    @Patch('staff/:staffId')
    @RequirePermissions(Permission.STAFF_MANAGE)
    updateStaff(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @Body()
    dto: UpdateStaffDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.updateStaff(organizationId, staffId, user.sub, dto);
    }
    @Delete('staff/:staffId')
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Hodimni va bog\'liq ma\'lumotlarni butunlay o\'chirish' })
    deleteStaff(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.deleteStaff(organizationId, staffId, user.sub);
    }
    @Get('staff/:staffId/permission-history')
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Xodim huquq / rol o\'zgarishlari tarixi' })
    permissionHistory(
    @Param('organizationId')
    organizationId: string,
    @Param('staffId')
    staffId: string) {
        return this.service.permissionHistory(organizationId, staffId);
    }
}
