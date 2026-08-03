import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, Min, MinLength, } from 'class-validator';
import { StaffPayrollAdjustmentType, StaffSalaryPeriod } from '@prisma/client';
import { Type } from 'class-transformer';
export class UpdateStaffPayrollSettingsDto {
    @ApiPropertyOptional({ description: 'Asosiy stavka (so‘m) — salaryPeriod ga qarab' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    baseSalary?: number;
    @ApiPropertyOptional({ enum: StaffSalaryPeriod })
    @IsOptional()
    @IsEnum(StaffSalaryPeriod)
    salaryPeriod?: StaffSalaryPeriod;
    @ApiPropertyOptional({ description: 'Kechikish/erta ketish — 1 daqiqa jarimasi' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    latePenaltyPerMinute?: number;
    @ApiPropertyOptional({ description: 'Jarimasiz kechikish limiti (daq)' })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(180)
    lateGraceMinutes?: number;
    @ApiPropertyOptional({ description: 'Bir kundagi maksimal jarima (0 = cheklov yo‘q)' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    maxLatePenalty?: number;
    @ApiPropertyOptional({ description: 'Smnadan tashqari 1 daqiqa bonus' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    overtimeBonusPerMinute?: number;
    @ApiPropertyOptional({ description: 'Overtime bonus uchun grace (daq)' })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(480)
    overtimeGraceMinutes?: number;
}
export class CreateStaffPayrollAdjustmentDto {
    @ApiProperty({ enum: StaffPayrollAdjustmentType })
    @IsEnum(StaffPayrollAdjustmentType)
    type!: StaffPayrollAdjustmentType;
    @ApiProperty()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0.01)
    amount!: number;
    @ApiProperty()
    @IsString()
    @MinLength(2)
    reason!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(2020)
    @Max(2100)
    periodYear?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(12)
    periodMonth?: number;
}
