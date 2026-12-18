import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreatePlacementsDto {
    @ApiProperty({ type: [String], description: 'O‘quvchilar (bir nechtasi birdan)' })
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(200)
    @IsString({ each: true })
    @IsNotEmpty({ each: true })
    @MaxLength(64, { each: true })
    studentIds!: string[];

    @ApiProperty({ description: 'Fan' })
    @IsString()
    @IsNotEmpty()
    @MaxLength(64)
    subjectId!: string;

    @ApiProperty({ description: 'Qaysi sinf bilan o‘qiydi' })
    @IsString()
    @IsNotEmpty()
    @MaxLength(64)
    groupId!: string;

    @ApiPropertyOptional({ description: 'Bo‘sh — fan butunlay shu sinfda. Berilsa — faqat o‘z sinfidagi shu fan darsi vaqtida (masalan, ona tili o‘rniga)' })
    @IsOptional()
    @IsString()
    @MaxLength(64)
    replacesSubjectId?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(300)
    note?: string;
}
