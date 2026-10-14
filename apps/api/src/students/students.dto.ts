import { IsString, IsOptional, IsEnum, IsNumber, IsDateString, IsBoolean, MaxLength, Min, ValidateIf, } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StudentStatus, DocumentType, TransmissionType, FuelType, DriverGenderPreference, } from '@prisma/client';
import { Type } from 'class-transformer';
export class CreateStudentDto {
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
    @ApiPropertyOptional({ description: 'Telefon (ixtiyoriy)' })
    @IsOptional()
    @IsString()
    phone?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    pinfl?: string;
    @ApiPropertyOptional({ example: 'B' })
    @IsOptional()
    @IsString()
    @MaxLength(16)
    category?: string;
    @ApiPropertyOptional({ enum: TransmissionType })
    @IsOptional()
    @IsEnum(TransmissionType)
    preferredTransmission?: TransmissionType;
    @ApiPropertyOptional({ enum: FuelType })
    @IsOptional()
    @IsEnum(FuelType)
    preferredFuelType?: FuelType;
    @ApiPropertyOptional({ enum: DriverGenderPreference })
    @IsOptional()
    @IsEnum(DriverGenderPreference)
    preferredDriverGender?: DriverGenderPreference;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional({ description: 'Darhol biriktiriladigan guruh ID' })
    @IsOptional()
    @IsString()
    groupId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    address?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    birthDate?: string;
    @ApiPropertyOptional({ description: 'Mobil ilova login' })
    @IsOptional()
    @IsString()
    login?: string;
    @ApiPropertyOptional({ description: 'Mobil ilova paroli (min 6)' })
    @IsOptional()
    @IsString()
    password?: string;
    @ApiPropertyOptional({ description: 'Kurs / shartnoma to‘lov summasi (so‘m)' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    totalFee?: number;
    @ApiPropertyOptional({ description: 'Boshlang‘ich to‘langan summa (so‘m)' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    paidAmount?: number;
    @ApiPropertyOptional({ description: 'Olib kelgan hodim (ixtiyoriy, faqat direktor/moderator)' })
    @IsOptional()
    @IsString()
    referredByUserId?: string;
}
export class StaffReferralStudentDto {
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
    @ApiPropertyOptional({ description: 'Telefon (ixtiyoriy)' })
    @IsOptional()
    @IsString()
    phone?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    pinfl?: string;
    @ApiPropertyOptional({ example: 'B' })
    @IsOptional()
    @IsString()
    @MaxLength(16)
    category?: string;
    @ApiPropertyOptional({ enum: TransmissionType })
    @IsOptional()
    @IsEnum(TransmissionType)
    preferredTransmission?: TransmissionType;
    @ApiPropertyOptional({ enum: FuelType })
    @IsOptional()
    @IsEnum(FuelType)
    preferredFuelType?: FuelType;
    @ApiPropertyOptional({ enum: DriverGenderPreference })
    @IsOptional()
    @IsEnum(DriverGenderPreference)
    preferredDriverGender?: DriverGenderPreference;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    address?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    birthDate?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    notes?: string;
}
export class UpdateStudentDto {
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
    middleName?: string | null;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    phone?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    pinfl?: string | null;
    @ApiPropertyOptional({ example: 'B' })
    @IsOptional()
    @IsString()
    @MaxLength(16)
    category?: string;
    @ApiPropertyOptional({ enum: TransmissionType, nullable: true })
    @IsOptional()
    @IsEnum(TransmissionType)
    preferredTransmission?: TransmissionType | null;
    @ApiPropertyOptional({ enum: FuelType, nullable: true })
    @IsOptional()
    @IsEnum(FuelType)
    preferredFuelType?: FuelType | null;
    @ApiPropertyOptional({ enum: DriverGenderPreference, nullable: true })
    @IsOptional()
    @IsEnum(DriverGenderPreference)
    preferredDriverGender?: DriverGenderPreference | null;
    @ApiPropertyOptional({ enum: StudentStatus })
    @IsOptional()
    @IsEnum(StudentStatus)
    status?: StudentStatus;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    address?: string | null;
    @ApiPropertyOptional()
    @IsOptional()
    @IsDateString()
    birthDate?: string | null;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    notes?: string;
    @ApiPropertyOptional({ description: 'Kurs / shartnoma to‘lov summasi (so‘m)' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    totalFee?: number;
    @ApiPropertyOptional({ description: 'To‘langan summa (so‘m)' })
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    paidAmount?: number;
    @ApiPropertyOptional({ description: 'Olib kelgan hodim (ixtiyoriy). null — olib tashlash', nullable: true })
    @IsOptional()
    @ValidateIf((_, v) => v !== null)
    @IsString()
    referredByUserId?: string | null;
}
export class EnrollStudentDto {
    @ApiProperty()
    @IsString()
    groupId!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    totalFee?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    createContract?: boolean;
}
export class UploadDocumentDto {
    @ApiProperty({ enum: DocumentType })
    @IsEnum(DocumentType)
    type!: DocumentType;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    fileUrl?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    fileName?: string;
}
export class SetStudentCredentialsDto {
    @ApiProperty()
    @IsString()
    login!: string;
    @ApiProperty()
    @IsString()
    password!: string;
}
