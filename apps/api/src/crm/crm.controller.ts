import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { CrmService } from './crm.service';
import { SocialLeadsService } from './social-leads.service';
import { CreateLeadDto, ConvertLeadDto, UpdateLeadDto } from './crm.dto';
import { Roles, RequirePermissions } from '../common/decorators';
@ApiTags('crm')
@ApiBearerAuth()
@Controller('organizations/:organizationId/crm')
export class CrmController {
    constructor(private service: CrmService, private social: SocialLeadsService) { }
    @Get('social-settings')
    @Roles(UserRole.DIRECTOR, UserRole.SUPER_ADMIN, UserRole.SUPPORT, UserRole.MARKETOLOG, UserRole.MODERATOR)
    @ApiOperation({ summary: 'Telegram / Instagram integratsiya sozlamalari' })
    socialSettings(
    @Param('organizationId')
    organizationId: string) {
        return this.social.getSocialSettings(organizationId);
    }
    @Patch('social-settings')
    @Roles(UserRole.DIRECTOR, UserRole.SUPER_ADMIN, UserRole.SUPPORT, UserRole.MARKETOLOG, UserRole.MODERATOR)
    @ApiOperation({ summary: 'Ijtimoiy tarmoq webhook sozlamalarini saqlash' })
    updateSocialSettings(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    body: {
        telegramBotToken?: string;
        telegramBotUsername?: string;
        metaVerifyToken?: string;
        metaPageAccessToken?: string;
        metaAppSecret?: string;
    }) {
        return this.social.updateSocialSettings(organizationId, body);
    }
    @Post('social-settings/telegram-webhook')
    @Roles(UserRole.DIRECTOR, UserRole.SUPER_ADMIN, UserRole.SUPPORT, UserRole.MARKETOLOG, UserRole.MODERATOR)
    @ApiOperation({ summary: 'Telegram setWebhook chaqirish' })
    registerTelegramWebhook(
    @Param('organizationId')
    organizationId: string) {
        return this.social.registerTelegramWebhook(organizationId);
    }
    @Post('leads')
    @Roles(UserRole.REGISTRAR, UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MARKETOLOG)
    @RequirePermissions(Permission.CRM_MANAGE)
    @ApiOperation({ summary: 'Yangi ariza (lead)' })
    createLead(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateLeadDto) {
        return this.service.createLead(organizationId, dto);
    }
    @Get('leads')
    @RequirePermissions(Permission.CRM_MANAGE)
    @ApiOperation({ summary: 'Arizalar ro\'yxati' })
    findLeads(
    @Param('organizationId')
    organizationId: string, 
    @Query('status')
    status?: string) {
        return this.service.findLeads(organizationId, status);
    }
    @Patch('leads/:id')
    @Roles(UserRole.REGISTRAR, UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MARKETOLOG)
    @RequirePermissions(Permission.CRM_MANAGE)
    @ApiOperation({ summary: 'Arizani tahrirlash' })
    updateLead(
    @Param('id')
    id: string, 
    @Body()
    dto: UpdateLeadDto) {
        return this.service.updateLead(id, dto);
    }
    @Delete('leads/:id')
    @Roles(UserRole.REGISTRAR, UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MARKETOLOG)
    @RequirePermissions(Permission.CRM_MANAGE)
    @ApiOperation({ summary: 'Arizani o\'chirish' })
    deleteLead(
    @Param('id')
    id: string) {
        return this.service.deleteLead(id);
    }
    @Post('leads/:id/convert')
    @Roles(UserRole.REGISTRAR, UserRole.DIRECTOR, UserRole.MARKETOLOG, UserRole.MODERATOR)
    @RequirePermissions(Permission.CRM_MANAGE)
    @ApiOperation({ summary: 'Arizani o\'quvchiga aylantirish' })
    convert(
    @Param('id')
    id: string, 
    @Body()
    dto: ConvertLeadDto) {
        return this.service.convertToStudent(id, dto);
    }
    @Get('pipeline')
    @RequirePermissions(Permission.CRM_MANAGE)
    @ApiOperation({ summary: 'CRM pipeline statistikasi' })
    pipeline(
    @Param('organizationId')
    organizationId: string) {
        return this.service.getPipelineStats(organizationId);
    }
}
