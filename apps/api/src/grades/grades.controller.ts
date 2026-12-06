import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { GradesService } from './grades.service';
import { SaveFinalGradesDto } from './grades.dto';

const VIEWERS = [
    UserRole.DIRECTOR,
    UserRole.HEAD_TEACHER,
    UserRole.MODERATOR,
    UserRole.REGISTRAR,
    UserRole.ACCOUNTANT,
    UserRole.CLASS_TEACHER,
    UserRole.TEACHER,
] as const;

@ApiTags('grades')
@ApiBearerAuth()
@Controller('organizations/:organizationId/grades')
export class GradesController {
    constructor(private service: GradesService) {}

    @Get('subjects')
    @Roles(...VIEWERS)
    @ApiOperation({ summary: 'Sinf fanlari (baholash uchun)' })
    subjects(@Param('organizationId') organizationId: string, @CurrentUser() user: JwtPayload, @Query('groupId') groupId?: string) {
        return this.service.classSubjects(organizationId, user, groupId);
    }

    @Get('final')
    @Roles(...VIEWERS)
    @ApiOperation({ summary: 'Chorak va yillik baholar (sinf × fan)' })
    final(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('groupId') groupId?: string,
        @Query('subjectId') subjectId?: string,
    ) {
        return this.service.finalSheet(organizationId, user, { groupId, subjectId });
    }

    @Put('final')
    @Roles(UserRole.DIRECTOR, UserRole.HEAD_TEACHER, UserRole.MODERATOR, UserRole.CLASS_TEACHER, UserRole.TEACHER)
    @ApiOperation({ summary: 'Chorak / yillik bahoni saqlash (fan o‘qituvchisi yoki rahbariyat)' })
    saveFinal(@Param('organizationId') organizationId: string, @CurrentUser() user: JwtPayload, @Body() dto: SaveFinalGradesDto) {
        return this.service.saveFinal(organizationId, user, dto);
    }
}

@ApiTags('grades')
@ApiBearerAuth()
@Controller()
export class StudentGradesController {
    constructor(private service: GradesService) {}

    @Get('grades/student/:studentId')
    @Roles(...VIEWERS, UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘quvchi baholari (joriy o‘quv yili)' })
    student(@Param('studentId') studentId: string, @CurrentUser() user: JwtPayload) {
        return this.service.studentGrades(studentId, user);
    }

    @Get('app/grades')
    @ApiOperation({ summary: 'Mobil: o‘quvchining o‘z baholari' })
    mine(@CurrentUser() user: JwtPayload) {
        return this.service.mine(user);
    }
}
