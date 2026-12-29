/**
 * HealthSphere End-to-End (E2E) Automated Test Suite
 * Tests all 37+ end-to-end flows across Public, Auth, Patient, Clinician, Admin, AI, Reports, & Commission modules.
 * Outputs structured JSON results to test/e2e-results.json for FYP Documentation & Presentation evidence.
 */
import fs from 'fs';
import path from 'path';

const BASE = process.env.API_BASE_URL || 'http://localhost:3001/api/v1';
const DOCS_URL = process.env.DOCS_URL || 'http://localhost:3001/api/docs-json';

const results = [];
const state = {};

async function req(method, urlPath, { token, body, isAbsolute = false, expectBinary = false } = {}) {
  const url = isAbsolute ? urlPath : `${BASE}${urlPath}`;
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const t0 = Date.now();
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ms = Date.now() - t0;

  let data = null;
  if (expectBinary) {
    const buf = await res.arrayBuffer();
    data = { byteLength: buf.byteLength, contentType: res.headers.get('content-type') };
  } else {
    const text = await res.text();
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
  }
  return { status: res.status, ok: res.ok, ms, data };
}

async function test(id, moduleName, title, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    const ms = Date.now() - t0;
    results.push({ id, module: moduleName, title, status: 'PASS', ms, detail: detail || 'OK' });
    console.log(`✅ [${id}] ${moduleName} — ${title} (${ms}ms)`);
  } catch (err) {
    const ms = Date.now() - t0;
    results.push({ id, module: moduleName, title, status: 'FAIL', ms, detail: err.message });
    console.error(`❌ [${id}] ${moduleName} — ${title} (${ms}ms): ${err.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function run() {
  console.log(`\n🧪 Starting HealthSphere E2E Test Suite against ${BASE}\n`);

  // 1. Health & Docs
  await test('TC-01', 'Infrastructure', 'Service health check responds 200 OK', async () => {
    const r = await req('GET', '/health');
    assert(r.status === 200, `Expected 200, got ${r.status}`);
    return `status=${r.status}`;
  });

  await test('TC-02', 'Infrastructure', 'Swagger OpenAPI JSON spec is served', async () => {
    const r = await req('GET', DOCS_URL, { isAbsolute: true });
    assert(r.status === 200 && r.data?.paths, `Expected OpenAPI paths, got ${r.status}`);
    const endpointCount = Object.keys(r.data.paths).length;
    return `${endpointCount} OpenAPI paths documented`;
  });

  // 2. Public Endpoints
  await test('TC-03', 'Public', 'Fetch public contact & platform support info', async () => {
    const r = await req('GET', '/contact/info');
    assert(r.status === 200 && r.data?.supportEmail, `Got ${r.status}`);
    return `supportEmail=${r.data.supportEmail}`;
  });

  await test('TC-04', 'Public', 'Submit public contact inquiry', async () => {
    const r = await req('POST', '/contact', {
      body: {
        name: 'E2E Evaluator',
        email: 'evaluator@uok.edu.pk',
        organization: 'UBIT FYP Panel',
        message: 'Automated E2E verification message.',
      },
    });
    assert(r.status === 201 || r.status === 200, `Got ${r.status}: ${JSON.stringify(r.data)}`);
    state.contactId = r.data?.id;
    return `created contactId=${state.contactId || 'ok'}`;
  });

  // 3. Authentication & RBAC (before authenticated directory checks)
  const tempEmail = `e2e.patient.${Date.now()}@healthsphere.pk`;
  await test('TC-05', 'Auth', 'Register new live patient account', async () => {
    const r = await req('POST', '/auth/register', {
      body: {
        email: tempEmail,
        password: 'TestPassword123!',
        role: 'patient',
        fullName: 'E2E Test Patient',
        dob: '1995-05-15',
        gender: 'Male',
        city: 'Karachi',
      },
    });
    assert(r.status === 201 || r.status === 200, `Got ${r.status}: ${JSON.stringify(r.data)}`);
    assert(r.data?.accessToken || r.data?.access_token, 'Missing accessToken');
    return `registered ${tempEmail}`;
  });

  await test('TC-06', 'Auth', 'Reject login with invalid credentials (401)', async () => {
    const r = await req('POST', '/auth/login', {
      body: { email: 'hamza.qureshi@healthsphere.pk', password: 'WrongPassword!' },
    });
    assert(r.status === 401, `Expected 401, got ${r.status}`);
    return '401 Unauthorized enforced';
  });

  await test('TC-07', 'Auth', 'Login as live seeded patient (hamza.qureshi@healthsphere.pk)', async () => {
    const r = await req('POST', '/auth/login', {
      body: { email: 'hamza.qureshi@healthsphere.pk', password: 'HealthSphere@2026' },
    });
    assert(r.status === 200 || r.status === 201, `Got ${r.status}: ${JSON.stringify(r.data)}`);
    state.patientToken = r.data.accessToken || r.data.access_token;
    state.patientRefresh = r.data.refreshToken || r.data.refresh_token;
    assert(state.patientToken, 'Missing patient JWT');
    return `authenticated ${r.data.user?.email || 'hamza.qureshi@healthsphere.pk'}`;
  });

  await test('TC-08', 'Auth', 'Fetch authenticated profile via /auth/me', async () => {
    const r = await req('GET', '/auth/me', { token: state.patientToken });
    assert(r.status === 200 && r.data?.email === 'hamza.qureshi@healthsphere.pk', `Got ${r.status}`);
    state.patientId = r.data?.patient?.id;
    assert(state.patientId, 'Missing patient.id in /auth/me');
    return `verified role=${r.data.role}, patientId=${state.patientId}`;
  });

  await test('TC-09', 'Auth', 'Refresh JWT access token using refreshToken', async () => {
    const r = await req('POST', '/auth/refresh', { body: { refreshToken: state.patientRefresh } });
    assert(r.status === 200 || r.status === 201, `Got ${r.status}`);
    state.patientToken = r.data.accessToken || r.data.access_token || state.patientToken;
    return 'token refreshed successfully';
  });

  await test('TC-10', 'Directory', 'List healthcare facilities directory (authenticated)', async () => {
    const r = await req('GET', '/facilities?limit=50', { token: state.patientToken });
    assert(r.status === 200, `Got ${r.status}`);
    const items = Array.isArray(r.data) ? r.data : r.data?.data || r.data?.items || [];
    assert(items.length >= 10, `Expected >=10 facilities, got ${items.length}`);
    state.facilityId = items[0].id;
    return `${items.length} facilities returned`;
  });

  await test('TC-11', 'Directory', 'List clinicians & specialty metadata (authenticated)', async () => {
    const r1 = await req('GET', '/clinicians?limit=50', { token: state.patientToken });
    const r2 = await req('GET', '/clinicians/metadata', { token: state.patientToken });
    assert(r1.status === 200 && r2.status === 200, `Got ${r1.status}/${r2.status}`);
    const items = Array.isArray(r1.data) ? r1.data : r1.data?.data || [];
    assert(items.length >= 12, `Expected >=12 clinicians, got ${items.length}`);
    return `${items.length} clinicians across ${(r2.data?.specialties || []).length} specialties`;
  });

  await test('TC-12', 'RBAC', 'Block patient from Admin metrics endpoint (403 Forbidden)', async () => {
    const r = await req('GET', '/admin/metrics', { token: state.patientToken });
    assert(r.status === 403, `Expected 403, got ${r.status}`);
    return '403 Forbidden enforced';
  });

  // 4. Patient Portal E2E
  await test('TC-13', 'Patients', 'Read & update patient profile details', async () => {
    const r1 = await req('GET', `/patients/${state.patientId}`, { token: state.patientToken });
    assert(r1.status === 200 && r1.data?.fullName === 'Hamza Qureshi', `Got ${r1.status}`);
    const r2 = await req('PATCH', `/patients/${state.patientId}`, {
      token: state.patientToken,
      body: { lifestyleNotes: 'Software engineer, walks 30 min daily, non-smoker (E2E verified)' },
    });
    assert(r2.status === 200, `PATCH got ${r2.status}`);
    return 'profile read & patched';
  });

  await test('TC-14', 'Patients', 'Fetch unified chronological medical timeline', async () => {
    const r = await req('GET', `/patients/${state.patientId}/timeline`, { token: state.patientToken });
    assert(r.status === 200, `Got ${r.status}`);
    const count = Array.isArray(r.data) ? r.data.length : (r.data?.events || r.data?.data || []).length;
    assert(count > 0, 'Timeline is empty');
    return `${count} timeline items aggregated`;
  });

  await test('TC-15', 'Medical Records', 'Full CRUD lifecycle (Create, Read, Update, Delete)', async () => {
    const c = await req('POST', `/patients/${state.patientId}/records`, {
      token: state.patientToken,
      body: {
        facilityId: state.facilityId,
        recordType: 'note',
        title: 'E2E Verification Clinical Note',
        recordDate: new Date().toISOString(),
        content: 'Automated test clinical note.',
        sourceFormat: 'structured',
      },
    });
    assert(c.status === 201 || c.status === 200, `Create got ${c.status}: ${JSON.stringify(c.data)}`);
    const id = c.data.id;
    const g = await req('GET', `/records/${id}`, { token: state.patientToken });
    assert(g.status === 200, `Get got ${g.status}`);
    const u = await req('PATCH', `/records/${id}`, {
      token: state.patientToken,
      body: { title: 'E2E Verification Note (Updated)' },
    });
    assert(u.status === 200, `Update got ${u.status}`);
    const d = await req('DELETE', `/records/${id}`, { token: state.patientToken });
    assert(d.status === 200 || d.status === 204, `Delete got ${d.status}`);
    return `CRUD verified for record ${id}`;
  });

  await test('TC-16', 'Labs', 'List, create & delete laboratory result', async () => {
    const list = await req('GET', `/patients/${state.patientId}/lab-results`, { token: state.patientToken });
    assert(list.status === 200, `List got ${list.status}`);
    const created = await req('POST', `/patients/${state.patientId}/lab-results`, {
      token: state.patientToken,
      body: {
        facilityId: state.facilityId,
        testName: 'Vitamin D (25-OH)',
        value: 24.5,
        unit: 'ng/mL',
        referenceRange: '30-100',
        testDate: new Date().toISOString(),
        category: 'metabolic',
        isAbnormal: true,
      },
    });
    assert(created.status === 201 || created.status === 200, `Create got ${created.status}: ${JSON.stringify(created.data)}`);
    const del = await req('DELETE', `/lab-results/${created.data.id}`, { token: state.patientToken });
    assert(del.status === 200 || del.status === 204, `Delete got ${del.status}`);
    return 'lab result create + delete verified';
  });

  await test('TC-17', 'Vitals', 'Log, retrieve & delete patient vital signs', async () => {
    const c = await req('POST', `/patients/${state.patientId}/vitals`, {
      token: state.patientToken,
      body: { systolic: 122, diastolic: 78, heartRate: 71, tempC: 36.7, spo2: 99, glucose: 112, weightKg: 80.5 },
    });
    assert(c.status === 201 || c.status === 200, `Create got ${c.status}: ${JSON.stringify(c.data)}`);
    const l = await req('GET', `/patients/${state.patientId}/vitals`, { token: state.patientToken });
    assert(l.status === 200, `List got ${l.status}`);
    const d = await req('DELETE', `/vitals/${c.data.id}`, { token: state.patientToken });
    assert(d.status === 200 || d.status === 204, `Delete got ${d.status}`);
    return 'vitals CRUD verified';
  });

  await test('TC-18', 'Symptoms & Triage', 'Log symptoms, trigger AI triage analysis & cleanup', async () => {
    const c = await req('POST', `/patients/${state.patientId}/symptoms`, {
      token: state.patientToken,
      body: { symptoms: ['mild headache', 'fatigue'], severity: 4, duration: '1 day', notes: 'E2E test symptom' },
    });
    assert(c.status === 201 || c.status === 200, `Create got ${c.status}: ${JSON.stringify(c.data)}`);
    const a = await req('GET', `/patients/${state.patientId}/symptoms/analysis`, { token: state.patientToken });
    assert(a.status === 200, `Analysis got ${a.status}`);
    const d = await req('DELETE', `/symptoms/${c.data.id}`, { token: state.patientToken });
    assert(d.status === 200 || d.status === 204, `Delete got ${d.status}`);
    return 'symptom log + AI triage verified';
  });

  await test('TC-19', 'Medications', 'Reminder CRUD & Drug Interaction Checker', async () => {
    const c = await req('POST', `/patients/${state.patientId}/medication-reminders`, {
      token: state.patientToken,
      body: {
        medication: 'Omega-3 1000mg',
        dosage: '1 capsule',
        frequency: 'daily',
        timeOfDay: ['09:00'],
        startDate: new Date().toISOString(),
      },
    });
    assert(c.status === 201 || c.status === 200, `Create got ${c.status}: ${JSON.stringify(c.data)}`);
    const ix = await req('POST', '/medications/check-interactions', {
      token: state.patientToken,
      body: { medications: ['Aspirin', 'Warfarin', 'Metformin'] },
    });
    assert(ix.status === 200 || ix.status === 201, `Interaction check got ${ix.status}`);
    await req('DELETE', `/medication-reminders/${c.data.id}`, { token: state.patientToken });
    return 'reminder CRUD + interaction engine verified';
  });

  await test('TC-20', 'AI Insights', 'Fetch & generate longitudinal patient AI insights', async () => {
    const r = await req('GET', `/patients/${state.patientId}/insights`, { token: state.patientToken });
    assert(r.status === 200, `Got ${r.status}`);
    const g = await req('POST', `/patients/${state.patientId}/insights/generate`, { token: state.patientToken });
    assert(g.status === 200 || g.status === 201, `Generate got ${g.status}`);
    return 'insights fetch & generation verified';
  });

  await test('TC-21', 'Documents & OCR', 'List & download OCR-processed PDF document (Ahmed Khan)', async () => {
    const login = await req('POST', '/auth/login', { body: { email: 'patient@demo.com', password: 'demo123' } });
    const tok = login.data.accessToken || login.data.access_token;
    const me = await req('GET', '/auth/me', { token: tok });
    const pid = me.data?.patient?.id;
    const list = await req('GET', `/patients/${pid}/documents`, { token: tok });
    assert(list.status === 200, `List got ${list.status}`);
    const docs = Array.isArray(list.data) ? list.data : list.data?.data || [];
    assert(docs.length > 0, 'No documents found');
    const file = await req('GET', `/documents/${docs[0].id}/file`, { token: tok, expectBinary: true });
    assert(file.status === 200 && file.data.byteLength > 100, `File download got ${file.status}, bytes=${file.data?.byteLength}`);
    return `downloaded ${docs[0].fileName} (${file.data.byteLength} bytes)`;
  });

  await test('TC-22', 'Data Consent', 'List & update facility data-sharing consent', async () => {
    const r1 = await req('GET', `/patients/${state.patientId}/consents`, { token: state.patientToken });
    assert(r1.status === 200, `Got ${r1.status}`);
    const r2 = await req('PATCH', `/patients/${state.patientId}/consents`, {
      token: state.patientToken,
      body: { facilityId: state.facilityId, granted: true },
    });
    assert(r2.status === 200, `Patch got ${r2.status}`);
    return 'consent toggle verified';
  });

  // 5. Smart Doctor Matching, Booking & Commission Engine
  await test('TC-23', 'Smart Matching', 'Match clinicians by symptoms, location & budget', async () => {
    const r = await req('POST', '/clinicians/match', {
      token: state.patientToken,
      body: { symptoms: ['chest pain', 'high blood pressure'], location: 'Karachi', maxFee: 5000 },
    });
    assert(r.status === 200 || r.status === 201, `Got ${r.status}: ${JSON.stringify(r.data)}`);
    const matches = r.data?.doctors || r.data?.results || r.data?.matches || [];
    assert(Array.isArray(matches) && matches.length > 0, `No clinician matches returned (keys=${Object.keys(r.data || {}).join(',')})`);
    state.matchedClinicianId = matches[0].clinician?.id || matches[0].id;
    return `top match score=${matches[0].matchScore ?? 'ranked'} (${matches.length} doctors, specialties=${(r.data?.recommendedSpecialties || []).join(', ')})`;
  });

  await test('TC-24', 'Scheduling', 'Fetch available time slots for matched clinician', async () => {
    const futureDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const r = await req('GET', `/clinicians/${state.matchedClinicianId}/slots?date=${futureDate}`, {
      token: state.patientToken,
    });
    assert(r.status === 200, `Got ${r.status}`);
    return `slots queried for ${futureDate}`;
  });

  await test('TC-25', 'Appointments', 'Book appointment with automatic commission calculation', async () => {
    const scheduledAt = new Date(Date.now() + 14 * 86400000).toISOString();
    const r = await req('POST', '/appointments', {
      token: state.patientToken,
      body: {
        clinicianId: state.matchedClinicianId,
        scheduledAt,
        reason: 'E2E Verification Cardiology Consultation',
        isVirtual: true,
        symptoms: ['high blood pressure'],
        patientLocation: 'Karachi',
      },
    });
    assert(r.status === 201 || r.status === 200, `Got ${r.status}: ${JSON.stringify(r.data)}`);
    state.appointmentId = r.data.id;
    assert(r.data.consultationFee > 0 && r.data.platformCommissionAmount > 0, 'Commission not calculated');
    return `booked ref=${r.data.bookingReference}, fee=PKR ${r.data.consultationFee}, comm=PKR ${r.data.platformCommissionAmount}`;
  });

  // 6. Health Reports & PDF Export
  await test('TC-26', 'Reports & PDF', 'List health reports & download generated PDF binary', async () => {
    const list = await req('GET', `/patients/${state.patientId}/reports`, { token: state.patientToken });
    assert(list.status === 200, `List got ${list.status}`);
    const items = Array.isArray(list.data) ? list.data : list.data?.data || [];
    assert(items.length > 0, 'No reports found');
    const pdf = await req('GET', `/reports/${items[0].id}/pdf`, { token: state.patientToken, expectBinary: true });
    assert(pdf.status === 200 && pdf.data.byteLength > 500, `PDF got ${pdf.status}, bytes=${pdf.data?.byteLength}`);
    return `PDF exported (${pdf.data.byteLength} bytes)`;
  });

  // 7. Notifications & AI Chat
  await test('TC-27', 'Notifications', 'List notifications & check unread count', async () => {
    const l = await req('GET', '/notifications', { token: state.patientToken });
    const u = await req('GET', '/notifications/unread-count', { token: state.patientToken });
    assert(l.status === 200 && u.status === 200, `Got ${l.status}/${u.status}`);
    return `unread=${u.data?.count ?? u.data?.unreadCount ?? 0}`;
  });

  await test('TC-28', 'AI Chat', 'Retrieve bilingual AI chat sessions & message history', async () => {
    const s = await req('GET', '/ai/sessions', { token: state.patientToken });
    assert(s.status === 200, `Sessions got ${s.status}`);
    const items = Array.isArray(s.data) ? s.data : s.data?.data || [];
    assert(items.length > 0, 'No AI chat sessions');
    const m = await req('GET', `/ai/sessions/${items[0].id}/messages`, { token: state.patientToken });
    assert(m.status === 200, `Messages got ${m.status}`);
    return `${items.length} sessions verified`;
  });

  // 8. Clinician Portal E2E
  await test('TC-29', 'Clinician', 'Login as verified real clinician (Dr. Abdul Baqi, AKUH) & fetch KPIs', async () => {
    const login = await req('POST', '/auth/login', {
      body: { email: 'dr.abdul.baqi@healthsphere.pk', password: 'HealthSphere@2026' },
    });
    assert(login.status === 200 || login.status === 201, `Login got ${login.status}`);
    state.clinToken = login.data.accessToken || login.data.access_token;
    const me = await req('GET', '/auth/me', { token: state.clinToken });
    state.clinId = me.data?.clinician?.id;
    assert(state.clinId, 'Missing clinician.id in /auth/me');
    const pts = await req('GET', `/clinicians/${state.clinId}/patients`, { token: state.clinToken });
    const kpis = await req('GET', `/clinicians/${state.clinId}/analytics/kpis`, { token: state.clinToken });
    assert(pts.status === 200 && kpis.status === 200, `Got ${pts.status}/${kpis.status}`);
    return `clinician=${me.data?.clinician?.fullName} (${me.data?.clinician?.facilityName}) analytics verified`;
  });

  await test('TC-30', 'Clinician', 'Confirm appointment & verify earnings ledger', async () => {
    const upd = await req('PATCH', `/appointments/${state.appointmentId}`, {
      token: state.clinToken,
      body: { status: 'confirmed' },
    });
    assert(upd.status === 200, `Confirm got ${upd.status}`);
    const earn = await req('GET', `/clinicians/${state.clinId}/earnings`, { token: state.clinToken });
    assert(earn.status === 200, `Earnings got ${earn.status}`);
    return 'appointment confirmed + earnings verified';
  });

  await test('TC-31', 'Clinician Notes', 'Create & read private clinical note on patient', async () => {
    const c = await req('POST', `/patients/${state.patientId}/notes`, {
      token: state.clinToken,
      body: { noteText: 'E2E verified clinical observation — stable vitals.' },
    });
    assert(c.status === 201 || c.status === 200, `Create note got ${c.status}`);
    const g = await req('GET', `/patients/${state.patientId}/notes`, { token: state.clinToken });
    assert(g.status === 200, `Get notes got ${g.status}`);
    return 'clinician note created & read';
  });

  // 9. Admin Portal E2E
  await test('TC-32', 'Admin', 'Login as live Ops Admin (ops.admin@healthsphere.pk) & view metrics', async () => {
    const login = await req('POST', '/auth/login', {
      body: { email: 'ops.admin@healthsphere.pk', password: 'HealthSphere@2026' },
    });
    assert(login.status === 200 || login.status === 201, `Login got ${login.status}`);
    state.adminToken = login.data.accessToken || login.data.access_token;
    const m = await req('GET', '/admin/metrics', { token: state.adminToken });
    assert(m.status === 200, `Metrics got ${m.status}`);
    return `metrics retrieved (status 200)`;
  });

  await test('TC-33', 'Admin', 'Read & verify platform commission settings', async () => {
    const s = await req('GET', '/admin/platform-settings', { token: state.adminToken });
    assert(s.status === 200 && s.data?.commissionRatePct === 15, `Got ${s.status}`);
    return `commissionRatePct=${s.data.commissionRatePct}%, currency=${s.data.currency}`;
  });

  await test('TC-34', 'Admin', 'Audit commission ledgers & resource explorers', async () => {
    const c = await req('GET', '/admin/commissions', { token: state.adminToken });
    assert(c.status === 200, `Commissions got ${c.status}`);
    for (const resName of ['users', 'clinicians', 'facilities', 'appointments', 'contact-messages']) {
      const r = await req('GET', `/admin/resources/${resName}`, { token: state.adminToken });
      assert(r.status === 200, `Resource ${resName} got ${r.status}`);
    }
    return 'all 5 admin resources + commissions verified';
  });

  await test('TC-35', 'Appointments', 'Cancel synthetic E2E appointment cleanly', async () => {
    const r = await req('PATCH', `/appointments/${state.appointmentId}`, {
      token: state.adminToken,
      body: { status: 'cancelled' },
    });
    assert(r.status === 200, `Cancel got ${r.status}`);
    return 'synthetic appointment cancelled';
  });

  // Summary
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const totalMs = results.reduce((acc, r) => acc + r.ms, 0);

  const report = {
    executedAt: new Date().toISOString(),
    apiBaseUrl: BASE,
    total: results.length,
    passed,
    failed,
    passRatePct: Number(((passed / results.length) * 100).toFixed(1)),
    totalDurationMs: totalMs,
    results,
  };

  const outDir = path.resolve('test');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'e2e-results.json'), JSON.stringify(report, null, 2));

  console.log(`\n══════════════════════════════════════════════════`);
  console.log(`📊 E2E Summary: ${passed}/${results.length} PASSED (${report.passRatePct}%) in ${totalMs}ms`);
  console.log(`📄 Saved report to test/e2e-results.json`);
  console.log(`══════════════════════════════════════════════════\n`);

  if (failed > 0) process.exit(1);
}

run().catch((e) => {
  console.error('Fatal E2E runner error:', e);
  process.exit(1);
});
