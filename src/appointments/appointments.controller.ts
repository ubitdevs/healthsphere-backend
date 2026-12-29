import { Controller, Get, Post, Patch, Param, Body, UseGuards, Req, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { AppointmentsService } from './appointments.service';
import {
  AutoBookAppointmentDto,
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from './dto/appointment.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PaginationDto } from '../common/pagination/pagination.dto';

@ApiTags('Appointments')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AppointmentsController {
  constructor(private appointmentsService: AppointmentsService) {}

  @Get('appointments')
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  getAppointments(@Req() req: any, @Query() query: PaginationDto) {
    return this.appointmentsService.getAppointments(req.user.sub, req.user.role, query);
  }

  @Post('appointments')
  createAppointment(@Body() dto: CreateAppointmentDto, @Req() req: any) {
    return this.appointmentsService.createAppointment(dto, req.user.sub);
  }

  @Post('appointments/auto-book')
  @ApiOperation({
    summary:
      'Auto-match the best doctor by symptoms, location, rate, and specialty and automatically book & confirm the earliest conflict-free slot with commission ledger',
  })
  autoBookAppointment(@Body() dto: AutoBookAppointmentDto, @Req() req: any) {
    return this.appointmentsService.autoBookAppointment(dto, req.user.sub);
  }

  @Get('clinicians/:clinicianId/slots')
  @ApiQuery({ name: 'date', required: false, example: '2026-12-05' })
  @ApiOperation({ summary: 'Get real conflict-checked available appointment time slots for a clinician' })
  getAvailableSlots(
    @Param('clinicianId') clinicianId: string,
    @Query('date') date?: string,
  ) {
    return this.appointmentsService.getAvailableSlots(clinicianId, date);
  }

  @Get('appointments/pending-count')
  getPendingCount(@Req() req: any) {
    return this.appointmentsService.getPendingCount(req.user.sub, req.user.role);
  }

  @Patch('appointments/:id')
  updateAppointment(@Param('id') id: string, @Body() dto: UpdateAppointmentDto, @Req() req: any) {
    return this.appointmentsService.updateAppointment(id, dto, req.user.sub, req.user.role);
  }
}
