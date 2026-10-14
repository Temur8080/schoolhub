import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { ExpensesService } from './expenses.service';
import { CreateExpenseDto, UpdateExpenseDto } from './expenses.dto';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';

const EXPENSE_ROLES = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.ACCOUNTANT,
    UserRole.MECHANIC,
    UserRole.REGISTRAR,
] as const;

@ApiTags('expenses')
@ApiBearerAuth()
@Controller('organizations/:organizationId/expenses')
export class ExpensesController {
    constructor(private service: ExpensesService) {}

    @Get('summary')
    @Roles(...EXPENSE_ROLES)
    @RequirePermissions(Permission.EXPENSES_MANAGE)
    @ApiOperation({ summary: 'Xarajatlar jami (manba + kategoriya)' })
    summary(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('from') from?: string,
        @Query('to') to?: string,
        @Query('branchId') branchId?: string,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.summary(organizationId, { from, to, branchId });
    }

    @Get()
    @Roles(...EXPENSE_ROLES)
    @RequirePermissions(Permission.EXPENSES_MANAGE)
    @ApiOperation({ summary: 'Xarajatlar yagona ro‘yxati (manual + servis + ish haqi)' })
    list(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('from') from?: string,
        @Query('to') to?: string,
        @Query('category') category?: string,
        @Query('branchId') branchId?: string,
        @Query('source') source?: string,
        @Query('q') q?: string,
        @Query('method') method?: string,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.list(organizationId, { from, to, category, branchId, source, q, method, page, limit });
    }

    @Post()
    @Roles(...EXPENSE_ROLES)
    @RequirePermissions(Permission.EXPENSES_MANAGE)
    @ApiOperation({ summary: 'Qo‘lda xarajat qo‘shish' })
    create(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Body() dto: CreateExpenseDto,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.create(organizationId, dto, user);
    }

    @Patch(':id')
    @Roles(...EXPENSE_ROLES)
    @RequirePermissions(Permission.EXPENSES_MANAGE)
    @ApiOperation({ summary: 'Qo‘lda kiritilgan xarajatni tahrirlash' })
    update(
        @Param('organizationId') organizationId: string,
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
        @Body() dto: UpdateExpenseDto,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.update(organizationId, id, dto);
    }

    @Delete(':id')
    @Roles(...EXPENSE_ROLES)
    @RequirePermissions(Permission.EXPENSES_MANAGE)
    @ApiOperation({ summary: 'Qo‘lda kiritilgan xarajatni o‘chirish' })
    remove(
        @Param('organizationId') organizationId: string,
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.remove(organizationId, id);
    }
}
