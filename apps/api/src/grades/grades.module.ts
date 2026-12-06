import { Module } from '@nestjs/common';
import { GradesController, StudentGradesController } from './grades.controller';
import { GradesService } from './grades.service';

@Module({
    controllers: [GradesController, StudentGradesController],
    providers: [GradesService],
    exports: [GradesService],
})
export class GradesModule {}
