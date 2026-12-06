import { IsString, IsOptional, IsInt, IsNumber, IsDateString, IsBoolean, Max, Min, MaxLength, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { MAX_GROUP_SIZE } from '@schoolhub/shared';
export class CreateGroupDto {
    @ApiPropertyOptional({ description: 'Berilmasa — sinf darajasi va harfidan ("5-A")' })
    @IsOptional()
    @IsString()
    @MaxLength(60)
    name?: string;
    @ApiPropertyOptional({ example: 5, description: 'Sinf darajasi (1–11)' })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(11)
    gradeLevel?: number;
    @ApiPropertyOptional({ example: 'A', description: 'Sinf harfi' })
    @IsOptional()
    @IsString()
    @MaxLength(4)
    letter?: string;
    @ApiPropertyOptional({ description: 'O‘quv yili ID (berilmasa — joriy o‘quv yili)' })
    @IsOptional()
    @IsString()
    academicYearId?: string;
    @ApiPropertyOptional({ description: 'Sinf xonasi ID' })
    @IsOptional()
    @IsString()
    roomId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional({ description: 'Sinf rahbari ID' })
    @IsOptional()
    @IsString()
    leaderId?: string;
    @ApiPropertyOptional({ maximum: MAX_GROUP_SIZE })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(MAX_GROUP_SIZE)
    maxStudents?: number;
    @ApiPropertyOptional({ description: 'Oylik to‘lov (so‘m)' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    monthlyFee?: number;
    @ApiPropertyOptional({ example: '2026-09-02', description: 'Berilmasa — o‘quv yili boshlanishi' })
    @IsOptional()
    @IsDateString()
    startDate?: string;
    @ApiPropertyOptional({ example: '2027-05-25', description: 'Berilmasa — o‘quv yili tugashi' })
    @IsOptional()
    @IsDateString()
    endDate?: string;
}
export class UpdateGroupDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(60)
    name?: string;
    @ApiPropertyOptional({ example: 5, description: 'Sinf darajasi (1–11)' })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(11)
    gradeLevel?: number;
    @ApiPropertyOptional({ example: 'A', description: 'Sinf harfi' })
    @IsOptional()
    @IsString()
    @MaxLength(4)
    letter?: string;
    @ApiPropertyOptional({ description: 'O‘quv yili ID (berilmasa — joriy o‘quv yili)' })
    @IsOptional()
    @IsString()
    academicYearId?: string;
    @ApiPropertyOptional({ description: 'Sinf xonasi ID' })
    @IsOptional()
    @IsString()
    roomId?: string;

    @ApiPropertyOptional({ description: 'Sinf rahbari ID' })
    @IsOptional()
    @IsString()
    leaderId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Max(MAX_GROUP_SIZE)
    maxStudents?: number;
    @ApiPropertyOptional({ description: 'Oylik to‘lov (so‘m)', nullable: true })
    @IsOptional()
    @ValidateIf((_, v) => v !== null)
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    monthlyFee?: number | null;
    @ApiPropertyOptional({ description: 'false = tugatilgan / nofaol' })
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
    @ApiPropertyOptional({ example: '2026-09-01' })
    @IsOptional()
    @IsDateString()
    startDate?: string;
    @ApiPropertyOptional({ example: '2026-12-31' })
    @IsOptional()
    @IsDateString()
    endDate?: string;
}

