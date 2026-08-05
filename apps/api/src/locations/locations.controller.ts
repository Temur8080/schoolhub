import { Body, Controller, Get, Param, Post, Res, Sse, } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags, } from '@nestjs/swagger';
import type { Response } from 'express';
import { Observable } from 'rxjs';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { LocationsService } from './locations.service';
import { ConfirmNearbyDto, SetStudentLocationSharingDto, StudentLocationDto, } from './locations.dto';
@ApiTags('locations')
@ApiBearerAuth()
@Controller('app')
export class LocationsController {
    constructor(private service: LocationsService) { }
    @Get('student/location-sharing')
    @Roles(UserRole.STUDENT)
    getSharing(
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getStudentSharing(user);
    }
    @Post('student/location-sharing')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘quvchi GPS majburiy — joylashuv ulashishni yoqish' })
    setSharing(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: SetStudentLocationSharingDto) {
        return this.service.setStudentSharing(user, dto);
    }
    @Get('student/lesson-tracking')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Dars oynasida GPS kuzatuv kerakmi' })
    lessonTracking(
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getStudentLessonTracking(user);
    }
    @Post('student/location')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘quvchining so‘nggi telefon GPS joylashuvi' })
    updateLocation(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: StudentLocationDto) {
        return this.service.updateStudentLocation(user, dto);
    }
    @Get('instructor/live-lesson')
    @Roles(UserRole.INSTRUCTOR, UserRole.DIRECTOR, UserRole.MODERATOR)
    @ApiOperation({ summary: 'Instruktor: joriy dars o‘quvchilari + GPS' })
    async instructorLiveLesson(
    @CurrentUser()
    user: JwtPayload, 
    @Res({ passthrough: true })
    response: Response) {
        response.setHeader('Cache-Control', 'private, no-store');
        return this.service.getInstructorLiveLesson(user);
    }
    @Post('instructor/live-lesson/confirm-nearby')
    @Roles(UserRole.INSTRUCTOR, UserRole.DIRECTOR, UserRole.MODERATOR)
    @ApiOperation({ summary: 'Yaqin o‘quvchilarni davomatga belgilash' })
    confirmNearby(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: ConfirmNearbyDto) {
        return this.service.confirmNearbyStudents(user, dto);
    }
    @Sse('instructor/live-lesson/stream')
    @Roles(UserRole.INSTRUCTOR, UserRole.DIRECTOR, UserRole.MODERATOR)
    @ApiOperation({ summary: 'Instruktor dars GPS real-time (SSE)' })
    instructorLiveStream(
    @CurrentUser()
    user: JwtPayload): Observable<{
        data: string;
    }> {
        return this.service.getInstructorLiveStream(user);
    }
    @Get('group-leader/live-students')
    @Roles(UserRole.GROUP_LEADER)
    @ApiOperation({ summary: 'Rahbarning o‘z guruhlaridagi o‘quvchilar xaritasi' })
    async liveStudents(
    @CurrentUser()
    user: JwtPayload, 
    @Res({ passthrough: true })
    response: Response) {
        response.setHeader('Cache-Control', 'private, no-store');
        return this.service.getLeaderLiveStudents(user);
    }
    @Get('group-leader/today')
    @Roles(UserRole.GROUP_LEADER)
    @ApiOperation({
        summary: 'Guruh rahbari: ish vaqti, darslar, kelgan/kelmagan',
    })
    async leaderToday(
    @CurrentUser()
    user: JwtPayload, 
    @Res({ passthrough: true })
    response: Response) {
        response.setHeader('Cache-Control', 'private, no-store');
        return this.service.getLeaderToday(user);
    }
    @Get('group-leader/students/:studentId/finance')
    @Roles(UserRole.GROUP_LEADER)
    @ApiOperation({
        summary: 'Guruh rahbari: o‘quvchi qarzdorligi va to‘lovlar tarixi',
    })
    async leaderStudentFinance(
    @CurrentUser()
    user: JwtPayload, 
    @Param('studentId')
    studentId: string, 
    @Res({ passthrough: true })
    response: Response) {
        response.setHeader('Cache-Control', 'private, no-store');
        return this.service.getLeaderStudentFinance(user, studentId);
    }
}
