import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsNumber, IsOptional, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { Public } from '../common/decorators';
import { PublicPayService } from './public-pay.service';

class PublicClickAmountDto {
    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    @Min(1)
    amount?: number;
}

@ApiTags('public-pay')
@Controller('public/pay')
export class PublicPayController {
    constructor(private service: PublicPayService) {}

    @Get('student/:token')
    @Public()
    @ApiOperation({ summary: 'O‘quvchi QR to‘lov sahifasi ma’lumoti' })
    getStudent(@Param('token') token: string) {
        return this.service.getStudentByToken(token);
    }

    @Post('student/:token/click')
    @Public()
    @ApiOperation({ summary: 'O‘quvchi qarzi uchun Click checkout' })
    initiateStudent(@Param('token') token: string, @Body() body: PublicClickAmountDto) {
        return this.service.initiateStudentClick(token, body?.amount);
    }

    @Get('walk-in/:token')
    @Public()
    @ApiOperation({ summary: 'Tashqi amaliy chek QR to‘lov ma’lumoti' })
    getWalkIn(@Param('token') token: string) {
        return this.service.getWalkInByToken(token);
    }

    @Post('walk-in/:token/click')
    @Public()
    @ApiOperation({ summary: 'Tashqi amaliy chek uchun Click checkout' })
    initiateWalkIn(@Param('token') token: string) {
        return this.service.initiateWalkInClick(token);
    }
}
