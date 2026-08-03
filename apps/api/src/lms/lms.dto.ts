import { IsString, IsOptional, IsInt, IsBoolean, IsObject, IsArray, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
export class UpdateProgressDto {
    @ApiProperty()
    @IsString()
    moduleId!: string;
    @ApiProperty()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(100)
    progressPct!: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    completed?: boolean;
}
export class SubmitTestDto {
    @ApiProperty({ type: [String] })
    @IsArray()
    @IsString({ each: true })
    questionIds!: string[];
    @ApiProperty()
    @IsObject()
    answers!: Record<string, number>;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    durationSec?: number;
}
