import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { GroupsService } from './groups.service';
import { CreateGroupDto, ExamReminderDto, UpdateGroupDto } from './groups.dto';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
@ApiTags('groups')
@ApiBearerAuth()
@Controller('organizations/:organizationId/groups')
export class GroupsController {
    constructor(private service: GroupsService) { }
    @Post()
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.HEAD_TEACHER)
    @ApiOperation({ summary: 'Sinf yaratish' })
    create(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateGroupDto) {
        return this.service.create(organizationId, dto);
    }
    @Get()
    findAll(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string,
    @Query('status')
    status?: string,
    @Query('kind')
    kind?: string,
    @Query('fields')
    fields?: string) {
        return this.service.findAll(organizationId, user, branchId, status, kind, fields);
    }
    @Get('leader-candidates')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.HEAD_TEACHER)
    leaderCandidates(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string) {
        return this.service.leaderCandidates(organizationId, user, branchId);
    }
    @Get('teacher-candidates')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.HEAD_TEACHER)
    teacherCandidates(
    @Param('organizationId')
    organizationId: string,
    @CurrentUser()
    user: JwtPayload,
    @Query('branchId')
    branchId?: string) {
        return this.service.teacherCandidates(organizationId, user, branchId);
    }
    @Get(':id/exam-progress')
    @Roles(
        UserRole.SUPER_ADMIN,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.REGISTRAR,
        UserRole.CLASS_TEACHER,
        UserRole.DRIVER,
        UserRole.TEACHER,
    )
    @ApiOperation({ summary: 'Sinf imtihon progressi (nazariy / maydon / yo‘l)' })
    examProgress(
        @Param('organizationId') organizationId: string,
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.getExamProgress(organizationId, id, user);
    }

    @Post(':id/exam-reminder')
    @Roles(
        UserRole.SUPER_ADMIN,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.REGISTRAR,
        UserRole.CLASS_TEACHER,
    )
    @ApiOperation({ summary: 'Sinf o‘quvchilariga imtihon SMS eslatmasi' })
    examReminder(
        @Param('organizationId') organizationId: string,
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
        @Body() dto: ExamReminderDto,
    ) {
        return this.service.sendExamReminder(organizationId, id, dto, user);
    }

    @Get(':id')
    findOne(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.findOne(id, organizationId, user);
    }
    @Patch(':id')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.HEAD_TEACHER)
    update(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string, 
    @Body()
    dto: UpdateGroupDto) {
        return this.service.update(organizationId, id, dto);
    }
    @Post(':id/confirm')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.HEAD_TEACHER)
    @ApiOperation({ summary: 'Sinfni tasdiqlash — o‘quvchilarga qabul SMS' })
    confirm(
    @Param('organizationId')
    organizationId: string,
    @Param('id')
    id: string,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.confirm(organizationId, id, user);
    }
    @Delete(':id')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.HEAD_TEACHER)
    @ApiOperation({ summary: 'Sinfni o\'chirish' })
    remove(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string) {
        return this.service.remove(organizationId, id);
    }
    @Delete(':id/students/:studentId')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.CLASS_TEACHER)
    removeStudent(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    groupId: string, 
    @Param('studentId')
    studentId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.removeStudent(organizationId, groupId, studentId, user);
    }
}
