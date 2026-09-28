import { IsString, IsOptional, IsNumber, MaxLength, IsIn } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

const CRM_LEAD_STATUSES = [
    'LEAD',
    'CONTACTED',
    'QUALIFIED',
    'ENROLLED',
    'LOST',
    // aliases accepted by API
    'NEW',
    'CONVERTED',
    'REJECTED',
] as const;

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
    @ApiPropertyOptional({ enum: CRM_LEAD_STATUSES })
    @IsOptional()
    @IsString()
    @IsIn([...CRM_LEAD_STATUSES])
    status?: string;
}
