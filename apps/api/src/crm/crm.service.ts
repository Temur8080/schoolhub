import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLeadDto, ConvertLeadDto, UpdateLeadDto } from './crm.dto';
import { normalizePhone } from '@avtomaktab/shared';
@Injectable()
export class CrmService {
    constructor(private prisma: PrismaService) { }
    async createLead(organizationId: string, dto: CreateLeadDto) {
        return this.prisma.crmLead.create({
            data: {
                ...dto,
                phone: normalizePhone(dto.phone),
                organizationId,
            },
        });
    }
    async ingestSocialLead(params: {
        organizationId: string;
        firstName: string;
        lastName: string;
        phone: string;
        source: 'telegram' | 'instagram';
        externalId: string;
        notes?: string;
    }) {
        const phone = normalizePhone(params.phone);
        const existingByExt = await this.prisma.crmLead.findFirst({
            where: {
                organizationId: params.organizationId,
                source: params.source,
                externalId: params.externalId,
            },
        });
        if (existingByExt) {
            return { lead: existingByExt, duplicate: true as const };
        }
        const recentSamePhone = await this.prisma.crmLead.findFirst({
            where: {
                organizationId: params.organizationId,
                phone,
                status: 'LEAD',
                createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
            },
            orderBy: { createdAt: 'desc' },
        });
        if (recentSamePhone) {
            const notes = [recentSamePhone.notes, params.notes]
                .filter(Boolean)
                .join('\n');
            const lead = await this.prisma.crmLead.update({
                where: { id: recentSamePhone.id },
                data: {
                    notes: notes || recentSamePhone.notes,
                },
            });
            return { lead, duplicate: true as const };
        }
        const lead = await this.prisma.crmLead.create({
            data: {
                organizationId: params.organizationId,
                firstName: params.firstName.trim() || 'Lead',
                lastName: params.lastName.trim() || '—',
                phone,
                source: params.source,
                externalId: params.externalId,
                notes: params.notes,
                status: 'LEAD',
            },
        });
        return { lead, duplicate: false as const };
    }
    async findLeads(organizationId: string, status?: string) {
        return this.prisma.crmLead.findMany({
            where: {
                organizationId,
                ...(status ? { status: status as never } : {}),
            },
            include: {
                assignedTo: { select: { id: true, firstName: true, lastName: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
    }
    async updateLead(id: string, dto: UpdateLeadDto) {
        const lead = await this.prisma.crmLead.findUnique({ where: { id } });
        if (!lead)
            throw new NotFoundException('Ariza topilmadi');
        return this.prisma.crmLead.update({
            where: { id },
            data: {
                ...dto,
                ...(dto.phone ? { phone: normalizePhone(dto.phone) } : {}),
            },
        });
    }
    async deleteLead(id: string) {
        const lead = await this.prisma.crmLead.findUnique({ where: { id } });
        if (!lead)
            throw new NotFoundException('Ariza topilmadi');
        return this.prisma.crmLead.delete({ where: { id } });
    }
    async convertToStudent(leadId: string, dto: ConvertLeadDto) {
        const lead = await this.prisma.crmLead.findUnique({ where: { id: leadId } });
        if (!lead)
            throw new NotFoundException('Ariza topilmadi');
        const student = await this.prisma.student.create({
            data: {
                organizationId: lead.organizationId,
                firstName: lead.firstName,
                lastName: lead.lastName,
                phone: lead.phone,
                category: dto.category ?? lead.category ?? 'B',
                status: 'ENROLLED',
                enrolledAt: new Date(),
                totalFee: dto.totalFee ?? 0,
                branchId: dto.branchId,
                groupId: dto.groupId,
            },
        });
        await this.prisma.crmLead.update({
            where: { id: leadId },
            data: { status: 'ENROLLED', convertedStudentId: student.id },
        });
        return student;
    }
    async getPipelineStats(organizationId: string) {
        const [leads, enrolled, active, graduated] = await Promise.all([
            this.prisma.crmLead.count({ where: { organizationId, status: 'LEAD' } }),
            this.prisma.student.count({ where: { organizationId, status: 'ENROLLED' } }),
            this.prisma.student.count({ where: { organizationId, status: 'ACTIVE' } }),
            this.prisma.student.count({ where: { organizationId, status: 'GRADUATED' } }),
        ]);
        return { leads, enrolled, active, graduated, conversionRate: leads > 0 ? Math.round((enrolled / leads) * 100) : 0 };
    }
}
