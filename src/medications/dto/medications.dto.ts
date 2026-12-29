import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MedicationListDto {
  @ApiProperty({ example: ['Lisinopril 10mg', 'Ibuprofen 400mg'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  medications: string[];
}

export class CreateReminderDto {
  @ApiProperty({ example: 'Metformin 500mg' })
  @IsString()
  @MaxLength(150)
  medication: string;

  @ApiProperty({ example: '1 tablet' })
  @IsString()
  @MaxLength(100)
  dosage: string;

  @ApiProperty({ example: 'twice_daily' })
  @IsString()
  @MaxLength(50)
  frequency: string;

  @ApiProperty({ type: [String], example: ['08:00', '20:00'] })
  @IsArray()
  @IsString({ each: true })
  timeOfDay: string[];

  @ApiPropertyOptional({ example: '2026-12-01T00:00:00Z' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateReminderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  dosage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  frequency?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  timeOfDay?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}
