import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { OrgSettingsService } from './org-settings.service';
import { UpdateOrgSettingsDto } from './org-settings.dto';

const SETTINGS_ROLES = [UserRole.DIRECTOR, UserRole.MODERATOR] as UserRole[];

@ApiTags('org-settings')
@ApiBearerAuth()
@Controller('organizations/:organizationId/settings')
export class OrgSettingsController {
    constructor(private service: OrgSettingsService) { }

    @Get()
    @Roles(...SETTINGS_ROLES, UserRole.INSTRUCTOR, UserRole.THEORY_TEACHER, UserRole.GROUP_LEADER, UserRole.MECHANIC, UserRole.REGISTRAR)
    @ApiOperation({ summary: 'Tashkilot sozlamalari' })
    getSettings(
    @Param('organizationId') organizationId: string,
    @CurrentUser() user: JwtPayload) {
        return this.service.getSettings(organizationId, user);
    }

    @Patch()
    @Roles(...SETTINGS_ROLES)
    @ApiOperation({ summary: 'Tashkilot sozlamalarini yangilash' })
    updateSettings(
    @Param('organizationId') organizationId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateOrgSettingsDto) {
        return this.service.updateSettings(organizationId, user, dto);
    }

    @Post('apply-payroll-defaults')
    @Roles(UserRole.DIRECTOR)
    @ApiOperation({ summary: 'Standart ish haqqi sozlamalarini barcha hodimlarga qo‘llash' })
    applyPayrollDefaults(
    @Param('organizationId') organizationId: string,
    @CurrentUser() user: JwtPayload) {
        return this.service.applyPayrollDefaults(organizationId, user);
    }
}
