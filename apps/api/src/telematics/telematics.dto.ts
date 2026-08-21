import { IsString, IsOptional, IsNumber, IsArray, ValidateNested, IsInt, Min, IsBoolean } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
export class WaypointDto {
    @ApiProperty()
    @IsNumber()
    lat!: number;
    @ApiProperty()
    @IsNumber()
    lng!: number;
}
export class CreateRouteDto {
    @ApiProperty()
    @IsString()
    name!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    description?: string;
    @ApiProperty({ type: [WaypointDto] })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => WaypointDto)
    waypoints!: WaypointDto[];
    @ApiPropertyOptional({ default: 500 })
    @IsOptional()
    @IsInt()
    @Min(50)
    geofenceRadius?: number;
    @ApiPropertyOptional({ description: 'Poligonga yondashuv marshruti' })
    @IsOptional()
    @IsString()
    practiceAreaId?: string;
}
export class UpdateRouteDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    name?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    description?: string;
    @ApiPropertyOptional({ type: [WaypointDto] })
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => WaypointDto)
    waypoints?: WaypointDto[];
    @ApiPropertyOptional()
    @IsOptional()
    @IsInt()
    @Min(50)
    geofenceRadius?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}
export class AssignVehicleRouteDto {
    @ApiPropertyOptional({ description: 'Marshrut ID yoki null — biriktirishni olib tashlash' })
    @IsOptional()
    @IsString()
    routeId?: string | null;
}
export class AssignVehicleInstructorDto {
    @ApiPropertyOptional({ description: 'Instruktor ID yoki null' })
    @IsOptional()
    @IsString()
    instructorId?: string | null;
}
export class RegisterGpsDeviceDto {
    @ApiProperty()
    @IsString()
    vehicleId!: string;
    @ApiProperty({ description: 'GPS tracker IMEI' })
    @IsString()
    imei!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    provider?: string;
}
export class InstructorLocationDto {
    @ApiProperty()
    @IsNumber()
    lat!: number;
    @ApiProperty()
    @IsNumber()
    lng!: number;
    @ApiPropertyOptional({ description: 'GPS aniqligi (metr). 85 dan katta bo‘lsa rad etiladi' })
    @IsOptional()
    @IsNumber()
    accuracyMeters?: number;
    @ApiPropertyOptional({ description: 'm/s — telefon GPS tezligi' })
    @IsOptional()
    @IsNumber()
    speed?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsNumber()
    heading?: number;
    @ApiPropertyOptional({ description: 'Soxta (mock) GPS — qabul qilinmaydi' })
    @IsOptional()
    @IsBoolean()
    isMocked?: boolean;
}
export class GpsWebhookDto {
    @ApiProperty()
    @IsString()
    imei!: string;
    @ApiProperty()
    @IsNumber()
    lat!: number;
    @ApiProperty()
    @IsNumber()
    lng!: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsNumber()
    speed?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsNumber()
    heading?: number;
}
export class RouteGeometryDto {
    @ApiProperty({ type: [WaypointDto], description: 'A, B va oraliq nuqtalar' })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => WaypointDto)
    waypoints!: WaypointDto[];
}
export class CreateFuelLocationDto {
    @ApiProperty()
    @IsString()
    name!: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    address?: string;
    @ApiProperty()
    @IsNumber()
    lat!: number;
    @ApiProperty()
    @IsNumber()
    lng!: number;
    @ApiPropertyOptional({ default: 100 })
    @IsOptional()
    @IsInt()
    @Min(20)
    radiusMeters?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
}
export class UpdateFuelLocationDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    name?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    address?: string;
    @ApiPropertyOptional()
    @IsOptional()
    @IsNumber()
    lat?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsNumber()
    lng?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsInt()
    @Min(20)
    radiusMeters?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}
export class CreatePracticeAreaDto {
    @ApiProperty()
    @IsString()
    name!: string;
    @ApiProperty({ type: [WaypointDto], description: 'Ko‘pburchak nuqtalari (kamida 3)' })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => WaypointDto)
    polygon!: WaypointDto[];
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string;
}
export class UpdatePracticeAreaDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    name?: string;
    @ApiPropertyOptional({ type: [WaypointDto] })
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => WaypointDto)
    polygon?: WaypointDto[];
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    branchId?: string | null;
}
export class MaterializeApproachDto {
    @ApiProperty()
    @IsString()
    practiceAreaId!: string;
    @ApiProperty()
    @IsString()
    label!: string;
    @ApiProperty({ type: [WaypointDto] })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => WaypointDto)
    waypoints!: WaypointDto[];
    @ApiPropertyOptional({ default: 500 })
    @IsOptional()
    @IsInt()
    @Min(50)
    geofenceRadius?: number;
}
export class UpdateStaffMonitoringSettingsDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    enabled?: boolean;
    @ApiPropertyOptional({ description: 'Avtomobilda deb baholash chegarasi (km/soat)', default: 10 })
    @IsOptional()
    @IsNumber()
    @Min(1)
    inVehicleSpeedKmh?: number;
    @ApiPropertyOptional({ description: 'Tezlik limiti (km/soat)', default: 80 })
    @IsOptional()
    @IsNumber()
    @Min(10)
    speedLimitKmh?: number;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    trackDuringWorkHoursOnly?: boolean;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    notifyOnSpeeding?: boolean;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    notifyOnFuelVisit?: boolean;
    @ApiPropertyOptional()
    @IsOptional()
    @IsBoolean()
    notifyOnOffRoute?: boolean;
}
