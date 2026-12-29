import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { GeminiModule } from '../gemini/gemini.module';
import { HuggingFaceModule } from '../huggingface/huggingface.module';

@Module({
  imports: [NotificationsModule, GeminiModule, HuggingFaceModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
