import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GuardianRelation } from '@prisma/client';

export class AddGuardianDto {
    @ApiProperty()
    @IsString()
    @MinLength(1)
    @MaxLength(80)
    firstName!: string;
    @ApiProperty()
    @IsString()
    @MinLength(1)
    @MaxLength(80)
    lastName!: string;
    @ApiProperty({ example: '+998901234567' })
    @IsString()
    phone!: string;
    @ApiPropertyOptional({ enum: GuardianRelation })
    @IsOptional()
    @IsEnum(GuardianRelation)
    relation?: GuardianRelation;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isPrimary?: boolean;
}

export class UpdateGuardianDto {
    @ApiPropertyOptional({ enum: GuardianRelation })
    @IsOptional()
    @IsEnum(GuardianRelation)
    relation?: GuardianRelation;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isPrimary?: boolean;
}

export class ParentAttendanceQueryDto {
    @IsOptional()
    @IsString()
    from?: string;
    @IsOptional()
    @IsString()
    to?: string;
}
