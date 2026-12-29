import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { RecordsService } from './records.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { CreateMedicalRecordDto, UpdateMedicalRecordDto } from './dto/record.dto';

@ApiTags('Medical Records')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class RecordsController {
  constructor(private recordsService: RecordsService) {}

  @Get('patients/:patientId/records')
  @ApiQuery({ name: 'recordType', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  listRecords(
    @Param('patientId') patientId: string,
    @Query('recordType') recordType?: string,
    @Query() pagination?: PaginationDto,
  ) {
    return this.recordsService.listPatientRecords(patientId, recordType, pagination);
  }

  @Post('patients/:patientId/records')
  createRecord(
    @Param('patientId') patientId: string,
    @Body() dto: CreateMedicalRecordDto,
    @Req() req: any,
  ) {
    return this.recordsService.createRecord(patientId, dto, req.user);
  }

  @Get('records/:id')
  getRecord(@Param('id') id: string) {
    return this.recordsService.getRecord(id);
  }

  @Patch('records/:id')
  updateRecord(@Param('id') id: string, @Body() dto: UpdateMedicalRecordDto) {
    return this.recordsService.updateRecord(id, dto);
  }

  @Delete('records/:id')
  deleteRecord(@Param('id') id: string) {
    return this.recordsService.deleteRecord(id);
  }
}
