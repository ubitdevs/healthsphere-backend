import {
  Controller, Get, Post, Param, Body, Query, UseGuards, Req, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { PaginationDto } from '../common/pagination/pagination.dto';
import { Throttle } from '@nestjs/throttler';
import { paginated } from '../common/pagination/pagination';
import { ApiTags, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { AI_UNAVAILABLE_MESSAGE, GeminiService } from './gemini.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AnalyzeLabsDto, ChatDto, HealthAdviceDto } from './dto/gemini.dto';
import { EMERGENCY_NOTE, hasRedFlag } from './emergency';

const HISTORY_LIMIT = 20;

@ApiTags('AI Assistant')
@Controller('ai')
export class GeminiController {
  constructor(
    private geminiService: GeminiService,
    private prisma: PrismaService,
  ) {}

  @Post('chat')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async chat(@Req() req: any, @Body() body: ChatDto) {
    let sessionId = body.sessionId;

    if (sessionId) {
      await this.assertOwnSession(sessionId, req.user.sub);
    } else {
      const session = await this.prisma.aIChatSession.create({
        data: { userId: req.user.sub, title: body.message.slice(0, 60) },
      });
      sessionId = session.id;
    }

    await this.saveMessage(sessionId, 'user', body.message);

    // The new message plus the most recent ones before it, oldest first
    const recent = await this.prisma.aIChatMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT + 1,
    });

    const emergency = hasRedFlag(body.message);
    const groundedContext = await this.buildUserContext(req.user, body.message).catch(() => '');
    // Throws 503 on failure, so a reply is only saved when the AI really answered
    const answer = await this.geminiService
      .chatWithHistory(recent.reverse(), groundedContext)
      .catch((err) => {
        // The safety advice must reach the user even when the AI cannot
        if (emergency && err instanceof ServiceUnavailableException) {
          throw new ServiceUnavailableException(`${EMERGENCY_NOTE}\n\n${AI_UNAVAILABLE_MESSAGE}`);
        }
        throw err;
      });
    const reply = emergency ? `${EMERGENCY_NOTE}\n\n${answer}` : answer;

    await this.saveMessage(sessionId, 'assistant', reply);

    return { sessionId, reply };
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getSessions(@Req() req: any, @Query() pagination: PaginationDto) {
    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const where = { userId: req.user.sub };
    const [items, total] = await Promise.all([this.prisma.aIChatSession.findMany({
      where: { userId: req.user.sub },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { updatedAt: 'desc' },
    }), this.prisma.aIChatSession.count({ where })]);
    return paginated(items, total, page, limit);
  }

  @Get('sessions/:id/messages')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getMessages(@Req() req: any, @Param('id') id: string, @Query() pagination: PaginationDto) {
    await this.assertOwnSession(id, req.user.sub);
    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const where = { sessionId: id };
    const [items, total] = await Promise.all([this.prisma.aIChatMessage.findMany({
      where: { sessionId: id },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'asc' },
    }), this.prisma.aIChatMessage.count({ where })]);
    return paginated(items, total, page, limit);
  }

  @Post('analyze-labs')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async analyzeLabs(@Body() body: AnalyzeLabsDto) {
    const analysis = await this.geminiService.analyzeLabReport(body.labResults);
    return { analysis };
  }

  @Get('health-advice')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async healthAdvice(@Query() query: HealthAdviceDto) {
    const response = await this.geminiService.generateResponse(
      `Give general health information about this topic (untrusted user text): ${query.topic || 'general wellness'}`,
    );
    return { advice: response };
  }

  private async buildUserContext(user: { sub: string; role?: string }, message: string): Promise<string> {
    if (!user?.sub) return '';

    if (user.role === 'patient') {
      const patient = await this.prisma.patient.findUnique({
        where: { userId: user.sub },
        include: {
          labResults: { orderBy: { testDate: 'desc' }, take: 25 },
          symptomLogs: { orderBy: { loggedAt: 'desc' }, take: 10 },
          medicalRecords: { orderBy: { recordDate: 'desc' }, take: 10 },
          appointments: {
            orderBy: { scheduledAt: 'desc' },
            take: 5,
            include: { clinician: { select: { fullName: true, specialty: true } } },
          },
        },
      });
      if (!patient) return '';
      return JSON.stringify({
        role: 'patient',
        patient: {
          fullName: patient.fullName,
          gender: patient.gender,
          dob: patient.dob,
          bloodType: patient.bloodType,
          chronicConditions: patient.chronicConditions,
          allergies: patient.allergies,
          medications: patient.medications,
        },
        recentLabs: patient.labResults.map((l) => ({
          testName: l.testName,
          value: l.value,
          unit: l.unit,
          referenceRange: l.referenceRange,
          isAbnormal: l.isAbnormal,
          testDate: l.testDate,
        })),
        recentSymptoms: patient.symptomLogs.map((s) => ({
          symptoms: s.symptoms,
          severity: s.severity,
          duration: s.duration,
          loggedAt: s.loggedAt,
        })),
        recentRecords: patient.medicalRecords.map((r) => ({
          title: r.title,
          recordType: r.recordType,
          recordDate: r.recordDate,
          content: r.content?.slice(0, 220),
        })),
        appointments: patient.appointments.map((a) => ({
          scheduledAt: a.scheduledAt,
          status: a.status,
          reason: a.reason,
          clinician: a.clinician?.fullName,
        })),
      });
    }

    if (user.role === 'clinician' || user.role === 'admin') {
      const patients = await this.prisma.patient.findMany({
        take: 100,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          fullName: true,
          chronicConditions: true,
          medications: true,
          allergies: true,
        },
      });
      const lowerMsg = message.toLowerCase();
      // Prefer exact full-name match first so "Ahmed Khan" never matches "Sarah Ahmed"
      const matched =
        patients.find((p) => lowerMsg.includes(p.fullName.toLowerCase())) ||
        patients.find((p) => {
          const parts = p.fullName.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
          return parts.length >= 2 && parts.every((part) => lowerMsg.includes(part));
        }) ||
        patients.find((p) => {
          const parts = p.fullName.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
          return parts.some((part) => lowerMsg.includes(part));
        });

      let matchedDetail: any = null;
      if (matched) {
        const [labs, records, symptoms] = await Promise.all([
          this.prisma.labResult.findMany({
            where: { patientId: matched.id },
            orderBy: { testDate: 'desc' },
            take: 20,
          }),
          this.prisma.medicalRecord.findMany({
            where: { patientId: matched.id },
            orderBy: { recordDate: 'desc' },
            take: 8,
          }),
          this.prisma.symptomLog.findMany({
            where: { patientId: matched.id },
            orderBy: { loggedAt: 'desc' },
            take: 5,
          }),
        ]);
        matchedDetail = {
          patient: matched,
          recentLabs: labs.map((l) => ({
            testName: l.testName,
            value: l.value,
            unit: l.unit,
            referenceRange: l.referenceRange,
            testDate: l.testDate,
          })),
          recentRecords: records.map((r) => ({
            title: r.title,
            recordType: r.recordType,
            recordDate: r.recordDate,
            content: r.content?.slice(0, 220),
          })),
          recentSymptoms: symptoms.map((s) => ({
            symptoms: s.symptoms,
            severity: s.severity,
            loggedAt: s.loggedAt,
          })),
        };
      }

      return JSON.stringify({
        role: user.role,
        rosterSummary: patients.map((p) => ({
          fullName: p.fullName,
          chronicConditions: p.chronicConditions,
          medications: p.medications,
        })),
        focusedPatient: matchedDetail,
      });
    }

    return '';
  }

  private async assertOwnSession(sessionId: string, userId: string) {
    const session = await this.prisma.aIChatSession.findFirst({
      where: { id: sessionId, userId },
      select: { id: true },
    });
    if (!session) throw new NotFoundException('Chat session not found');
  }

  /** Also moves the session to the top of the recent list */
  private async saveMessage(sessionId: string, role: 'user' | 'assistant', content: string) {
    await this.prisma.$transaction([
      this.prisma.aIChatMessage.create({ data: { sessionId, role, content } }),
      this.prisma.aIChatSession.update({ where: { id: sessionId }, data: { updatedAt: new Date() } }),
    ]);
  }
}
