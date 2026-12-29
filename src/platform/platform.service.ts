import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdatePlatformSettingsDto } from './dto/platform.dto';

export interface BillingBreakdown {
  consultationFee: number;
  platformCommissionRate: number;
  platformCommissionAmount: number;
  clinicianPayoutAmount: number;
  currency: string;
}

const DEFAULT_ID = 'default';

@Injectable()
export class PlatformService {
  constructor(private prisma: PrismaService) {}

  async getSettings() {
    return this.prisma.platformSetting.upsert({
      where: { id: DEFAULT_ID },
      update: {},
      create: { id: DEFAULT_ID },
    });
  }

  async updateSettings(dto: UpdatePlatformSettingsDto) {
    await this.getSettings();
    return this.prisma.platformSetting.update({
      where: { id: DEFAULT_ID },
      data: dto,
    });
  }

  async calculateBilling(
    consultationFee: number,
    clinicianCurrency?: string | null,
    clinicianOverrideRate?: number | null,
  ): Promise<BillingBreakdown> {
    const settings = await this.getSettings();
    const rate =
      typeof clinicianOverrideRate === 'number' && Number.isFinite(clinicianOverrideRate)
        ? clinicianOverrideRate
        : settings.commissionRatePct;
    const fee = Math.max(0, Number(consultationFee || 0));
    const commissionAmount = Number(((fee * rate) / 100).toFixed(2));
    const clinicianPayout = Number((fee - commissionAmount).toFixed(2));

    return {
      consultationFee: fee,
      platformCommissionRate: rate,
      platformCommissionAmount: commissionAmount,
      clinicianPayoutAmount: clinicianPayout,
      currency: clinicianCurrency || settings.currency,
    };
  }

  async buildVirtualMeetLink(bookingReference: string): Promise<string> {
    const settings = await this.getSettings();
    const base = (settings.virtualMeetingsBase || 'https://meet.jit.si').replace(/\/+$/, '');
    return `${base}/HealthSphere-${bookingReference}`;
  }
}
