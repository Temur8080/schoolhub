import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class BillingSettingsDto {
    @ApiPropertyOptional({ description: 'Aka-uka chegirmasi, % (2-farzanddan boshlab)' })
    @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100)
    siblingDiscountPercent?: number;

    @ApiPropertyOptional({ description: 'To‘lov muddati — oyning kuni (1–28)' })
    @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(28)
    invoiceDueDay?: number;

    @ApiPropertyOptional()
    @IsOptional() @IsBoolean()
    billingAutoGenerate?: boolean;
}

export class GenerateInvoicesDto {
    @ApiProperty({ example: '2026-12' })
    @IsString() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
    period!: string;

    @ApiPropertyOptional()
    @IsOptional() @IsString()
    groupId?: string;
}

export class InvoiceListQueryDto {
    @IsOptional() @IsString() period?: string;
    @IsOptional() @IsString() groupId?: string;
    @IsOptional() @IsString() studentId?: string;
    @IsOptional() @IsIn(['UNPAID', 'PARTIAL', 'PAID', 'CANCELLED', 'DEBT']) status?: string;
    @IsOptional() @IsIn(['true', 'false']) overdue?: string;
    @IsOptional() @IsString() search?: string;
    @IsOptional() @IsString() page?: string;
    @IsOptional() @IsString() limit?: string;
}

export class UpdateInvoiceDto {
    @ApiPropertyOptional()
    @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
    discountAmount?: number;

    @ApiPropertyOptional()
    @IsOptional() @IsString() @MaxLength(200)
    discountReason?: string;

    @ApiPropertyOptional()
    @IsOptional() @IsString() @MaxLength(500)
    note?: string;
}

export class CancelInvoiceDto {
    @ApiPropertyOptional()
    @IsOptional() @IsString() @MaxLength(500)
    reason?: string;
}

export class RemindDebtorsDto {
    @ApiPropertyOptional({ description: 'Faqat muddati o‘tganlar (default true)' })
    @IsOptional() @IsBoolean()
    overdueOnly?: boolean;
}
