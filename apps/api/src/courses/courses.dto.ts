import { IsString, IsNumber, IsOptional, IsArray, ValidateNested, IsInt, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
class ModuleDto {
    @IsString()
    title!: string;
    @IsOptional()
    @IsString()
    titleRu?: string;
    @IsOptional()
    @IsString()
    content?: string;
    @IsOptional()
    @IsString()
    videoUrl?: string;
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    orderIndex?: number;
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    durationMin?: number;
}
export class CreateCourseDto {
    @ApiProperty()
    @IsString()
    name!: string;
    @ApiProperty({ example: 'B' })
    @IsString()
    @MaxLength(16)
    category!: string;
    @ApiProperty()
    @Type(() => Number)
    @IsNumber()
    price!: number;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    theoryHours?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    practicalHours?: number;
    @ApiPropertyOptional({ type: [ModuleDto] })
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => ModuleDto)
    modules?: ModuleDto[];
}
