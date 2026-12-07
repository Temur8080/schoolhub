import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateLeadDto {
    @ApiProperty({ enum: ['order', 'contact'] })
    @IsIn(['order', 'contact'])
    kind!: 'order' | 'contact';

    @ApiProperty()
    @IsString()
    @MaxLength(120)
    name!: string;

    @ApiProperty()
    @IsString()
    @MaxLength(40)
    phone!: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(160)
    company?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(20)
    branches?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(20)
    students?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(2000)
    message?: string;

    /** Honeypot: botlar to‘ldiradi, odam ko‘rmaydi. */
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(200)
    website?: string;
}
