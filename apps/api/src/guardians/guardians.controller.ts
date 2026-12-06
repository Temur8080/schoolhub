import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@schoolhub/shared';
import { RequirePermissions, Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { GuardiansService } from './guardians.service';
import { AddGuardianDto, ParentAttendanceQueryDto, UpdateGuardianDto } from './guardians.dto';

const STAFF = [UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.CLASS_TEACHER, UserRole.SUPER_ADMIN];

@ApiTags('guardians')
@ApiBearerAuth()
@Controller('organizations/:organizationId/students/:studentId/guardians')
export class GuardiansController {
    constructor(private service: GuardiansService) {}

    @Get()
    @Roles(...STAFF)
    @ApiOperation({ summary: 'O‘quvchining ota-onalari' })
    list(@Param('organizationId') organizationId: string, @Param('studentId') studentId: string, @CurrentUser() user: JwtPayload) {
        return this.service.list(organizationId, user, studentId);
    }

    @Post()
    @Roles(...STAFF)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'Ota-ona qo‘shish (yo‘q bo‘lsa PARENT hisobi yaratiladi)' })
    add(@Param('organizationId') organizationId: string, @Param('studentId') studentId: string, @Body() dto: AddGuardianDto, @CurrentUser() user: JwtPayload) {
        return this.service.add(organizationId, user, studentId, dto);
    }

    @Patch(':linkId')
    @Roles(...STAFF)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    update(@Param('organizationId') organizationId: string, @Param('studentId') studentId: string, @Param('linkId') linkId: string, @Body() dto: UpdateGuardianDto, @CurrentUser() user: JwtPayload) {
        return this.service.update(organizationId, user, studentId, linkId, dto);
    }

    @Delete(':linkId')
    @Roles(...STAFF)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    remove(@Param('organizationId') organizationId: string, @Param('studentId') studentId: string, @Param('linkId') linkId: string, @CurrentUser() user: JwtPayload) {
        return this.service.remove(organizationId, user, studentId, linkId);
    }

    @Post(':linkId/reset-password')
    @Roles(...STAFF)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'Ota-ona parolini yangilash' })
    resetPassword(@Param('organizationId') organizationId: string, @Param('studentId') studentId: string, @Param('linkId') linkId: string, @CurrentUser() user: JwtPayload) {
        return this.service.resetPassword(organizationId, user, studentId, linkId);
    }
}

@ApiTags('parent-app')
@ApiBearerAuth()
@Controller('app/parent')
@Roles(UserRole.PARENT)
export class ParentController {
    constructor(private service: GuardiansService) {}

    @Get('children')
    @ApiOperation({ summary: 'Mening farzandlarim' })
    children(@CurrentUser() user: JwtPayload) {
        return this.service.myChildren(user);
    }

    @Get('children/:studentId/attendance')
    attendance(@Param('studentId') studentId: string, @Query() q: ParentAttendanceQueryDto, @CurrentUser() user: JwtPayload) {
        return this.service.childAttendance(user, studentId, q);
    }

    @Get('children/:studentId/grades')
    grades(@Param('studentId') studentId: string, @CurrentUser() user: JwtPayload) {
        return this.service.childGrades(user, studentId);
    }

    @Get('children/:studentId/timetable')
    timetable(@Param('studentId') studentId: string, @CurrentUser() user: JwtPayload) {
        return this.service.childTimetable(user, studentId);
    }

    @Get('children/:studentId/finance')
    finance(@Param('studentId') studentId: string, @CurrentUser() user: JwtPayload) {
        return this.service.childFinance(user, studentId);
    }
}
