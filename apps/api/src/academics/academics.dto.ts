import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
    IsArray,
    IsBoolean,
    IsDateString,
    IsEnum,
    IsInt,
    IsOptional,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
    MinLength,
    ValidateNested,
} from 'class-validator';
import { RoomKind } from '@prisma/client';

export class TermInputDto {
    @ApiProperty({ example: '1-chorak' })
    @IsString()
    @MinLength(1)
    @MaxLength(40)
    name!: string;
    @ApiProperty({ example: '2026-09-02' })
    @IsDateString()
    startDate!: string;
    @ApiProperty({ example: '2026-11-01' })
    @IsDateString()
    endDate!: string;
}

export class CreateAcademicYearDto {
    @ApiProperty({ example: '2026–2027' })
    @IsString()
    @MinLength(2)
    @MaxLength(40)
    name!: string;
    @ApiProperty({ example: '2026-09-02' })
    @IsDateString()
    startDate!: string;
    @ApiProperty({ example: '2027-05-25' })
    @IsDateString()
    endDate!: string;
    @ApiPropertyOptional({ description: 'Joriy o‘quv yili qilish (boshqalari joriy bo‘lmay qoladi)' })
    @IsOptional()
    @IsBoolean()
    isCurrent?: boolean;
    @ApiPropertyOptional({ type: [TermInputDto], description: 'Choraklar. Berilmasa — teng 4 chorak avtomatik' })
    @IsOptional()
    @IsArray()
    @ArrayMaxSize(6)
    @ValidateNested({ each: true })
    @Type(() => TermInputDto)
    terms?: TermInputDto[];
}

export class UpdateAcademicYearDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MinLength(2)
    @MaxLength(40)
    name?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    startDate?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    endDate?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isCurrent?: boolean;
    @ApiPropertyOptional({ type: [TermInputDto], description: 'Berilsa — choraklar ro‘yxati to‘liq almashtiriladi' })
    @IsOptional()
    @IsArray()
    @ArrayMaxSize(6)
    @ValidateNested({ each: true })
    @Type(() => TermInputDto)
    terms?: TermInputDto[];
}

export class CreateSubjectDto {
    @ApiProperty({ example: 'Matematika' })
    @IsString()
    @MinLength(1)
    @MaxLength(80)
    name!: string;
    @ApiPropertyOptional({ example: 'Mat' })
    @IsOptional()
    @IsString()
    @MaxLength(12)
    shortName?: string;
    @ApiPropertyOptional({ example: '#2563eb' })
    @IsOptional()
    @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Rang #RRGGBB ko‘rinishida bo‘lsin' })
    color?: string;
}

export class UpdateSubjectDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(80)
    name?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(12)
    shortName?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Rang #RRGGBB ko‘rinishida bo‘lsin' })
    color?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}

export class RoomEquipmentItemDto {
    @ApiProperty({ example: 'Parta' })
    @IsString()
    @MinLength(1)
    @MaxLength(80)
    name!: string;
    @ApiProperty({ example: 15 })
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(9999)
    qty!: number;
}

export class RoomEquipmentDto {
    @ApiPropertyOptional({ type: [RoomEquipmentItemDto] })
    @IsOptional()
    @IsArray()
    @ArrayMaxSize(60)
    @ValidateNested({ each: true })
    @Type(() => RoomEquipmentItemDto)
    items?: RoomEquipmentItemDto[];
}

export class CreateRoomDto {
    @ApiProperty({ example: '204-xona' })
    @IsString()
    @MinLength(1)
    @MaxLength(60)
    name!: string;
    @ApiPropertyOptional({ example: 30 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(500)
    capacity?: number;
    @ApiPropertyOptional({ enum: RoomKind })
    @IsOptional()
    @IsEnum(RoomKind)
    kind?: RoomKind;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional({ description: 'Kamera ID (bo‘sh satr — kamerasiz)' })
    @IsOptional()
    @IsString()
    cameraId?: string;
    @ApiPropertyOptional({ description: 'Mas’ul xodim ID (bo‘sh satr — tanlanmagan)' })
    @IsOptional()
    @IsString()
    responsibleStaffId?: string;
    @ApiPropertyOptional({ type: RoomEquipmentDto })
    @IsOptional()
    @ValidateNested()
    @Type(() => RoomEquipmentDto)
    equipment?: RoomEquipmentDto;
}

export class UpdateRoomDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(60)
    name?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(500)
    capacity?: number;
    @ApiPropertyOptional({ enum: RoomKind })
    @IsOptional()
    @IsEnum(RoomKind)
    kind?: RoomKind;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
    @ApiPropertyOptional({ description: 'Kamera ID (bo‘sh satr — kamerasiz)' })
    @IsOptional()
    @IsString()
    cameraId?: string;
    @ApiPropertyOptional({ description: 'Mas’ul xodim ID (bo‘sh satr — tanlanmagan)' })
    @IsOptional()
    @IsString()
    responsibleStaffId?: string;
    @ApiPropertyOptional({ type: RoomEquipmentDto })
    @IsOptional()
    @ValidateNested()
    @Type(() => RoomEquipmentDto)
    equipment?: RoomEquipmentDto;
}

export class ClassSubjectInputDto {
    @ApiProperty()
    @IsString()
    subjectId!: string;
    @ApiPropertyOptional({ description: 'O‘qituvchi (TEACHER / sinf rahbari / o‘rinbosar)' })
    @IsOptional()
    @IsString()
    teacherId?: string;
    @ApiPropertyOptional({ example: 4 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(20)
    hoursPerWeek?: number;
}

export class SetClassSubjectsDto {
    @ApiProperty({ type: [ClassSubjectInputDto] })
    @IsArray()
    @ArrayMaxSize(40)
    @ValidateNested({ each: true })
    @Type(() => ClassSubjectInputDto)
    subjects!: ClassSubjectInputDto[];
}
