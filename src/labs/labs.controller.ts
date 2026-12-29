import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { LabsService } from './labs.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { CreateLabResultDto } from './dto/lab.dto';

@ApiTags('Lab Results')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class LabsController {
  constructor(private labsService: LabsService) {}

  @Get('patients/:patientId/lab-results')
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  getLabResults(
    @Param('patientId') patientId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query() pagination?: PaginationDto,
  ) {
    return this.labsService.getLabResults(patientId, startDate, endDate, pagination);
  }

  @Post('patients/:patientId/lab-results')
  createLabResult(@Param('patientId') patientId: string, @Body() dto: CreateLabResultDto) {
    return this.labsService.createLabResult(patientId, dto);
  }

  @Delete('lab-results/:id')
  deleteLabResult(@Param('id') id: string) {
    return this.labsService.deleteLabResult(id);
  }
}
