import { Controller, Get, Patch, Param, Body, UseGuards, Req, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { UpdatePlatformSettingsDto } from '../platform/dto/platform.dto';
import {
  SettleCommissionDto,
  UpdateClinicianCommissionDto,
  UpdateContactMessageStatusDto,
  UpdateUserStatusDto,
} from './dto/admin.dto';

@ApiTags('Admin & Consents')
@Controller()
export class AdminController {
  constructor(private adminService: AdminService) {}

  @Get('admin/metrics')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  getMetrics(@Req() req: any) {
    return this.adminService.getMetrics(req.user);
  }

  @Get('admin/platform-settings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get platform commission rate and configuration from DB' })
  getPlatformSettings() {
    return this.adminService.getPlatformSettings();
  }

  @Patch('admin/platform-settings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update global platform commission rate and configuration in DB' })
  updatePlatformSettings(@Body() dto: UpdatePlatformSettingsDto) {
    return this.adminService.updatePlatformSettings(dto);
  }

  @Get('admin/commissions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiQuery({ name: 'status', required: false, enum: ['pending', 'earned', 'settled', 'voided'] })
  listCommissions(@Query('status') status?: string, @Query() pagination?: PaginationDto) {
    return this.adminService.listCommissions(status, pagination);
  }

  @Patch('admin/commissions/:id/settle')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mark a clinician consultation payout as settled' })
  settleCommission(@Param('id') id: string, @Body() dto: SettleCommissionDto) {
    return this.adminService.settleCommission(id, dto.settlementNote);
  }

  @Patch('admin/users/:id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Activate or deactivate a user account' })
  setUserStatus(@Param('id') id: string, @Body() dto: UpdateUserStatusDto) {
    return this.adminService.setUserActive(id, dto.isActive);
  }

  @Patch('admin/clinicians/:id/commission')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Set or clear a per-clinician platform commission override %' })
  setClinicianCommission(@Param('id') id: string, @Body() dto: UpdateClinicianCommissionDto) {
    return this.adminService.setClinicianCommissionOverride(id, dto.commissionRateOverride ?? null);
  }

  @Patch('admin/contact-messages/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  updateContactMessageStatus(@Param('id') id: string, @Body() dto: UpdateContactMessageStatusDto) {
    return this.adminService.updateContactMessageStatus(id, dto.status);
  }

  @Get('admin/resources/:resource')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiQuery({ name: 'search', required: false })
  getResource(
    @Param('resource') resource: string,
    @Query('search') search: string | undefined,
    @Query() pagination: PaginationDto,
  ) {
    return this.adminService.getResource(resource, pagination, search);
  }

  @Get('patients/:patientId/consents')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  getConsents(@Param('patientId') patientId: string, @Query() pagination: PaginationDto) {
    return this.adminService.getConsents(patientId, pagination);
  }

  @Patch('patients/:patientId/consents')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  updateConsent(
    @Param('patientId') patientId: string,
    @Body('facilityId') facilityId: string,
    @Body('granted') granted: boolean,
  ) {
    return this.adminService.updateConsent(patientId, facilityId, granted);
  }
}
