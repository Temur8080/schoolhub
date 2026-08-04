import { IsString, IsOptional, IsInt, IsArray, IsDateString, IsBoolean, Max, Min, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { MAX_GROUP_SIZE } from '@avtomaktab/shared';
export class CreateGroupDto {
    @ApiProperty()
    @IsString()
    name!: string;
    @ApiProperty({ example: 'B' })
    @IsString()
    @MaxLength(16)
    category!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    courseId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    theoryTeacherId?: string;
    @ApiPropertyOptional({ description: 'Guruh rahbari ID' })
    @IsOptional()
    @IsString()
    leaderId?: string;
    @ApiPropertyOptional({ type: [String] })
    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    instructorIds?: string[];
    @ApiPropertyOptional({ maximum: MAX_GROUP_SIZE })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(MAX_GROUP_SIZE)
    maxStudents?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    startDate?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    endDate?: string;
}
export class UpdateGroupDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    name?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    theoryTeacherId?: string;
    @ApiPropertyOptional({ description: 'Guruh rahbari ID' })
    @IsOptional()
    @IsString()
    leaderId?: string;
    @ApiPropertyOptional({ type: [String] })
    @IsOptional()
    @IsArray()
    instructorIds?: string[];
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Max(MAX_GROUP_SIZE)
    maxStudents?: number;
    @ApiPropertyOptional({ description: 'false = tugatilgan / nofaol' })
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}
