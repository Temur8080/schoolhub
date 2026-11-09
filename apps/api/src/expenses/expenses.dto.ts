import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExpenseCategory, ExpensePaymentMethod } from '@prisma/client';
import { IsDateString, IsEnum, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, ValidateIf } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateExpenseDto {
    @ApiProperty({ enum: ExpenseCategory })
    @IsEnum(ExpenseCategory)
    category!: ExpenseCategory;

    @ApiProperty()
    @IsString()
    @MaxLength(200)
    title!: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(2000)
    description?: string;

    @ApiProperty({ example: 150000 })
    @Type(() => Number)
    @IsNumber()
    @Min(0.01)
    amount!: number;

    @ApiPropertyOptional({ enum: ExpensePaymentMethod })
    @IsOptional()
    @IsEnum(ExpensePaymentMethod)
    paymentMethod?: ExpensePaymentMethod;

    @ApiPropertyOptional({ description: 'ISO date' })
    @IsOptional()
    @IsDateString()
    spentAt?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsUUID()
    branchId?: string;

    @ApiPropertyOptional({ description: 'Metan oldindan to‘lov hajmi (m³)' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 3 })
    @Min(0.001)
    quantityM3?: number;

    @ApiPropertyOptional({ description: 'Metan quyish shaxobchasi' })
    @IsOptional()
    @IsUUID()
    fuelLocationId?: string;
}

export class UpdateExpenseDto {
    @ApiPropertyOptional({ enum: ExpenseCategory })
    @IsOptional()
    @IsEnum(ExpenseCategory)
    category?: ExpenseCategory;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(200)
    title?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(2000)
    description?: string | null;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0.01)
    amount?: number;

    @ApiPropertyOptional({ enum: ExpensePaymentMethod })
    @IsOptional()
    @IsEnum(ExpensePaymentMethod)
    paymentMethod?: ExpensePaymentMethod;

    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    spentAt?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsUUID()
    branchId?: string | null;

    @ApiPropertyOptional({ description: 'Metan oldindan to‘lov hajmi (m³); null — lotni olib tashlash' })
    @IsOptional()
    @ValidateIf((_, v) => v !== null)
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 3 })
    @Min(0.001)
    quantityM3?: number | null;

    @ApiPropertyOptional()
    @IsOptional()
    @ValidateIf((_, v) => v !== null)
    @IsUUID()
    fuelLocationId?: string | null;
}
