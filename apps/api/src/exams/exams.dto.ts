import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
    ArrayMinSize,
    IsArray,
    IsBoolean,
    IsDateString,
    IsEnum,
    IsNumber,
    IsOptional,
    IsString,
    Matches,
    Max,
    Min,
    MaxLength,
} from 'class-validator';
import { OfficialExamStatus, OfficialExamType } from '@prisma/client';

/** Seed/demo ID lar ham (masalan 00000000-0000-0000-0000-…) */
const UUID_LIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class CreateExamBatchDto {
    @ApiProperty({ type: [String], description: 'O‘quvchi ID lari' })
    @IsArray()
    @ArrayMinSize(1)
    @IsString({ each: true })
    @Matches(UUID_LIKE, { each: true, message: 'each value in studentIds must be a UUID' })
    studentIds!: string[];

    @ApiProperty({ enum: OfficialExamType })
    @IsEnum(OfficialExamType)
    examType!: OfficialExamType;

    @ApiPropertyOptional({ enum: OfficialExamStatus, default: OfficialExamStatus.ATTENDED })
    @IsOptional()
    @IsEnum(OfficialExamStatus)
    status?: OfficialExamStatus;

    @ApiPropertyOptional({ description: 'Imtihon sanasi (ISO yoki YYYY-MM-DD)' })
    @IsOptional()
    @IsDateString()
    examinedAt?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(500)
    notes?: string;
}

/** Guruh + o‘quvchilar + kun: imtihonga yozish (3 tur PLANNED) + SMS */
export class ScheduleExamDto {
    @ApiProperty({ type: [String] })
    @IsArray()
    @ArrayMinSize(1)
    @IsString({ each: true })
    @Matches(UUID_LIKE, { each: true, message: 'each value in studentIds must be a UUID' })
    studentIds!: string[];

    @ApiProperty({ description: 'Imtihon kuni (YYYY-MM-DD)' })
    @IsDateString()
    examinedAt!: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @Matches(UUID_LIKE, { message: 'groupId must be a UUID' })
    groupId?: string;

    @ApiPropertyOptional({ description: 'SMS yuborish (default true)' })
    @IsOptional()
    @IsBoolean()
    sendSms?: boolean;

    @ApiPropertyOptional({ description: 'SMS matni (ixtiyoriy; Eskiz shabloniga mos)' })
    @IsOptional()
    @IsString()
    @MaxLength(500)
    message?: string;
}

export class UpdateExamDto {
    @ApiPropertyOptional({ enum: OfficialExamStatus })
    @IsOptional()
    @IsEnum(OfficialExamStatus)
    status?: OfficialExamStatus;

    @ApiPropertyOptional({ enum: OfficialExamType })
    @IsOptional()
    @IsEnum(OfficialExamType)
    examType?: OfficialExamType;

    @ApiPropertyOptional()
    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(100)
    score?: number | null;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(120)
    protocolNo?: string | null;

    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    examinedAt?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(500)
    notes?: string | null;

    @ApiPropertyOptional({ description: 'Barcha 3 tur PASSED bo‘lsa bitirish' })
    @IsOptional()
    @IsBoolean()
    graduateIfComplete?: boolean;
}
