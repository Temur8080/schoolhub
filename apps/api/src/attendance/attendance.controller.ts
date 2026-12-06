import { Body, Controller, ForbiddenException, Get, Param, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { AttendanceService } from './attendance.service';
import { SaveAttendanceSheetDto } from './attendance.dto';

/** Davomatni ko‘radiganlar (xizmat ichida qo‘shimcha cheklanadi: o‘qituvchi — o‘z darslari, sinf rahbari — o‘z sinfi). */
const VIEWERS = [
    UserRole.DIRECTOR,
    UserRole.HEAD_TEACHER,
    UserRole.MODERATOR,
    UserRole.REGISTRAR,
    UserRole.ACCOUNTANT,
    UserRole.CLASS_TEACHER,
    UserRole.TEACHER,
] as const;
/** Belgilaydiganlar (xizmat ichida: dars o‘qituvchisi, sinf rahbari yoki rahbariyat). */
const MARKERS = [UserRole.DIRECTOR, UserRole.HEAD_TEACHER, UserRole.MODERATOR, UserRole.CLASS_TEACHER, UserRole.TEACHER] as const;

@ApiTags('attendance')
@ApiBearerAuth()
@Controller('organizations/:organizationId/attendance')
export class AttendanceController {
    constructor(private service: AttendanceService) {}

    @Get('day')
    @Roles(...VIEWERS)
    @ApiOperation({ summary: 'Kunlik darslar va davomat holati' })
    day(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('date') date?: string,
        @Query('groupId') groupId?: string,
        @Query('teacherId') teacherId?: string,
    ) {
        return this.service.day(organizationId, user, { date, groupId, teacherId });
    }

    @Get('sheet')
    @Roles(...VIEWERS)
    @ApiOperation({ summary: 'Bitta dars davomati (sinf × sana × N-dars)' })
    sheet(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('groupId') groupId?: string,
        @Query('date') date?: string,
        @Query('periodNumber') periodNumber?: string,
    ) {
        return this.service.sheet(organizationId, user, { groupId, date, periodNumber });
    }

    @Put('sheet')
    @Roles(...MARKERS)
    @ApiOperation({ summary: 'Dars davomatini saqlash (kelmaganlarga xabar ketadi)' })
    saveSheet(@Param('organizationId') organizationId: string, @CurrentUser() user: JwtPayload, @Body() dto: SaveAttendanceSheetDto) {
        return this.service.saveSheet(organizationId, user, dto);
    }

    @Get('report')
    @Roles(...VIEWERS)
    @ApiOperation({ summary: 'Sinf davomat jurnali (davr bo‘yicha)' })
    report(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('groupId') groupId?: string,
        @Query('from') from?: string,
        @Query('to') to?: string,
        @Query('subjectId') subjectId?: string,
    ) {
        return this.service.classReport(organizationId, user, { groupId, from, to, subjectId });
    }
}

@ApiTags('attendance')
@ApiBearerAuth()
@Controller('attendance')
export class StudentAttendanceController {
    constructor(private service: AttendanceService) {}

    @Get('student/:studentId/stats')
    @ApiOperation({ summary: 'O‘quvchi davomati (joriy o‘quv yili)' })
    stats(@Param('studentId') studentId: string, @CurrentUser() user: JwtPayload) {
        return this.service.studentStats(studentId, user);
    }

    @Get('student/:studentId/history')
    @Roles(...VIEWERS, UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘quvchi dars davomati tarixi' })
    history(
        @Param('studentId') studentId: string,
        @CurrentUser() user: JwtPayload,
        @Query('from') from?: string,
        @Query('to') to?: string,
    ) {
        return this.service.studentHistory(studentId, user, { from, to });
    }
}

/** Mobil ilova: tashkilot foydalanuvchining o‘zidan olinadi. */
@ApiTags('attendance')
@ApiBearerAuth()
@Controller('app/attendance')
export class AppAttendanceController {
    constructor(private service: AttendanceService) {}

    private org(user: JwtPayload) {
        if (!user.organizationId)
            throw new ForbiddenException('Tashkilot topilmadi');
        return user.organizationId;
    }

    @Get()
    @ApiOperation({ summary: 'Mobil: o‘quvchi — o‘z davomati; xodim — bugungi darslari' })
    mine(@CurrentUser() user: JwtPayload) {
        return this.service.mine(user);
    }

    @Get('day')
    @Roles(...VIEWERS)
    day(@CurrentUser() user: JwtPayload, @Query('date') date?: string, @Query('groupId') groupId?: string) {
        return this.service.day(this.org(user), user, { date, groupId });
    }

    @Get('sheet')
    @Roles(...VIEWERS)
    sheet(
        @CurrentUser() user: JwtPayload,
        @Query('groupId') groupId?: string,
        @Query('date') date?: string,
        @Query('periodNumber') periodNumber?: string,
    ) {
        return this.service.sheet(this.org(user), user, { groupId, date, periodNumber });
    }

    @Put('sheet')
    @Roles(...MARKERS)
    saveSheet(@CurrentUser() user: JwtPayload, @Body() dto: SaveAttendanceSheetDto) {
        return this.service.saveSheet(this.org(user), user, dto);
    }
}
