import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@schoolhub/shared';
import { RequirePermissions, Roles } from '../common/decorators';
import { AcademicsService } from './academics.service';
import {
    CreateAcademicYearDto,
    CreateRoomDto,
    CreateSubjectDto,
    SetClassSubjectsDto,
    UpdateAcademicYearDto,
    UpdateRoomDto,
    UpdateSubjectDto,
} from './academics.dto';

/** O‘quv jarayoni sozlamalarini boshqaradiganlar. */
const ACADEMIC_ADMINS = [UserRole.DIRECTOR, UserRole.HEAD_TEACHER, UserRole.MODERATOR] as const;
/** Ko‘rish: sinf, o‘quvchi yoki jadval bilan ishlaydigan har kim. */
const READ_PERMS = [
    Permission.GROUPS_MANAGE,
    Permission.STUDENTS_MANAGE,
    Permission.SCHEDULE_VIEW,
    Permission.SCHEDULE_MANAGE,
] as const;

@ApiTags('academics')
@ApiBearerAuth()
@Controller('organizations/:organizationId')
export class AcademicsController {
    constructor(private service: AcademicsService) {}

    // ── O‘quv yili ──
    @Get('academic-years')
    @Roles(UserRole.DIRECTOR)
    @RequirePermissions(...READ_PERMS)
    @ApiOperation({ summary: 'O‘quv yillari (choraklari bilan)' })
    listYears(@Param('organizationId') organizationId: string) {
        return this.service.listYears(organizationId);
    }

    @Get('academic-years/current')
    @Roles(UserRole.DIRECTOR)
    @RequirePermissions(...READ_PERMS)
    @ApiOperation({ summary: 'Joriy o‘quv yili' })
    currentYear(@Param('organizationId') organizationId: string) {
        return this.service.currentYear(organizationId);
    }

    @Post('academic-years')
    @Roles(...ACADEMIC_ADMINS)
    @ApiOperation({ summary: 'O‘quv yili yaratish (choraklar berilmasa — 4 ta teng chorak)' })
    createYear(@Param('organizationId') organizationId: string, @Body() dto: CreateAcademicYearDto) {
        return this.service.createYear(organizationId, dto);
    }

    @Patch('academic-years/:id')
    @Roles(...ACADEMIC_ADMINS)
    updateYear(@Param('organizationId') organizationId: string, @Param('id') id: string, @Body() dto: UpdateAcademicYearDto) {
        return this.service.updateYear(organizationId, id, dto);
    }

    @Delete('academic-years/:id')
    @Roles(...ACADEMIC_ADMINS)
    deleteYear(@Param('organizationId') organizationId: string, @Param('id') id: string) {
        return this.service.deleteYear(organizationId, id);
    }

    // ── Fanlar ──
    @Get('subjects')
    @Roles(UserRole.DIRECTOR)
    @RequirePermissions(...READ_PERMS)
    @ApiOperation({ summary: 'Fanlar' })
    listSubjects(@Param('organizationId') organizationId: string, @Query('all') all?: string) {
        return this.service.listSubjects(organizationId, all === '1' || all === 'true');
    }

    @Post('subjects')
    @Roles(...ACADEMIC_ADMINS)
    createSubject(@Param('organizationId') organizationId: string, @Body() dto: CreateSubjectDto) {
        return this.service.createSubject(organizationId, dto);
    }

    @Patch('subjects/:id')
    @Roles(...ACADEMIC_ADMINS)
    updateSubject(@Param('organizationId') organizationId: string, @Param('id') id: string, @Body() dto: UpdateSubjectDto) {
        return this.service.updateSubject(organizationId, id, dto);
    }

    @Delete('subjects/:id')
    @Roles(...ACADEMIC_ADMINS)
    deleteSubject(@Param('organizationId') organizationId: string, @Param('id') id: string) {
        return this.service.deleteSubject(organizationId, id);
    }

    // ── Xonalar ──
    @Get('rooms')
    @Roles(UserRole.DIRECTOR)
    @RequirePermissions(...READ_PERMS)
    @ApiOperation({ summary: 'Xonalar' })
    listRooms(@Param('organizationId') organizationId: string, @Query('branchId') branchId?: string) {
        return this.service.listRooms(organizationId, branchId);
    }

    @Post('rooms')
    @Roles(...ACADEMIC_ADMINS)
    createRoom(@Param('organizationId') organizationId: string, @Body() dto: CreateRoomDto) {
        return this.service.createRoom(organizationId, dto);
    }

    @Patch('rooms/:id')
    @Roles(...ACADEMIC_ADMINS)
    updateRoom(@Param('organizationId') organizationId: string, @Param('id') id: string, @Body() dto: UpdateRoomDto) {
        return this.service.updateRoom(organizationId, id, dto);
    }

    @Delete('rooms/:id')
    @Roles(...ACADEMIC_ADMINS)
    deleteRoom(@Param('organizationId') organizationId: string, @Param('id') id: string) {
        return this.service.deleteRoom(organizationId, id);
    }

    // ── Sinf fanlari ──
    @Get('groups/:groupId/subjects')
    @Roles(UserRole.DIRECTOR)
    @RequirePermissions(...READ_PERMS)
    @ApiOperation({ summary: 'Sinfda o‘qitiladigan fanlar, o‘qituvchi va haftalik soat' })
    listClassSubjects(@Param('organizationId') organizationId: string, @Param('groupId') groupId: string) {
        return this.service.listClassSubjects(organizationId, groupId);
    }

    @Put('groups/:groupId/subjects')
    @Roles(...ACADEMIC_ADMINS)
    @ApiOperation({ summary: 'Sinf fanlarini to‘liq almashtirish' })
    setClassSubjects(@Param('organizationId') organizationId: string, @Param('groupId') groupId: string, @Body() dto: SetClassSubjectsDto) {
        return this.service.setClassSubjects(organizationId, groupId, dto);
    }

    @Get('teaching-staff')
    @Roles(...ACADEMIC_ADMINS)
    @ApiOperation({ summary: 'Fan o‘qita oladigan xodimlar' })
    teacherOptions(@Param('organizationId') organizationId: string) {
        return this.service.teacherOptions(organizationId);
    }
}
