import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class SendContractDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(200)
    title?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(20000)
    body?: string;
}

export class SendGroupContractDto extends SendContractDto {
    @ApiPropertyOptional({ type: [String], description: 'Bo‘sh bo‘lsa — guruhdagi barcha o‘quvchilar' })
    @IsOptional()
    @IsArray()
    @ArrayMinSize(1)
    @IsString({ each: true })
    studentIds?: string[];
}

export class RespondContractDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(1000)
    note?: string;
}

export class SignContractDto {
    @ApiProperty({ description: 'PNG imzo (base64 yoki data URL)' })
    @IsString()
    @MaxLength(550000)
    signaturePng!: string;

    @ApiProperty({ description: 'Chap chet, 0–1' })
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    @Max(1)
    x!: number;

    @ApiProperty({ description: 'Yuqori chet, 0–1' })
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    @Max(1)
    y!: number;

    @ApiProperty()
    @Type(() => Number)
    @IsNumber()
    @Min(0.05)
    @Max(0.8)
    width!: number;

    @ApiProperty()
    @Type(() => Number)
    @IsNumber()
    @Min(0.03)
    @Max(0.5)
    height!: number;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(1)
    page?: number;
}
