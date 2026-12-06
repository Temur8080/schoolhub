import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';

export class FinalGradeRecordDto {
    @ApiProperty()
    @IsString()
    studentId!: string;

    @ApiProperty({ description: '2–5; null — bahoni olib tashlash', nullable: true })
    @IsOptional()
    @IsInt()
    @Min(2)
    @Max(5)
    value!: number | null;
}

/** Sinf × fan × davr (1–4 chorak, 0 — yillik) baholarini saqlash. */
export class SaveFinalGradesDto {
    @ApiProperty()
    @IsString()
    groupId!: string;

    @ApiProperty()
    @IsString()
    subjectId!: string;

    @ApiProperty({ description: '1–4 — chorak, 0 — yillik' })
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(4)
    period!: number;

    @ApiProperty({ type: [FinalGradeRecordDto] })
    @IsArray()
    @ArrayMaxSize(60)
    @ValidateNested({ each: true })
    @Type(() => FinalGradeRecordDto)
    records!: FinalGradeRecordDto[];
}
