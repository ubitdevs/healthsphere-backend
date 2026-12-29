import { ArrayMinSize, IsArray, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreateSymptomLogDto {
  @ApiProperty({ type: [String], example: ['Headache', 'Dizziness'] })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  symptoms: string[];

  @ApiProperty({ minimum: 1, maximum: 10, example: 5 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  severity: number;

  @ApiPropertyOptional({ example: '2 days' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  duration?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
