import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@schoolhub/shared';
import { ExamsService } from './exams.service';
import { CreateExamBatchDto, ScheduleExamDto, UpdateExamDto } from './exams.dto';
import { RequirePermissions, Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';

const EXAM_ROLES = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.REGISTRAR,
    UserRole.CLASS_TEACHER,
] as const;

@ApiTags('exams')
@ApiBearerAuth()
@Controller('organizations/:organizationId/exams')
export class ExamsController {
    constructor(private service: ExamsService) {}

    @Get('summary')
    @Roles(...EXAM_ROLES)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'Imtihonlar qisqacha statistikasi' })
    summary(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('from') from?: string,
        @Query('to') to?: string,
        @Query('groupId') groupId?: string,
        @Query('branchId') branchId?: string,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.summary(organizationId, { from, to, groupId, branchId }, user);
    }

    @Get('candidates')
    @Roles(...EXAM_ROLES)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'Imtihonga yozish uchun o‘quvchilar' })
    candidates(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('groupId') groupId?: string,
        @Query('examType') examType?: string,
        @Query('branchId') branchId?: string,
        @Query('q') q?: string,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.candidates(organizationId, { groupId, examType, branchId, q }, user);
    }

    @Get()
    @Roles(...EXAM_ROLES)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'Imtihon yozuvlari ro‘yxati' })
    list(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('from') from?: string,
        @Query('to') to?: string,
        @Query('groupId') groupId?: string,
        @Query('branchId') branchId?: string,
        @Query('examType') examType?: string,
        @Query('status') status?: string,
        @Query('q') q?: string,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.list(
            organizationId,
            { from, to, groupId, branchId, examType, status, q, page, limit },
            user,
        );
    }

    @Post('schedule')
    @Roles(...EXAM_ROLES)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'Guruh o‘quvchilarini imtihon kuniga yozish + SMS' })
    schedule(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Body() dto: ScheduleExamDto,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.schedule(organizationId, dto, user);
    }

    @Post()
    @Roles(...EXAM_ROLES)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'O‘quvchilarni imtihonga yozish / ketgan deb belgilash' })
    create(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Body() dto: CreateExamBatchDto,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.createBatch(organizationId, dto, user);
    }

    @Patch(':id')
    @Roles(...EXAM_ROLES)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'Imtihon holati / natijasini yangilash' })
    update(
        @Param('organizationId') organizationId: string,
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
        @Body() dto: UpdateExamDto,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.update(organizationId, id, dto, user);
    }

    @Delete(':id')
    @Roles(...EXAM_ROLES)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'Imtihon yozuvini o‘chirish' })
    remove(
        @Param('organizationId') organizationId: string,
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
    ) {
        this.service.assertCanAccessOrg(user, organizationId);
        return this.service.remove(organizationId, id, user);
    }
}
