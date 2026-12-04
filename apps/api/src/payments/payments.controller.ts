import { Controller, Get, Post, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@schoolhub/shared';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto, CreateInstallmentPlanDto } from './payments.dto';
import { Roles, RequirePermissions } from '../common/decorators';
@ApiTags('payments')
@Controller('organizations/:organizationId/payments')
export class PaymentsController {
    constructor(private service: PaymentsService) { }
    @Post()
    @ApiBearerAuth()
    @Roles(UserRole.ACCOUNTANT, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.MODERATOR)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: "To'lov yaratish (naqd/karta yoki Click/Payme link)" })
    create(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreatePaymentDto) {
        return this.service.create(organizationId, dto);
    }
    @Post('installments')
    @ApiBearerAuth()
    @Roles(UserRole.ACCOUNTANT, UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: "Bo'lib to'lash rejasi (maktab ichki)" })
    createInstallment(
    @Body()
    dto: CreateInstallmentPlanDto) {
        return this.service.createInstallmentPlan(dto);
    }
    @Get('providers')
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Ulangan onlayn to‘lov usullari' })
    providers(
    @Param('organizationId')
    organizationId: string) {
        return this.service.getAvailableProviders(organizationId);
    }
    @Get('summary')
    @ApiBearerAuth()
    @Roles(UserRole.ACCOUNTANT, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.MODERATOR)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: "To'lovlar KPI va statistika" })
    summary(
    @Param('organizationId')
    organizationId: string,
    @Query('from')
    from?: string,
    @Query('to')
    to?: string,
    @Query('branchId')
    branchId?: string) {
        return this.service.getSummary(organizationId, from, to, branchId);
    }
    @Get('groups')
    @ApiBearerAuth()
    @Roles(UserRole.ACCOUNTANT, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.MODERATOR)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: 'Guruhlar bo‘yicha o‘quvchi to‘lov holati' })
    groupBalances(
    @Param('organizationId')
    organizationId: string,
    @Query('branchId')
    branchId?: string) {
        return this.service.getGroupBalances(organizationId, branchId);
    }
    @Get('debtors')
    @ApiBearerAuth()
    @Roles(UserRole.ACCOUNTANT, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.MODERATOR)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: "Qarzdorlar ro'yxati" })
    getDebtors(
    @Param('organizationId')
    organizationId: string,
    @Query('branchId')
    branchId?: string) {
        return this.service.getDebtors(organizationId, branchId);
    }
    @Get('student/:studentId')
    @ApiBearerAuth()
    @Roles(UserRole.ACCOUNTANT, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.MODERATOR, UserRole.CLASS_TEACHER)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: "O‘quvchi to‘lovlari (balans + tarix)" })
    studentPayments(
    @Param('organizationId')
    organizationId: string,
    @Param('studentId')
    studentId: string) {
        return this.service.getStudentPayments(organizationId, studentId);
    }
    @Get()
    @ApiBearerAuth()
    @Roles(UserRole.ACCOUNTANT, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.MODERATOR)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    findAll(
    @Param('organizationId')
    organizationId: string, 
    @Query('page')
    page?: string, 
    @Query('limit')
    limit?: string,
    @Query('status')
    status?: string,
    @Query('provider')
    provider?: string,
    @Query('from')
    from?: string,
    @Query('to')
    to?: string,
    @Query('q')
    q?: string,
    @Query('branchId')
    branchId?: string,
    @Query('studentId')
    studentId?: string) {
        return this.service.findByOrg(organizationId, Number(page) || 1, Number(limit) || 20, {
            status,
            provider,
            from,
            to,
            q,
            branchId,
            studentId,
        });
    }
}
