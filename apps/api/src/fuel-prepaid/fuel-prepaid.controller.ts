import { Controller, ForbiddenException, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { FuelPrepaidService } from './fuel-prepaid.service';

@ApiTags('fuel-prepaid')
@ApiBearerAuth()
@Controller('organizations/:organizationId/fuel-prepaid')
export class FuelPrepaidController {
    constructor(private service: FuelPrepaidService) {}

    @Get('balance')
    @Roles(
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.ACCOUNTANT,
        UserRole.MECHANIC,
        UserRole.REGISTRAR,
    )
    @RequirePermissions(Permission.EXPENSES_MANAGE)
    @ApiOperation({ summary: 'Oldindan to‘langan metan qoldig‘i' })
    balance(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('branchId') branchId?: string,
    ) {
        if (user.organizationId && user.organizationId !== organizationId) {
            throw new ForbiddenException('Tashkilotga ruxsat yo‘q');
        }
        return this.service.getBalance(organizationId, branchId || undefined);
    }
}
