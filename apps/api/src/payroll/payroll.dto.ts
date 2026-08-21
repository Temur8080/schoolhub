import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested, } from 'class-validator';
import { StaffPayrollAdjustmentType, StaffPayrollPayoutMethod, StaffSalaryPeriod } from '@prisma/client';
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
    @ApiPropertyOptional({ description: 'Erta kelish / kech ketish bonus yoqilganmi' })
    @IsOptional()
    @IsBoolean()
    overtimeBonusEnabled?: boolean;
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
export class CreateStaffPayrollPayoutDto {
    @ApiPropertyOptional({ description: 'Berilgan summa (so‘m). Bo‘sh = qolgan qarzni to‘liq berish' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0.01)
    amount?: number;
    @ApiPropertyOptional({ enum: StaffPayrollPayoutMethod, default: StaffPayrollPayoutMethod.CASH })
    @IsOptional()
    @IsEnum(StaffPayrollPayoutMethod)
    method?: StaffPayrollPayoutMethod;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(500)
    note?: string;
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
export class BulkStaffPayrollPayoutDto {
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
    @ApiPropertyOptional({ enum: StaffPayrollPayoutMethod, default: StaffPayrollPayoutMethod.CASH })
    @IsOptional()
    @IsEnum(StaffPayrollPayoutMethod)
    method?: StaffPayrollPayoutMethod;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(500)
    note?: string;
    @ApiPropertyOptional({ type: [String], description: 'Bo‘sh = qoldig‘i bor barcha hodimlar' })
    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    staffIds?: string[];
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
}

export class PositionSalaryRateItemDto {
    @ApiProperty()
    @IsString()
    @MinLength(1)
    @MaxLength(120)
    position!: string;

    @ApiProperty()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    amount!: number;

    @ApiProperty({ enum: StaffSalaryPeriod })
    @IsEnum(StaffSalaryPeriod)
    period!: StaffSalaryPeriod;
}

export class StaffSalaryOverrideItemDto {
    @ApiProperty()
    @IsString()
    staffId!: string;

    @ApiPropertyOptional({ nullable: true })
    @IsOptional()
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    amount?: number | null;

    @ApiPropertyOptional({ enum: StaffSalaryPeriod })
    @IsOptional()
    @IsEnum(StaffSalaryPeriod)
    period?: StaffSalaryPeriod;
}

export class SaveSalaryRatesDto {
    @ApiProperty({ type: [PositionSalaryRateItemDto] })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => PositionSalaryRateItemDto)
    positions!: PositionSalaryRateItemDto[];

    @ApiProperty({ type: [StaffSalaryOverrideItemDto] })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => StaffSalaryOverrideItemDto)
    staffOverrides!: StaffSalaryOverrideItemDto[];
}
