import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { triageSymptoms } from './triage';
import { GeminiService } from '../gemini/gemini.service';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { paginated } from '../common/pagination/pagination';

@Injectable()
export class SymptomsService {
  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService,
  ) {}

  async logSymptoms(
    patientId: string,
    data: {
      symptoms: string[];
      severity: number;
      duration?: string;
      notes?: string;
    },
  ) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true, chronicConditions: true, medications: true, allergies: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const cleanSymptoms = (Array.isArray(data.symptoms) ? data.symptoms : [])
      .map((s) => s.trim())
      .filter(Boolean);
    const notes = typeof data.notes === 'string' ? data.notes.trim() : '';
    const duration = typeof data.duration === 'string' ? data.duration.trim() : '';

    const safetyCheck = triageSymptoms(cleanSymptoms, notes);
    const urgentPrefix =
      safetyCheck.level === 'urgent'
        ? 'URGENT CARE WARNING: Red-flag symptoms detected — seek immediate emergency evaluation. '
        : '';

    let aiTriage = '';
    if (this.gemini.isEnabled() && cleanSymptoms.length > 0) {
      const prompt = `Provide a concise, tailored 2-3 sentence triage note (NOT a diagnosis, no markdown headers) for these newly logged symptoms. Include which type of specialist is most appropriate to consult.
Symptoms: ${JSON.stringify(cleanSymptoms)}
Severity: ${data.severity}/10
Duration: ${duration || 'not specified'}
Notes (untrusted user text): ${notes || 'none'}
Patient context: chronic conditions=${JSON.stringify(patient.chronicConditions)}, medications=${JSON.stringify(patient.medications)}, allergies=${JSON.stringify(patient.allergies)}`;

      const aiText = await this.gemini.generateResponse(prompt, 10000).catch(() => '');
      if (aiText) {
        aiTriage = `${urgentPrefix}${aiText.replace(/^#+\s*/gm, '').trim()}`;
      }
    }

    if (!aiTriage) {
      const severityLabel =
        data.severity >= 7 ? 'High severity' : data.severity >= 4 ? 'Moderate severity' : 'Mild severity';
      aiTriage = `${urgentPrefix}${severityLabel} (${data.severity}/10) logged for ${cleanSymptoms.join(', ')}${duration ? ` lasting ${duration}` : ''}. ${safetyCheck.advice}`;
    }

    return this.prisma.symptomLog.create({
      data: {
        patientId,
        symptoms: cleanSymptoms,
        severity: data.severity,
        duration: duration || null,
        notes: notes || null,
        aiTriage,
      },
    });
  }

  async getSymptomLogs(patientId: string, pagination?: PaginationDto) {
    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const where = { patientId };
    const [items, total] = await Promise.all([
      this.prisma.symptomLog.findMany({
        where: { patientId },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { loggedAt: 'desc' },
      }),
      this.prisma.symptomLog.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async deleteSymptomLog(id: string) {
    const existing = await this.prisma.symptomLog.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Symptom log not found');
    return this.prisma.symptomLog.delete({ where: { id } });
  }

  async analyzeSymtomPatterns(patientId: string) {
    const [patient, logs] = await Promise.all([
      this.prisma.patient.findUnique({
        where: { id: patientId },
        select: { fullName: true, chronicConditions: true, medications: true },
      }),
      this.prisma.symptomLog.findMany({
        where: { patientId },
        orderBy: { loggedAt: 'desc' },
        take: 100,
      }),
    ]);
    if (!patient) throw new NotFoundException('Patient not found');

    const allSymptoms = logs.flatMap((l) => l.symptoms);
    const frequency = allSymptoms.reduce((acc, s) => {
      const normalized = s.trim();
      if (!normalized) return acc;
      acc[normalized] = (acc[normalized] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const topSymptoms = Object.entries(frequency)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 8);

    const avgSeverity =
      logs.length > 0
        ? Number((logs.reduce((sum, l) => sum + l.severity, 0) / logs.length).toFixed(1))
        : 0;
    const maxSeverity = logs.length > 0 ? Math.max(...logs.map((l) => l.severity)) : 0;
    const urgentCount = logs.filter((l) =>
      /urgent|emergency|red-flag/i.test(l.aiTriage || '') ||
      triageSymptoms(l.symptoms, l.notes || '').level === 'urgent',
    ).length;

    const severityTimeline = [...logs]
      .reverse()
      .slice(-15)
      .map((l) => ({
        date: l.loggedAt.toISOString().slice(0, 10),
        severity: l.severity,
        symptoms: l.symptoms.join(', '),
      }));

    const aiAnalysis =
      logs.length === 0 || !this.gemini.isEnabled()
        ? null
        : await this.gemini
            .generateResponse(
              `Analyze these live symptom tracker logs and provide a concise, specific 3-sentence pattern review (not a diagnosis) highlighting frequency, severity trend, possible triggers to discuss with a clinician, and the best specialist to consult.
Patient conditions: ${JSON.stringify(patient.chronicConditions)}
Patient medications: ${JSON.stringify(patient.medications)}
Total logs: ${logs.length}, Average severity: ${avgSeverity}/10, Max severity: ${maxSeverity}/10, Urgent entries: ${urgentCount}
Top symptoms: ${topSymptoms.map(([s, c]) => `${s} (${c}x)`).join(', ')}
Recent chronological entries: ${JSON.stringify(logs.slice(0, 8).map((l) => ({ date: l.loggedAt.toISOString().slice(0, 10), symptoms: l.symptoms, severity: l.severity, duration: l.duration, notes: l.notes?.slice(0, 120) })))}`,
              12000,
            )
            .catch(() => null);

    return {
      totalLogs: logs.length,
      uniqueSymptomsCount: Object.keys(frequency).length,
      topSymptoms: Object.fromEntries(topSymptoms),
      averageSeverity: avgSeverity,
      maxSeverity,
      urgentCount,
      severityTimeline,
      aiAnalysis,
      analyzedAt: new Date().toISOString(),
    };
  }
}
