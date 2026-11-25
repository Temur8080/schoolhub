import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

export class SetWalkInHourlyPriceDto {
    @ApiProperty({ example: 'B' })
    @IsString()
    @MinLength(1)
    @MaxLength(10)
    category!: string;

    @ApiPropertyOptional({ example: 'hourly', enum: ['hourly', 'lap'], description: 'hourly = soatlik, lap = 1 krug' })
    @IsOptional()
    @IsIn(['hourly', 'lap'])
    unit?: 'hourly' | 'lap';

    @ApiPropertyOptional({ example: 50000, description: 'null yoki 0 = o‘chirish' })
    @IsOptional()
    @Type(() => Number)
    @Min(0)
    price?: number | null;
}

export class CheckoutWalkInDto {
    @ApiProperty({ example: 'Karimov Sardor' })
    @IsString()
    @MinLength(2)
    @MaxLength(120)
    customerName!: string;

    @ApiPropertyOptional({ example: '+998901234567' })
    @IsOptional()
    @IsString()
    @MaxLength(32)
    customerPhone?: string;

    @ApiProperty({ example: 'B' })
    @IsString()
    @MinLength(1)
    @MaxLength(10)
    category!: string;

    @ApiPropertyOptional({ example: 'HOURLY', enum: ['HOURLY', 'LAP'], description: 'HOURLY = soat, LAP = maydon krugi' })
    @IsOptional()
    @IsIn(['HOURLY', 'LAP'])
    billingMode?: 'HOURLY' | 'LAP';

    @ApiProperty({ example: 60, description: 'Jadval davomiyligi (daqiqa). Narx soatlik rejimda shundan hisoblanadi.' })
    @Type(() => Number)
    @IsInt()
    @Min(15)
    @Max(480)
    durationMinutes!: number;

    @ApiPropertyOptional({ example: 1, description: 'Maydonni necha marta aylanib kelish (faqat LAP)' })
    @ValidateIf((o: CheckoutWalkInDto) => o.billingMode === 'LAP')
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(50)
    laps?: number;

    @ApiProperty()
    @IsUUID()
    instructorId!: string;

    @ApiPropertyOptional({ description: 'Ixtiyoriy — ba’zan faqat instruktor' })
    @IsOptional()
    @IsUUID()
    vehicleId?: string | null;

    @ApiPropertyOptional()
    @IsOptional()
    @IsUUID()
    practiceAreaId?: string | null;

    @ApiPropertyOptional({ description: 'Boshlanish vaqti ISO; bo‘sh bo‘lsa hozir' })
    @IsOptional()
    @IsString()
    startAt?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsUUID()
    branchId?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(500)
    notes?: string;

    @ApiPropertyOptional({
        enum: ['CASH', 'CLICK', 'PAYNET'],
        description: 'CASH = naqd (darhol to‘langan), PAYNET = Paynet orqali (darhol to‘langan), CLICK = QR orqali to‘lov',
    })
    @IsOptional()
    @IsIn(['CASH', 'CLICK', 'PAYNET'])
    paymentMethod?: 'CASH' | 'CLICK' | 'PAYNET';

    @ApiPropertyOptional({ description: 'Qo‘lda summa (so‘m) — faqat Direktor/Moderator. Berilsa narx jadvali o‘rniga ishlatiladi.' })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1000)
    @Max(100_000_000)
    amount?: number;
}

export class UpdateWalkInDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MinLength(2)
    @MaxLength(120)
    customerName?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(32)
    customerPhone?: string | null;

    @ApiPropertyOptional()
    @IsOptional()
    @IsUUID()
    instructorId?: string;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @IsUUID()
    vehicleId?: string | null;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @IsUUID()
    practiceAreaId?: string | null;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    startAt?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(15)
    @Max(480)
    durationMinutes?: number;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(500)
    notes?: string | null;
}
