import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { paginated } from '../common/pagination/pagination';
import { CreateVitalDto } from './dto/vital.dto';

@Injectable()
export class VitalsService {
  constructor(private prisma: PrismaService) {}

  async listVitals(patientId: string, pagination?: PaginationDto) {
    const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw new NotFoundException('Patient not found');

    const page = pagination?.page || 1;
    const limit = pagination?.limit || 30;
    const where = { patientId };
    const [items, total] = await Promise.all([
      this.prisma.vitalsLog.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { recordedAt: 'desc' },
      }),
      this.prisma.vitalsLog.count({ where }),
    ]);

    return paginated(items, total, page, limit);
  }

  async logVital(patientId: string, dto: CreateVitalDto) {
    const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw new NotFoundException('Patient not found');

    const hasAnyValue = [
      dto.systolic,
      dto.diastolic,
      dto.heartRate,
      dto.tempC,
      dto.spo2,
      dto.glucose,
      dto.weightKg,
    ].some((v) => v !== undefined && v !== null);
    if (!hasAnyValue) {
      throw new BadRequestException('Provide at least one vital measurement');
    }

    return this.prisma.vitalsLog.create({
      data: {
        patientId,
        systolic: dto.systolic ?? null,
        diastolic: dto.diastolic ?? null,
        heartRate: dto.heartRate ?? null,
        tempC: dto.tempC ?? null,
        spo2: dto.spo2 ?? null,
        glucose: dto.glucose ?? null,
        weightKg: dto.weightKg ?? null,
        recordedAt: dto.recordedAt ? new Date(dto.recordedAt) : new Date(),
      },
    });
  }

  async deleteVital(id: string) {
    const existing = await this.prisma.vitalsLog.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Vital record not found');
    return this.prisma.vitalsLog.delete({ where: { id } });
  }
}
