import { IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdatePlatformSettingsDto {
  @ApiPropertyOptional({ example: 15, description: 'Platform commission percentage (0-50)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  commissionRatePct?: number;

  @ApiPropertyOptional({ example: 'PKR' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ example: 500 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minConsultationFee?: number;

  @ApiPropertyOptional({ example: 50000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxConsultationFee?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(180)
  defaultDurationMin?: number;

  @ApiPropertyOptional({ example: 'https://meet.jit.si' })
  @IsOptional()
  @IsString()
  virtualMeetingsBase?: string;

  @ApiPropertyOptional({ example: 'contact@healthsphere.ai' })
  @IsOptional()
  @IsString()
  supportEmail?: string;

  @ApiPropertyOptional({ example: '+92-21-3456-7890' })
  @IsOptional()
  @IsString()
  supportPhone?: string;

  @ApiPropertyOptional({ example: 'Shahrah-e-Faisal, Karachi, Pakistan' })
  @IsOptional()
  @IsString()
  officeAddress?: string;
}
