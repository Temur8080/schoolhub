import { ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { BookingStatus } from '@prisma/client';
export class CreateBookingDto {
    @ApiProperty()
    @IsString()
    studentId!: string;
    @ApiProperty()
    @IsString()
    instructorId!: string;
    @ApiProperty()
    @IsDateString()
    startAt!: string;
    @ApiProperty()
    @IsDateString()
    endAt!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    vehicleId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    routeId?: string;
    @ApiPropertyOptional({ description: 'Amaliy mashg‘ulot poligoni' })
    @IsOptional()
    @IsString()
    practiceAreaId?: string;
}
export class CreatePracticalSessionDto {
    @ApiProperty({ type: [String] })
    @IsArray()
    @ArrayMinSize(1)
    @IsString({ each: true })
    studentIds!: string[];
    @ApiProperty()
    @IsString()
    instructorId!: string;
    @ApiProperty()
    @IsString()
    vehicleId!: string;
    @ApiProperty()
    @IsDateString()
    startAt!: string;
    @ApiPropertyOptional({ description: 'Berilmasa startAt + 1 soat' })
    @IsOptional()
    @IsDateString()
    endAt?: string;
    @ApiPropertyOptional({ description: 'Yondashuv yo‘nalishi (marshrut)' })
    @IsOptional()
    @IsString()
    routeId?: string;
    @ApiPropertyOptional({ description: 'Poligon — majburiy maqsad' })
    @IsOptional()
    @IsString()
    practiceAreaId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
}
export class CreateMonthlyPlanDto {
    @ApiProperty({ type: [String] })
    @IsArray()
    @ArrayMinSize(1)
    @IsString({ each: true })
    studentIds!: string[];
    @ApiProperty()
    @IsString()
    instructorId!: string;
    @ApiProperty()
    @IsString()
    vehicleId!: string;
    @ApiPropertyOptional({
        type: [String],
        description: 'Yondashuv yo‘nalishlari — kunlar bo‘yicha navbat',
    })
    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    routeIds?: string[];
    @ApiPropertyOptional({ description: 'Poligon — barcha kunlar uchun maqsad' })
    @IsOptional()
    @IsString()
    practiceAreaId?: string;
    @ApiProperty({ example: 2026 })
    @Type(() => Number)
    @IsInt()
    @Min(2020)
    @Max(2100)
    year!: number;
    @ApiProperty({ example: 7, minimum: 1, maximum: 12 })
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(12)
    month!: number;
    @ApiProperty({ type: [Number], example: [1, 3, 6, 13, 27] })
    @IsArray()
    @ArrayMinSize(1)
    @Type(() => Number)
    @IsInt({ each: true })
    @Min(1, { each: true })
    @Max(31, { each: true })
    days!: number[];
    @ApiProperty({ example: '09:00' })
    @IsString()
    @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
    startTime!: string;
}
export class StudentLessonCheckDto {
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    gpsLat?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    gpsLng?: number;
}
export class PracticalLessonsQueryDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    from?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    to?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    groupId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    instructorId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    vehicleId?: string;
    @ApiPropertyOptional({ enum: BookingStatus })
    @IsOptional()
    @IsEnum(BookingStatus)
    status?: BookingStatus;
}
export class SetAvailabilityDto {
    @ApiProperty({ minimum: 0, maximum: 6 })
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(6)
    dayOfWeek!: number;
    @ApiProperty({ example: '09:00' })
    @IsString()
    @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
    startTime!: string;
    @ApiProperty({ example: '18:00' })
    @IsString()
    @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
    endTime!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}
export class SubmitLessonReviewDto {
    @ApiProperty({ minimum: 1, maximum: 10 })
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(10)
    rating!: number;
    @ApiPropertyOptional({ maxLength: 500 })
    @IsOptional()
    @IsString()
    @MaxLength(500)
    comment?: string;
}
export class QrAttendanceDto {
    @ApiProperty()
    @IsString()
    scheduleId!: string;
    @ApiProperty()
    @IsString()
    qrCode!: string;
    @ApiProperty()
    @IsString()
    studentId!: string;
}
export class DeletePracticalSessionDto {
    @ApiProperty({ type: [String], description: 'Sessiondagi LessonBooking id lari' })
    @IsArray()
    @ArrayMinSize(1)
    @IsString({ each: true })
    bookingIds!: string[];
}
export class UpdatePracticalSessionDto {
    @ApiProperty({ type: [String], description: 'Hozirgi session bandlovlari' })
    @IsArray()
    @ArrayMinSize(1)
    @IsString({ each: true })
    bookingIds!: string[];
    @ApiProperty({ type: [String] })
    @IsArray()
    @ArrayMinSize(1)
    @IsString({ each: true })
    studentIds!: string[];
    @ApiProperty()
    @IsString()
    instructorId!: string;
    @ApiProperty()
    @IsString()
    vehicleId!: string;
    @ApiProperty()
    @IsDateString()
    startAt!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    endAt?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    routeId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    practiceAreaId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
}

export class MechanicSwapStudentDto {
    @ApiProperty({ description: 'Almashtiriladigan bandlov' })
    @IsString()
    bookingId!: string;
    @ApiProperty({ description: 'O‘rniga qo‘yiladigan o‘quvchi' })
    @IsString()
    newStudentId!: string;
}

export class MechanicClearDepartureDto {
    @ApiProperty({ type: [String], description: 'Sessiondagi LessonBooking id lari' })
    @IsArray()
    @ArrayMinSize(1)
    @IsString({ each: true })
    bookingIds!: string[];
}

export class MechanicDeparturesQueryDto {
    @ApiPropertyOptional({ description: 'YYYY-MM-DD (default: bugun)' })
    @IsOptional()
    @IsDateString()
    date?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    vehicleId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
}
