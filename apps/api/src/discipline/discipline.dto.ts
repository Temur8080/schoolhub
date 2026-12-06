import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class IssueDisciplineDto {
    @ApiProperty({ enum: ['WARNING', 'PENALTY'] })
    @IsIn(['WARNING', 'PENALTY'])
    kind!: 'WARNING' | 'PENALTY';

    @ApiPropertyOptional({ minimum: 1, maximum: 3 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(3)
    points?: number;

    @ApiProperty({ maxLength: 500 })
    @IsString()
    @MaxLength(500)
    reason!: string;
}

export class RevokeDisciplineDto {
    @ApiProperty({ maxLength: 500 })
    @IsString()
    @MaxLength(500)
    reason!: string;
}
