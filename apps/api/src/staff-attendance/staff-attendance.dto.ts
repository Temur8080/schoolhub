import { IsString, IsOptional, IsInt, IsNumber, IsBoolean, IsEnum, Min, Max, MaxLength, } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StaffCheckType, StaffVerifyMethod } from '@prisma/client';
export class CreateStaffWorkScheduleDto {
    @ApiProperty()
    @IsString()
    userId!: string;
    @ApiProperty({ description: '0=Yak, 1=Dush, ... 6=Shan' })
    @IsInt()
    @Min(0)
    @Max(6)
    dayOfWeek!: number;
    @ApiProperty({ example: '09:00' })
    @IsString()
    startTime!: string;
    @ApiProperty({ example: '18:00' })
    @IsString()
    endTime!: string;
    @ApiProperty({ example: 'Asosiy ofis' })
    @IsString()
    locationName!: string;
    @ApiProperty({ example: 41.3194 })
    @IsNumber()
    locationLat!: number;
    @ApiProperty({ example: 61.0742 })
    @IsNumber()
    locationLng!: number;
    @ApiPropertyOptional({ default: 10 })
    @IsOptional()
    @IsInt()
    @Min(5)
    @Max(100)
    radiusMeters?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
}
export class UpdateStaffWorkScheduleDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(6)
    dayOfWeek?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    startTime?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    endTime?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    locationName?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsNumber()
    locationLat?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsNumber()
    locationLng?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsInt()
    @Min(5)
    @Max(100)
    radiusMeters?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}
export class ApplyOfficeLocationDto {
    @ApiProperty({ example: 'Asosiy ofis' })
    @IsString()
    locationName!: string;
    @ApiProperty({ example: 41.3194 })
    @IsNumber()
    locationLat!: number;
    @ApiProperty({ example: 61.0742 })
    @IsNumber()
    locationLng!: number;
    @ApiPropertyOptional({ default: 10 })
    @IsOptional()
    @IsInt()
    @Min(5)
    @Max(100)
    radiusMeters?: number;
}
export class StaffCheckDto {
    @ApiProperty()
    @IsString()
    scheduleId!: string;
    @ApiProperty({ enum: StaffCheckType })
    @IsEnum(StaffCheckType)
    checkType!: StaffCheckType;
    @ApiProperty()
    @IsNumber()
    gpsLat!: number;
    @ApiProperty()
    @IsNumber()
    gpsLng!: number;
    @ApiPropertyOptional({ description: 'GPS aniqligi (metr)' })
    @IsOptional()
    @IsNumber()
    accuracyMeters?: number;
    @ApiProperty({ description: 'Soxta joylashuv ilovasi aniqlanganmi' })
    @IsBoolean()
    isMocked!: boolean;
    @ApiProperty({ enum: StaffVerifyMethod, description: 'Tasdiqlash usuli' })
    @IsEnum(StaffVerifyMethod)
    verifyMethod!: StaffVerifyMethod;
    @ApiPropertyOptional({ description: 'Parol (verifyMethod=PASSWORD bo\'lsa)' })
    @IsOptional()
    @IsString()
    password?: string;
    @ApiPropertyOptional({ description: 'Selfie (base64 JPEG)' })
    @IsOptional()
    @IsString()
    @MaxLength(2000000)
    photoBase64?: string;
}
export class AdminStaffCheckDto {
    @ApiProperty()
    @IsString()
    userId!: string;
    @ApiProperty({ enum: StaffCheckType })
    @IsEnum(StaffCheckType)
    checkType!: StaffCheckType;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    scheduleId?: string;
    @ApiPropertyOptional({ example: '2026-07-03', description: 'Sana (YYYY-MM-DD), default bugun' })
    @IsOptional()
    @IsString()
    date?: string;
}
