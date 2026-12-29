import { IsBoolean, IsDateString, IsNumber, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreateLabResultDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  facilityId?: string;

  @ApiProperty({ example: 'HbA1c' })
  @IsString()
  testName: string;

  @ApiProperty({ example: 6.4 })
  @Type(() => Number)
  @IsNumber()
  value: number;

  @ApiProperty({ example: '%' })
  @IsString()
  unit: string;

  @ApiProperty({ example: '<5.7' })
  @IsString()
  referenceRange: string;

  @ApiPropertyOptional({ example: '2026-12-01T10:00:00Z' })
  @IsOptional()
  @IsDateString()
  testDate?: string;

  @ApiPropertyOptional({ example: 'metabolic' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAbnormal?: boolean;
}
