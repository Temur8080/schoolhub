import { Body, Controller, Delete, Get, Header, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { Response } from 'express';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { CheckoutWalkInDto, SetWalkInHourlyPriceDto, UpdateWalkInDto } from './walk-ins.dto';
import { WalkInsService } from './walk-ins.service';

const WALK_IN_ROLES = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.MECHANIC,
    UserRole.PRACTICE_DESK,
    UserRole.REGISTRAR,
    UserRole.SUPER_ADMIN,
] as const;

const PRICE_ROLES = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.SUPER_ADMIN,
] as const;

const DELETE_ROLES = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.SUPER_ADMIN,
] as const;

@ApiTags('walk-ins')
@ApiBearerAuth()
@Controller('organizations/:organizationId/walk-ins')
export class WalkInsController {
    constructor(private service: WalkInsService) {}

    @Get('pricing')
    @Roles(...WALK_IN_ROLES)
    @RequirePermissions(Permission.SCHEDULE_VIEW, Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Tashqi amaliy soatlik va krug narxlari' })
    pricing(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.getPricing(organizationId);
    }

    @Post('pricing')
    @Roles(...PRICE_ROLES)
    @ApiOperation({ summary: 'Kategoriya bo‘yicha soatlik yoki 1 krug narxi (Direktor/Moderator)' })
    setPrice(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Body() dto: SetWalkInHourlyPriceDto,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.setHourlyPrice(organizationId, dto);
    }

    @Get()
    @Roles(...WALK_IN_ROLES)
    @RequirePermissions(Permission.SCHEDULE_VIEW, Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Tashqi amaliy ro‘yxati' })
    list(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('from') from?: string,
        @Query('to') to?: string,
        @Query('branchId') branchId?: string,
        @Query('status') status?: string,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.list(organizationId, { from, to, branchId, status });
    }

    @Post('checkout')
    @Roles(...WALK_IN_ROLES)
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Naqd to‘lov + chek + amaliy jadval' })
    checkout(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Body() dto: CheckoutWalkInDto,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.checkout(organizationId, dto, user);
    }

    @Get(':id/receipt')
    @Roles(...WALK_IN_ROLES)
    @RequirePermissions(Permission.SCHEDULE_VIEW, Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Chek HTML (print / PDF)' })
    @Header('Content-Type', 'text/html; charset=utf-8')
    async receipt(
        @Param('organizationId') organizationId: string,
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
        @Res() res: Response,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        const html = await this.service.getReceiptHtml(organizationId, id);
        res.type('html').send(html);
    }

    @Patch(':id')
    @Roles(...WALK_IN_ROLES)
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Tashqi amaliy vaqtini va bandligini tahrirlash (to‘lov o‘zgarmaydi)' })
    update(
        @Param('organizationId') organizationId: string,
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
        @Body() dto: UpdateWalkInDto,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.update(organizationId, id, dto);
    }

    @Patch(':id/complete')
    @Roles(...WALK_IN_ROLES)
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    complete(
        @Param('organizationId') organizationId: string,
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.complete(organizationId, id);
    }

    @Patch(':id/cancel')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.PRACTICE_DESK, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    cancel(
        @Param('organizationId') organizationId: string,
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.cancel(organizationId, id);
    }

    @Delete(':id')
    @Roles(...DELETE_ROLES)
    @ApiOperation({ summary: 'Tashqi amaliyni o‘chirish (Direktor/Moderator)' })
    remove(
        @Param('organizationId') organizationId: string,
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.remove(organizationId, id);
    }
}
