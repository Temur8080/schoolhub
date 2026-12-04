import { Controller, Get, Post, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { AttendanceService } from './attendance.service';
import { MarkAttendanceDto, BulkAttendanceDto } from './attendance.dto';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
@ApiTags('attendance')
@ApiBearerAuth()
@Controller('attendance')
export class AttendanceController {
    constructor(private service: AttendanceService) { }
    @Post()
    @Roles(UserRole.TEACHER, UserRole.DRIVER, UserRole.MODERATOR, UserRole.DIRECTOR, UserRole.CLASS_TEACHER)
    @ApiOperation({ summary: 'Davomat belgilash' })
    mark(
    @Body()
    dto: MarkAttendanceDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.mark(dto, user);
    }
    @Post('bulk')
    @Roles(UserRole.TEACHER, UserRole.DRIVER, UserRole.CLASS_TEACHER)
    @ApiOperation({ summary: 'Ommaviy davomat (instruktor)' })
    markBulk(
    @Body()
    dto: BulkAttendanceDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.markBulk(dto, user);
    }
    @Get('schedule/:scheduleId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.CLASS_TEACHER, UserRole.ACCOUNTANT, UserRole.TEACHER, UserRole.DRIVER, UserRole.MECHANIC, UserRole.MARKETOLOG, UserRole.HEAD_TEACHER)
    getBySchedule(
    @Param('scheduleId')
    scheduleId: string,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getBySchedule(scheduleId, user);
    }
    @Get('student/:studentId/stats')
    getStudentStats(
    @Param('studentId')
    studentId: string,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getStudentStats(studentId, user);
    }
    @Get('student/:studentId/history')
    @Roles(
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.REGISTRAR,
        UserRole.CLASS_TEACHER,
        UserRole.TEACHER,
        UserRole.DRIVER,
        UserRole.ACCOUNTANT,
    )
    @ApiOperation({ summary: 'O‘quvchi dars davomati tarixi (nazariy / amaliy)' })
    getStudentHistory(
    @Param('studentId')
    studentId: string,
    @Query('from')
    from: string | undefined,
    @Query('to')
    to: string | undefined,
    @Query('lessonType')
    lessonType: string | undefined,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getStudentHistory(studentId, {
            from,
            to,
            lessonType,
            organizationId: user.organizationId,
        });
    }
}
