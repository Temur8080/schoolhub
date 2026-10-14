import { CameraStatus, CameraVendor } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsEnum, IsInt, IsOptional, IsString, Min, MinLength, ValidateNested, } from 'class-validator';
export class CreateCameraAgentDto {
    @IsString()
    @MinLength(2)
    name!: string;
    @IsString()
    @MinLength(7)
    wgIp!: string;
    @IsOptional()
    @IsInt()
    streamPort?: number;
    @IsOptional()
    @IsString()
    branchId?: string;
}
export class UpdateCameraAgentDto {
    @IsOptional()
    @IsString()
    @MinLength(2)
    name?: string;
    @IsOptional()
    @IsString()
    @MinLength(7)
    wgIp?: string;
    @IsOptional()
    @IsInt()
    streamPort?: number;
    @IsOptional()
    @IsString()
    branchId?: string;
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}
export class CreateSecurityCameraDto {
    @IsString()
    @MinLength(2)
    name!: string;
    @IsOptional()
    @IsString()
    branchId?: string;
    @IsOptional()
    @IsString()
    location?: string;
    @IsOptional()
    @IsString()
    rtspUrl?: string;
    @IsOptional()
    @IsInt()
    sortOrder?: number;
}
export class UpdateSecurityCameraDto {
    @IsOptional()
    @IsString()
    @MinLength(2)
    name?: string;
    @IsOptional()
    @IsString()
    branchId?: string;
    @IsOptional()
    @IsString()
    location?: string;
    @IsOptional()
    @IsString()
    rtspUrl?: string;
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
    @IsOptional()
    @IsInt()
    sortOrder?: number;
    @IsOptional()
    @IsEnum(CameraVendor)
    vendor?: CameraVendor;
    @IsOptional()
    @IsInt()
    channel?: number;
}
export class UpdateCameraCredentialsDto {
    @IsString()
    @MinLength(1)
    username!: string;
    @IsString()
    @MinLength(1)
    password!: string;
    @IsOptional()
    @IsEnum(CameraVendor)
    vendor?: CameraVendor;
    @IsOptional()
    @IsInt()
    channel?: number;
    @IsOptional()
    @IsInt()
    port?: number;
}
export class RoomEquipmentItemDto {
    @IsString()
    @MinLength(1)
    name!: string;
    @Type(() => Number)
    @IsInt()
    @Min(0)
    qty!: number;
}
export class RoomEquipmentDto {
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => RoomEquipmentItemDto)
    items?: RoomEquipmentItemDto[];
    /** Eski format (moslik uchun) */
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => RoomEquipmentItemDto)
    extras?: RoomEquipmentItemDto[];
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    desks?: number;
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    tables?: number;
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    chairs?: number;
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    boards?: number;
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    cabinets?: number;
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    computers?: number;
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    projectors?: number;
}
export class CreateCameraRoomDto {
    @IsString()
    @MinLength(2)
    name!: string;
    @IsOptional()
    @IsString()
    branchId?: string;
    @IsOptional()
    @IsString()
    groupId?: string;
    @IsOptional()
    @IsString()
    cameraId?: string;
    @IsOptional()
    @IsString()
    responsibleStaffId?: string;
    @IsOptional()
    @ValidateNested()
    @Type(() => RoomEquipmentDto)
    equipment?: RoomEquipmentDto;
}
export class UpdateCameraRoomDto {
    @IsOptional()
    @IsString()
    @MinLength(2)
    name?: string;
    @IsOptional()
    @IsString()
    branchId?: string;
    @IsOptional()
    @IsString()
    groupId?: string;
    @IsOptional()
    @IsString()
    cameraId?: string;
    @IsOptional()
    @IsString()
    responsibleStaffId?: string;
    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
    @IsOptional()
    @ValidateNested()
    @Type(() => RoomEquipmentDto)
    equipment?: RoomEquipmentDto;
}
export class AgentHeartbeatDto {
    @IsOptional()
    @IsString()
    hostname?: string;
    @IsOptional()
    @IsString()
    version?: string;
    @IsOptional()
    @IsString()
    publicUrl?: string;
}
export class AgentCameraItemDto {
    @IsString()
    externalId!: string;
    @IsString()
    @MinLength(2)
    name!: string;
    @IsOptional()
    @IsString()
    location?: string;
    @IsOptional()
    @IsString()
    rtspUrl?: string;
    @IsOptional()
    @IsEnum(CameraStatus)
    status?: CameraStatus;
    @IsOptional()
    @IsString()
    ipAddress?: string;
    @IsOptional()
    @IsInt()
    port?: number;
    @IsOptional()
    @IsString()
    macAddress?: string;
    @IsOptional()
    @IsString()
    vendor?: string;
    @IsOptional()
    @IsString()
    manufacturer?: string;
}
export class AgentSyncCamerasDto {
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => AgentCameraItemDto)
    cameras!: AgentCameraItemDto[];
}
export class AgentCameraStatusDto {
    @IsEnum(CameraStatus)
    status!: CameraStatus;
}
export class AgentSnapshotDto {
    @IsString()
    imageBase64!: string;
}
