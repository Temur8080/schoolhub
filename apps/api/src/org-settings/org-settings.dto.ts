import { ApiPropertyOptional } from '@nestjs/swagger';
import { StaffSalaryPeriod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
    IsBoolean,
    IsEnum,
    IsInt,
    IsNumber,
    IsObject,
    IsOptional,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
    ValidateNested,
} from 'class-validator';

export class SalaryCalcConfigDto {
    @ApiPropertyOptional({ enum: ['workdays', 'fixed'] })
    @IsOptional()
    @IsString()
    weekMode?: 'workdays' | 'fixed';

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(7)
    weekFixed?: number;

    @ApiPropertyOptional({ enum: ['workdays', 'fixed'] })
    @IsOptional()
    @IsString()
    monthMode?: 'workdays' | 'fixed';

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(31)
    monthFixed?: number;

    @ApiPropertyOptional({ enum: ['first_last', 'all_segments'] })
    @IsOptional()
    @IsString()
    attendanceMode?: 'first_last' | 'all_segments';

    @ApiPropertyOptional({ enum: ['actual', 'schedule', 'schedule_window'] })
    @IsOptional()
    @IsString()
    hourlyPayBasis?: 'actual' | 'schedule' | 'schedule_window';
}

export class SalaryPolicyDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    enabled?: boolean;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(480)
    lateGraceMinutes?: number;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    latePerMinute?: number;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    maxDailyFine?: number;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    bonusPerMinute?: number;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(480)
    bonusGraceMinutes?: number;
}

export class UpdateOrgSettingsDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(200)
    name?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(40)
    phone?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(500)
    address?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(200)
    email?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(80)
    licenseNo?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(20)
    inn?: string;

    @ApiPropertyOptional({ description: 'Direktor ismi (DIRECTOR foydalanuvchisi)' })
    @IsOptional()
    @IsString()
    @MaxLength(100)
    directorFirstName?: string;

    @ApiPropertyOptional({ description: 'Direktor familiyasi (DIRECTOR foydalanuvchisi)' })
    @IsOptional()
    @IsString()
    @MaxLength(100)
    directorLastName?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(20)
    primaryColor?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    referralBonusAmount?: number;

    @ApiPropertyOptional({ description: 'Standart stavka (so‘m)' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    defaultBaseSalary?: number;

    @ApiPropertyOptional({ enum: StaffSalaryPeriod })
    @IsOptional()
    @IsEnum(StaffSalaryPeriod)
    defaultSalaryPeriod?: StaffSalaryPeriod;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    defaultLatePenaltyPerMinute?: number;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(180)
    defaultLateGraceMinutes?: number;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    defaultMaxLatePenalty?: number;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    defaultOvertimeBonusPerMinute?: number;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(480)
    defaultOvertimeGraceMinutes?: number;

    @ApiPropertyOptional({ description: 'Erta kelish / kech ketish bonus yoqilganmi (tashkilot standarti)' })
    @IsOptional()
    @IsBoolean()
    overtimeBonusEnabled?: boolean;

    @ApiPropertyOptional({ description: 'null / bo‘sh = barcha filiallar uchun default' })
    @IsOptional()
    @IsString()
    salaryCalcBranchId?: string | null;

    @ApiPropertyOptional({ type: SalaryCalcConfigDto })
    @IsOptional()
    @ValidateNested()
    @Type(() => SalaryCalcConfigDto)
    salaryCalcConfig?: SalaryCalcConfigDto;

    @ApiPropertyOptional({ type: SalaryPolicyDto })
    @IsOptional()
    @ValidateNested()
    @Type(() => SalaryPolicyDto)
    salaryPolicy?: SalaryPolicyDto;

    @ApiPropertyOptional({ description: 'Hodimga alohida normativ map' })
    @IsOptional()
    @IsObject()
    salaryPolicyEmployeeOverrides?: Record<string, SalaryPolicyDto>;

    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(-12)
    @Max(14)
    terminalTimezoneOffsetHours?: number;

    @ApiPropertyOptional({ description: 'Aralash o‘qish: o‘quvchi ayrim fanlarni boshqa sinf bilan o‘qiy oladi' })
    @IsOptional()
    @IsBoolean()
    mixedClassesEnabled?: boolean;

}
