import { IsString, IsOptional, IsEnum, IsInt, IsNumber, IsBoolean, Max, Min, MaxLength, Matches, IsDateString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { VehicleServiceKind, VehicleStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';

const CATEGORY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9+/\-]{0,15}$/;

export class CreateVehicleDto {
    @ApiProperty()
    @IsString()
    plateNumber!: string;
    @ApiProperty({ example: 'B' })
    @IsString()
    @MaxLength(16)
    @Matches(CATEGORY_PATTERN, { message: 'Kategoriya noto‘g‘ri formatda' })
    category!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    brand?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    model?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    year?: number;
    @ApiPropertyOptional({ default: 3, minimum: 1, maximum: 8 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(8)
    studentCapacity?: number;
    @ApiPropertyOptional({ description: 'Biriktiriladigan instruktor/hodim ID' })
    @IsOptional()
    @IsString()
    assignedInstructorId?: string;
    @ApiPropertyOptional({ description: 'Default marshrut ID' })
    @IsOptional()
    @IsString()
    defaultRouteId?: string;
}
export class UpdateVehicleDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    plateNumber?: string;
    @ApiPropertyOptional({ example: 'B' })
    @IsOptional()
    @IsString()
    @MaxLength(16)
    @Matches(CATEGORY_PATTERN, { message: 'Kategoriya noto‘g‘ri formatda' })
    category?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    brand?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    model?: string;
    @ApiPropertyOptional({ enum: VehicleStatus })
    @IsOptional()
    @IsEnum(VehicleStatus)
    status?: VehicleStatus;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    assignedInstructorId?: string | null;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    defaultRouteId?: string | null;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    fuelLevel?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    mileage?: number;
    @ApiPropertyOptional({ minimum: 1, maximum: 8 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(8)
    studentCapacity?: number;
    @ApiPropertyOptional({ description: 'Har necha km da yoqilg‘i quyish (null = o‘chirish)', nullable: true })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(50000)
    fuelRefillIntervalKm?: number | null;
}
export class UpdateVehicleFuelRefillDto {
    @ApiPropertyOptional({ description: 'Har necha km da yoqilg‘i quyish. null yoki 0 = o‘chirish', nullable: true })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(50000)
    intervalKm?: number | null;
}
export class AddLicenseCategoryDto {
    @ApiProperty({ example: 'BC' })
    @IsString()
    @MaxLength(16)
    @Matches(CATEGORY_PATTERN, { message: 'Kategoriya noto‘g‘ri formatda (masalan: B, A1, BC)' })
    category!: string;
}

export class SetLicenseCategoryPriceDto {
    @ApiProperty({ example: 'B' })
    @IsString()
    @MaxLength(16)
    @Matches(CATEGORY_PATTERN, { message: 'Kategoriya noto‘g‘ri formatda (masalan: B, A1, BC)' })
    category!: string;

    @ApiProperty({ example: 3500000, description: 'Kurs narxi (so‘m). 0 yoki null — narxni olib tashlash' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    price?: number | null;
}

export class CreateVehicleServiceRecordDto {
    @ApiProperty({ enum: VehicleServiceKind })
    @IsEnum(VehicleServiceKind)
    kind!: VehicleServiceKind;
    @ApiProperty({ example: 'Yoqilg‘i quyildi' })
    @IsString()
    @MaxLength(200)
    title!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(2000)
    description?: string;
    @ApiPropertyOptional({ description: 'Xarajat (so‘m)' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    cost?: number;
    @ApiPropertyOptional({ description: 'Yoqilg‘i litr yoki prepaid metan m³' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    liters?: number;
    @ApiPropertyOptional({ description: 'Odometr (km)' })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    odometerKm?: number;
    @ApiPropertyOptional({ description: 'Bak holati % (0–100)' })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(100)
    fuelLevel?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    performedAt?: string;
    @ApiPropertyOptional({ description: 'Oldindan to‘langan metandan ayirish' })
    @IsOptional()
    @Transform(({ value }) => value === true || value === 'true' || value === 1 || value === '1')
    @IsBoolean()
    usePrepaid?: boolean;
}
