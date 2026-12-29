import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { paginated } from '../common/pagination/pagination';
import { PlatformService } from '../platform/platform.service';
import { NotificationsService } from '../notifications/notifications.service';
import { GeminiService } from '../gemini/gemini.service';
import { HuggingFaceService } from '../huggingface/huggingface.service';
import { UpdatePlatformSettingsDto } from '../platform/dto/platform.dto';

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private platform: PlatformService,
    private notifications: NotificationsService,
    private gemini: GeminiService,
    private huggingFace: HuggingFaceService,
  ) {}

  async getMetrics(user?: { id: string; role: string }) {
    if (user && !['admin', 'clinician', 'demo'].includes(user.role)) {
      throw new ForbiddenException('Insufficient permissions');
    }

    let clinicianId: string | undefined;
    let patientIds: string[] | undefined;

    if (user?.role === 'clinician') {
      const clinician = await this.prisma.clinician.findUnique({ where: { userId: user.id } });
      if (clinician) {
        clinicianId = clinician.id;
        const appointments = await this.prisma.appointment.findMany({
          where: { clinicianId: clinician.id },
          select: { patientId: true },
        });
        patientIds = [...new Set(appointments.map((item) => item.patientId))];
      }
    }

    const patientScope = patientIds ? { patientId: { in: patientIds } } : {};
    const dbStart = Date.now();
    await this.prisma.$queryRaw`SELECT 1`;
    const dbLatencyMs = Date.now() - dbStart;

    const [
      totalRecords,
      totalDocuments,
      totalInsights,
      totalAppointments,
      totalClinicians,
      ocrCompleted,
      settings,
      allLedgers,
      totalContactMessages,
    ] = await Promise.all([
      this.prisma.medicalRecord.count({ where: patientScope }),
      this.prisma.uploadedDocument.count({ where: patientScope }),
      this.prisma.aIInsight.count({ where: patientScope }),
      clinicianId
        ? this.prisma.appointment.count({ where: { clinicianId } })
        : this.prisma.appointment.count(),
      this.prisma.clinician.count(),
      this.prisma.uploadedDocument.count({ where: { ...patientScope, ocrStatus: 'complete' } }),
      this.platform.getSettings(),
      this.prisma.commissionLedger.findMany({
        where: clinicianId ? { clinicianId } : {},
        select: {
          grossAmount: true,
          commissionAmount: true,
          clinicianPayout: true,
          status: true,
          createdAt: true,
        },
      }),
      this.prisma.contactMessage.count(),
    ]);

    const appointmentsByStatus = await this.prisma.appointment.groupBy({
      by: ['status'],
      where: clinicianId ? { clinicianId } : {},
      _count: true,
    });

    const recordsByType = await this.prisma.medicalRecord.groupBy({
      by: ['recordType'],
      where: patientScope,
      _count: true,
    });

    const totalPatients = patientIds ? patientIds.length : await this.prisma.patient.count();

    const [totalUsers, totalFacilities, totalLabs, totalChatSessions] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.facility.count(),
      this.prisma.labResult.count({ where: patientScope }),
      this.prisma.aIChatSession.count(),
    ]);

    const monthStarts = Array.from({ length: 6 }, (_, index) => {
      const date = new Date();
      date.setDate(1);
      date.setHours(0, 0, 0, 0);
      date.setMonth(date.getMonth() - (5 - index));
      return date;
    });

    const [monthlyPatients, monthlyRecords, monthlyInsights] = await Promise.all([
      this.prisma.patient.findMany({
        where: {
          createdAt: { gte: monthStarts[0] },
          ...(patientIds ? { id: { in: patientIds } } : {}),
        },
        select: { createdAt: true },
      }),
      this.prisma.medicalRecord.findMany({
        where: { recordDate: { gte: monthStarts[0] }, ...patientScope },
        select: { recordDate: true },
      }),
      this.prisma.aIInsight.findMany({
        where: { generatedAt: { gte: monthStarts[0] }, ...patientScope },
        select: { generatedAt: true },
      }),
    ]);

    const monthKey = (date: Date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

    const monthly = monthStarts.map((start) => {
      const key = monthKey(start);
      const countInMonth = (dates: Date[]) =>
        dates.filter((date) => monthKey(new Date(date)) === key).length;
      const monthLedgers = allLedgers.filter(
        (l) => l.status !== 'voided' && monthKey(new Date(l.createdAt)) === key,
      );
      return {
        month: start.toLocaleString('en', { month: 'short' }),
        patients: countInMonth(monthlyPatients.map((item) => new Date(item.createdAt))),
        records: countInMonth(monthlyRecords.map((item) => new Date(item.recordDate))),
        insights: countInMonth(monthlyInsights.map((item) => new Date(item.generatedAt))),
        grossVolume: Number(monthLedgers.reduce((s, l) => s + l.grossAmount, 0).toFixed(2)),
        platformCommission: Number(monthLedgers.reduce((s, l) => s + l.commissionAmount, 0).toFixed(2)),
      };
    });

    const [recentRecords, recentAppointments, recentInsights, recentDocuments] = await Promise.all([
      this.prisma.medicalRecord.findMany({
        where: patientScope,
        orderBy: { createdAt: 'desc' },
        take: 3,
        select: { id: true, title: true, createdAt: true, patient: { select: { fullName: true } } },
      }),
      this.prisma.appointment.findMany({
        where: clinicianId ? { clinicianId } : {},
        orderBy: { createdAt: 'desc' },
        take: 3,
        select: { id: true, reason: true, createdAt: true, patient: { select: { fullName: true } } },
      }),
      this.prisma.aIInsight.findMany({
        where: patientScope,
        orderBy: { generatedAt: 'desc' },
        take: 2,
        select: { id: true, insightText: true, generatedAt: true, patient: { select: { fullName: true } } },
      }),
      this.prisma.uploadedDocument.findMany({
        where: patientScope,
        orderBy: { uploadDate: 'desc' },
        take: 2,
        select: { id: true, fileName: true, uploadDate: true, patient: { select: { fullName: true } } },
      }),
    ]);

    const recentActivity = [
      ...recentRecords.map((item) => ({
        id: item.id,
        type: 'record',
        title: item.title,
        subject: item.patient.fullName,
        at: item.createdAt.toISOString(),
      })),
      ...recentAppointments.map((item) => ({
        id: item.id,
        type: 'appointment',
        title: item.reason || 'Appointment',
        subject: item.patient.fullName,
        at: item.createdAt.toISOString(),
      })),
      ...recentInsights.map((item) => ({
        id: item.id,
        type: 'insight',
        title: item.insightText,
        subject: item.patient.fullName,
        at: item.generatedAt.toISOString(),
      })),
      ...recentDocuments.map((item) => ({
        id: item.id,
        type: 'document',
        title: item.fileName,
        subject: item.patient.fullName,
        at: item.uploadDate.toISOString(),
      })),
    ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

    // Live Commission & Revenue Aggregates
    const activeLedgers = allLedgers.filter((l) => l.status !== 'voided');
    const earnedLedgers = allLedgers.filter((l) => l.status === 'earned');
    const settledLedgers = allLedgers.filter((l) => l.status === 'settled');
    const pendingLedgers = allLedgers.filter((l) => l.status === 'pending');

    const sum = (list: typeof allLedgers, fn: (item: (typeof allLedgers)[number]) => number) =>
      Number(list.reduce((acc, item) => acc + fn(item), 0).toFixed(2));

    const digitizationRate = totalDocuments > 0 ? ((ocrCompleted / totalDocuments) * 100).toFixed(1) : '0';
    const uptimeSeconds = Math.floor(process.uptime());
    const memoryMb = Math.round(process.memoryUsage().rss / (1024 * 1024));

    const systemHealth = [
      { key: 'api', label: 'API Server Uptime', status: 'healthy', value: `Up ${Math.floor(uptimeSeconds / 60)}m ${uptimeSeconds % 60}s` },
      { key: 'database', label: 'PostgreSQL Database', status: 'healthy', value: `Online (${dbLatencyMs} ms)` },
      { key: 'ocrPipeline', label: 'OCR Digitization', status: 'healthy', value: `${digitizationRate}% (${ocrCompleted}/${totalDocuments})` },
      { key: 'geminiAi', label: 'Gemini AI Engine', status: this.gemini.isEnabled() ? 'healthy' : 'degraded', value: this.gemini.isEnabled() ? 'Connected' : 'Not Configured' },
      { key: 'biomedicalNer', label: 'Biomedical NER (HF)', status: this.huggingFace.isEnabled() ? 'healthy' : 'degraded', value: this.huggingFace.isEnabled() ? 'Configured' : 'Fallback Mode' },
      { key: 'runtimeMemory', label: 'Server Memory Usage', status: 'healthy', value: `${memoryMb} MB RSS` },
    ];

    return {
      totalPatients,
      totalRecords,
      totalDocuments,
      totalInsights,
      totalAppointments,
      totalClinicians,
      totalUsers,
      totalFacilities,
      totalLabs,
      totalChatSessions,
      totalContactMessages,
      ocrCompleted,
      digitizationRate,
      appointmentsByStatus,
      recordsByType,
      monthly,
      recentActivity,
      systemHealth,
      revenue: {
        currency: settings.currency,
        commissionRatePct: settings.commissionRatePct,
        grossVolume: sum(activeLedgers, (l) => l.grossAmount),
        totalPlatformCommission: sum([...earnedLedgers, ...settledLedgers], (l) => l.commissionAmount),
        pendingCommission: sum(pendingLedgers, (l) => l.commissionAmount),
        earnedUnsettledCommission: sum(earnedLedgers, (l) => l.commissionAmount),
        settledCommission: sum(settledLedgers, (l) => l.commissionAmount),
        totalClinicianPayouts: sum([...earnedLedgers, ...settledLedgers], (l) => l.clinicianPayout),
        totalTransactions: activeLedgers.length,
      },
      scope: clinicianId ? 'clinician' : 'global',
    };
  }

  async getPlatformSettings() {
    return this.platform.getSettings();
  }

  async updatePlatformSettings(dto: UpdatePlatformSettingsDto) {
    return this.platform.updateSettings(dto);
  }

  async listCommissions(status?: string, pagination?: PaginationDto) {
    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const where: any = status ? { status } : {};

    const [items, total, settings] = await Promise.all([
      this.prisma.commissionLedger.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          clinician: { select: { id: true, fullName: true, specialty: true, city: true } },
          appointment: {
            select: {
              id: true,
              bookingReference: true,
              scheduledAt: true,
              status: true,
              isVirtual: true,
              reason: true,
              patient: { select: { id: true, fullName: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.commissionLedger.count({ where }),
      this.platform.getSettings(),
    ]);

    return {
      ...paginated(items, total, page, limit),
      commissionRatePct: settings.commissionRatePct,
      currency: settings.currency,
    };
  }

  async settleCommission(id: string, settlementNote?: string) {
    const existing = await this.prisma.commissionLedger.findUnique({
      where: { id },
      include: { clinician: { select: { userId: true, fullName: true } } },
    });
    if (!existing) throw new NotFoundException('Commission entry not found');

    const updated = await this.prisma.commissionLedger.update({
      where: { id },
      data: {
        status: 'settled',
        earnedAt: existing.earnedAt || new Date(),
        settledAt: new Date(),
        settlementNote: settlementNote?.trim() || 'Settled by platform admin',
      },
      include: {
        clinician: { select: { id: true, fullName: true, specialty: true } },
        appointment: { select: { id: true, bookingReference: true, status: true } },
      },
    });

    await this.notifications
      .createNotification(
        existing.clinician.userId,
        'Consultation payout settled',
        `Your payout of ${updated.currency} ${updated.clinicianPayout.toLocaleString()} (after ${updated.commissionRate}% platform commission) has been settled.`,
        'success',
        '/dashboard/clinician/analytics',
      )
      .catch(() => undefined);

    return updated;
  }

  async setUserActive(userId: string, isActive: boolean) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { isActive },
      select: { id: true, email: true, role: true, isActive: true, lastLoginAt: true, createdAt: true },
    });
    return updated;
  }

  async setClinicianCommissionOverride(clinicianId: string, commissionRateOverride: number | null) {
    const clinician = await this.prisma.clinician.findUnique({ where: { id: clinicianId } });
    if (!clinician) throw new NotFoundException('Clinician not found');
    return this.prisma.clinician.update({
      where: { id: clinicianId },
      data: { commissionRateOverride },
    });
  }

  async updateContactMessageStatus(id: string, status: string) {
    const existing = await this.prisma.contactMessage.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Contact message not found');
    return this.prisma.contactMessage.update({ where: { id }, data: { status } });
  }

  async getResource(resource: string, pagination?: PaginationDto, search?: string) {
    const configs: Record<string, { model: any; orderBy: any; fields: string[]; select?: any; include?: any }> = {
      users: {
        model: this.prisma.user,
        orderBy: { createdAt: 'desc' },
        fields: ['email'],
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          patient: { select: { fullName: true } },
          clinician: { select: { fullName: true } },
        },
      },
      patients: {
        model: this.prisma.patient,
        orderBy: { createdAt: 'desc' },
        fields: ['fullName', 'phone', 'city', 'bloodType'],
      },
      clinicians: {
        model: this.prisma.clinician,
        orderBy: { createdAt: 'desc' },
        fields: ['fullName', 'specialty', 'facilityName', 'city', 'licenseNo'],
      },
      facilities: {
        model: this.prisma.facility,
        orderBy: { name: 'asc' },
        fields: ['name', 'city', 'address', 'email'],
      },
      'medical-records': {
        model: this.prisma.medicalRecord,
        orderBy: { createdAt: 'desc' },
        fields: ['title', 'content', 'clinician', 'patient.fullName', 'facility.name'],
        include: { patient: { select: { fullName: true } }, facility: { select: { name: true } } },
      },
      'lab-results': {
        model: this.prisma.labResult,
        orderBy: { testDate: 'desc' },
        fields: ['testName', 'category', 'referenceRange', 'patient.fullName', 'facility.name'],
        include: { patient: { select: { fullName: true } }, facility: { select: { name: true } } },
      },
      documents: {
        model: this.prisma.uploadedDocument,
        orderBy: { uploadDate: 'desc' },
        fields: ['fileName', 'documentType', 'patient.fullName'],
        include: { patient: { select: { fullName: true } } },
      },
      insights: {
        model: this.prisma.aIInsight,
        orderBy: { generatedAt: 'desc' },
        fields: ['insightText', 'metric', 'severity', 'category', 'patient.fullName'],
        include: { patient: { select: { fullName: true } } },
      },
      appointments: {
        model: this.prisma.appointment,
        orderBy: { scheduledAt: 'desc' },
        fields: ['reason', 'notes', 'bookingReference', 'patient.fullName', 'clinician.fullName'],
        include: {
          patient: { select: { fullName: true } },
          clinician: { select: { fullName: true, specialty: true } },
          commission: true,
        },
      },
      commissions: {
        model: this.prisma.commissionLedger,
        orderBy: { createdAt: 'desc' },
        fields: ['settlementNote', 'clinician.fullName', 'appointment.bookingReference'],
        include: {
          clinician: { select: { fullName: true, specialty: true } },
          appointment: {
            select: {
              bookingReference: true,
              scheduledAt: true,
              status: true,
              patient: { select: { fullName: true } },
            },
          },
        },
      },
      'contact-messages': {
        model: this.prisma.contactMessage,
        orderBy: { createdAt: 'desc' },
        fields: ['name', 'email', 'organization', 'message'],
      },
      'chat-sessions': {
        model: this.prisma.aIChatSession,
        orderBy: { updatedAt: 'desc' },
        fields: ['title', 'user.email'],
        include: { user: { select: { email: true } }, _count: { select: { messages: true } } },
      },
    };

    const config = configs[resource];
    if (!config) throw new NotFoundException(`Unknown resource: ${resource}`);

    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const term = (search || '').trim();
    const findArgs: any = {
      skip: (page - 1) * limit,
      take: limit,
      orderBy: config.orderBy,
    };

    if (config.select) findArgs.select = config.select;
    else if (config.include) findArgs.include = config.include;

    if (term) {
      findArgs.where = {
        OR: config.fields.map((field) => {
          const [relation, nested] = field.split('.');
          return nested
            ? { [relation]: { [nested]: { contains: term, mode: 'insensitive' } } }
            : { [field]: { contains: term, mode: 'insensitive' } };
        }),
      };
    }

    const [items, total] = await Promise.all([
      config.model.findMany(findArgs),
      config.model.count({ where: findArgs.where || {} }),
    ]);
    return paginated(items, total, page, limit);
  }

  async getConsents(patientId: string, pagination?: PaginationDto) {
    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const where = { patientId };
    const [items, total] = await Promise.all([
      this.prisma.dataSharingConsent.findMany({
        where: { patientId },
        skip: (page - 1) * limit,
        take: limit,
        include: { facility: { select: { name: true, type: true } } },
      }),
      this.prisma.dataSharingConsent.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async updateConsent(patientId: string, facilityId: string, granted: boolean) {
    return this.prisma.dataSharingConsent.upsert({
      where: {
        patientId_facilityId: { patientId, facilityId },
      },
      update: { granted },
      create: { patientId, facilityId, granted },
    });
  }
}
