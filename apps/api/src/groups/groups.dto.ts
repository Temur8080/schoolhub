import { IsString, IsOptional, IsInt, IsArray, IsDateString, IsBoolean, IsEnum, Max, Min, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { GroupKind, OfficialExamType } from '@prisma/client';
import { MAX_GROUP_SIZE } from '@avtomaktab/shared';
export class CreateGroupDto {
    @ApiProperty()
    @IsString()
    name!: string;
    @ApiProperty({ example: 'B' })
    @IsString()
    @MaxLength(16)
    category!: string;
    @ApiPropertyOptional({ enum: GroupKind, default: GroupKind.STANDARD, description: 'STANDARD | RETRAINING (qayta tayyorlash)' })
    @IsOptional()
    @IsEnum(GroupKind)
    kind?: GroupKind;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    courseId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    theoryTeacherId?: string;
    @ApiPropertyOptional({ description: 'Guruh rahbari ID' })
    @IsOptional()
    @IsString()
    leaderId?: string;
    @ApiPropertyOptional({ type: [String] })
    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    instructorIds?: string[];
    @ApiPropertyOptional({ maximum: MAX_GROUP_SIZE })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(MAX_GROUP_SIZE)
    maxStudents?: number;
    @ApiProperty({ example: '2026-09-01' })
    @IsDateString()
    startDate!: string;
    @ApiProperty({ example: '2026-12-31' })
    @IsDateString()
    endDate!: string;
}
export class UpdateGroupDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    name?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    theoryTeacherId?: string;
    @ApiPropertyOptional({ description: 'Guruh rahbari ID' })
    @IsOptional()
    @IsString()
    leaderId?: string;
    @ApiPropertyOptional({ type: [String] })
    @IsOptional()
    @IsArray()
    instructorIds?: string[];
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Max(MAX_GROUP_SIZE)
    maxStudents?: number;
    @ApiPropertyOptional({ description: 'false = tugatilgan / nofaol' })
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
    @ApiPropertyOptional({ example: '2026-09-01' })
    @IsOptional()
    @IsDateString()
    startDate?: string;
    @ApiPropertyOptional({ example: '2026-12-31' })
    @IsOptional()
    @IsDateString()
    endDate?: string;
}

export class ExamReminderDto {
    @ApiProperty({ enum: OfficialExamType, description: 'Nazariy / Amaliy' })
    @IsEnum(OfficialExamType)
    examType!: OfficialExamType;

    @ApiPropertyOptional({ description: 'Imtihon sanasi (YYYY-MM-DD)' })
    @IsOptional()
    @IsDateString()
    examinedAt?: string;

    @ApiPropertyOptional({ description: 'Maxsus matn (bo‘sh bo‘lsa avtomatik)' })
    @IsOptional()
    @IsString()
    @MaxLength(480)
    message?: string;

    @ApiPropertyOptional({
        description: 'true = faqat shu turda hali o‘tmaganlar (default)',
        default: true,
    })
    @IsOptional()
    @IsBoolean()
    onlyNotPassed?: boolean;
}
