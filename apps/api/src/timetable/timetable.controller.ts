import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@schoolhub/shared';
import { RequirePermissions, Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { TimetableService } from './timetable.service';
import { CreateTimetableEntryDto, SetLessonPeriodsDto, UpdateTimetableEntryDto } from './timetable.dto';

/** Jadvalni tuzadiganlar. */
const TIMETABLE_ADMINS = [UserRole.DIRECTOR, UserRole.HEAD_TEACHER, UserRole.MODERATOR] as const;
const READ_PERMS = [
    Permission.SCHEDULE_VIEW,
    Permission.SCHEDULE_MANAGE,
    Permission.GROUPS_MANAGE,
    Permission.STUDENTS_MANAGE,
] as const;

@ApiTags('timetable')
@ApiBearerAuth()
@Controller('organizations/:organizationId')
export class TimetableController {
    constructor(private service: TimetableService) {}

    @Get('lesson-periods')
    @Roles(UserRole.DIRECTOR)
    @RequirePermissions(...READ_PERMS)
    @ApiOperation({ summary: 'Qo‘ng‘iroq jadvali (dars vaqtlari)' })
    listPeriods(@Param('organizationId') organizationId: string) {
        return this.service.listPeriods(organizationId);
    }

    @Put('lesson-periods')
    @Roles(...TIMETABLE_ADMINS)
    @ApiOperation({ summary: 'Qo‘ng‘iroq jadvalini to‘liq almashtirish' })
    setPeriods(@Param('organizationId') organizationId: string, @Body() dto: SetLessonPeriodsDto) {
        return this.service.setPeriods(organizationId, dto);
    }

    @Get('timetable/room-lesson')
    @Roles(UserRole.DIRECTOR)
    @RequirePermissions(...READ_PERMS)
    @ApiOperation({ summary: 'Kamera AI: xonadagi joriy (yoki `at` paytidagi) dars va dars ro‘yxati — kutilgan o‘quvchilar' })
    roomLesson(
        @Param('organizationId') organizationId: string,
        @Query('roomId') roomId: string,
        @Query('at') at?: string,
    ) {
        return this.service.roomLesson(organizationId, roomId, at);
    }

    @Get('timetable')
    @Roles(UserRole.DIRECTOR)
    @RequirePermissions(...READ_PERMS)
    @ApiOperation({ summary: 'Haftalik dars jadvali (sinf / o‘qituvchi / xona bo‘yicha)' })
    list(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('academicYearId') academicYearId?: string,
        @Query('groupId') groupId?: string,
        @Query('teacherId') teacherId?: string,
        @Query('roomId') roomId?: string,
    ) {
        return this.service.list(organizationId, user, { academicYearId, groupId, teacherId, roomId });
    }

    @Get('timetable/today')
    @Roles(UserRole.DIRECTOR)
    @RequirePermissions(...READ_PERMS)
    @ApiOperation({ summary: 'Bugungi darslar (TV kiosk)' })
    today(@Param('organizationId') organizationId: string, @Query('branchId') branchId?: string) {
        return this.service.today(organizationId, branchId);
    }

    @Post('timetable')
    @Roles(...TIMETABLE_ADMINS)
    @ApiOperation({ summary: 'Jadvalga dars qo‘yish (ziddiyat tekshiriladi)' })
    create(@Param('organizationId') organizationId: string, @Body() dto: CreateTimetableEntryDto) {
        return this.service.create(organizationId, dto);
    }

    @Patch('timetable/:id')
    @Roles(...TIMETABLE_ADMINS)
    update(@Param('organizationId') organizationId: string, @Param('id') id: string, @Body() dto: UpdateTimetableEntryDto) {
        return this.service.update(organizationId, id, dto);
    }

    @Delete('timetable/:id')
    @Roles(...TIMETABLE_ADMINS)
    remove(@Param('organizationId') organizationId: string, @Param('id') id: string) {
        return this.service.remove(organizationId, id);
    }
}

@ApiTags('timetable')
@ApiBearerAuth()
@Controller('app')
export class AppTimetableController {
    constructor(private service: TimetableService) {}

    @Get('timetable')
    @ApiOperation({ summary: 'Mobil: o‘quvchining sinf jadvali yoki o‘qituvchining darslari' })
    mine(@CurrentUser() user: JwtPayload) {
        return this.service.mine(user);
    }
}
