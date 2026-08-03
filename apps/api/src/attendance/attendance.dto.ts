import { IsString, IsEnum, IsOptional, IsNumber, IsArray, ValidateNested } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AttendanceStatus } from '@prisma/client';
import { Type } from 'class-transformer';
export class MarkAttendanceDto {
    @ApiProperty()
    @IsString()
    scheduleId!: string;
    @ApiProperty()
    @IsString()
    studentId!: string;
    @ApiProperty({ enum: AttendanceStatus })
    @IsEnum(AttendanceStatus)
    status!: AttendanceStatus;
    @ApiPropertyOptional()
    @IsOptional()
    @IsNumber()
    gpsLat?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsNumber()
    gpsLng?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    notes?: string;
}
class AttendanceRecord {
    @IsString()
    studentId!: string;
    @IsEnum(AttendanceStatus)
    status!: AttendanceStatus;
    @IsOptional()
    @IsNumber()
    gpsLat?: number;
    @IsOptional()
    @IsNumber()
    gpsLng?: number;
}
export class BulkAttendanceDto {
    @ApiProperty()
    @IsString()
    scheduleId!: string;
    @ApiProperty({ type: [AttendanceRecord] })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => AttendanceRecord)
    records!: AttendanceRecord[];
}
