import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { paginated } from '../common/pagination/pagination';
import { GeminiService } from '../gemini/gemini.service';
import { CreateLabResultDto } from './dto/lab.dto';

@Injectable()
export class LabsService {
  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService,
  ) {}

  async getLabResults(patientId: string, startDate?: string, endDate?: string, pagination?: PaginationDto) {
    const where: any = { patientId };
    if (startDate || endDate) {
      where.testDate = {};
      if (startDate) where.testDate.gte = new Date(startDate);
      if (endDate) where.testDate.lte = new Date(endDate);
    }
    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const [items, total] = await Promise.all([
      this.prisma.labResult.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        include: { facility: { select: { name: true, type: true } } },
        orderBy: { testDate: 'desc' },
      }),
      this.prisma.labResult.count({ where }),
    ]);
    const normalized = items.map((item) => ({
      ...item,
      isAbnormal: this.evaluateAbnormal(item.value, item.referenceRange, item.isAbnormal),
    }));
    return paginated(normalized, total, page, limit);
  }

  async createLabResult(patientId: string, dto: CreateLabResultDto) {
    const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw new NotFoundException('Patient not found');

    let facilityId = dto.facilityId;
    if (!facilityId) {
      const labFacility =
        (await this.prisma.facility.findFirst({ where: { type: 'lab', isActive: true } })) ||
        (await this.prisma.facility.findFirst({ where: { isActive: true } }));
      if (!labFacility) throw new BadRequestException('No active facility found');
      facilityId = labFacility.id;
    }

    const isAbnormal =
      dto.isAbnormal !== undefined
        ? dto.isAbnormal
        : this.evaluateAbnormal(dto.value, dto.referenceRange);

    let aiAnalysis: string | null = null;
    if (this.gemini.isEnabled()) {
      aiAnalysis = await this.gemini
        .generateResponse(
          `In 1-2 short plain sentences, summarize this lab result without diagnosing: ${dto.testName} = ${dto.value} ${dto.unit} (reference: ${dto.referenceRange}).`,
          8000,
        )
        .catch(() => null);
    }

    return this.prisma.labResult.create({
      data: {
        patientId,
        facilityId,
        testName: dto.testName.trim(),
        value: dto.value,
        unit: dto.unit.trim(),
        referenceRange: dto.referenceRange.trim(),
        testDate: dto.testDate ? new Date(dto.testDate) : new Date(),
        category: dto.category?.trim() || 'general',
        isAbnormal,
        aiAnalysis,
      },
      include: { facility: { select: { name: true, type: true } } },
    });
  }

  async deleteLabResult(id: string) {
    await this.getLabResultById(id);
    return this.prisma.labResult.delete({ where: { id } });
  }

  async getLabResultById(id: string) {
    const result = await this.prisma.labResult.findUnique({ where: { id } });
    if (!result) throw new NotFoundException('Lab result not found');
    return result;
  }

  private evaluateAbnormal(value: number, range?: string | null, fallback = false): boolean {
    if (!range) return fallback;
    const r = range.trim();
    const lteMatch = r.match(/^<=\s*(\d+(?:\.\d+)?)$/);
    if (lteMatch) return value > Number(lteMatch[1]);
    const ltMatch = r.match(/^<\s*(\d+(?:\.\d+)?)$/);
    if (ltMatch) return value >= Number(ltMatch[1]);
    const gteMatch = r.match(/^>=\s*(\d+(?:\.\d+)?)$/);
    if (gteMatch) return value < Number(gteMatch[1]);
    const gtMatch = r.match(/^>\s*(\d+(?:\.\d+)?)$/);
    if (gtMatch) return value <= Number(gtMatch[1]);
    const bandMatch = r.match(/^(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)$/);
    if (bandMatch) return value < Number(bandMatch[1]) || value > Number(bandMatch[2]);
    return fallback;
  }
}
