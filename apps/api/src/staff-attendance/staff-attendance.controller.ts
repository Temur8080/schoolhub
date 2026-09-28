import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Sse } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission, STAFF_ROLES } from '@avtomaktab/shared';
import { Observable } from 'rxjs';
import { StaffAttendanceService } from './staff-attendance.service';
import { CreateStaffWorkScheduleDto, UpdateStaffWorkScheduleDto, ApplyOfficeLocationDto, StaffCheckDto, AdminStaffCheckDto, } from './staff-attendance.dto';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
const MOBILE_STAFF_ROLES = [UserRole.DIRECTOR, ...STAFF_ROLES] as UserRole[];
@ApiTags('staff-attendance')
@ApiBearerAuth()
@Controller()
export class StaffAttendanceController {
    constructor(private service: StaffAttendanceService) { }
    @Get('organizations/:organizationId/staff-work-schedules')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Hodimlar ish grafigi' })
    listSchedules(
    @Param('organizationId')
    organizationId: string, 
    @Query('userId')
    userId?: string) {
        return this.service.listSchedules(organizationId, userId);
    }
    @Get('organizations/:organizationId/staff-work-schedules/office-location')
    @Roles(
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.SUPER_ADMIN,
        UserRole.MECHANIC,
        UserRole.INSTRUCTOR,
        UserRole.REGISTRAR,
        UserRole.GROUP_LEADER,
        UserRole.THEORY_TEACHER,
    )
    @RequirePermissions(Permission.STAFF_MANAGE, Permission.FLEET_MANAGE, Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Tashkilot ofis manzili (default)' })
    getOfficeLocation(
    @Param('organizationId')
    organizationId: string) {
        return this.service.getOfficeLocation(organizationId);
    }
    @Post('organizations/:organizationId/staff-work-schedules')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.STAFF_MANAGE)
    createSchedule(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateStaffWorkScheduleDto) {
        return this.service.createSchedule(organizationId, dto);
    }
    @Post('organizations/:organizationId/staff-work-schedules/apply-office-location')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Ofis manzilini barcha hodimlar grafikiga qo‘llash' })
    applyOfficeLocation(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: ApplyOfficeLocationDto) {
        return this.service.applyOfficeLocation(organizationId, dto);
    }
    @Patch('organizations/:organizationId/staff-work-schedules/:id')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.STAFF_MANAGE)
    updateSchedule(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string, 
    @Body()
    dto: UpdateStaffWorkScheduleDto) {
        return this.service.updateSchedule(organizationId, id, dto);
    }
    @Delete('organizations/:organizationId/staff-work-schedules/:id')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.STAFF_MANAGE)
    deleteSchedule(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string) {
        return this.service.deleteSchedule(organizationId, id);
    }
    @Get('organizations/:organizationId/staff-attendance')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.ACCOUNTANT)
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Hodimlar keldi-ketdi jurnali' })
    listLogs(
    @Param('organizationId')
    organizationId: string, 
    @Query('userId')
    userId?: string, 
    @Query('from')
    from?: string, 
    @Query('to')
    to?: string) {
        return this.service.listAttendanceLogs(organizationId, { userId, from, to });
    }
    @Get('organizations/:organizationId/staff-attendance/alerts')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'So\'nggi keldi-ketdi bildirishnomalari (direktor)' })
    recentAlerts(
    @Param('organizationId')
    organizationId: string, 
    @Query('limit')
    limit?: string) {
        return this.service.getRecentAlerts(organizationId, limit ? parseInt(limit, 10) : 50);
    }
    @Get('organizations/:organizationId/staff-attendance/dashboard')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.ACCOUNTANT)
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Kunlik keldi-ketdi jadvali va statistika' })
    attendanceDashboard(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('date')
    date?: string, 
    @Query('branchId')
    branchId?: string) {
        return this.service.getAttendanceDashboard(organizationId, user, { date, branchId });
    }
    @Sse('organizations/:organizationId/staff-attendance/stream')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.ACCOUNTANT)
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Keldi-ketdi real vaqt (SSE)' })
    attendanceStream(
    @Param('organizationId')
    organizationId: string, 
    @Query('date')
    date?: string, 
    @Query('branchId')
    branchId?: string): Observable<{
        data: string;
    }> {
        return this.service.getAttendanceStream(organizationId, { date, branchId });
    }
    @Get('organizations/:organizationId/staff-attendance/users/:userId/history')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.ACCOUNTANT)
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Hodim keldi-ketdi tarixi (suratlar bilan)' })
    staffHistory(
    @Param('organizationId')
    organizationId: string, 
    @Param('userId')
    userId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('month')
    month?: string) {
        return this.service.getStaffAttendanceHistory(organizationId, userId, user, month);
    }
    @Post('organizations/:organizationId/staff-attendance/admin-check')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.STAFF_MANAGE)
    @ApiOperation({ summary: 'Direktor/Moderator tomonidan kelish/ketish belgilash' })
    adminCheck(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: AdminStaffCheckDto) {
        return this.service.adminPerformCheck(organizationId, user.sub, dto);
    }
    @Get('app/work-schedule/today')
    @Roles(...MOBILE_STAFF_ROLES)
    todaySchedule(
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getTodaySchedules(user);
    }
    @Post('app/staff-attendance/check')
    @Roles(...MOBILE_STAFF_ROLES)
    @ApiOperation({ summary: 'Kelish / ketish (GPS, 10m radius)' })
    check(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: StaffCheckDto) {
        return this.service.performCheck(user, dto);
    }
    @Get('app/staff-attendance/my')
    @Roles(...MOBILE_STAFF_ROLES)
    myHistory(
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getMyHistory(user);
    }
}
