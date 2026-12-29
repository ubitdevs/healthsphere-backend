import { Controller, Get, Patch, Post, Param, Body, Query, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { CliniciansService } from './clinicians.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PaginationDto } from '../common/pagination/pagination.dto';
import {
  CreateClinicianReviewDto,
  MatchDoctorsDto,
  UpdateClinicianProfileDto,
} from './dto/clinician.dto';

@ApiTags('Clinicians')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CliniciansController {
  constructor(private cliniciansService: CliniciansService) {}

  @Get('clinicians')
  @ApiQuery({ name: 'specialty', required: false })
  @ApiQuery({ name: 'city', required: false })
  @ApiQuery({ name: 'minFee', required: false, type: Number })
  @ApiQuery({ name: 'maxFee', required: false, type: Number })
  @ApiQuery({ name: 'mode', required: false, enum: ['any', 'in_person', 'virtual'] })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'acceptingOnly', required: false, type: Boolean })
  listClinicians(
    @Query('specialty') specialty?: string,
    @Query('city') city?: string,
    @Query('minFee') minFee?: string,
    @Query('maxFee') maxFee?: string,
    @Query('mode') mode?: string,
    @Query('search') search?: string,
    @Query('acceptingOnly') acceptingOnly?: string,
  ) {
    return this.cliniciansService.listClinicians({
      specialty,
      city,
      minFee: minFee !== undefined && minFee !== '' ? Number(minFee) : undefined,
      maxFee: maxFee !== undefined && maxFee !== '' ? Number(maxFee) : undefined,
      mode,
      search,
      acceptingOnly: acceptingOnly === 'true',
    });
  }

  @Get('clinicians/metadata')
  @ApiOperation({ summary: 'Live specialties, cities, fee ranges, and platform commission rate from DB' })
  getDiscoveryMetadata() {
    return this.cliniciansService.getDiscoveryMetadata();
  }

  @Post('clinicians/match')
  @ApiOperation({
    summary:
      'AI-powered patient-to-doctor matching by symptoms, specialty, location (Nominatim), and consultation rate with platform commission breakdown',
  })
  matchDoctors(@Body() dto: MatchDoctorsDto, @Req() req: any) {
    return this.cliniciansService.matchDoctors(dto, req.user?.sub);
  }

  @Patch('clinicians/me')
  @ApiOperation({ summary: 'Update the authenticated clinician profile (rate, location, specialty, availability)' })
  updateOwnProfile(@Body() dto: UpdateClinicianProfileDto, @Req() req: any) {
    return this.cliniciansService.updateOwnProfile(req.user.sub, dto);
  }

  @Get('clinicians/:id')
  getClinicianDetail(@Param('id') id: string) {
    return this.cliniciansService.getClinicianDetail(id);
  }

  @Post('clinicians/:id/reviews')
  @ApiOperation({ summary: 'Submit a patient rating and review for a clinician' })
  addReview(
    @Param('id') id: string,
    @Body() dto: CreateClinicianReviewDto,
    @Req() req: any,
  ) {
    return this.cliniciansService.addReview(id, req.user.sub, dto);
  }

  @Get('clinicians/:id/earnings')
  @ApiOperation({ summary: 'Get clinician gross revenue, platform commission deductions, and net payouts' })
  getEarnings(@Param('id') id: string) {
    return this.cliniciansService.getEarnings(id);
  }

  @Get('clinicians/:id/patients')
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'sort', required: false })
  @ApiQuery({ name: 'filter', required: false })
  getPatients(
    @Param('id') id: string,
    @Query('search') search?: string,
    @Query('sort') sort?: string,
    @Query('filter') filter?: string,
    @Query() pagination?: PaginationDto,
  ) {
    return this.cliniciansService.getPatients(id, search, sort, filter, pagination);
  }

  @Get('clinicians/:id/analytics')
  getAnalytics(@Param('id') id: string) {
    return this.cliniciansService.getAnalytics(id);
  }

  @Get('clinicians/:id/analytics/monthly')
  getAnalyticsMonthly(@Param('id') id: string) {
    return this.cliniciansService.getAnalyticsMonthly(id);
  }

  @Get('clinicians/:id/analytics/kpis')
  getAnalyticsKpis(@Param('id') id: string) {
    return this.cliniciansService.getAnalyticsKpis(id);
  }

  @Post('patients/:patientId/notes')
  addNote(
    @Param('patientId') patientId: string,
    @Body('noteText') noteText: string,
    @Req() req: any,
  ) {
    return this.cliniciansService.addNote(patientId, req.user.sub, noteText);
  }

  @Get('patients/:patientId/notes')
  getNotes(@Param('patientId') patientId: string, @Query() pagination: PaginationDto) {
    return this.cliniciansService.getNotes(patientId, pagination);
  }
}
