import { IsString, IsOptional, IsEnum, IsBoolean, IsEmail } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
export class CreateUserDto {
    @ApiProperty()
    @IsString()
    phone!: string;
    @ApiProperty()
    @IsString()
    firstName!: string;
    @ApiProperty()
    @IsString()
    lastName!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    middleName?: string;
    @ApiProperty({ enum: UserRole })
    @IsEnum(UserRole)
    role!: UserRole;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsEmail()
    email?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    password?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    pinfl?: string;
}
export class UpdateUserDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    firstName?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    lastName?: string;
    @ApiPropertyOptional({ enum: UserRole })
    @IsOptional()
    @IsEnum(UserRole)
    role?: UserRole;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
}
