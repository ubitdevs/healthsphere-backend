import { Controller, Delete, Get, Post, Param, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { ReportsService } from './reports.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PaginationDto } from '../common/pagination/pagination.dto';

@ApiTags('Reports')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ReportsController {
  constructor(private reportsService: ReportsService) {}

  @Post('patients/:patientId/reports')
  generateReport(
    @Param('patientId') patientId: string,
    @Query('type') type: string,
  ) {
    return this.reportsService.generateReport(patientId, type || 'comprehensive');
  }

  @Get('patients/:patientId/reports')
  getReports(@Param('patientId') patientId: string, @Query() pagination: PaginationDto) {
    return this.reportsService.getReports(patientId, pagination);
  }

  @Get('reports/:id')
  getReport(@Param('id') id: string) {
    return this.reportsService.getReport(id);
  }

  @Delete('reports/:id')
  @ApiOperation({ summary: 'Delete a generated health report' })
  deleteReport(@Param('id') id: string) {
    return this.reportsService.deleteReport(id);
  }

  @Get('reports/:id/pdf')
  @ApiOperation({ summary: 'Download a formatted PDF version of a health report' })
  async downloadPdf(@Param('id') id: string, @Res() res: Response) {
    const { filename, buffer } = await this.reportsService.generateReportPdfBuffer(id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }
}
