import { IsString, IsNumber, IsOptional, IsInt, IsDateString, IsIn } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentProvider } from '@prisma/client';
import { Type } from 'class-transformer';
const ONLINE_INITIATE = [
    PaymentProvider.CLICK,
    PaymentProvider.PAYME,
    PaymentProvider.UZUM,
    PaymentProvider.UZUM_NASIYA,
] as const;
export class CreatePaymentDto {
    @ApiProperty()
    @IsString()
    studentId!: string;
    @ApiProperty()
    @Type(() => Number)
    @IsNumber()
    amount!: number;
    @ApiProperty({ enum: PaymentProvider })
    @IsIn(Object.values(PaymentProvider))
    provider!: PaymentProvider;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    description?: string;
    /** Naqd/karta uchun to‘langan sana (ISO yoki YYYY-MM-DD) */
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    paidAt?: string;
}
export class InitiateStudentPaymentDto {
    @ApiProperty({ enum: ONLINE_INITIATE })
    @IsIn([...ONLINE_INITIATE])
    provider!: PaymentProvider;
    @ApiPropertyOptional({ description: 'Bo‘sh qoldirilsa — to‘liq qarz' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    amount?: number;
    @ApiPropertyOptional({ description: 'Uzum Nasiya muddati (oy)' })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    nasiyaPeriodMonths?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    description?: string;
}
export class CreateInstallmentPlanDto {
    @ApiProperty()
    @IsString()
    studentId!: string;
    @ApiProperty()
    @Type(() => Number)
    @IsNumber()
    totalAmount!: number;
    @ApiProperty()
    @Type(() => Number)
    @IsInt()
    installments!: number;
    @ApiProperty()
    @IsDateString()
    startDate!: string;
}
