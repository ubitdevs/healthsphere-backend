import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateContactMessageDto {
  @ApiProperty({ example: 'Dr. Ali' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 'ali@hospital.org' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'Karachi General Hospital' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  organization: string;

  @ApiProperty({ example: 'Interested in connecting our clinic to HealthSphere.' })
  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  message: string;
}
