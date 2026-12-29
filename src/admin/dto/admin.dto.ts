import { IsBoolean, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SettleCommissionDto {
  @ApiPropertyOptional({ example: 'Settled via monthly clinician payout batch' })
  @IsOptional()
  @IsString()
  settlementNote?: string;
}

export class UpdateUserStatusDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isActive: boolean;
}

export class UpdateClinicianCommissionDto {
  @ApiPropertyOptional({
    example: 12,
    nullable: true,
    description: 'Custom commission % for this clinician, or null to inherit global platform rate',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  commissionRateOverride?: number | null;
}

export class UpdateContactMessageStatusDto {
  @ApiProperty({ enum: ['new', 'read', 'resolved'] })
  @IsString()
  status: string;
}
