import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformService } from '../platform/platform.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateContactMessageDto } from './dto/contact.dto';

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(
    private prisma: PrismaService,
    private platform: PlatformService,
    private notifications: NotificationsService,
  ) {}

  async getPublicContactInfo() {
    const settings = await this.platform.getSettings();
    return {
      supportEmail: settings.supportEmail,
      supportPhone: settings.supportPhone,
      officeAddress: settings.officeAddress,
      currency: settings.currency,
      commissionRatePct: settings.commissionRatePct,
    };
  }

  async submitMessage(dto: CreateContactMessageDto) {
    const saved = await this.prisma.contactMessage.create({
      data: {
        name: dto.name.trim(),
        email: dto.email.trim(),
        organization: dto.organization.trim(),
        message: dto.message.trim(),
        status: 'new',
      },
    });

    // Notify all admins in real time
    const admins = await this.prisma.user.findMany({
      where: { role: 'admin', isActive: true },
      select: { id: true },
    });
    for (const admin of admins) {
      this.notifications
        .createNotification(
          admin.id,
          'New Contact Inquiry',
          `${saved.name} (${saved.organization}) sent a message.`,
          'info',
          '/dashboard/admin/contact-messages',
        )
        .catch((err) => this.logger.warn(`Admin notify failed: ${(err as Error).message}`));
    }

    return {
      id: saved.id,
      status: saved.status,
      createdAt: saved.createdAt,
      message: 'Your inquiry has been received and logged.',
    };
  }
}
