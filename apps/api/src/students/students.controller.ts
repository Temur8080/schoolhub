import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseInterceptors, UploadedFile, Res, StreamableFile, } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { StudentsService } from './students.service';
import { CreateStudentDto, UpdateStudentDto, EnrollStudentDto, UploadDocumentDto, SetStudentCredentialsDto, } from './students.dto';
import { UpdateStudentRequestStatusDto } from './student-requests.dto';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import type { Response } from 'express';
@ApiTags('students')
@ApiBearerAuth()
@Controller('organizations/:organizationId/students')
export class StudentsController {
    constructor(private service: StudentsService) { }
    @Get('requests/inbox')
    @Roles(UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.MODERATOR)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'O‘quvchi arizalari (admin)' })
    listRequests(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.listOrgRequests(organizationId, user);
    }
    @Patch('requests/:requestId')
    @Roles(UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.MODERATOR)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'Ariza holatini yangilash' })
    updateRequest(
    @Param('organizationId')
    organizationId: string, 
    @Param('requestId')
    requestId: string, 
    @Body()
    dto: UpdateStudentRequestStatusDto) {
        return this.service.updateRequestStatus(organizationId, requestId, dto);
    }
    @Post()
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER)
    @ApiOperation({ summary: 'Yangi o\'quvchi (lead) yaratish' })
    create(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateStudentDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.create(organizationId, dto, user);
    }
    @Get()
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'O\'quvchilar ro\'yxati' })
    findAll(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('status')
    status?: string, 
    @Query('groupId')
    groupId?: string, 
    @Query('branchId')
    branchId?: string, 
    @Query('q')
    q?: string,
    @Query('page')
    page?: string, 
    @Query('limit')
    limit?: string) {
        return this.service.findAll(organizationId, user, {
            status,
            groupId,
            branchId,
            q,
            page: Number(page) || 1,
            limit: Number(limit) || 20,
        });
    }
    @Get(':id')
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    findOne(
    @Param('id')
    id: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.findOne(id, user);
    }
    @Patch(':id')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER)
    update(
    @Param('id')
    id: string, 
    @Body()
    dto: UpdateStudentDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.update(id, dto, user);
    }
    @Delete(':id')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'O\'quvchini o\'chirish (chiqarib yuborish)' })
    remove(
    @Param('id')
    id: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.remove(id, user);
    }
    @Post(':id/enroll')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER)
    @ApiOperation({ summary: 'Guruhga biriktirish' })
    enroll(
    @Param('id')
    id: string, 
    @Body()
    dto: EnrollStudentDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.enroll(id, dto, user);
    }
    @Post(':id/credentials')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'O\'quvchi mobil login/parol' })
    setCredentials(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string, 
    @Body()
    dto: SetStudentCredentialsDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.setCredentials(organizationId, id, dto, user);
    }
    @Post(':id/credentials/regenerate')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'Guruh asosida login/parolni yaratish yoki ko‘rsatish' })
    regenerateCredentials(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.regenerateCredentials(organizationId, id, user);
    }
    @Post(':id/documents')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER)
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiConsumes('multipart/form-data')
    @UseInterceptors(FileInterceptor('file', {
        limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    }))
    @ApiOperation({ summary: 'Hujjat yuklash' })
    addDocument(
    @Param('id')
    id: string, 
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: UploadDocumentDto, 
    @UploadedFile()
    file: Express.Multer.File | undefined, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.addDocument(id, dto, file, user, organizationId);
    }
    @Get(':id/documents/:documentId/content')
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'O‘quvchi hujjatini himoyalangan ko‘rish' })
    async documentContent(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string, 
    @Param('documentId')
    documentId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Res({ passthrough: true })
    response: Response) {
        const content = await this.service.getDocumentContent(id, documentId, user, organizationId);
        response.setHeader('Cache-Control', 'private, no-store');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(content.fileName)}`);
        return new StreamableFile(content.buffer, { type: content.mimeType });
    }
}
