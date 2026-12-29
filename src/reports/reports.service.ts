import { Injectable, NotFoundException } from '@nestjs/common';
import * as PDFDocument from 'pdfkit';
import { PrismaService } from '../prisma/prisma.service';
import { GeminiService } from '../gemini/gemini.service';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { paginated } from '../common/pagination/pagination';

const REPORT_TYPE_LABELS: Record<string, string> = {
  comprehensive: 'Comprehensive Health Report',
  lab_summary: 'Lab Results Summary',
  risk_profile: 'Clinical Risk Profile',
  medication_review: 'Medication & Safety Review',
};

@Injectable()
export class ReportsService {
  constructor(
    private prisma: PrismaService,
    private gemini: GeminiService,
  ) {}

  async generateReport(patientId: string, type: string = 'comprehensive') {
    const normalizedType = REPORT_TYPE_LABELS[type] ? type : 'comprehensive';

    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      include: {
        medicalRecords: { take: 20, orderBy: { recordDate: 'desc' }, include: { facility: { select: { name: true } } } },
        labResults: { take: 60, orderBy: { testDate: 'desc' }, include: { facility: { select: { name: true } } } },
        aiInsights: { take: 12, orderBy: { generatedAt: 'desc' } },
        riskAssessments: { take: 10, orderBy: { assessedAt: 'desc' } },
        vitalsLogs: { take: 10, orderBy: { recordedAt: 'desc' } },
        symptomLogs: { take: 10, orderBy: { loggedAt: 'desc' } },
        medicationReminders: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!patient) throw new NotFoundException('Patient not found');

    // Compute latest reading & trend per unique lab test directly from DB
    const labsByTest = new Map<string, typeof patient.labResults>();
    for (const lab of patient.labResults) {
      const list = labsByTest.get(lab.testName) || [];
      list.push(lab);
      labsByTest.set(lab.testName, list);
    }
    const latestLabs = Array.from(labsByTest.entries()).map(([testName, rows]) => {
      const newest = rows[0];
      const oldest = rows[rows.length - 1];
      const delta = rows.length > 1 ? Number((newest.value - oldest.value).toFixed(2)) : null;
      return {
        testName,
        value: newest.value,
        unit: newest.unit,
        referenceRange: newest.referenceRange,
        isAbnormal: newest.isAbnormal,
        testDate: newest.testDate.toISOString().slice(0, 10),
        readingsCount: rows.length,
        changeFromEarliest: delta,
      };
    });

    const latestVital = patient.vitalsLogs[0] || null;
    const activeReminders = patient.medicationReminders.filter((r) => r.isActive);

    // Build focused live context for Gemini according to report type
    const promptPayload: Record<string, any> = {
      reportType: normalizedType,
      patient: {
        fullName: patient.fullName,
        gender: patient.gender,
        bloodType: patient.bloodType,
        city: patient.city,
        chronicConditions: patient.chronicConditions,
        allergies: patient.allergies,
        medications: patient.medications,
      },
    };

    if (normalizedType === 'lab_summary' || normalizedType === 'comprehensive') {
      promptPayload.latestLabs = latestLabs;
    }
    if (normalizedType === 'risk_profile' || normalizedType === 'comprehensive') {
      promptPayload.riskAssessments = patient.riskAssessments.map((r) => ({
        condition: r.condition,
        riskLevel: r.riskLevel,
        riskScore: r.riskScore,
        factors: r.factors,
        recommendation: r.recommendation,
      }));
      promptPayload.recentSymptoms = patient.symptomLogs.slice(0, 6).map((s) => ({
        symptoms: s.symptoms,
        severity: s.severity,
        duration: s.duration,
        loggedAt: s.loggedAt.toISOString().slice(0, 10),
      }));
      promptPayload.latestVital = latestVital;
    }
    if (normalizedType === 'medication_review' || normalizedType === 'comprehensive') {
      promptPayload.activeMedicationReminders = activeReminders.map((m) => ({
        medication: m.medication,
        dosage: m.dosage,
        frequency: m.frequency,
        timeOfDay: m.timeOfDay,
        notes: m.notes,
      }));
    }
    if (normalizedType === 'comprehensive') {
      promptPayload.recentInsights = patient.aiInsights.slice(0, 6).map((i) => i.insightText);
    }

    const fallbackSummary = this.buildFallbackSummary(patient, normalizedType, latestLabs, activeReminders);

    const summary = this.gemini.isEnabled()
      ? await this.gemini
          .generateResponse(
            `Write a clear, concise 3-4 sentence executive summary for a "${REPORT_TYPE_LABELS[normalizedType]}".
Use ONLY the verified live database values in the JSON below — never invent numbers, dates, or medications.
Do not use markdown headings or raw code fences; write clean plain prose suitable for a patient health report.
<patient_data>
${JSON.stringify(promptPayload).slice(0, 9000)}
</patient_data>`,
            14000,
          )
          .catch(() => fallbackSummary)
      : fallbackSummary;

    const cleanSummary = summary.replace(/^#+\s*/gm, '').trim();
    const detailedContent = this.buildReportContent(
      patient,
      normalizedType,
      cleanSummary,
      latestLabs,
      latestVital,
      activeReminders,
    );

    const dateLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const report = await this.prisma.healthReport.create({
      data: {
        patientId,
        title: `${REPORT_TYPE_LABELS[normalizedType]} — ${dateLabel}`,
        summary: cleanSummary,
        detailedContent,
        reportType: normalizedType,
        generatedBy: this.gemini.isEnabled() ? 'gemini-ai' : 'live-data-engine',
      },
    });

    return report;
  }

  private buildFallbackSummary(
    patient: any,
    type: string,
    latestLabs: any[],
    activeReminders: any[],
  ): string {
    const abnormalCount = latestLabs.filter((l) => l.isAbnormal).length;
    if (type === 'lab_summary') {
      return `Reviewed ${latestLabs.length} distinct lab biomarkers for ${patient.fullName}, with ${abnormalCount} currently outside reference range. Discuss flagged trends with your clinician at your next follow-up.`;
    }
    if (type === 'medication_review') {
      return `Medication review covers ${patient.medications.length} listed medications, ${activeReminders.length} active reminders, and ${patient.allergies.length} documented allergies (${patient.allergies.join(', ') || 'none'}). Always confirm any regimen changes with your doctor or pharmacist.`;
    }
    if (type === 'risk_profile') {
      return `Clinical risk profile summarizes ${patient.riskAssessments.length} recorded risk assessments, ${patient.symptomLogs.length} recent symptom logs, and ${patient.chronicConditions.length} active chronic conditions (${patient.chronicConditions.join(', ') || 'none'}).`;
    }
    return `Comprehensive summary for ${patient.fullName} covering ${latestLabs.length} lab markers (${abnormalCount} outside range), ${patient.medications.length} active medications, ${patient.chronicConditions.length} chronic conditions, and ${patient.symptomLogs.length} recent symptom logs.`;
  }

  private buildReportContent(
    patient: any,
    type: string,
    summary: string,
    latestLabs: any[],
    latestVital: any,
    activeReminders: any[],
  ): string {
    const sections: string[] = [
      `## Patient Profile`,
      `- Full Name: ${patient.fullName}`,
      `- Gender: ${patient.gender}${patient.bloodType ? ` | Blood Type: ${patient.bloodType}` : ''}${patient.city ? ` | City: ${patient.city}` : ''}`,
      `- Documented Allergies: ${patient.allergies.length ? patient.allergies.join(', ') : 'None recorded'}`,
      `- Chronic Conditions: ${patient.chronicConditions.length ? patient.chronicConditions.join(', ') : 'None recorded'}`,
      '',
      `## Executive Summary`,
      summary,
    ];

    if (type === 'comprehensive' || type === 'lab_summary') {
      sections.push('', '## Latest Laboratory Biomarkers');
      if (latestLabs.length > 0) {
        for (const l of latestLabs) {
          const trend =
            l.changeFromEarliest !== null && l.changeFromEarliest !== 0
              ? ` (${l.changeFromEarliest > 0 ? '+' : ''}${l.changeFromEarliest} ${l.unit} over ${l.readingsCount} readings)`
              : '';
          sections.push(
            `- ${l.testName}: ${l.value} ${l.unit} — Ref: ${l.referenceRange} [${l.isAbnormal ? 'Flagged' : 'Normal'}] on ${l.testDate}${trend}`,
          );
        }
      } else {
        sections.push('- No laboratory results recorded yet.');
      }
    }

    if (type === 'comprehensive' || type === 'medication_review') {
      sections.push('', '## Active Medications & Adherence Schedule');
      if (patient.medications.length > 0) {
        for (const med of patient.medications) {
          sections.push(`- Prescribed: ${med}`);
        }
      } else {
        sections.push('- No medications currently listed.');
      }
      if (activeReminders.length > 0) {
        sections.push('', '## Medication Reminders');
        for (const r of activeReminders) {
          sections.push(
            `- ${r.medication} (${r.dosage}) — ${r.frequency.replace(/_/g, ' ')} at ${(r.timeOfDay || []).join(', ') || 'scheduled time'}${r.notes ? ` · ${r.notes}` : ''}`,
          );
        }
      }
    }

    if (type === 'comprehensive' || type === 'risk_profile') {
      sections.push('', '## Risk Assessments');
      if (patient.riskAssessments.length > 0) {
        for (const risk of patient.riskAssessments) {
          sections.push(
            `- ${risk.condition}: ${risk.riskLevel.toUpperCase()} risk (score ${(Number(risk.riskScore) * 100).toFixed(0)}%)${risk.factors?.length ? ` — Factors: ${risk.factors.join(', ')}` : ''}${risk.recommendation ? ` · Action: ${risk.recommendation}` : ''}`,
          );
        }
      } else {
        sections.push('- No formal risk assessments recorded yet.');
      }

      if (latestVital) {
        sections.push('', '## Latest Recorded Vitals');
        const vitalParts = [
          latestVital.systolic && latestVital.diastolic ? `BP ${latestVital.systolic}/${latestVital.diastolic} mmHg` : null,
          latestVital.heartRate ? `Heart Rate ${latestVital.heartRate} bpm` : null,
          latestVital.glucose ? `Glucose ${latestVital.glucose} mg/dL` : null,
          latestVital.spo2 ? `SpO2 ${Number(latestVital.spo2).toFixed(0)}%` : null,
          latestVital.weightKg ? `Weight ${Number(latestVital.weightKg).toFixed(1)} kg` : null,
        ].filter(Boolean);
        sections.push(`- ${vitalParts.join(' | ')} (${new Date(latestVital.recordedAt).toLocaleDateString()})`);
      }

      sections.push('', '## Recent Symptom Logs');
      if (patient.symptomLogs.length > 0) {
        for (const s of patient.symptomLogs.slice(0, 5)) {
          sections.push(
            `- ${s.symptoms.join(', ')} — Severity ${s.severity}/10${s.duration ? ` (${s.duration})` : ''} on ${new Date(s.loggedAt).toLocaleDateString()}`,
          );
        }
      } else {
        sections.push('- No recent symptoms logged.');
      }
    }

    if (type === 'comprehensive' && patient.aiInsights.length > 0) {
      sections.push('', '## Recent Clinical Insights');
      for (const ins of patient.aiInsights.slice(0, 4)) {
        sections.push(`- ${ins.insightText}`);
      }
    }

    return sections.join('\n');
  }

  async getReports(patientId: string, pagination?: PaginationDto) {
    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const [items, total] = await Promise.all([
      this.prisma.healthReport.findMany({
        where: { patientId },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { generatedAt: 'desc' },
      }),
      this.prisma.healthReport.count({ where: { patientId } }),
    ]);
    return paginated(items, total, page, limit);
  }

  async getReport(id: string) {
    const report = await this.prisma.healthReport.findUnique({
      where: { id },
      include: { patient: { select: { fullName: true, dob: true, bloodType: true } } },
    });
    if (!report) throw new NotFoundException('Health report not found');
    return report;
  }

  async deleteReport(id: string) {
    await this.getReport(id);
    return this.prisma.healthReport.delete({ where: { id } });
  }

  async generateReportPdfBuffer(id: string): Promise<{ filename: string; buffer: Buffer }> {
    const report = await this.getReport(id);
    const PDFDoc = (PDFDocument as any).default || PDFDocument;

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDoc({ margin: 50, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(20).fillColor('#0F8B8D').text('HealthSphere Health Report');
      doc.moveDown(0.3);
      doc.fontSize(14).fillColor('#111827').text(report.title);
      doc.fontSize(10).fillColor('#6B7280').text(
        `Patient: ${report.patient?.fullName || 'N/A'}   |   Type: ${REPORT_TYPE_LABELS[report.reportType] || report.reportType}   |   Generated: ${new Date(report.generatedAt).toLocaleString()}`,
      );
      doc.moveDown(0.8);
      doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#E5E7EB').stroke();
      doc.moveDown(0.8);

      const lines = (report.detailedContent || report.summary || '').split('\n');
      for (const rawLine of lines) {
        const line = rawLine.replace(/\*\*/g, '').trim();
        if (!line) {
          doc.moveDown(0.4);
        } else if (line.startsWith('## ')) {
          doc.moveDown(0.4);
          doc.fontSize(12).fillColor('#0F8B8D').text(line.replace(/^#+\s*/, ''));
          doc.moveDown(0.2);
        } else if (line.startsWith('# ')) {
          doc.fontSize(13).fillColor('#111827').text(line.replace(/^#+\s*/, ''));
          doc.moveDown(0.2);
        } else if (line.startsWith('- ')) {
          doc.fontSize(10).fillColor('#374151').text(`• ${line.slice(2)}`, { indent: 10, lineGap: 3 });
        } else {
          doc.fontSize(10.5).fillColor('#1F2937').text(line, { lineGap: 3 });
        }
      }

      doc.moveDown(1.5);
      doc.fontSize(8.5).fillColor('#6B7280').text(
        'Disclaimer: This AI-assisted report is for informational purposes only and is not a medical diagnosis. Always review with a licensed clinician.',
      );

      doc.end();
    });

    const slug = report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50);
    return { filename: `${slug || 'health-report'}.pdf`, buffer };
  }
}
