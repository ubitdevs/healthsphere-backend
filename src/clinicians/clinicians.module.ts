import { Module } from '@nestjs/common';
import { CliniciansController } from './clinicians.controller';
import { CliniciansService } from './clinicians.service';
import { GeminiModule } from '../gemini/gemini.module';
import { HuggingFaceModule } from '../huggingface/huggingface.module';

@Module({
  imports: [GeminiModule, HuggingFaceModule],
  controllers: [CliniciansController],
  providers: [CliniciansService],
  exports: [CliniciansService],
})
export class CliniciansModule {}
