import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@schoolhub/shared';
import { RequirePermissions, Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { PlacementsService } from './placements.service';
import { CreatePlacementsDto } from './placements.dto';

const ACADEMIC_ADMINS = [UserRole.DIRECTOR, UserRole.HEAD_TEACHER, UserRole.MODERATOR] as const;
const READ_PERMS = [
    Permission.GROUPS_MANAGE,
    Permission.STUDENTS_MANAGE,
    Permission.SCHEDULE_VIEW,
    Permission.SCHEDULE_MANAGE,
] as const;

@ApiTags('placements')
@ApiBearerAuth()
@Controller('organizations/:organizationId/placements')
export class PlacementsController {
    constructor(private service: PlacementsService) {}

    @Get()
    @Roles(UserRole.DIRECTOR)
    @RequirePermissions(...READ_PERMS)
    @ApiOperation({ summary: 'Aralash o‘qish: boshqa sinf bilan o‘qiydigan o‘quvchilar (sinf yoki o‘quvchi bo‘yicha)' })
    list(
        @Param('organizationId') organizationId: string,
        @Query('groupId') groupId?: string,
        @Query('studentId') studentId?: string,
    ) {
        return this.service.list(organizationId, { groupId, studentId });
    }

    @Get('suggestions')
    @Roles(UserRole.DIRECTOR)
    @RequirePermissions(...READ_PERMS)
    @ApiOperation({ summary: 'Kamera kuzatuvi: boshqa sinf darsida ko‘ringan, lekin ro‘yxatda yo‘q o‘quvchilar (biriktirish taklifi)' })
    suggestions(
        @Param('organizationId') organizationId: string,
        @Query('groupId') groupId?: string,
        @Query('days') days?: string,
    ) {
        return this.service.suggestions(organizationId, { groupId, days: days ? Number(days) || undefined : undefined });
    }

    @Post()
    @Roles(...ACADEMIC_ADMINS)
    @ApiOperation({ summary: 'O‘quvchi(lar)ni fan bo‘yicha boshqa sinfga joylashtirish (bor bo‘lsa — yangilanadi)' })
    create(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Body() dto: CreatePlacementsDto,
    ) {
        return this.service.create(organizationId, user, dto);
    }

    @Delete(':id')
    @Roles(...ACADEMIC_ADMINS)
    @ApiOperation({ summary: 'Joylashtirishni o‘chirish (o‘quvchi fanni yana o‘z sinfi bilan o‘qiydi)' })
    remove(@Param('organizationId') organizationId: string, @Param('id') id: string) {
        return this.service.remove(organizationId, id);
    }
}
