import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StudentRequestStatus, StudentRequestType } from '@prisma/client';
export class CreateStudentRequestDto {
    @ApiProperty({ enum: StudentRequestType })
    @IsEnum(StudentRequestType)
    type!: StudentRequestType;
    @ApiProperty()
    @IsString()
    @MinLength(3)
    title!: string;
    @ApiProperty()
    @IsString()
    @MinLength(5)
    message!: string;
}
export class UpdateStudentRequestStatusDto {
    @ApiProperty({ enum: StudentRequestStatus })
    @IsEnum(StudentRequestStatus)
    status!: StudentRequestStatus;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    adminNote?: string;
}
