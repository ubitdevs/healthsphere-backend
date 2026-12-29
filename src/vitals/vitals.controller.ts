import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { VitalsService } from './vitals.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { CreateVitalDto } from './dto/vital.dto';

@ApiTags('Vitals')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class VitalsController {
  constructor(private vitalsService: VitalsService) {}

  @Get('patients/:patientId/vitals')
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  listVitals(@Param('patientId') patientId: string, @Query() pagination: PaginationDto) {
    return this.vitalsService.listVitals(patientId, pagination);
  }

  @Post('patients/:patientId/vitals')
  logVital(@Param('patientId') patientId: string, @Body() dto: CreateVitalDto) {
    return this.vitalsService.logVital(patientId, dto);
  }

  @Delete('vitals/:id')
  deleteVital(@Param('id') id: string) {
    return this.vitalsService.deleteVital(id);
  }
}
