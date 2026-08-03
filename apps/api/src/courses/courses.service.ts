import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCourseDto } from './courses.dto';
@Injectable()
export class CoursesService {
    constructor(private prisma: PrismaService) { }
    async create(organizationId: string, dto: CreateCourseDto) {
        return this.prisma.course.create({
            data: {
                ...dto,
                organizationId,
                modules: dto.modules?.length
                    ? { create: dto.modules }
                    : undefined,
            },
            include: { modules: true },
        });
    }
    async findAll(organizationId: string) {
        return this.prisma.course.findMany({
            where: { organizationId, isActive: true },
            include: { modules: { orderBy: { orderIndex: 'asc' } }, _count: { select: { groups: true } } },
        });
    }
    async findOne(id: string) {
        return this.prisma.course.findUnique({
            where: { id },
            include: { modules: { orderBy: { orderIndex: 'asc' } } },
        });
    }
}
