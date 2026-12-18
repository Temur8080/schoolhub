import { IsString, MinLength, IsOptional, IsIn, IsBase64, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
export class UpdateAvatarDto {
    @ApiPropertyOptional({ description: 'JPEG base64 (prefikssiz); null — o\'chirish' })
    @IsOptional()
    @IsBase64()
    @MaxLength(300000)
    avatarBase64?: string | null;
}
export class RequestOtpDto {
    @ApiProperty({ example: '+998901234567' })
    @IsString()
    phone!: string;
}
export class VerifyOtpDto {
    @ApiProperty({ example: '+998901234567' })
    @IsString()
    phone!: string;
    @ApiProperty({ example: '123456' })
    @IsString()
    code!: string;
}
export class LoginDto {
    @ApiProperty({ example: 'demo-director', description: 'Login yoki telefon' })
    @IsString()
    login!: string;
    @ApiProperty({ example: 'Director123!' })
    @IsString()
    @MinLength(6)
    password!: string;
    @ApiPropertyOptional({ enum: ['panel', 'app'], description: 'panel — admin, app — mobil/o\'quvchi' })
    @IsOptional()
    @IsIn(['panel', 'app'])
    client?: 'panel' | 'app';
}
export class OneIdCallbackDto {
    @ApiProperty()
    @IsString()
    oneIdSub!: string;
    @ApiProperty()
    @IsString()
    firstName!: string;
    @ApiProperty()
    @IsString()
    lastName!: string;
    @ApiProperty({ required: false })
    @IsOptional()
    @IsString()
    pinfl?: string;
    @ApiPropertyOptional({ description: 'Faqat ONEID_MOCK=true da: ONEID_MOCK_SECRET' })
    @IsOptional()
    @IsString()
    mockSecret?: string;
}
