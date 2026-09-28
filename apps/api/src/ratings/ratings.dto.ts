import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
    ArrayMinSize,
    IsArray,
    IsBoolean,
    IsInt,
    IsOptional,
    IsString,
    Max,
    MaxLength,
    Min,
} from 'class-validator';

export class SubmitStaffRatingDto {
    @ApiProperty({ minimum: 1, maximum: 10 })
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(10)
    rating!: number;

    @ApiPropertyOptional({ maxLength: 500 })
    @IsOptional()
    @IsString()
    @MaxLength(500)
    comment?: string;
}

export class NotifyStudentsDto {
    @ApiProperty({ maxLength: 80 })
    @IsString()
    @MaxLength(80)
    title!: string;

    @ApiProperty({ maxLength: 1000 })
    @IsString()
    @MaxLength(1000)
    body!: string;

    @ApiPropertyOptional({ type: [String] })
    @IsOptional()
    @IsArray()
    @ArrayMinSize(1)
    @IsString({ each: true })
    studentIds?: string[];

    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    all?: boolean;

    @ApiPropertyOptional({ description: 'Guruhdagi barcha o‘quvchilar' })
    @IsOptional()
    @IsString()
    groupId?: string;

    /** Ilova ichidagi bildirishnoma (default: true) */
    @ApiPropertyOptional({ default: true })
    @IsOptional()
    @IsBoolean()
    sendInApp?: boolean;

    /** SMS (default: false) */
    @ApiPropertyOptional({ default: false })
    @IsOptional()
    @IsBoolean()
    sendSms?: boolean;
}
