import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { SubscriptionPlan } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { PlatformService } from './platform.service';
import { PlatformSettingsService } from './platform-settings.service';
import { Public, RequirePermissions } from '../common/decorators';
import { CurrentUser, type JwtPayload } from '../common/current-user.decorator';
import { IsEnum } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { CreateRegionDto, CreateDistrictDto, CreateOrgWithDirectorDto, LockOrgPermissionsDto, AssignDirectorDto, SetUserCredentialsDto, } from './platform.dto';
class UpdatePlanDto {
    @ApiProperty({ enum: SubscriptionPlan })
    @IsEnum(SubscriptionPlan)
    plan!: SubscriptionPlan;
}
@ApiTags('platform')
@ApiBearerAuth()
@Controller('platform')
export class PlatformController {
    constructor(private service: PlatformService, private settings: PlatformSettingsService) { }
    @Get('kpi')
    @RequirePermissions(Permission.PLATFORM_ALL)
    @ApiOperation({ summary: 'Global platform KPI' })
    getKpi() {
        return this.service.getGlobalKpi();
    }
    @Get('settings/targets')
    @RequirePermissions(Permission.PLATFORM_ALL)
    @ApiOperation({ summary: 'Tashkilot va filiallar ro‘yxati (sozlamalar uchun)' })
    listSettingTargets() {
        return this.settings.listTargets();
    }
    @Get('settings')
    @RequirePermissions(Permission.PLATFORM_ALL)
    @ApiOperation({ summary: 'Platform / tashkilot / filial sozlamalari' })
    getSettings(
    @Query('scope')
    scope?: string, 
    @Query('organizationId')
    organizationId?: string, 
    @Query('branchId')
    branchId?: string) {
        const s = (scope || 'PLATFORM').toUpperCase();
        if (s === 'ORGANIZATION') {
            return this.settings.listForAdmin('ORGANIZATION', organizationId || '');
        }
        if (s === 'BRANCH') {
            return this.settings.listForAdmin('BRANCH', branchId || '');
        }
        return this.settings.listForAdmin('PLATFORM', '');
    }
    @Patch('settings')
    @RequirePermissions(Permission.PLATFORM_ALL)
    @ApiOperation({ summary: 'Sozlamalarni yangilash' })
    updateSettings(
    @Body()
    body: {
        scope?: string;
        organizationId?: string;
        branchId?: string;
        values?: Record<string, string | null>;
    } & Record<string, string | null>, 
    @CurrentUser()
    user: JwtPayload) {
        const s = (body.scope || 'PLATFORM').toUpperCase();
        const values = body.values ?? Object.fromEntries(Object.entries(body).filter(([k]) => !['scope', 'organizationId', 'branchId', 'values'].includes(k))) as Record<string, string | null>;
        if (s === 'ORGANIZATION') {
            return this.settings.updateMany('ORGANIZATION', body.organizationId || '', values, user?.sub);
        }
        if (s === 'BRANCH') {
            return this.settings.updateMany('BRANCH', body.branchId || '', values, user?.sub);
        }
        return this.settings.updateMany('PLATFORM', '', values, user?.sub);
    }
    @Get('plans')
    @Public()
    getPlans() {
        return this.service.getPlans();
    }
    @Get('permissions')
    @RequirePermissions(Permission.PLATFORM_ALL)
    listPermissions() {
        return this.service.getAllPermissions();
    }
    @Get('regions')
    @RequirePermissions(Permission.GEO_MANAGE)
    listRegions() {
        return this.service.listRegions();
    }
    @Post('regions')
    @RequirePermissions(Permission.GEO_MANAGE)
    createRegion(
    @Body()
    dto: CreateRegionDto) {
        return this.service.createRegion(dto);
    }
    @Get('regions/:regionId/districts')
    @RequirePermissions(Permission.GEO_MANAGE)
    listDistricts(
    @Param('regionId')
    regionId: string) {
        return this.service.listDistricts(regionId);
    }
    @Post('regions/:regionId/districts')
    @RequirePermissions(Permission.GEO_MANAGE)
    createDistrict(
    @Param('regionId')
    regionId: string, 
    @Body()
    dto: CreateDistrictDto) {
        return this.service.createDistrict(regionId, dto);
    }
    @Get('organizations')
    @RequirePermissions(Permission.ORG_MANAGE)
    listOrganizations() {
        return this.service.listOrganizationsFull();
    }
    @Post('organizations')
    @RequirePermissions(Permission.ORG_MANAGE)
    createOrganization(
    @Body()
    dto: CreateOrgWithDirectorDto) {
        return this.service.createOrganizationWithDirector(dto);
    }
    @Patch('organizations/:organizationId/locked-permissions')
    @RequirePermissions(Permission.ORG_MANAGE)
    lockPermissions(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: LockOrgPermissionsDto) {
        return this.service.lockOrganizationPermissions(organizationId, dto);
    }
    @Post('organizations/:organizationId/director')
    @RequirePermissions(Permission.ORG_MANAGE)
    assignDirector(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: AssignDirectorDto) {
        return this.service.assignDirector(organizationId, dto);
    }
    @Patch('users/:userId/credentials')
    @RequirePermissions(Permission.ORG_MANAGE)
    setCredentials(
    @Param('userId')
    userId: string, 
    @Body()
    dto: SetUserCredentialsDto) {
        return this.service.setUserCredentials(userId, dto);
    }
    @Patch('users/:userId/access-lock')
    @RequirePermissions(Permission.ORG_MANAGE)
    lockDirector(
    @Param('userId')
    userId: string, 
    @Body()
    body: {
        locked: boolean;
    }) {
        return this.service.lockDirectorAccess(userId, body.locked);
    }
    @Patch('organizations/:organizationId/plan')
    @RequirePermissions(Permission.PLATFORM_ALL)
    updatePlan(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: UpdatePlanDto) {
        return this.service.updateTenantPlan(organizationId, dto.plan);
    }
    @Patch('organizations/:organizationId')
    @RequirePermissions(Permission.ORG_MANAGE)
    @ApiOperation({ summary: 'Update organization details' })
    updateOrganization(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    body: {
        name?: string;
        phone?: string;
        address?: string;
        paymentMerchantId?: string;
        paymentUserId?: string;
        paymentTerminalId?: string;
        paymentSecretKey?: string;
        paymentProvider?: string;
        clickMerchantId?: string;
        clickServiceId?: string;
        clickMerchantUserId?: string;
        clickSecretKey?: string;
        paymeMerchantId?: string;
        paymeUsername?: string;
        paymePassword?: string;
        uzumTerminalId?: string;
        uzumApiKey?: string;
        uzumBaseUrl?: string;
        nasiyaToken?: string;
        nasiyaBaseUrl?: string;
    }) {
        return this.service.updateOrganization(organizationId, body);
    }

    @Delete('organizations/:organizationId')
    @RequirePermissions(Permission.ORG_MANAGE)
    @ApiOperation({ summary: 'Tashkilotni o‘chirish (soft: isActive=false)' })
    deleteOrganization(
    @Param('organizationId')
    organizationId: string) {
        return this.service.deleteOrganization(organizationId);
    }

    @Patch('organizations/:organizationId/subscription')
    @RequirePermissions(Permission.ORG_MANAGE)
    @ApiOperation({ summary: 'Set subscription end date and note' })
    updateSubscription(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    body: {
        endDate: string | null;
        note?: string;
    }) {
        return this.service.updateSubscription(organizationId, body.endDate, body.note);
    }
    @Post('subscriptions/check-expired')
    @RequirePermissions(Permission.PLATFORM_ALL)
    @ApiOperation({ summary: 'Block expired subscriptions' })
    checkExpired() {
        return this.service.checkAndBlockExpired();
    }
}
