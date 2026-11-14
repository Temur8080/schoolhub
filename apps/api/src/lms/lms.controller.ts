import { Controller, Get, Post, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { LmsService } from './lms.service';
import { SubmitTestDto, UpdateProgressDto } from './lms.dto';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
@ApiTags('lms')
@ApiBearerAuth()
@Controller('lms')
export class LmsController {
    constructor(private service: LmsService) { }
    @Get('courses/:courseId/modules')
    @ApiOperation({ summary: 'Kurs modullari' })
    getModules(
    @Param('courseId')
    courseId: string,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getModules(courseId, user);
    }
    @Get('students/:studentId/progress')
    @Roles(UserRole.STUDENT, UserRole.DIRECTOR, UserRole.THEORY_TEACHER, UserRole.REGISTRAR)
    getProgress(
    @Param('studentId')
    studentId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getStudentProgress(studentId, user);
    }
    @Post('students/:studentId/progress')
    @Roles(UserRole.STUDENT)
    updateProgress(
    @Param('studentId')
    studentId: string, 
    @Body()
    dto: UpdateProgressDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.updateProgress(studentId, dto, user);
    }
    @Get('questions')
    @Roles(UserRole.STUDENT, UserRole.THEORY_TEACHER, UserRole.DIRECTOR, UserRole.INSTRUCTOR)
    @ApiOperation({ summary: 'YHQ test savollari' })
    getQuestions(
    @Query('category')
    category?: string, 
    @Query('limit')
    limit?: string, 
    @Query('lang')
    lang?: string) {
        return this.service.getQuestions(category, Number(limit) || 20, lang || 'uz');
    }
    @Get('mock-exam')
    @Roles(UserRole.STUDENT, UserRole.THEORY_TEACHER, UserRole.DIRECTOR)
    @ApiOperation({ summary: 'Mock imtihon' })
    getMockExam(
    @Query('category')
    category?: string, 
    @Query('count')
    count?: string) {
        return this.service.getMockExam(category || 'B', Number(count) || 20);
    }
    @Post('students/:studentId/test')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Test topshirish' })
    submitTest(
    @Param('studentId')
    studentId: string, 
    @Body()
    dto: SubmitTestDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.submitTest(studentId, dto, user);
    }
    @Get('students/:studentId/test-history')
    @Roles(UserRole.STUDENT, UserRole.DIRECTOR, UserRole.THEORY_TEACHER)
    getTestHistory(
    @Param('studentId')
    studentId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getTestHistory(studentId, user);
    }
    @Get('dyhxx-simulator')
    @Roles(UserRole.STUDENT, UserRole.THEORY_TEACHER, UserRole.DIRECTOR)
    @ApiOperation({ summary: 'DYHXX imtihon trenejyori' })
    getDyhxxSimulator(
    @Query('category')
    category?: string) {
        return this.service.getDyhxxSimulator(category || 'B');
    }
    @Get('video-library')
    @Roles(UserRole.STUDENT, UserRole.THEORY_TEACHER, UserRole.DIRECTOR)
    @ApiOperation({ summary: 'Video va 3D YHQ darslari' })
    getVideoLibrary(
    @Query('courseId')
    courseId?: string) {
        return this.service.getVideoLibrary(courseId);
    }
}
