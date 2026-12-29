import { Module } from '@nestjs/common';
import { MedicationsController } from './medications.controller';
import { MedicationsService } from './medications.service';
import { HuggingFaceModule } from '../huggingface/huggingface.module';
import { GeminiModule } from '../gemini/gemini.module';

@Module({
  imports: [HuggingFaceModule, GeminiModule],
  controllers: [MedicationsController],
  providers: [MedicationsService],
})
export class MedicationsModule {}
