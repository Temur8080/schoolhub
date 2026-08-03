import { IsString, IsOptional, IsEnum, IsInt, Max, Min, MaxLength, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { VehicleStatus } from '@prisma/client';
import { Type } from 'class-transformer';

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
}
export class AddLicenseCategoryDto {
    @ApiProperty({ example: 'BC' })
    @IsString()
    @MaxLength(16)
    @Matches(CATEGORY_PATTERN, { message: 'Kategoriya noto‘g‘ri formatda (masalan: B, A1, BC)' })
    category!: string;
}
