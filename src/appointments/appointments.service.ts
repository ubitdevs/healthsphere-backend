import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  AutoBookAppointmentDto,
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from './dto/appointment.dto';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { paginated } from '../common/pagination/pagination';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformService } from '../platform/platform.service';
import { CliniciansService } from '../clinicians/clinicians.service';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

@Injectable()
export class AppointmentsService {
  private readonly logger = new Logger(AppointmentsService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private platform: PlatformService,
    private clinicians: CliniciansService,
  ) {}

  async getAppointments(userId: string, role: string, query: PaginationDto) {
    const where: any = {};
    if (role === 'patient') {
      const patient = await this.prisma.patient.findUnique({ where: { userId } });
      if (!patient) throw new NotFoundException('Patient not found');
      where.patientId = patient.id;
    } else if (role === 'clinician') {
      const clinician = await this.prisma.clinician.findUnique({ where: { userId } });
      if (!clinician) throw new NotFoundException('Clinician not found');
      where.clinicianId = clinician.id;
    }
    const page = query.page || 1;
    const limit = query.limit || 20;
    const [items, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          patient: { select: { id: true, fullName: true, city: true, phone: true } },
          clinician: {
            select: {
              id: true,
              fullName: true,
              specialty: true,
              facilityName: true,
              city: true,
              consultationFee: true,
              currency: true,
              rating: true,
            },
          },
          commission: true,
          review: true,
        },
        orderBy: { scheduledAt: 'desc' },
      }),
      this.prisma.appointment.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  /** Computes real non-conflicting available slots for a clinician on a given YYYY-MM-DD date. */
  async getAvailableSlots(clinicianId: string, dateStr?: string) {
    const [clinician, settings] = await Promise.all([
      this.prisma.clinician.findUnique({ where: { id: clinicianId } }),
      this.platform.getSettings(),
    ]);
    if (!clinician) throw new NotFoundException('Clinician not found');

    const baseDate = dateStr ? new Date(`${dateStr}T00:00:00.000Z`) : new Date();
    if (Number.isNaN(baseDate.getTime())) throw new BadRequestException('Invalid date format (use YYYY-MM-DD)');

    const dayStart = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate(), 0, 0, 0));
    const dayEnd = new Date(dayStart.getTime() + 24 * 3600 * 1000);
    const dayLabel = DAY_NAMES[dayStart.getUTCDay()];
    const availableDays = clinician.availableDays?.length ? clinician.availableDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    const isWorkingDay = availableDays.some((d) => d.toLowerCase().startsWith(dayLabel.toLowerCase()));

    const durationMin = settings.defaultDurationMin || 30;
    const existing = await this.prisma.appointment.findMany({
      where: {
        clinicianId,
        status: { in: ['requested', 'confirmed'] },
        scheduledAt: { gte: dayStart, lt: dayEnd },
      },
      select: { scheduledAt: true, durationMin: true },
    });

    const now = new Date();
    const slots: Array<{ start: string; label: string; available: boolean }> = [];
    // Clinic hours 09:00 to 17:30 UTC (or local equivalent intervals)
    for (let hour = 9; hour < 17; hour++) {
      for (let min = 0; min < 60; min += durationMin) {
        const slotStart = new Date(Date.UTC(dayStart.getUTCFullYear(), dayStart.getUTCMonth(), dayStart.getUTCDate(), hour, min, 0));
        const slotEnd = new Date(slotStart.getTime() + durationMin * 60000);
        const inFuture = slotStart.getTime() > now.getTime() + 15 * 60000;
        const hasConflict = existing.some((apt) => {
          const aptStart = apt.scheduledAt.getTime();
          const aptEnd = aptStart + (apt.durationMin || durationMin) * 60000;
          return slotStart.getTime() < aptEnd && slotEnd.getTime() > aptStart;
        });

        slots.push({
          start: slotStart.toISOString(),
          label: `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
          available: Boolean(isWorkingDay && inFuture && !hasConflict && clinician.isAcceptingPatients),
        });
      }
    }

    return {
      clinicianId: clinician.id,
      clinicianName: clinician.fullName,
      date: dayStart.toISOString().slice(0, 10),
      dayOfWeek: dayLabel,
      isWorkingDay,
      durationMin,
      slots,
    };
  }

  /** Finds the earliest non-conflicting slot for a clinician over the next 14 days. */
  private async findNextAvailableSlot(clinicianId: string, preferredAt?: string): Promise<Date> {
    const settings = await this.platform.getSettings();
    const durationMin = settings.defaultDurationMin || 30;

    // If patient gave a specific preferred time in the future, check if it's conflict-free first
    if (preferredAt) {
      const preferred = new Date(preferredAt);
      if (!Number.isNaN(preferred.getTime()) && preferred.getTime() > Date.now() + 5 * 60000) {
        const conflict = await this.hasSlotConflict(clinicianId, preferred, durationMin);
        if (!conflict) return preferred;
      }
    }

    const startDay = preferredAt && !Number.isNaN(new Date(preferredAt).getTime())
      ? new Date(preferredAt)
      : new Date();

    for (let offset = 0; offset < 14; offset++) {
      const candidateDay = new Date(startDay.getTime() + offset * 24 * 3600 * 1000);
      const dateStr = candidateDay.toISOString().slice(0, 10);
      const { slots } = await this.getAvailableSlots(clinicianId, dateStr);
      const firstOpen = slots.find((s) => s.available);
      if (firstOpen) return new Date(firstOpen.start);
    }

    // Fallback: next business morning at 10:00 UTC if 14-day window is completely full
    const fallback = new Date(Date.now() + 24 * 3600 * 1000);
    fallback.setUTCHours(10, 0, 0, 0);
    return fallback;
  }

  private async hasSlotConflict(clinicianId: string, start: Date, durationMin: number): Promise<boolean> {
    const end = new Date(start.getTime() + durationMin * 60000);
    const windowStart = new Date(start.getTime() - 180 * 60000);
    const existing = await this.prisma.appointment.findMany({
      where: {
        clinicianId,
        status: { in: ['requested', 'confirmed'] },
        scheduledAt: { gte: windowStart, lt: end },
      },
      select: { scheduledAt: true, durationMin: true },
    });

    return existing.some((apt) => {
      const aptStart = apt.scheduledAt.getTime();
      const aptEnd = aptStart + (apt.durationMin || durationMin) * 60000;
      return start.getTime() < aptEnd && end.getTime() > aptStart;
    });
  }

  /**
   * One-click Auto Appointment Booking System:
   * 1. Runs Smart Doctor Matching (Gemini AI + Nominatim + Rate + Specialty)
   * 2. Selects #1 accepting clinician with an available conflict-free slot
   * 3. Automatically books & confirms appointment + generates Jitsi meetLink + records Platform Commission Ledger
   * 4. Sends real-time WebSocket & DB notifications to both patient and doctor
   */
  async autoBookAppointment(dto: AutoBookAppointmentDto, userId: string) {
    const patient = await this.prisma.patient.findUnique({ where: { userId } });
    if (!patient) throw new NotFoundException('Patient not found');

    const matchResult = await this.clinicians.matchDoctors(
      {
        symptoms: dto.symptoms,
        symptomText: dto.symptomText,
        specialty: dto.specialty,
        location: dto.location,
        maxFee: dto.maxFee,
        consultationMode: dto.consultationMode || 'any',
        sortBy: 'match',
        useMyProfile: true,
        strictBudget: dto.maxFee !== undefined,
      },
      userId,
    );

    if (!matchResult.doctors || matchResult.doctors.length === 0) {
      throw new NotFoundException(
        'No accepting clinicians matched your budget/mode criteria. Try increasing max fee or allowing virtual visits.',
      );
    }

    const bestDoctor = matchResult.doctors[0];
    const scheduledAt = await this.findNextAvailableSlot(bestDoctor.id, dto.preferredAt);

    const isVirtual =
      dto.consultationMode === 'virtual'
        ? true
        : dto.consultationMode === 'in_person'
          ? false
          : (bestDoctor.consultationModes || []).includes('virtual') &&
            (matchResult.triage?.suggestedMode === 'virtual' ||
              (bestDoctor.distanceKm !== null && bestDoctor.distanceKm > 30));

    const symptomList = [
      ...(dto.symptoms || []),
      ...(dto.symptomText
        ? dto.symptomText
            .split(/[,;\n]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : []),
    ];

    const autoConfirm = dto.autoConfirm !== false;
    const appointment = await this.createAppointmentInternal(
      {
        clinicianId: bestDoctor.id,
        scheduledAt: scheduledAt.toISOString(),
        reason: symptomList.length
          ? `Auto-matched ${bestDoctor.specialty} consultation (${symptomList.slice(0, 3).join(', ')})`
          : `Auto-matched ${bestDoctor.specialty} consultation`,
        notes: dto.notes?.trim() || `Auto-booked by HealthSphere Smart Matcher (${bestDoctor.matchScore}% match).`,
        isVirtual,
        symptoms: symptomList,
        matchedSpecialty: bestDoctor.matchedSpecialty || bestDoctor.specialty,
        matchScore: bestDoctor.matchScore,
        patientLocation: dto.location || patient.city || undefined,
      },
      userId,
      autoConfirm,
    );

    return {
      autoBooked: true,
      autoConfirmed: autoConfirm,
      appointment,
      matchedDoctor: bestDoctor,
      triage: matchResult.triage,
      recommendedSpecialties: matchResult.recommendedSpecialties,
    };
  }

  async createAppointment(dto: CreateAppointmentDto, userId: string) {
    return this.createAppointmentInternal(dto, userId, false);
  }

  private async createAppointmentInternal(
    dto: CreateAppointmentDto,
    userId: string,
    autoConfirm: boolean,
  ) {
    const [patient, clinician, settings] = await Promise.all([
      this.prisma.patient.findUnique({ where: { userId } }),
      this.prisma.clinician.findUnique({ where: { id: dto.clinicianId } }),
      this.platform.getSettings(),
    ]);
    if (!patient) throw new NotFoundException('Patient not found');
    if (!clinician) throw new NotFoundException('Clinician not found');
    if (!clinician.isAcceptingPatients) {
      throw new BadRequestException(`${clinician.fullName} is currently not accepting new appointments`);
    }

    const scheduledDate = new Date(dto.scheduledAt);
    if (Number.isNaN(scheduledDate.getTime())) {
      throw new BadRequestException('Invalid appointment date/time');
    }

    const durationMin = dto.durationMin || settings.defaultDurationMin;
    const conflict = await this.hasSlotConflict(clinician.id, scheduledDate, durationMin);
    if (conflict) {
      const nextOpen = await this.findNextAvailableSlot(clinician.id, scheduledDate.toISOString());
      throw new ConflictException(
        `${clinician.fullName} already has an appointment during this time slot. Next available slot: ${nextOpen.toISOString()}`,
      );
    }

    const isVirtual = Boolean(dto.isVirtual);
    if (isVirtual && clinician.consultationModes?.length && !clinician.consultationModes.includes('virtual')) {
      throw new BadRequestException(`${clinician.fullName} only offers in-person consultations`);
    }

    const billing = await this.platform.calculateBilling(
      clinician.consultationFee,
      clinician.currency || settings.currency,
      clinician.commissionRateOverride,
    );

    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    const bookingReference = `HS-${dateStamp}-${suffix}`;
    const meetLink = isVirtual ? await this.platform.buildVirtualMeetLink(bookingReference) : null;

    const appointment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.appointment.create({
        data: {
          patientId: patient.id,
          clinicianId: clinician.id,
          scheduledAt: scheduledDate,
          durationMin,
          reason:
            dto.reason?.trim() ||
            (dto.symptoms?.length
              ? `Consultation for ${dto.symptoms.slice(0, 3).join(', ')}`
              : 'Medical Consultation'),
          notes: dto.notes?.trim() || null,
          symptoms: dto.symptoms || [],
          matchedSpecialty: dto.matchedSpecialty || clinician.specialty,
          matchScore: dto.matchScore ?? null,
          patientLocation: dto.patientLocation || patient.city || null,
          isVirtual,
          meetLink,
          consultationFee: billing.consultationFee,
          platformCommissionRate: billing.platformCommissionRate,
          platformCommissionAmount: billing.platformCommissionAmount,
          clinicianPayoutAmount: billing.clinicianPayoutAmount,
          currency: billing.currency,
          paymentStatus: autoConfirm ? 'confirmed' : 'pending',
          bookingReference,
          status: autoConfirm ? 'confirmed' : 'requested',
        },
        include: {
          patient: { select: { id: true, fullName: true, city: true } },
          clinician: {
            select: {
              id: true,
              fullName: true,
              specialty: true,
              facilityName: true,
              city: true,
              consultationFee: true,
              currency: true,
            },
          },
        },
      });

      const commission = await tx.commissionLedger.create({
        data: {
          appointmentId: created.id,
          clinicianId: clinician.id,
          patientId: patient.id,
          grossAmount: billing.consultationFee,
          commissionRate: billing.platformCommissionRate,
          commissionAmount: billing.platformCommissionAmount,
          clinicianPayout: billing.clinicianPayoutAmount,
          currency: billing.currency,
          status: 'pending',
        },
      });

      return { ...created, commission };
    });

    await this.notifyAppointment(appointment.id, autoConfirm ? 'auto-booked' : 'created');
    return appointment;
  }

  async updateAppointment(id: string, dto: UpdateAppointmentDto, userId: string, role: string) {
    const apt = await this.prisma.appointment.findUnique({
      where: { id },
      include: { commission: true },
    });
    if (!apt) throw new NotFoundException('Appointment not found');

    if (role === 'clinician') {
      const clinician = await this.prisma.clinician.findUnique({ where: { userId } });
      if (!clinician || apt.clinicianId !== clinician.id) {
        throw new NotFoundException('Appointment not found');
      }
      if (dto.status && !['confirmed', 'cancelled', 'completed', 'no_show'].includes(dto.status)) {
        throw new BadRequestException('Invalid status transition for clinician');
      }
    } else if (role === 'patient') {
      const patient = await this.prisma.patient.findUnique({ where: { userId } });
      if (!patient || apt.patientId !== patient.id) {
        throw new NotFoundException('Appointment not found');
      }
      if (dto.status && dto.status !== 'cancelled') {
        throw new ForbiddenException('Patients can only cancel their appointments');
      }
    }

    let nextPaymentStatus = dto.paymentStatus ?? apt.paymentStatus;
    let ledgerUpdate: any = null;

    if (dto.status && dto.status !== apt.status) {
      if (dto.status === 'confirmed') {
        nextPaymentStatus = 'confirmed';
      } else if (dto.status === 'completed') {
        nextPaymentStatus = 'settled';
        ledgerUpdate = { status: 'earned', earnedAt: new Date() };
      } else if (dto.status === 'cancelled' || dto.status === 'no_show') {
        nextPaymentStatus = 'refunded';
        ledgerUpdate = { status: 'voided' };
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.appointment.update({
        where: { id },
        data: {
          ...(dto.status ? { status: dto.status } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          paymentStatus: nextPaymentStatus,
        },
        include: {
          patient: { select: { id: true, fullName: true, city: true } },
          clinician: {
            select: {
              id: true,
              fullName: true,
              specialty: true,
              facilityName: true,
              city: true,
              consultationFee: true,
              currency: true,
            },
          },
          commission: true,
          review: true,
        },
      });

      if (ledgerUpdate && apt.commission) {
        saved.commission = await tx.commissionLedger.update({
          where: { id: apt.commission.id },
          data: ledgerUpdate,
        });
      }

      return saved;
    });

    if (updated.status !== apt.status) {
      await this.notifyAppointment(id, 'status-changed');
    }
    return updated;
  }

  async getPendingCount(userId: string, role: string) {
    if (role !== 'clinician') return { count: 0 };
    const clinician = await this.prisma.clinician.findUnique({ where: { userId } });
    if (!clinician) throw new NotFoundException('Clinician not found');
    const count = await this.prisma.appointment.count({
      where: { clinicianId: clinician.id, status: 'requested' },
    });
    return { count };
  }

  /** Never throws: a notification problem must not fail the appointment request. */
  private async notifyAppointment(id: string, event: 'created' | 'auto-booked' | 'status-changed') {
    try {
      const appointment = await this.prisma.appointment.findUnique({
        where: { id },
        include: {
          patient: { select: { userId: true, fullName: true } },
          clinician: { select: { userId: true, fullName: true } },
        },
      });
      if (!appointment) return;
      const { patient, clinician, status, scheduledAt, consultationFee, clinicianPayoutAmount, currency, isVirtual, bookingReference } =
        appointment;
      const when = scheduledAt.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
      const modeLabel = isVirtual ? 'virtual' : 'in-person';

      this.notifications.emitAppointmentStatus([patient.userId, clinician.userId], appointment);

      if (event === 'auto-booked') {
        await Promise.all([
          this.notifications.createNotification(
            clinician.userId,
            'Auto-booked consultation confirmed',
            `${patient.fullName} was auto-matched and confirmed for a ${modeLabel} visit on ${when} (${currency} ${consultationFee.toLocaleString()} · net payout ${currency} ${clinicianPayoutAmount.toLocaleString()}). Ref: ${bookingReference}`,
            'success',
            '/dashboard/clinician/appointments',
          ),
          this.notifications.createNotification(
            patient.userId,
            'Appointment auto-booked & confirmed!',
            `You are confirmed with ${clinician.fullName} on ${when} (${modeLabel}, ${currency} ${consultationFee.toLocaleString()}). Ref: ${bookingReference}`,
            'success',
            '/dashboard/patient/appointments',
          ),
        ]);
      } else if (event === 'created') {
        await Promise.all([
          this.notifications.createNotification(
            clinician.userId,
            'New appointment request',
            `${patient.fullName} requested a ${modeLabel} consultation on ${when} (${currency} ${consultationFee.toLocaleString()} · net payout ${currency} ${clinicianPayoutAmount.toLocaleString()}).`,
            'info',
            '/dashboard/clinician/appointments',
          ),
          this.notifications.createNotification(
            patient.userId,
            'Appointment request submitted',
            `Your ${modeLabel} request with ${clinician.fullName} on ${when} (${currency} ${consultationFee.toLocaleString()}) has been sent.`,
            'success',
            '/dashboard/patient/appointments',
          ),
        ]);
      } else {
        const type =
          status === 'confirmed' || status === 'completed'
            ? 'success'
            : status === 'cancelled' || status === 'no_show'
              ? 'alert'
              : 'info';
        await this.notifications.createNotification(
          patient.userId,
          'Appointment status updated',
          `Your ${modeLabel} appointment with ${clinician.fullName} on ${when} is now ${status}.`,
          type,
          '/dashboard/patient/appointments',
        );
      }
    } catch (err) {
      this.logger.error(`Notification failed for appointment ${id}`, (err as Error).stack);
    }
  }
}
