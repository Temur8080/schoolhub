import { Body, Controller, Get, Param, Post, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { ContractsService } from './contracts.service';
import { RespondContractDto, SendContractDto, SendGroupContractDto, SignContractDto } from './contracts.dto';

const SEND_ROLES = [UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.CLASS_TEACHER, UserRole.SUPER_ADMIN] as UserRole[];

@ApiTags('contracts')
@ApiBearerAuth()
@Controller()
export class ContractsController {
    constructor(private service: ContractsService) { }

    @Get('organizations/:organizationId/contracts')
    @Roles(...SEND_ROLES)
    @ApiOperation({ summary: 'Tashkilot shartnomalari' })
    listOrg(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('studentId') studentId?: string,
    ) {
        return this.service.listForOrg(organizationId, user, studentId);
    }

    @Post('organizations/:organizationId/students/:studentId/contracts')
    @Roles(...SEND_ROLES)
    @ApiOperation({ summary: 'O‘quvchiga o‘qish shartnomasi yuborish' })
    sendToStudent(
        @Param('organizationId') organizationId: string,
        @Param('studentId') studentId: string,
        @Body() dto: SendContractDto,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.sendToStudent(organizationId, studentId, user, dto);
    }

    @Post('organizations/:organizationId/groups/:groupId/contracts')
    @Roles(...SEND_ROLES)
    @ApiOperation({ summary: 'Guruh o‘quvchilariga shartnoma yuborish' })
    sendToGroup(
        @Param('organizationId') organizationId: string,
        @Param('groupId') groupId: string,
        @Body() dto: SendGroupContractDto,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.sendToGroup(organizationId, groupId, user, dto);
    }

    @Get('app/student/contracts')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Mening shartnomalarim' })
    mine(@CurrentUser() user: JwtPayload) {
        return this.service.listMine(user);
    }

    @Get('app/student/contracts/:id/preview')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Shartnoma sahifasi (imzo uchun)' })
    async preview(
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
        @Query('page') page: string | undefined,
        @Res({ passthrough: true }) response: Response,
    ) {
        const preview = await this.service.previewPage(user, id, Number(page) || 1);
        response.setHeader('Cache-Control', 'private, no-store');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('X-Page-Count', String(preview.pages));
        response.setHeader('X-Page-Number', String(preview.page));
        return new StreamableFile(preview.png, { type: 'image/png' });
    }

    @Get('app/student/contracts/:id')
    @Roles(UserRole.STUDENT)
    getMine(
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.getMine(user, id);
    }

    @Post('app/student/contracts/:id/sign')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Shartnomani imzolab tasdiqlash' })
    sign(
        @Param('id') id: string,
        @Body() dto: SignContractDto,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.sign(user, id, dto);
    }

    @Post('app/student/contracts/:id/accept')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Shartnomani tasdiqlash' })
    accept(
        @Param('id') id: string,
        @Body() dto: RespondContractDto,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.accept(user, id, dto);
    }

    @Post('app/student/contracts/:id/reject')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Shartnomani rad etish' })
    reject(
        @Param('id') id: string,
        @Body() dto: RespondContractDto,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.reject(user, id, dto);
    }
}
