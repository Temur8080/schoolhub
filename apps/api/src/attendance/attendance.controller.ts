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
    @Roles(UserRole.THEORY_TEACHER, UserRole.INSTRUCTOR, UserRole.MODERATOR, UserRole.DIRECTOR, UserRole.GROUP_LEADER)
    @ApiOperation({ summary: 'Davomat belgilash' })
    mark(
    @Body()
    dto: MarkAttendanceDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.mark(dto, user);
    }
    @Post('bulk')
    @Roles(UserRole.THEORY_TEACHER, UserRole.INSTRUCTOR, UserRole.GROUP_LEADER)
    @ApiOperation({ summary: 'Ommaviy davomat (instruktor)' })
    markBulk(
    @Body()
    dto: BulkAttendanceDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.markBulk(dto, user);
    }
    @Get('schedule/:scheduleId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.ACCOUNTANT, UserRole.THEORY_TEACHER, UserRole.INSTRUCTOR, UserRole.MECHANIC, UserRole.MARKETOLOG, UserRole.PRACTICE_DESK)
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
        UserRole.GROUP_LEADER,
        UserRole.THEORY_TEACHER,
        UserRole.INSTRUCTOR,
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
