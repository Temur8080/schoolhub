import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Matches, Max, Min, ValidateNested } from 'class-validator';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class LessonPeriodInputDto {
    @ApiProperty({ example: '08:30' })
    @Matches(HHMM, { message: 'Vaqt HH:mm ko‘rinishida bo‘lsin' })
    startTime!: string;
    @ApiProperty({ example: '09:15' })
    @Matches(HHMM, { message: 'Vaqt HH:mm ko‘rinishida bo‘lsin' })
    endTime!: string;
}

export class SetLessonPeriodsDto {
    @ApiProperty({ type: [LessonPeriodInputDto], description: 'Tartib bo‘yicha: 1-dars, 2-dars, …' })
    @IsArray()
    @ArrayMaxSize(12)
    @ValidateNested({ each: true })
    @Type(() => LessonPeriodInputDto)
    periods!: LessonPeriodInputDto[];
}

export class CreateTimetableEntryDto {
    @ApiProperty()
    @IsString()
    groupId!: string;
    @ApiProperty({ description: '1 = dushanba … 6 = shanba' })
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(6)
    dayOfWeek!: number;
    @ApiProperty({ description: 'Nechanchi dars (1…)' })
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(12)
    periodNumber!: number;
    @ApiProperty({ description: 'Sinf fanlaridan biri' })
    @IsString()
    subjectId!: string;
    @ApiPropertyOptional({ description: 'Berilmasa — sinf fanidagi o‘qituvchi; "" — o‘qituvchisiz' })
    @IsOptional()
    @IsString()
    teacherId?: string;
    @ApiPropertyOptional({ description: 'Berilmasa — sinf xonasi; "" — xonasiz' })
    @IsOptional()
    @IsString()
    roomId?: string;
}

export class UpdateTimetableEntryDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    subjectId?: string;
    @ApiPropertyOptional({ description: '"" — o‘qituvchisiz' })
    @IsOptional()
    @IsString()
    teacherId?: string;
    @ApiPropertyOptional({ description: '"" — xonasiz' })
    @IsOptional()
    @IsString()
    roomId?: string;
}
