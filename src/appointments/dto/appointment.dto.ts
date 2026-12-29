import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AppointmentStatus, PaymentStatus } from '@prisma/client';
import { Type } from 'class-transformer';

export class CreateAppointmentDto {
  @ApiProperty()
  @IsString()
  clinicianId: string;

  @ApiProperty({ example: '2026-12-10T10:00:00Z' })
  @IsString()
  scheduledAt: string;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(180)
  durationMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isVirtual?: boolean;

  @ApiPropertyOptional({ type: [String], example: ['chest tightness', 'fatigue'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  symptoms?: string[];

  @ApiPropertyOptional({ example: 'Cardiology' })
  @IsOptional()
  @IsString()
  matchedSpecialty?: string;

  @ApiPropertyOptional({ example: 92 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  matchScore?: number;

  @ApiPropertyOptional({ example: 'Karachi' })
  @IsOptional()
  @IsString()
  patientLocation?: string;
}

export class AutoBookAppointmentDto {
  @ApiPropertyOptional({ type: [String], example: ['chest tightness', 'palpitations'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  symptoms?: string[];

  @ApiPropertyOptional({ example: 'chest tightness and dizziness for 2 days' })
  @IsOptional()
  @IsString()
  symptomText?: string;

  @ApiPropertyOptional({ example: 'Cardiology' })
  @IsOptional()
  @IsString()
  specialty?: string;

  @ApiPropertyOptional({ example: 'Karachi' })
  @IsOptional()
  @IsString()
  location?: string;

  @ApiPropertyOptional({ example: 4000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxFee?: number;

  @ApiPropertyOptional({ enum: ['any', 'in_person', 'virtual'], default: 'any' })
  @IsOptional()
  @IsIn(['any', 'in_person', 'virtual'])
  consultationMode?: 'any' | 'in_person' | 'virtual';

  @ApiPropertyOptional({ example: '2026-12-05T10:00:00Z', description: 'Optional preferred start time; auto-picks earliest open slot if omitted or busy' })
  @IsOptional()
  @IsString()
  preferredAt?: string;

  @ApiPropertyOptional({ default: true, description: 'Automatically confirm matched slot immediately' })
  @IsOptional()
  @IsBoolean()
  autoConfirm?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateAppointmentDto {
  @ApiPropertyOptional({ enum: ['requested', 'confirmed', 'completed', 'cancelled', 'no_show'] })
  @IsOptional()
  @IsIn(['requested', 'confirmed', 'completed', 'cancelled', 'no_show'])
  status?: AppointmentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ enum: ['pending', 'confirmed', 'settled', 'refunded', 'waived'] })
  @IsOptional()
  @IsIn(['pending', 'confirmed', 'settled', 'refunded', 'waived'])
  paymentStatus?: PaymentStatus;
}
