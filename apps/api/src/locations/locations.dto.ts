import { ArrayMinSize, IsArray, IsBoolean, IsDateString, IsNumber, IsOptional, IsString, Max, Min, } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
export class SetStudentLocationSharingDto {
    @ApiProperty()
    @IsBoolean()
    enabled!: boolean;
}
export class StudentLocationDto {
    @ApiProperty({ minimum: -90, maximum: 90 })
    @Type(() => Number)
    @IsNumber()
    @Min(-90)
    @Max(90)
    lat!: number;
    @ApiProperty({ minimum: -180, maximum: 180 })
    @Type(() => Number)
    @IsNumber()
    @Min(-180)
    @Max(180)
    lng!: number;
    @ApiPropertyOptional({ minimum: 0, maximum: 5000 })
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    @Max(5000)
    accuracyMeters?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    recordedAt?: string;
    @ApiPropertyOptional({ default: false })
    @IsOptional()
    @IsBoolean()
    isMocked?: boolean;
}
export class ConfirmNearbyDto {
    @ApiPropertyOptional({ type: [String], description: 'Bo‘sh bo‘lsa — barcha yaqin o‘quvchilar' })
    @IsOptional()
    @IsArray()
    @ArrayMinSize(1)
    @IsString({ each: true })
    studentIds?: string[];
}
