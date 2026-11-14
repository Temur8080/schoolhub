import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ResourceAccessService } from '../common/resource-access.service';
import { JwtPayload } from '../common/current-user.decorator';
import { SubmitTestDto, UpdateProgressDto } from './lms.dto';
@Injectable()
export class LmsService {
    constructor(private prisma: PrismaService, private access: ResourceAccessService) { }
    async getModules(courseId: string, user: JwtPayload) {
        const course = await this.prisma.course.findUnique({ where: { id: courseId }, select: { organizationId: true } });
        if (!course)
            throw new NotFoundException('Kurs topilmadi');
        this.access.assertOrgAccess(user, course.organizationId);
        return this.prisma.courseModule.findMany({
            where: { courseId },
            orderBy: { orderIndex: 'asc' },
        });
    }
    async getStudentProgress(studentId: string, user: JwtPayload) {
        await this.access.assertStudentAccess(user, studentId);
        const progress = await this.prisma.lessonProgress.findMany({
            where: { studentId },
            include: { module: true },
        });
        const total = progress.length;
        const completed = progress.filter((p) => p.completed).length;
        return {
            modules: progress,
            total,
            completed,
            progressPct: total > 0 ? Math.round((completed / total) * 100) : 0,
        };
    }
    async updateProgress(studentId: string, dto: UpdateProgressDto, user: JwtPayload) {
        await this.access.assertStudentAccess(user, studentId);
        return this.prisma.lessonProgress.upsert({
            where: {
                studentId_moduleId: { studentId, moduleId: dto.moduleId },
            },
            create: {
                studentId,
                moduleId: dto.moduleId,
                progressPct: dto.progressPct,
                completed: dto.completed ?? dto.progressPct >= 100,
                completedAt: dto.completed || dto.progressPct >= 100 ? new Date() : null,
            },
            update: {
                progressPct: dto.progressPct,
                completed: dto.completed ?? dto.progressPct >= 100,
                completedAt: dto.completed || dto.progressPct >= 100 ? new Date() : undefined,
            },
        });
    }
    async getQuestions(category?: string, limit = 20, lang = 'uz') {
        const questions = await this.prisma.testQuestion.findMany({
            where: {
                isActive: true,
                ...(category ? { category: category as never } : {}),
            },
            take: limit,
            orderBy: { createdAt: 'asc' },
        });
        return questions.map((q) => ({
            id: q.id,
            topic: q.topic,
            text: lang === 'ru' ? q.textRu || q.textUz : lang === 'en' ? q.textEn || q.textUz : q.textUz,
            options: q.options,
            category: q.category,
        }));
    }
    async submitTest(studentId: string, dto: SubmitTestDto, user: JwtPayload) {
        await this.access.assertStudentAccess(user, studentId);
        const questions = await this.prisma.testQuestion.findMany({
            where: { id: { in: dto.questionIds } },
        });
        let score = 0;
        const answersDetail: Record<string, {
            selected: number;
            correct: number;
            isCorrect: boolean;
        }> = {};
        for (const q of questions) {
            const selected = dto.answers[q.id] ?? -1;
            const isCorrect = selected === q.correctIndex;
            if (isCorrect)
                score++;
            answersDetail[q.id] = { selected, correct: q.correctIndex, isCorrect };
        }
        const total = questions.length;
        const passed = total > 0 && score / total >= 0.86;
        return this.prisma.testAttempt.create({
            data: {
                studentId,
                score,
                total,
                passed,
                durationSec: dto.durationSec,
                answers: answersDetail,
            },
        });
    }
    async getTestHistory(studentId: string, user: JwtPayload) {
        await this.access.assertStudentAccess(user, studentId);
        return this.prisma.testAttempt.findMany({
            where: { studentId },
            orderBy: { completedAt: 'desc' },
            take: 50,
        });
    }
    async getMockExam(category = 'B', count = 20) {
        const questions = await this.prisma.testQuestion.findMany({
            where: { category: category as never, isActive: true },
            take: count,
        });
        if (!questions.length)
            throw new NotFoundException('Test savollari topilmadi');
        return {
            questionIds: questions.map((q) => q.id),
            questions: questions.map((q) => ({
                id: q.id,
                text: q.textUz,
                options: q.options,
                topic: q.topic,
            })),
            timeLimitSec: 1200,
            passThreshold: 0.86,
            standard: 'DYHXX',
        };
    }
    async getDyhxxSimulator(category = 'B') {
        const questions = await this.prisma.testQuestion.findMany({
            where: { category: category as never, isActive: true },
            take: 20,
        });
        return {
            mode: 'DYHXX_SIMULATOR',
            rules: {
                totalQuestions: 20,
                timeLimitSec: 1200,
                maxErrors: 2,
                passThreshold: 0.86,
                description: 'DYHXX standartidagi nazariy imtihon trenejyori',
            },
            questions: questions.map((q) => ({
                id: q.id,
                text: q.textUz,
                options: q.options,
                topic: q.topic,
            })),
        };
    }
    async getVideoLibrary(courseId?: string) {
        return this.prisma.courseModule.findMany({
            where: {
                ...(courseId ? { courseId } : {}),
                contentType: { in: ['VIDEO', 'ANIMATION_3D'] },
            },
            orderBy: { orderIndex: 'asc' },
            include: { course: { select: { name: true, category: true } } },
        });
    }
}
