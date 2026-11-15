import { Controller, Get, Param, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Permission, hasPermission } from '@avtomaktab/shared';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
@ApiTags('reports')
@ApiBearerAuth()
@Controller('organizations/:organizationId/reports')
export class ReportsController {
    constructor(private service: ReportsService) { }
    @Get('dashboard')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.ACCOUNTANT, UserRole.THEORY_TEACHER, UserRole.INSTRUCTOR, UserRole.MECHANIC, UserRole.MARKETOLOG, UserRole.PRACTICE_DESK)
    @ApiOperation({ summary: 'Dashboard KPI' })
    async getDashboard(
    @Param('organizationId')
    organizationId: string,
    @CurrentUser()
    user: JwtPayload) {
        const data = await this.service.getDashboard(organizationId);
        // Daromadni faqat moliya / hisobot huquqi borlar ko'radi
        const canSeeFinance = hasPermission((user.permissions ?? []) as Permission[], [Permission.REPORTS_VIEW, Permission.PAYMENTS_MANAGE]);
        return canSeeFinance ? data : { ...data, monthlyRevenue: null };
    }
    @Get('dashboard/overview')
    @RequirePermissions(Permission.REPORTS_VIEW, Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: 'Dashboard: daromad, qarz, bugungi darslar, e\'tibor talab qiladi' })
    getDashboardOverview(
    @Param('organizationId')
    organizationId: string) {
        return this.service.getDashboardOverview(organizationId);
    }
    @Get('enrollment-trend')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.ACCOUNTANT, UserRole.THEORY_TEACHER, UserRole.INSTRUCTOR, UserRole.MECHANIC, UserRole.MARKETOLOG, UserRole.PRACTICE_DESK)
    @ApiOperation({ summary: 'Enrollment trend' })
    getEnrollmentTrend(
    @Param('organizationId')
    organizationId: string, 
    @Query('months')
    months?: string) {
        return this.service.getEnrollmentTrend(organizationId, Number(months) || 6);
    }
    @Get('instructor-performance')
    @RequirePermissions(Permission.REPORTS_VIEW)
    @ApiOperation({ summary: 'Instruktor samaradorligi' })
    getInstructorPerformance(
    @Param('organizationId')
    organizationId: string) {
        return this.service.getInstructorPerformance(organizationId);
    }
    @Get('workload')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.ACCOUNTANT, UserRole.THEORY_TEACHER, UserRole.INSTRUCTOR, UserRole.MECHANIC, UserRole.MARKETOLOG, UserRole.PRACTICE_DESK)
    @ApiOperation({ summary: 'Instruktor va mashina yuklamasi (real vaqt)' })
    getWorkload(
    @Param('organizationId')
    organizationId: string) {
        return this.service.getWorkload(organizationId);
    }
    @Get('gps-summary')
    @RequirePermissions(Permission.REPORTS_VIEW)
    @ApiOperation({ summary: 'GPS va hodim harakati hisoboti (kun yoki davr)' })
    getGpsSummary(
    @Param('organizationId')
    organizationId: string, 
    @Query('date')
    date?: string,
    @Query('from')
    from?: string,
    @Query('to')
    to?: string) {
        return this.service.getGpsSummary(organizationId, { date, from, to });
    }
    @Get('full')
    @RequirePermissions(Permission.REPORTS_VIEW)
    @ApiOperation({ summary: "To'liq hisobotlar to'plami (davr bo'yicha)" })
    getFullPack(
    @Param('organizationId')
    organizationId: string,
    @Query('from')
    from?: string,
    @Query('to')
    to?: string) {
        return this.service.getFullPack(organizationId, from, to);
    }
}
