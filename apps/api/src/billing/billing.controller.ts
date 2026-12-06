import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@schoolhub/shared';
import { RequirePermissions, Roles } from '../common/decorators';
import { NotificationsService } from '../notifications/notifications.service';
import { BillingService, currentPeriod } from './billing.service';
import {
    BillingSettingsDto, CancelInvoiceDto, GenerateInvoicesDto, InvoiceListQueryDto, RemindDebtorsDto, UpdateInvoiceDto,
} from './billing.dto';

const FINANCE = [UserRole.ACCOUNTANT, UserRole.DIRECTOR, UserRole.MODERATOR] as const;
const FINANCE_VIEW = [...FINANCE, UserRole.REGISTRAR] as const;

@ApiTags('billing')
@ApiBearerAuth()
@Controller('organizations/:organizationId/billing')
export class BillingController {
    constructor(private service: BillingService, private notifications: NotificationsService) {}

    @Get('settings')
    @Roles(...FINANCE_VIEW)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    getSettings(@Param('organizationId') organizationId: string) {
        return this.service.getSettings(organizationId);
    }

    @Patch('settings')
    @Roles(UserRole.DIRECTOR, UserRole.ACCOUNTANT)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: 'Aka-uka chegirmasi, to‘lov muddati, avtomatik hisob' })
    updateSettings(@Param('organizationId') organizationId: string, @Body() dto: BillingSettingsDto) {
        return this.service.updateSettings(organizationId, dto);
    }

    @Post('generate')
    @Roles(...FINANCE)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: 'Oy uchun hisoblarni yaratish (idempotent)' })
    generate(@Param('organizationId') organizationId: string, @Body() dto: GenerateInvoicesDto) {
        return this.service.generate(organizationId, dto.period, dto.groupId);
    }

    @Get('overview')
    @Roles(...FINANCE_VIEW)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: 'Oy bo‘yicha sinflar kesimi' })
    overview(
        @Param('organizationId') organizationId: string,
        @Query('period') period?: string,
        @Query('branchId') branchId?: string,
    ) {
        return this.service.overview(organizationId, period || currentPeriod(), branchId || undefined);
    }

    @Get('invoices')
    @Roles(...FINANCE_VIEW)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    list(@Param('organizationId') organizationId: string, @Query() q: InvoiceListQueryDto) {
        return this.service.list(organizationId, q);
    }

    @Get('students/:studentId')
    @Roles(...FINANCE_VIEW, UserRole.CLASS_TEACHER)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    student(@Param('organizationId') organizationId: string, @Param('studentId') studentId: string) {
        return this.service.studentSummary(organizationId, studentId);
    }

    @Patch('invoices/:id')
    @Roles(...FINANCE)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: 'Chegirma / izoh' })
    update(@Param('organizationId') organizationId: string, @Param('id') id: string, @Body() dto: UpdateInvoiceDto) {
        return this.service.updateInvoice(organizationId, id, dto);
    }

    @Post('invoices/:id/cancel')
    @Roles(...FINANCE)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    cancel(@Param('organizationId') organizationId: string, @Param('id') id: string, @Body() dto: CancelInvoiceDto) {
        return this.service.cancel(organizationId, id, dto.reason);
    }

    @Post('reminders')
    @Roles(...FINANCE)
    @RequirePermissions(Permission.PAYMENTS_MANAGE)
    @ApiOperation({ summary: 'Qarzdorlarga SMS eslatma (asosiy vasiy, bo‘lmasa o‘quvchi)' })
    remind(@Param('organizationId') organizationId: string, @Body() dto: RemindDebtorsDto) {
        return this.notifications.sendPaymentDueReminders(organizationId, { overdueOnly: dto.overdueOnly !== false });
    }
}
