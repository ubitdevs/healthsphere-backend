import { IsDateString, IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class CreateVitalDto {
  @ApiPropertyOptional({ example: 122 })
  @IsOptional()
  @IsInt()
  @Min(40)
  @Max(300)
  systolic?: number;

  @ApiPropertyOptional({ example: 80 })
  @IsOptional()
  @IsInt()
  @Min(20)
  @Max(200)
  diastolic?: number;

  @ApiPropertyOptional({ example: 72 })
  @IsOptional()
  @IsInt()
  @Min(25)
  @Max(250)
  heartRate?: number;

  @ApiPropertyOptional({ example: 36.8 })
  @IsOptional()
  @IsNumber()
  @Min(30)
  @Max(45)
  tempC?: number;

  @ApiPropertyOptional({ example: 98.5 })
  @IsOptional()
  @IsNumber()
  @Min(50)
  @Max(100)
  spo2?: number;

  @ApiPropertyOptional({ example: 108 })
  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(700)
  glucose?: number;

  @ApiPropertyOptional({ example: 76.5 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(400)
  weightKg?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  recordedAt?: string;
}
