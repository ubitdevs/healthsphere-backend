import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { paginated } from '../common/pagination/pagination';
import { CreateMedicalRecordDto, UpdateMedicalRecordDto } from './dto/record.dto';

@Injectable()
export class RecordsService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  async listPatientRecords(patientId: string, recordType?: string, pagination?: PaginationDto) {
    const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw new NotFoundException('Patient not found');

    const where: any = { patientId };
    if (recordType) where.recordType = recordType;
    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;

    const [items, total] = await Promise.all([
      this.prisma.medicalRecord.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        include: { facility: { select: { id: true, name: true, type: true } } },
        orderBy: { recordDate: 'desc' },
      }),
      this.prisma.medicalRecord.count({ where }),
    ]);

    return paginated(items, total, page, limit);
  }

  async createRecord(
    patientId: string,
    dto: CreateMedicalRecordDto,
    actor: { sub: string; role: string },
  ) {
    const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw new NotFoundException('Patient not found');

    let facilityId = dto.facilityId;
    let clinicianName = dto.clinician;

    if (actor.role === 'clinician') {
      const clinician = await this.prisma.clinician.findUnique({ where: { userId: actor.sub } });
      if (clinician) {
        clinicianName = clinicianName || clinician.fullName;
        if (!facilityId && clinician.facilityId) facilityId = clinician.facilityId;
      }
    }

    if (!facilityId) {
      const fallbackFacility = await this.prisma.facility.findFirst({ where: { isActive: true } });
      if (!fallbackFacility) throw new BadRequestException('At least one active facility is required');
      facilityId = fallbackFacility.id;
    }

    const record = await this.prisma.medicalRecord.create({
      data: {
        patientId,
        facilityId,
        recordType: dto.recordType,
        title: dto.title.trim(),
        recordDate: dto.recordDate ? new Date(dto.recordDate) : new Date(),
        content: dto.content.trim(),
        sourceFormat: dto.sourceFormat || 'structured',
        clinician: clinicianName || null,
        tags: dto.tags || [],
      },
      include: { facility: { select: { id: true, name: true, type: true } } },
    });

    if (actor.role !== 'patient') {
      await this.notifications
        .createNotification(
          patient.userId,
          'New medical record added',
          `${record.title}${clinicianName ? ` by ${clinicianName}` : ''} has been added to your timeline.`,
          'info',
          '/dashboard/patient/timeline',
        )
        .catch(() => undefined);
    }

    return record;
  }

  async getRecord(id: string) {
    const record = await this.prisma.medicalRecord.findUnique({
      where: { id },
      include: {
        facility: { select: { id: true, name: true, type: true } },
        patient: { select: { id: true, fullName: true } },
      },
    });
    if (!record) throw new NotFoundException('Medical record not found');
    return record;
  }

  async updateRecord(id: string, dto: UpdateMedicalRecordDto) {
    await this.getRecord(id);
    return this.prisma.medicalRecord.update({
      where: { id },
      data: {
        ...(dto.recordType ? { recordType: dto.recordType } : {}),
        ...(dto.title ? { title: dto.title.trim() } : {}),
        ...(dto.recordDate ? { recordDate: new Date(dto.recordDate) } : {}),
        ...(dto.content ? { content: dto.content.trim() } : {}),
        ...(dto.tags ? { tags: dto.tags } : {}),
      },
      include: { facility: { select: { id: true, name: true, type: true } } },
    });
  }

  async deleteRecord(id: string) {
    await this.getRecord(id);
    return this.prisma.medicalRecord.delete({ where: { id } });
  }
}
