import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CoursesService } from './courses.service';
import { CreateCourseDto } from './courses.dto';
import { Roles } from '../common/decorators';
@ApiTags('courses')
@ApiBearerAuth()
@Controller('organizations/:organizationId/courses')
export class CoursesController {
    constructor(private service: CoursesService) { }
    @Post()
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    create(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateCourseDto) {
        return this.service.create(organizationId, dto);
    }
    @Get()
    findAll(
    @Param('organizationId')
    organizationId: string) {
        return this.service.findAll(organizationId);
    }
    @Get(':id')
    findOne(
    @Param('id')
    id: string) {
        return this.service.findOne(id);
    }
}
