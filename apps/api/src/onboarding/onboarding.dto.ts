import { IsString, MinLength, IsIn, IsBoolean, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
export class CompleteStaffProfileDto {
    @ApiProperty()
    @IsString()
    @MinLength(2)
    firstName!: string;
    @ApiProperty()
    @IsString()
    @MinLength(2)
    lastName!: string;
    @ApiProperty({ description: 'Sharif (otasining ismi)' })
    @IsString()
    @MinLength(2)
    middleName!: string;
    @ApiProperty({ example: '+998901234567' })
    @IsString()
    phone!: string;
    @ApiProperty({ example: 'AA' })
    @IsString()
    @MinLength(2)
    passportSeries!: string;
    @ApiProperty({ example: '1234567' })
    @IsString()
    @MinLength(7)
    passportNumber!: string;
    @ApiPropertyOptional({ description: 'Profil rasmi (base64, ixtiyoriy)' })
    @IsOptional()
    @IsString()
    profilePhotoBase64?: string | null;
}
export class UpdateProfilePhotoDto {
    @ApiPropertyOptional({ nullable: true, description: 'Profil rasmi (base64) yoki null — o\'chirish' })
    @IsOptional()
    @IsString()
    profilePhotoBase64?: string | null;
}
export class EnrollBiometricDto {
    @ApiProperty({ enum: ['FACE_ID', 'FINGERPRINT'] })
    @IsIn(['FACE_ID', 'FINGERPRINT'])
    type!: 'FACE_ID' | 'FINGERPRINT';
}
export class UpdateStaffAuthMethodsDto {
    @ApiProperty()
    @IsBoolean()
    authAllowPassword!: boolean;
    @ApiProperty()
    @IsBoolean()
    authAllowFingerprint!: boolean;
    @ApiProperty()
    @IsBoolean()
    authAllowFaceId!: boolean;
}
