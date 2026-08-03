import { IsString, IsOptional, IsEnum, IsDateString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LessonType } from '@prisma/client';
export class CreateScheduleDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    groupId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    instructorId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    vehicleId?: string;
    @ApiProperty({ enum: LessonType })
    @IsEnum(LessonType)
    lessonType!: LessonType;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    title?: string;
    @ApiProperty()
    @IsDateString()
    startAt!: string;
    @ApiProperty()
    @IsDateString()
    endAt!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    location?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    route?: string;
}
export class UpdateScheduleDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    instructorId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    vehicleId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    startAt?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    endAt?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    location?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    route?: string;
}
