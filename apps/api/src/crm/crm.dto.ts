import { IsString, IsOptional, IsNumber, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
export class CreateLeadDto {
    @ApiProperty()
    @IsString()
    firstName!: string;
    @ApiProperty()
    @IsString()
    lastName!: string;
    @ApiProperty()
    @IsString()
    phone!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    source?: string;
    @ApiPropertyOptional({ example: 'B' })
    @IsOptional()
    @IsString()
    @MaxLength(16)
    category?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    notes?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    assignedToId?: string;
}
export class ConvertLeadDto {
    @ApiPropertyOptional({ example: 'B' })
    @IsOptional()
    @IsString()
    @MaxLength(16)
    category?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    totalFee?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    groupId?: string;
}
export class UpdateLeadDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    firstName?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    lastName?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    phone?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    source?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    notes?: string;
}
