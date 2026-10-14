import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { STAFF_ROLES } from '@avtomaktab/shared';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { PayrollService } from './payroll.service';
import { CreateStaffPayrollAdjustmentDto, CreateStaffPayrollPayoutDto, BulkStaffPayrollPayoutDto, SaveSalaryRatesDto, UpdateStaffPayrollSettingsDto, } from './payroll.dto';
const MOBILE_STAFF_ROLES = [UserRole.DIRECTOR, ...STAFF_ROLES] as UserRole[];
const PAYROLL_ADMIN_ROLES = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.ACCOUNTANT,
] as UserRole[];
@ApiTags('payroll')
@ApiBearerAuth()
@Controller()
export class PayrollController {
    constructor(private service: PayrollService) { }
    @Get('organizations/:organizationId/payroll')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Tashkilot oylik ish haqqi xulosasi' })
    listOrg(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('year')
    year?: string, 
    @Query('month')
    month?: string, 
    @Query('branchId')
    branchId?: string,
    @Query('from')
    from?: string,
    @Query('to')
    to?: string) {
        return this.service.listOrgMonthReports(
            organizationId,
            user,
            year ? parseInt(year, 10) : undefined,
            month ? parseInt(month, 10) : undefined,
            branchId,
            from,
            to,
        );
    }
    @Patch('organizations/:organizationId/staff/:staffId/payroll-settings')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Hodim ish haqqi sozlamalari' })
    updateSettings(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @Body()
    dto: UpdateStaffPayrollSettingsDto) {
        return this.service.updateSettings(organizationId, staffId, dto);
    }
    @Get('organizations/:organizationId/staff/:staffId/payroll')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Hodim oylik ish haqqi hisoboti' })
    monthReport(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @Query('year')
    year?: string, 
    @Query('month')
    month?: string) {
        return this.service.getMonthReport(organizationId, staffId, year ? parseInt(year, 10) : undefined, month ? parseInt(month, 10) : undefined);
    }
    @Get('organizations/:organizationId/staff/:staffId/payroll/history')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Hodim ish haqqi tarixi' })
    history(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @Query('months')
    months?: string) {
        return this.service.getHistory(organizationId, staffId, months ? parseInt(months, 10) : 12);
    }
    @Post('organizations/:organizationId/staff/:staffId/payroll/adjustments')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Bonus, jarima yoki avans qo‘shish' })
    createAdjustment(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: CreateStaffPayrollAdjustmentDto) {
        return this.service.createAdjustment(organizationId, staffId, user.sub, dto);
    }
    @Delete('organizations/:organizationId/staff/:staffId/payroll/adjustments/:adjustmentId')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Bonus/jarimani o‘chirish' })
    deleteAdjustment(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @Param('adjustmentId')
    adjustmentId: string) {
        return this.service.deleteAdjustment(organizationId, staffId, adjustmentId);
    }
    @Post('organizations/:organizationId/staff/:staffId/payroll/payouts')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Ish haqini berish (to‘lov qayd etish)' })
    createPayout(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: CreateStaffPayrollPayoutDto) {
        return this.service.createPayout(organizationId, staffId, user.sub, dto);
    }
    @Get('organizations/:organizationId/payroll/payouts')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Oy bo‘yicha berilgan ish haqi to‘lovlari' })
    listPayouts(
    @Param('organizationId')
    organizationId: string,
    @Query('year')
    year?: string,
    @Query('month')
    month?: string,
    @Query('branchId')
    branchId?: string) {
        return this.service.listPayouts(organizationId, {
            year: year ? parseInt(year, 10) : undefined,
            month: month ? parseInt(month, 10) : undefined,
            branchId,
        });
    }
    @Post('organizations/:organizationId/payroll/payouts/bulk')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Qoldiq ish haqlarini ommaviy berish' })
    bulkPayout(
    @Param('organizationId')
    organizationId: string,
    @CurrentUser()
    user: JwtPayload,
    @Body()
    dto: BulkStaffPayrollPayoutDto) {
        return this.service.bulkPayRemaining(organizationId, user.sub, dto, user);
    }
    @Delete('organizations/:organizationId/staff/:staffId/payroll/payouts/:payoutId')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Ish haqi to‘lovini o‘chirish' })
    deletePayout(
    @Param('organizationId')
    organizationId: string, 
    @Param('staffId')
    staffId: string, 
    @Param('payoutId')
    payoutId: string) {
        return this.service.deletePayout(organizationId, staffId, payoutId);
    }
    @Get('organizations/:organizationId/salary-rates')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Lavozim va hodim ish haqqi stavkalari' })
    getSalaryRates(
    @Param('organizationId') organizationId: string,
    @CurrentUser() user: JwtPayload,
    @Query('branchId') branchId?: string) {
        return this.service.getSalaryRates(organizationId, user, branchId);
    }

    @Put('organizations/:organizationId/salary-rates')
    @Roles(...PAYROLL_ADMIN_ROLES)
    @ApiOperation({ summary: 'Lavozim / hodim ish haqqi stavkalarini saqlash' })
    saveSalaryRates(
    @Param('organizationId') organizationId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SaveSalaryRatesDto) {
        return this.service.saveSalaryRates(organizationId, user, dto);
    }

    @Get('app/payroll/me')
    @Roles(...MOBILE_STAFF_ROLES)
    @ApiOperation({ summary: 'Mening oylik ish haqqi hisobotim' })
    myReport(
    @CurrentUser()
    user: JwtPayload, 
    @Query('year')
    year?: string, 
    @Query('month')
    month?: string) {
        return this.service.getMyReport(user, year ? parseInt(year, 10) : undefined, month ? parseInt(month, 10) : undefined);
    }
    @Get('app/payroll/me/history')
    @Roles(...MOBILE_STAFF_ROLES)
    @ApiOperation({ summary: 'Mening ish haqqi tarixim' })
    myHistory(
    @CurrentUser()
    user: JwtPayload, 
    @Query('months')
    months?: string) {
        return this.service.getMyHistory(user, months ? parseInt(months, 10) : 12);
    }
}
