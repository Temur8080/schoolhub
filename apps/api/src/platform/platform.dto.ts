import { IsString, IsOptional, IsArray, IsBoolean, IsEnum, IsNumber, Min, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
export class CreateBranchItemDto {
    @ApiProperty({ example: 'Jonboy MCHJ' })
    @IsString()
    name!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    address?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    phone?: string;
}
export class CreateRegionDto {
    @ApiProperty({ example: 'Toshkent viloyati' })
    @IsString()
    name!: string;
    @ApiProperty({ example: 'TAS' })
    @IsString()
    code!: string;
}
export class CreateDistrictDto {
    @ApiProperty()
    @IsString()
    name!: string;
}
export class CreateOrgWithDirectorDto {
    @ApiProperty()
    @IsString()
    name!: string;
    @ApiProperty()
    @IsString()
    slug!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    regionId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    districtId?: string;
    @ApiPropertyOptional({ description: 'Tuman nomi (qo‘lda yoziladi; regionId bilan birga)' })
    @IsOptional()
    @IsString()
    districtName?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    phone?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    address?: string;
    @ApiProperty({ description: 'Direktor telefoni' })
    @IsString()
    directorPhone!: string;
    @ApiProperty()
    @IsString()
    directorFirstName!: string;
    @ApiProperty()
    @IsString()
    directorLastName!: string;
    @ApiPropertyOptional({ description: 'Direktor panel login (bo\'sh bo\'lsa slug-admin)' })
    @IsOptional()
    @IsString()
    directorLogin?: string;
    @ApiProperty({ description: 'Direktor paroli (min 6)' })
    @IsString()
    @MinLength(6)
    directorPassword!: string;
    @ApiPropertyOptional({ enum: Permission, isArray: true })
    @IsOptional()
    @IsArray()
    lockedPermissions?: Permission[];
    @ApiPropertyOptional({
        description: 'Filiallar ro\'yxati (bo\'sh bo\'lsa — Asosiy filial yaratiladi)',
        type: [CreateBranchItemDto],
    })
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => CreateBranchItemDto)
    branches?: CreateBranchItemDto[];
}
export class LockOrgPermissionsDto {
    @ApiProperty({ enum: Permission, isArray: true })
    @IsArray()
    lockedPermissions!: Permission[];
}
export class AssignDirectorDto {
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
    @IsBoolean()
    isAccessLocked?: boolean;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    login?: string;
    @ApiPropertyOptional({ description: 'Yangi parol (min 6)' })
    @IsOptional()
    @IsString()
    @MinLength(6)
    password?: string;
}
export class SetUserCredentialsDto {
    @ApiProperty()
    @IsString()
    login!: string;
    @ApiProperty()
    @IsString()
    @MinLength(6)
    password!: string;
}
export class CreateStaffDto {
    @ApiProperty()
    @IsString()
    @MinLength(2)
    firstName!: string;
    @ApiProperty()
    @IsString()
    @MinLength(2)
    lastName!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    phone?: string;
    @ApiProperty({ enum: UserRole })
    @IsEnum(UserRole)
    role!: UserRole;
    @ApiPropertyOptional({ description: 'Lavozim' })
    @IsOptional()
    @IsString()
    position?: string;
    @ApiPropertyOptional({ enum: Permission, isArray: true })
    @IsOptional()
    @IsArray()
    permissions?: Permission[];
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiProperty({ description: 'Mobil/panel login' })
    @IsString()
    login!: string;
    @ApiProperty({ description: 'Parol (min 6)' })
    @IsString()
    @MinLength(6)
    password!: string;
    @ApiPropertyOptional({ default: true })
    @IsOptional()
    @IsBoolean()
    authAllowPassword?: boolean;
    @ApiPropertyOptional({ default: false })
    @IsOptional()
    @IsBoolean()
    authAllowFingerprint?: boolean;
    @ApiPropertyOptional({ default: false })
    @IsOptional()
    @IsBoolean()
    authAllowFaceId?: boolean;
}
export class UpdateStaffDto {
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
    middleName?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    phone?: string;
    @ApiPropertyOptional({ enum: UserRole })
    @IsOptional()
    @IsEnum(UserRole)
    role?: UserRole;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    position?: string;
    @ApiPropertyOptional({ enum: Permission, isArray: true })
    @IsOptional()
    @IsArray()
    permissions?: Permission[];
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isAccessLocked?: boolean;
    @ApiPropertyOptional({ description: 'Keldi/ketdi uchun barmoq izi ruxsati (Android; iPhone da Face ID qoladi)' })
    @IsOptional()
    @IsBoolean()
    authAllowFingerprint?: boolean;
    @ApiPropertyOptional({ minLength: 6 })
    @IsOptional()
    @IsString()
    @MinLength(6)
    password?: string;
    @ApiPropertyOptional({ description: 'Filial biriktirish' })
    @IsOptional()
    @IsString()
    branchId?: string | null;
    @ApiPropertyOptional({ description: 'Oylik asosiy ish haqqi (so‘m)' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    baseSalary?: number;
    @ApiPropertyOptional({ description: 'Kechikish daqiqasi uchun jarima (so‘m)' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    latePenaltyPerMinute?: number;
}
