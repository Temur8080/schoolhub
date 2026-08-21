import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
@ApiTags('reports')
@ApiBearerAuth()
@Controller('organizations/:organizationId/reports')
export class ReportsController {
    constructor(private service: ReportsService) { }
    @Get('dashboard')
    @ApiOperation({ summary: 'Dashboard KPI' })
    getDashboard(
    @Param('organizationId')
    organizationId: string) {
        return this.service.getDashboard(organizationId);
    }
    @Get('enrollment-trend')
    @ApiOperation({ summary: 'Enrollment trend' })
    getEnrollmentTrend(
    @Param('organizationId')
    organizationId: string, 
    @Query('months')
    months?: string) {
        return this.service.getEnrollmentTrend(organizationId, Number(months) || 6);
    }
    @Get('instructor-performance')
    @ApiOperation({ summary: 'Instruktor samaradorligi' })
    getInstructorPerformance(
    @Param('organizationId')
    organizationId: string) {
        return this.service.getInstructorPerformance(organizationId);
    }
    @Get('workload')
    @ApiOperation({ summary: 'Instruktor va mashina yuklamasi (real vaqt)' })
    getWorkload(
    @Param('organizationId')
    organizationId: string) {
        return this.service.getWorkload(organizationId);
    }
    @Get('gps-summary')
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
