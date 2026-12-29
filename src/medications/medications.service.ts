import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HuggingFaceService } from '../huggingface/huggingface.service';
import { GeminiService } from '../gemini/gemini.service';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { paginated } from '../common/pagination/pagination';
import { CreateReminderDto, UpdateReminderDto } from './dto/medications.dto';

@Injectable()
export class MedicationsService {
  private readonly logger = new Logger(MedicationsService.name);

  constructor(
    private prisma: PrismaService,
    private hf: HuggingFaceService,
    private gemini: GeminiService,
  ) {}

  async getReminders(patientId: string, pagination?: PaginationDto) {
    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const where = { patientId };
    const [items, total] = await Promise.all([
      this.prisma.medicationReminder.findMany({
        where: { patientId },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.medicationReminder.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async createReminder(patientId: string, data: CreateReminderDto) {
    return this.prisma.medicationReminder.create({
      data: {
        patientId,
        medication: data.medication,
        dosage: data.dosage || 'As prescribed',
        frequency: data.frequency,
        timeOfDay: data.timeOfDay,
        startDate: data.startDate ? new Date(data.startDate) : new Date(),
        endDate: data.endDate ? new Date(data.endDate) : null,
        notes: data.notes,
      },
    });
  }

  async updateReminder(id: string, data: UpdateReminderDto) {
    return this.prisma.medicationReminder.update({ where: { id }, data });
  }

  async deleteReminder(id: string) {
    return this.prisma.medicationReminder.delete({ where: { id } });
  }

  /**
   * Combines live OpenFDA drug label API + Gemini AI clinical review + baseline safety rules.
   */
  async checkInteractions(medications: string[]) {
    const baseline = await this.hf.assessMedicationSafety(medications);
    const cleanedNames = medications
      .map((m) => m.replace(/\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu)\b/gi, '').replace(/\b(prn|tablet|tab|cap|inhaler)\b/gi, '').trim())
      .filter(Boolean);

    // 1) Fetch live OpenFDA label interaction excerpts for up to 5 medications
    const fdaFindings: Array<{ drug: string; source: string; excerpt: string }> = [];
    await Promise.all(
      cleanedNames.slice(0, 5).map(async (drugName) => {
        try {
          const url = `https://api.fda.gov/drug/label.json?search=openfda.generic_name:"${encodeURIComponent(drugName)}"+openfda.brand_name:"${encodeURIComponent(drugName)}"&limit=1`;
          const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
          if (!res.ok) return;
          const json: any = await res.json();
          const label = json?.results?.[0];
          const interactionSection = label?.drug_interactions?.[0] || label?.warnings?.[0];
          if (typeof interactionSection === 'string' && interactionSection.trim()) {
            fdaFindings.push({
              drug: drugName,
              source: 'OpenFDA Drug Label API',
              excerpt: interactionSection.slice(0, 500),
            });
          }
        } catch {
          // Non-fatal: continue with other sources
        }
      }),
    );

    // 2) Live Gemini AI interaction analysis using the medications + OpenFDA excerpts
    let aiInteractions: Array<{ drugs: string[]; severity: 'high' | 'moderate' | 'low'; description: string }> = [];
    let aiSummary: string | null = null;
    if (this.gemini.isEnabled() && medications.length >= 2) {
      try {
        const prompt = `Review these medications for potential drug-drug interactions and return ONLY valid JSON (no markdown fences):
Medications: ${JSON.stringify(medications)}
OpenFDA label excerpts: ${JSON.stringify(fdaFindings.map((f) => ({ drug: f.drug, excerpt: f.excerpt.slice(0, 300) })))}
Schema:
{
  "interactions": [
    { "drugs": ["Drug A", "Drug B"], "severity": "high" | "moderate" | "low", "description": "<1 concise clinical sentence>" }
  ],
  "summary": "<1-2 concise sentences advising pharmacist/doctor review>"
}`;
        const raw = await this.gemini.generateResponse(prompt, 10000);
        const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
        if (Array.isArray(parsed.interactions)) {
          aiInteractions = parsed.interactions
            .filter((ix: any) => Array.isArray(ix?.drugs) && typeof ix?.description === 'string')
            .map((ix: any) => ({
              drugs: ix.drugs.map(String),
              severity: (['high', 'moderate', 'low'].includes(ix.severity) ? ix.severity : 'moderate') as 'high' | 'moderate' | 'low',
              description: ix.description.trim(),
            }));
        }
        if (typeof parsed.summary === 'string') aiSummary = parsed.summary.trim();
      } catch (err) {
        this.logger.warn(`Gemini medication interaction check skipped: ${(err as Error).message}`);
      }
    }

    // Merge interactions without duplicating drug pairs
    const mergedMap = new Map<string, { drugs: string[]; severity: 'high' | 'moderate' | 'low'; description: string }>();
    for (const ix of [...baseline.interactions, ...aiInteractions]) {
      const key = ix.drugs.map((d) => d.toLowerCase().trim()).sort().join('+');
      if (!mergedMap.has(key)) mergedMap.set(key, ix);
    }
    const order = { high: 0, moderate: 1, low: 2 };
    const mergedInteractions = [...mergedMap.values()].sort((a, b) => order[a.severity] - order[b.severity]);

    const sources = [
      ...(fdaFindings.length ? ['OpenFDA'] : []),
      ...(aiSummary || aiInteractions.length ? ['Gemini AI'] : []),
      'Clinical Safety Rules',
    ];

    return {
      interactions: mergedInteractions,
      warnings: mergedInteractions.length ? [] : baseline.warnings,
      aiSummary,
      fdaReferences: fdaFindings,
      sources,
      checked: medications.length,
      limited: fdaFindings.length === 0 && !aiSummary,
    };
  }

  async getPatientMedications(patientId: string) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
    });
    const reminders = await this.getReminders(patientId);
    return {
      listed: patient?.medications || [],
      reminders: reminders.data.filter((r) => r.isActive),
    };
  }
}
