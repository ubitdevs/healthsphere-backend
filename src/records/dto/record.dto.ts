import { IsArray, IsDateString, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RecordType, SourceFormat } from '@prisma/client';

const RECORD_TYPES = [
  'visit', 'prescription', 'imaging', 'note', 'surgery',
  'vaccination', 'lab_report', 'referral', 'discharge_summary',
];
const SOURCE_FORMATS = ['structured', 'unstructured', 'imaging', 'pdf'];

export class CreateMedicalRecordDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  facilityId?: string;

  @ApiProperty({ enum: RECORD_TYPES })
  @IsIn(RECORD_TYPES)
  recordType: RecordType;

  @ApiProperty({ example: 'Cardiology Consultation Note' })
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ example: '2026-12-01T10:00:00Z' })
  @IsOptional()
  @IsDateString()
  recordDate?: string;

  @ApiProperty()
  @IsString()
  content: string;

  @ApiPropertyOptional({ enum: SOURCE_FORMATS })
  @IsOptional()
  @IsIn(SOURCE_FORMATS)
  sourceFormat?: SourceFormat;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clinician?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

export class UpdateMedicalRecordDto {
  @ApiPropertyOptional({ enum: RECORD_TYPES })
  @IsOptional()
  @IsIn(RECORD_TYPES)
  recordType?: RecordType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  recordDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  content?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
