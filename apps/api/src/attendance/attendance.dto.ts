import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { AttendanceStatus, GradeKind } from '@prisma/client';

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export class AttendanceRecordDto {
    @ApiProperty()
    @IsString()
    studentId!: string;

    @ApiProperty({ enum: AttendanceStatus })
    @IsEnum(AttendanceStatus)
    status!: AttendanceStatus;

    @ApiPropertyOptional({ description: 'Masalan, sababli bo‘lsa — sababi' })
    @IsOptional()
    @IsString()
    @MaxLength(300)
    notes?: string;

    @ApiPropertyOptional({ description: 'Baho 2–5; null — bahoni olib tashlash; berilmasa — o‘zgarmaydi', nullable: true })
    @IsOptional()
    @IsInt()
    @Min(2)
    @Max(5)
    grade?: number | null;

    @ApiPropertyOptional({ enum: GradeKind, description: 'DAILY — kundalik, CONTROL — nazorat ishi' })
    @IsOptional()
    @IsEnum(GradeKind)
    gradeKind?: GradeKind;
}

/** Bitta darsning davomat varag‘ini saqlash: sinf × sana × N-dars. */
export class SaveAttendanceSheetDto {
    @ApiProperty()
    @IsString()
    groupId!: string;

    @ApiProperty({ example: '2026-12-07', description: 'Mahalliy sana (YYYY-MM-DD)' })
    @Matches(DATE_RE, { message: 'Sana YYYY-MM-DD ko‘rinishida bo‘lsin' })
    date!: string;

    @ApiProperty()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(12)
    periodNumber!: number;

    @ApiPropertyOptional({ description: 'Dars mavzusi' })
    @IsOptional()
    @IsString()
    @MaxLength(300)
    topic?: string;

    @ApiProperty({ type: [AttendanceRecordDto] })
    @IsArray()
    @ArrayMaxSize(60)
    @ValidateNested({ each: true })
    @Type(() => AttendanceRecordDto)
    records!: AttendanceRecordDto[];
}
