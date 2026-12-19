import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import type {DecodedIdToken} from 'firebase-admin/auth';
import {createExpressApp, type TokenVerifier} from '../server.ts';
import {
  calculateExamResults,
  computeFinancialSummary,
  DEFAULT_GPA_GRADING_BANDS,
  DEFAULT_QAWMI_GRADING_BANDS,
  detectRoutineConflict,
  validateFinanceOperation,
} from '../src/lib/erpMath.ts';
import {canAccessTenantResource, sanitizeSafeUrl} from '../src/lib/rbac.ts';
import type {
  ClassRoutineSlot,
  DonationRecord,
  ExamMarkEntry,
  Examination,
  FinanceAccount,
  FinanceTransaction,
  GradingScale,
  PayrollRecord,
  StudentFeeInvoice,
  TenantMembership,
} from '../src/types/madrasa.ts';

function makeDecodedToken(overrides: Partial<DecodedIdToken>): DecodedIdToken {
  return {
    aud: 'opar-shop',
    auth_time: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    firebase: {identities: {}, sign_in_provider: 'password'},
    iat: Math.floor(Date.now() / 1000),
    iss: 'https://securetoken.google.com/opar-shop',
    sub: overrides.uid || 'user-1',
    uid: overrides.uid || 'user-1',
    email: overrides.email || 'user@madrasaos.bd',
    email_verified: true,
    ...overrides,
  };
}

const TOKENS: Record<string, DecodedIdToken> = {
  'token-muhtamim-a': makeDecodedToken({
    uid: 'uid-muhtamim-a',
    email: 'muhtamim-a@rahmania.bd',
  }),
  'token-ustad-a': makeDecodedToken({
    uid: 'uid-ustad-a',
    email: 'ustad-a@rahmania.bd',
  }),
  'token-muhasib-a': makeDecodedToken({
    uid: 'uid-muhasib-a',
    email: 'muhasib-a@rahmania.bd',
  }),
  'token-student-a': makeDecodedToken({
    uid: 'uid-student-a',
    email: 'student-a@rahmania.bd',
  }),
  'token-disabled-a': makeDecodedToken({
    uid: 'uid-disabled-a',
    email: 'disabled@rahmania.bd',
  }),
  'token-super-admin': makeDecodedToken({
    uid: 'uid-super-admin',
    email: 'saifuladobesunny@gmail.com',
    email_verified: true,
  }),
};

const mockVerifier: TokenVerifier = async (token: string) => {
  const found = TOKENS[token];
  if (!found) {
    throw new Error('Invalid test token');
  }
  return found;
};

function makeMembership(params: {
  tenantId: string;
  userId: string;
  userEmail: string;
  roleKey: TenantMembership['roleKey'];
  status?: TenantMembership['status'];
}): TenantMembership {
  return {
    id: `${params.tenantId}_${params.userId}`,
    tenantId: params.tenantId,
    userId: params.userId,
    userEmail: params.userEmail,
    displayName: params.userEmail,
    roleKey: params.roleKey,
    status: params.status ?? 'active',
  };
}

async function runTests() {
  const app = await createExpressApp({
    tokenVerifier: mockVerifier,
    rateLimitMax: 25,
    inquiryRateLimitMax: 3,
    attachVite: false,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Tenant A cannot access Tenant B's data
    const muhtamimAMembership = makeMembership({
      tenantId: 'tenant-a',
      userId: 'uid-muhtamim-a',
      userEmail: 'muhtamim-a@rahmania.bd',
      roleKey: 'muhtamim',
    });

    const crossTenantRes = await fetch(`${baseUrl}/api/tenants/tenant-b/authorize-action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhtamim-a',
      },
      body: JSON.stringify({
        module: 'students',
        action: 'view',
        membership: muhtamimAMembership,
      }),
    });
    assert.equal(crossTenantRes.status, 403, 'Tenant A muhtamim must be rejected from Tenant B');

    const headerMismatchRes = await fetch(`${baseUrl}/api/tenants/tenant-b/authorize-action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhtamim-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        module: 'students',
        action: 'view',
        membership: muhtamimAMembership,
      }),
    });
    assert.equal(headerMismatchRes.status, 403, 'Cross-tenant header mismatch must be rejected with 403');

    // 2. Teacher (ustad) cannot access Accountant (muhasib) functions
    const ustadMembership = makeMembership({
      tenantId: 'tenant-a',
      userId: 'uid-ustad-a',
      userEmail: 'ustad-a@rahmania.bd',
      roleKey: 'ustad',
    });
    const muhasibMembership = makeMembership({
      tenantId: 'tenant-a',
      userId: 'uid-muhasib-a',
      userEmail: 'muhasib-a@rahmania.bd',
      roleKey: 'muhasib',
    });

    for (const action of ['view', 'create', 'approve'] as const) {
      const deniedUstad = await fetch(`${baseUrl}/api/tenants/tenant-a/authorize-action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-ustad-a',
          'x-tenant-id': 'tenant-a',
        },
        body: JSON.stringify({
          module: 'finance',
          action,
          membership: ustadMembership,
        }),
      });
      assert.equal(deniedUstad.status, 403, `Ustad must not access finance.${action}`);

      const allowedMuhasib = await fetch(`${baseUrl}/api/tenants/tenant-a/authorize-action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-muhasib-a',
          'x-tenant-id': 'tenant-a',
        },
        body: JSON.stringify({
          module: 'finance',
          action,
          membership: muhasibMembership,
        }),
      });
      assert.equal(allowedMuhasib.status, 200, `Muhasib should access finance.${action}`);
    }

    // 3. Student cannot access Admin functions
    const studentMembership = makeMembership({
      tenantId: 'tenant-a',
      userId: 'uid-student-a',
      userEmail: 'student-a@rahmania.bd',
      roleKey: 'student',
    });

    for (const check of [
      {module: 'users', action: 'manage'},
      {module: 'roles', action: 'create'},
      {module: 'settings', action: 'edit'},
      {module: 'students', action: 'create'},
      {module: 'finance', action: 'view'},
    ] as const) {
      const deniedStudent = await fetch(`${baseUrl}/api/tenants/tenant-a/authorize-action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-student-a',
          'x-tenant-id': 'tenant-a',
        },
        body: JSON.stringify({
          module: check.module,
          action: check.action,
          membership: studentMembership,
        }),
      });
      assert.equal(
        deniedStudent.status,
        403,
        `Student must not access ${check.module}.${check.action}`,
      );
    }

    const allowedStudentAcademics = await fetch(`${baseUrl}/api/tenants/tenant-a/authorize-action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-student-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        module: 'academics',
        action: 'view',
        membership: studentMembership,
      }),
    });
    assert.equal(allowedStudentAcademics.status, 200, 'Student may view academics');

    // 4. Disabled users cannot access protected resources
    const disabledMembership = makeMembership({
      tenantId: 'tenant-a',
      userId: 'uid-disabled-a',
      userEmail: 'disabled@rahmania.bd',
      roleKey: 'muhtamim',
    });
    const disabledRes = await fetch(`${baseUrl}/api/tenants/tenant-a/authorize-action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-disabled-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        module: 'students',
        action: 'view',
        accountStatus: 'disabled',
        membership: disabledMembership,
      }),
    });
    assert.equal(disabledRes.status, 403, 'Disabled user must be denied all tenant actions');

    const localDisabledCheck = canAccessTenantResource({
      actorUid: 'uid-disabled-a',
      accountStatus: 'disabled',
      membership: disabledMembership,
      targetTenantId: 'tenant-a',
      module: 'students',
      action: 'view',
    });
    assert.equal(localDisabledCheck.allowed, false);

    const rulesSource = await fs.readFile(path.resolve('firestore.rules'), 'utf8');
    assert.match(rulesSource, /function isActiveAccount\(\)/);
    assert.match(rulesSource, /isActiveAccount\(\)/);

    // 5. Unauthorized API requests & rate limiting
    const missingTokenRes = await fetch(`${baseUrl}/api/auth/session`);
    assert.equal(missingTokenRes.status, 401, 'Missing bearer token must return 401');

    const badTokenRes = await fetch(`${baseUrl}/api/auth/session`, {
      headers: {Authorization: 'Bearer forged-jwt-token'},
    });
    assert.equal(badTokenRes.status, 401, 'Invalid bearer token must return 401');

    const nonSuperAdminEvents = await fetch(`${baseUrl}/api/audit/security-events`, {
      headers: {Authorization: 'Bearer token-muhtamim-a'},
    });
    assert.equal(nonSuperAdminEvents.status, 403, 'Non-Super-Admin must not read security events');

    // Trigger rate limiter on /api/tenants/validate-slug (limit = 25)
    let hit429 = false;
    let retryAfterHeader = '';
    for (let i = 0; i < 30; i += 1) {
      const slugRes = await fetch(`${baseUrl}/api/tenants/validate-slug`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-muhtamim-a',
        },
        body: JSON.stringify({slug: 'rahmania-dhaka'}),
      });
      if (slugRes.status === 429) {
        hit429 = true;
        retryAfterHeader = slugRes.headers.get('retry-after') || '';
        break;
      }
    }
    assert.equal(hit429, true, 'Sliding rate limiter must return 429 after threshold');
    assert.ok(Number(retryAfterHeader) >= 1, '429 response must include Retry-After header');

    // 6. Super Admin actions & failed logins are logged without exposing secrets
    const auditPost = await fetch(`${baseUrl}/api/audit/auth-event`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        eventType: 'LOGIN_FAILED',
        email: 'attacker@example.com',
        summary: 'Failed login attempt carrying Password123 token-xyz secret-abc',
      }),
    });
    assert.equal(auditPost.status, 201);

    const eventsRes = await fetch(`${baseUrl}/api/audit/security-events`, {
      headers: {Authorization: 'Bearer token-super-admin'},
    });
    assert.equal(eventsRes.status, 200);
    const eventsJson = (await eventsRes.json()) as {
      events: Array<{eventType: string; summary: string; actorEmail: string}>;
    };
    const types = new Set(eventsJson.events.map((e) => e.eventType));
    assert.ok(types.has('LOGIN_FAILED'), 'Security buffer must record failed login');
    assert.ok(types.has('UNAUTHORIZED_ACCESS'), 'Security buffer must record denied RBAC probes');

    const serialized = JSON.stringify(eventsJson.events);
    assert.equal(
      /password|secret|token/i.test(serialized),
      false,
      'Security audit logs must redact sensitive credential keywords',
    );

    // URL sanitization check (XSS prevention)
    assert.equal(sanitizeSafeUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeSafeUrl('https://cdn.madrasaos.com/logo.png'), 'https://cdn.madrasaos.com/logo.png');

    // 7. SEO endpoints (/robots.txt and /sitemap.xml)
    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    const robotsTxt = await robotsRes.text();
    assert.match(robotsTxt, /Sitemap:.*\/sitemap\.xml/);

    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml?slugs=rahmania,darul-uloom`);
    assert.equal(sitemapRes.status, 200);
    const sitemapXml = await sitemapRes.text();
    assert.match(sitemapXml, /\/madrasa\/rahmania\/notices/);
    assert.match(sitemapXml, /\/madrasa\/darul-uloom\/contact/);

    // 8. Public inquiry honeypot, input sanitization & spam rate limiting
    const honeypotRes = await fetch(`${baseUrl}/api/public/tenants/tenant-a/validate-inquiry`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        senderName: 'Bot',
        phone: '+8801700000000',
        subject: 'Spam',
        message: 'Visit this link',
        website_hp: 'http://spam-bot.example',
      }),
    });
    assert.equal(honeypotRes.status, 400, 'Honeypot-triggered inquiry must be rejected');

    const validInqRes = await fetch(`${baseUrl}/api/public/tenants/tenant-a/validate-inquiry`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        senderName: 'Abdur Rahman',
        phone: '+8801711223344',
        subject: 'Hifz Admission',
        message: 'Assalamu Alaikum, please share seat availability for Hifz department.',
        website_hp: '',
      }),
    });
    assert.equal(validInqRes.status, 200);

    // Next 2 requests will exceed inquiryRateLimitMax=3 and return 429
    let inquiryHit429 = false;
    for (let i = 0; i < 4; i += 1) {
      const burstRes = await fetch(`${baseUrl}/api/public/tenants/tenant-a/validate-inquiry`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          senderName: 'Abdur Rahman',
          phone: '+8801711223344',
          subject: 'Hifz Admission',
          message: 'Checking rate limit burst protection.',
          website_hp: '',
        }),
      });
      if (burstRes.status === 429) {
        inquiryHit429 = true;
        break;
      }
    }
    assert.equal(inquiryHit429, true, 'Public inquiry endpoint must rate-limit spam bursts');

    // 9. CMS publish authorization (tenant isolation & role enforcement) + CMS Firestore Rules check
    const studentPublishDenied = await fetch(`${baseUrl}/api/tenants/tenant-a/cms/authorize-publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-student-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: studentMembership,
        publishingMode: 'published',
        summary: 'Unauthorized student publish probe',
      }),
    });
    assert.equal(studentPublishDenied.status, 403, 'Student must not publish CMS changes');

    const crossTenantPublishDenied = await fetch(
      `${baseUrl}/api/tenants/tenant-b/cms/authorize-publish`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-muhtamim-a',
          'x-tenant-id': 'tenant-b',
        },
        body: JSON.stringify({
          membership: muhtamimAMembership,
          publishingMode: 'published',
          summary: 'Cross-tenant CMS publish probe',
        }),
      },
    );
    assert.equal(crossTenantPublishDenied.status, 403, 'Tenant A admin must not publish to Tenant B');

    const authorizedPublish = await fetch(`${baseUrl}/api/tenants/tenant-a/cms/authorize-publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhtamim-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: muhtamimAMembership,
        publishingMode: 'published',
        summary: 'Published traditional_islamic template',
      }),
    });
    assert.equal(authorizedPublish.status, 200, 'Tenant Muhtamim must be authorized to publish CMS');

    assert.match(rulesSource, /function isTenantCmsEditor\(tenantId\)/);
    assert.match(rulesSource, /match \/website_settings\/\{docId\}/);
    assert.match(rulesSource, /match \/website_pages\/\{pageId\}/);
    assert.match(rulesSource, /match \/website_notices\/\{noticeId\}/);
    assert.match(rulesSource, /match \/website_media\/\{mediaId\}/);

    // 10. Stage 4 Firestore Rules coverage for all 14 ERP collections
    const stage4Collections = [
      'academic_years',
      'academic_terms',
      'sections',
      'subjects',
      'class_subjects',
      'syllabuses',
      'student_attendance',
      'staff_attendance',
      'grading_scales',
      'examinations',
      'exam_marks',
      'class_routines',
      'academic_calendar',
      'admissions',
    ];
    for (const col of stage4Collections) {
      assert.match(rulesSource, new RegExp(`match \\/${col}\\/`), `firestore.rules must cover ${col}`);
    }

    // 11. Unit checks: Exam calculation (Qawmi Taqdir, tie-safe ranking, fail propagation) + Routine conflicts
    const qawmiScale: GradingScale = {
      id: 'scale-1',
      tenantId: 'tenant-a',
      name: 'Qawmi Taqdir',
      systemType: 'qawmi_taqdir',
      bands: DEFAULT_QAWMI_GRADING_BANDS,
      isDefault: true,
    };
    const sampleExam: Examination = {
      id: 'exam-1',
      tenantId: 'tenant-a',
      name: 'Salana 2026',
      academicYearId: 'yr-1',
      academicYearName: '2026',
      termName: 'Annual',
      classId: 'cls-1',
      jamatName: 'Mizan',
      examDate: '2026-12-01',
      gradingScaleId: 'scale-1',
      subjects: [
        {subjectId: 's1', subjectName: 'Nahw', fullMarks: 100, passMarks: 33, assessmentType: 'written'},
        {subjectId: 's2', subjectName: 'Sarf', fullMarks: 100, passMarks: 33, assessmentType: 'written'},
      ],
      status: 'marks_entry',
      createdBy: 'uid-muhtamim-a',
    };
    const sampleMarks: ExamMarkEntry[] = [
      {
        id: 'm1', tenantId: 'tenant-a', examId: 'exam-1', studentId: 'st1', studentName: 'Ahmad',
        admissionNo: 'A-01', classId: 'cls-1', subjectId: 's1', subjectName: 'Nahw',
        marksObtained: 90, fullMarks: 100, passMarks: 33, isAbsent: false, gradeLabel: '', passed: true, enteredBy: 'u1',
      },
      {
        id: 'm2', tenantId: 'tenant-a', examId: 'exam-1', studentId: 'st1', studentName: 'Ahmad',
        admissionNo: 'A-01', classId: 'cls-1', subjectId: 's2', subjectName: 'Sarf',
        marksObtained: 80, fullMarks: 100, passMarks: 33, isAbsent: false, gradeLabel: '', passed: true, enteredBy: 'u1',
      },
      {
        id: 'm3', tenantId: 'tenant-a', examId: 'exam-1', studentId: 'st2', studentName: 'Bilal',
        admissionNo: 'A-02', classId: 'cls-1', subjectId: 's1', subjectName: 'Nahw',
        marksObtained: 85, fullMarks: 100, passMarks: 33, isAbsent: false, gradeLabel: '', passed: true, enteredBy: 'u1',
      },
      {
        id: 'm4', tenantId: 'tenant-a', examId: 'exam-1', studentId: 'st2', studentName: 'Bilal',
        admissionNo: 'A-02', classId: 'cls-1', subjectId: 's2', subjectName: 'Sarf',
        marksObtained: 85, fullMarks: 100, passMarks: 33, isAbsent: false, gradeLabel: '', passed: true, enteredBy: 'u1',
      },
      {
        id: 'm5', tenantId: 'tenant-a', examId: 'exam-1', studentId: 'st3', studentName: 'Tariq',
        admissionNo: 'A-03', classId: 'cls-1', subjectId: 's1', subjectName: 'Nahw',
        marksObtained: 90, fullMarks: 100, passMarks: 33, isAbsent: false, gradeLabel: '', passed: true, enteredBy: 'u1',
      },
      {
        id: 'm6', tenantId: 'tenant-a', examId: 'exam-1', studentId: 'st3', studentName: 'Tariq',
        admissionNo: 'A-03', classId: 'cls-1', subjectId: 's2', subjectName: 'Sarf',
        marksObtained: 0, fullMarks: 100, passMarks: 33, isAbsent: true, gradeLabel: '', passed: false, enteredBy: 'u1',
      },
    ];

    const calc = calculateExamResults({
      examination: sampleExam,
      gradingScale: qawmiScale,
      markEntries: sampleMarks,
    });
    assert.equal(calc.summary.totalStudents, 3);
    assert.equal(calc.summary.passedCount, 2);
    assert.equal(calc.summary.failedCount, 1);
    assert.equal(calc.results[0].totalObtained, 170);
    assert.equal(calc.results[0].meritPosition, 1);
    assert.equal(calc.results[1].meritPosition, 1, 'Tied total marks should share merit rank 1');
    assert.equal(calc.results[2].overallPassed, false, 'Absent in one paper must fail overall');
    assert.equal(calc.results[2].meritPosition, null);

    // GPA scale unit check
    const gpaCalc = calculateExamResults({
      examination: sampleExam,
      gradingScale: {
        id: 'scale-gpa',
        tenantId: 'tenant-a',
        name: 'GPA 5.0',
        systemType: 'gpa_standard',
        bands: DEFAULT_GPA_GRADING_BANDS,
        isDefault: false,
      },
      markEntries: sampleMarks.slice(0, 2),
    });
    assert.equal(gpaCalc.results[0].gpa, 5);
    assert.equal(gpaCalc.results[0].overallGradeLabel, 'A+');

    // Routine conflict unit check
    const existingSlots: ClassRoutineSlot[] = [
      {
        id: 'rtn-1',
        tenantId: 'tenant-a',
        classId: 'cls-1',
        jamatName: 'Mizan',
        sectionId: 'sec-a',
        sectionName: 'Alif',
        subjectId: 's1',
        subjectName: 'Nahw',
        teacherId: 'tch-1',
        teacherName: 'Maulana Karim',
        dayOfWeek: 'saturday',
        startTime: '08:30',
        endTime: '09:15',
        roomNo: 'Room-101',
        isActive: true,
      },
    ];
    const teacherOverlap = detectRoutineConflict({
      candidate: {
        classId: 'cls-2',
        teacherId: 'tch-1',
        dayOfWeek: 'saturday',
        startTime: '09:00',
        endTime: '09:45',
        roomNo: 'Room-102',
      },
      existingSlots,
    });
    assert.equal(teacherOverlap.hasConflict, true);
    assert.ok(teacherOverlap.conflicts.some((c) => c.type === 'teacher'));

    const roomOverlap = detectRoutineConflict({
      candidate: {
        classId: 'cls-2',
        teacherId: 'tch-2',
        dayOfWeek: 'saturday',
        startTime: '08:45',
        endTime: '09:30',
        roomNo: 'room-101',
      },
      existingSlots,
    });
    assert.equal(roomOverlap.hasConflict, true);
    assert.ok(roomOverlap.conflicts.some((c) => c.type === 'room'));

    const noOverlap = detectRoutineConflict({
      candidate: {
        classId: 'cls-1',
        sectionId: 'sec-a',
        teacherId: 'tch-1',
        dayOfWeek: 'saturday',
        startTime: '09:15',
        endTime: '10:00',
        roomNo: 'Room-101',
      },
      existingSlots,
    });
    assert.equal(noOverlap.hasConflict, false, 'Back-to-back period at 09:15 must not overlap 08:30-09:15');

    // 12. Server ERP APIs (Exam Calculation, Routine Conflict Validation, Public Admission Validation)
    const examApiOk = await fetch(`${baseUrl}/api/tenants/tenant-a/exams/calculate-results`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-ustad-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: ustadMembership,
        examination: sampleExam,
        gradingScale: qawmiScale,
        markEntries: sampleMarks,
      }),
    });
    assert.equal(examApiOk.status, 200, 'Authorized ustad can compute exam results');
    const examApiData = (await examApiOk.json()) as {
      computedBy: string;
      summary: {totalStudents: number; passedCount: number};
    };
    assert.equal(examApiData.computedBy, 'server');
    assert.equal(examApiData.summary.totalStudents, 3);

    const examApiCrossTenant = await fetch(`${baseUrl}/api/tenants/tenant-b/exams/calculate-results`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhtamim-a',
        'x-tenant-id': 'tenant-b',
      },
      body: JSON.stringify({
        membership: muhtamimAMembership,
        examination: {...sampleExam, tenantId: 'tenant-b'},
        markEntries: [],
      }),
    });
    assert.equal(examApiCrossTenant.status, 403, 'Cross-tenant exam calculation must be blocked');

    const examScaleMismatch = await fetch(`${baseUrl}/api/tenants/tenant-a/exams/calculate-results`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhtamim-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: muhtamimAMembership,
        examination: sampleExam,
        gradingScale: {...qawmiScale, tenantId: 'tenant-b'},
        markEntries: sampleMarks,
      }),
    });
    assert.equal(examScaleMismatch.status, 403, 'Cross-tenant grading scale must be blocked');

    const routineConflictRes = await fetch(`${baseUrl}/api/tenants/tenant-a/routines/validate-conflict`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhtamim-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: muhtamimAMembership,
        candidate: {
          classId: 'cls-1',
          sectionId: 'sec-a',
          teacherId: 'tch-2',
          dayOfWeek: 'saturday',
          startTime: '08:45',
          endTime: '09:30',
        },
        existingSlots,
      }),
    });
    assert.equal(routineConflictRes.status, 409, 'Class/Section overlap must return 409');

    const routineDeniedStudent = await fetch(`${baseUrl}/api/tenants/tenant-a/routines/validate-conflict`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-student-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: studentMembership,
        candidate: {
          classId: 'cls-1',
          teacherId: 'tch-2',
          dayOfWeek: 'saturday',
          startTime: '10:00',
          endTime: '10:45',
        },
        existingSlots,
      }),
    });
    assert.equal(routineDeniedStudent.status, 403, 'Student cannot validate/edit timetable routines');

    const routineOkRes = await fetch(`${baseUrl}/api/tenants/tenant-a/routines/validate-conflict`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhtamim-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: muhtamimAMembership,
        candidate: {
          classId: 'cls-1',
          sectionId: 'sec-a',
          teacherId: 'tch-1',
          dayOfWeek: 'sunday',
          startTime: '08:30',
          endTime: '09:15',
          roomNo: 'Room-101',
        },
        existingSlots,
      }),
    });
    assert.equal(routineOkRes.status, 200, 'Different day slot should pass validation');

    console.log('ALL 12 SECURITY, ISOLATION, CMS & STAGE 4 ERP SCENARIOS PASSED');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // Separate server instance with fresh rate limit bucket for public admission validation checks
  const appAdm = await createExpressApp({
    tokenVerifier: mockVerifier,
    rateLimitMax: 25,
    inquiryRateLimitMax: 10,
    attachVite: false,
  });
  const serverAdm = http.createServer(appAdm);
  await new Promise<void>((resolve) => serverAdm.listen(0, '127.0.0.1', resolve));
  const addrAdm = serverAdm.address();
  assert(addrAdm && typeof addrAdm === 'object');
  const admBaseUrl = `http://127.0.0.1:${addrAdm.port}`;
  try {
    const admHpRes = await fetch(`${admBaseUrl}/api/public/tenants/tenant-a/validate-admission`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        applicantNameEn: 'Bot Applicant',
        fatherName: 'Bot Father',
        guardianName: 'Bot Father',
        guardianPhone: '+8801700000000',
        desiredDepartmentName: 'Kitab Division',
        desiredJamatName: 'Mizan',
        website_hp: 'spam-trap',
      }),
    });
    assert.equal(admHpRes.status, 400, 'Admission honeypot must return 400');

    const admMissingPhone = await fetch(`${admBaseUrl}/api/public/tenants/tenant-a/validate-admission`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        applicantNameEn: 'Zayd ibn Harithah',
        fatherName: 'Harithah',
        guardianName: 'Harithah',
        guardianPhone: '',
        desiredDepartmentName: 'Kitab Division',
        desiredJamatName: 'Mizan',
        website_hp: '',
      }),
    });
    assert.equal(admMissingPhone.status, 400, 'Missing guardian phone must return 400');

    const admValidRes = await fetch(`${admBaseUrl}/api/public/tenants/tenant-a/validate-admission`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        applicantNameEn: 'Zayd ibn Harithah',
        fatherName: 'Harithah',
        guardianName: 'Harithah',
        guardianPhone: '+8801711223344',
        desiredDepartmentName: 'Kitab Division',
        desiredJamatName: 'Mizan',
        website_hp: '',
      }),
    });
    assert.equal(admValidRes.status, 200, 'Valid admission application payload must pass');
    console.log('PUBLIC ADMISSION VALIDATION CHECKS PASSED');

    // 13. Stage 5 Health, 4-Tier Non-Billing Plans, Firestore Immutability & Payroll RBAC
    const healthRes = await fetch(`${admBaseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      databaseIdentifier: string;
      uptimeSeconds: number;
      memoryUsageMb: number;
    };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.databaseIdentifier, 'my-madrasa-os-bd');
    assert.equal(typeof healthJson.uptimeSeconds, 'number');
    assert.equal(typeof healthJson.memoryUsageMb, 'number');

    const plansRes = await fetch(`${admBaseUrl}/api/plans`);
    assert.equal(plansRes.status, 200);
    const plansJson = (await plansRes.json()) as {plans: Array<{id: string}>};
    assert.deepEqual(
      plansJson.plans.map((p) => p.id),
      ['free', 'basic', 'standard', 'premium'],
      'Plans endpoint must expose 4 non-billing tiers',
    );

    const rulesText = await fs.readFile(path.resolve('firestore.rules'), 'utf8');
    const stage5Collections = [
      'finance_categories',
      'finance_accounts',
      'finance_transfers',
      'fee_structures',
      'student_fees',
      'fee_payments',
      'donations',
      'salary_structures',
      'payroll_records',
      'notifications',
    ];
    for (const col of stage5Collections) {
      assert.match(rulesText, new RegExp(`match \\/${col}\\/`), `firestore.rules must cover ${col}`);
    }
    assert.match(
      rulesText,
      /match \/salary_structures\/\{structureId\}[\s\S]*allow get, list: if isTenantFinance\(tenantId\) \|\| isTenantAdmin\(tenantId\);/,
      'salary_structures must strictly require Finance or Tenant Admin',
    );
    assert.match(
      rulesText,
      /match \/payroll_records\/\{payrollId\}[\s\S]*allow get, list: if isTenantFinance\(tenantId\) \|\| isTenantAdmin\(tenantId\);[\s\S]*allow delete: if false;/,
      'payroll_records must strictly require Finance/Admin and forbid deletion',
    );

    // 14. Stage 5 Financial Calculations & Validation Unit Assertions
    const accountsSample: FinanceAccount[] = [
      {
        id: 'acc-cash',
        tenantId: 'tenant-a',
        name: 'Main Cash',
        accountType: 'cash',
        openingBalanceBdt: 10000,
        currentBalanceBdt: 25000,
        isActive: true,
      },
      {
        id: 'acc-bank',
        tenantId: 'tenant-a',
        name: 'Islami Bank',
        accountType: 'bank',
        openingBalanceBdt: 50000,
        currentBalanceBdt: 80000,
        isActive: true,
      },
    ];
    const txSample: FinanceTransaction[] = [
      {
        id: 'tx-1',
        tenantId: 'tenant-a',
        voucherNo: 'INC-001',
        txType: 'income',
        category: 'Monthly tuition fees',
        amountBdt: 12000,
        approvalStatus: 'approved',
        txDate: '2026-11-05',
        recordedBy: 'uid-muhasib-a',
        isReversed: false,
      },
      {
        id: 'tx-2',
        tenantId: 'tenant-a',
        voucherNo: 'INC-002',
        txType: 'income',
        category: 'Donations',
        amountBdt: 5000,
        approvalStatus: 'approved',
        txDate: '2026-11-06',
        recordedBy: 'uid-muhasib-a',
        isReversed: true,
        reversedByTxId: 'tx-2-rev',
      },
      {
        id: 'tx-2-rev',
        tenantId: 'tenant-a',
        voucherNo: 'REV-INC-002',
        txType: 'expense',
        category: 'Reversal: Donations',
        amountBdt: 5000,
        approvalStatus: 'approved',
        txDate: '2026-11-07',
        recordedBy: 'uid-muhasib-a',
        reversalOfTxId: 'tx-2',
      },
      {
        id: 'tx-3',
        tenantId: 'tenant-a',
        voucherNo: 'EXP-001',
        txType: 'expense',
        category: 'Food expenses',
        amountBdt: 4000,
        approvalStatus: 'approved',
        txDate: '2026-11-08',
        recordedBy: 'uid-muhasib-a',
        isReversed: false,
      },
      {
        id: 'tx-4',
        tenantId: 'tenant-a',
        voucherNo: 'EXP-002',
        txType: 'expense',
        category: 'Maintenance',
        amountBdt: 3000,
        approvalStatus: 'pending',
        txDate: '2026-11-09',
        recordedBy: 'uid-muhasib-a',
        isReversed: false,
      },
    ];
    const invoicesSample: StudentFeeInvoice[] = [
      {
        id: 'inv-1',
        tenantId: 'tenant-a',
        invoiceNo: 'FEE-001',
        studentId: 'st1',
        studentName: 'Ahmad',
        admissionNo: 'A-01',
        jamatName: 'Mizan',
        feeName: 'Monthly Tuition',
        feeType: 'monthly',
        dueDate: '2026-11-10',
        amountDueBdt: 2000,
        paidAmountBdt: 1200,
        balanceDueBdt: 800,
        status: 'partial',
        createdBy: 'uid-muhasib-a',
      },
      {
        id: 'inv-2',
        tenantId: 'tenant-a',
        invoiceNo: 'FEE-002',
        studentId: 'st2',
        studentName: 'Bilal',
        admissionNo: 'A-02',
        jamatName: 'Mizan',
        feeName: 'Monthly Tuition',
        feeType: 'monthly',
        dueDate: '2026-11-10',
        amountDueBdt: 2000,
        paidAmountBdt: 0,
        balanceDueBdt: 0,
        status: 'waived',
        createdBy: 'uid-muhasib-a',
      },
    ];
    const donationsSample: DonationRecord[] = [
      {
        id: 'don-1',
        tenantId: 'tenant-a',
        receiptNo: 'DON-001',
        donorName: 'Anonymous Donor',
        isAnonymous: true,
        category: 'lillah',
        amountBdt: 5000,
        paymentMethod: 'cash',
        donationDate: '2026-11-05',
        recordedBy: 'uid-muhasib-a',
      },
    ];
    const payrollSample: PayrollRecord[] = [
      {
        id: 'pay-1',
        tenantId: 'tenant-a',
        slipNo: 'SAL-001',
        teacherId: 'tch-1',
        employeeCode: 'UST-01',
        staffName: 'Maulana Karim',
        designation: 'Muhaddis',
        salaryMonth: '2026-11',
        baseSalaryBdt: 18000,
        allowancesBdt: 2000,
        deductionsBdt: 500,
        netSalaryBdt: 19500,
        status: 'paid',
        paidDate: '2026-11-30',
        recordedBy: 'uid-muhasib-a',
      },
    ];

    const finSummary = computeFinancialSummary({
      transactions: txSample,
      accounts: accountsSample,
      invoices: invoicesSample,
      donations: donationsSample,
      payrollRecords: payrollSample,
    });
    assert.equal(finSummary.totalIncomeBdt, 12000, 'Reversed income and adjustment must not inflate gross income');
    assert.equal(finSummary.totalExpenseBdt, 4000, 'Pending & compensating reversal entries excluded from approved expenses');
    assert.equal(finSummary.pendingExpenseBdt, 3000);
    assert.equal(finSummary.netSurplusBdt, 8000);
    assert.equal(finSummary.reversedCount, 1);
    assert.equal(finSummary.totalAccountBalanceBdt, 105000);
    assert.equal(finSummary.totalFeesCollectedBdt, 1200);
    assert.equal(finSummary.outstandingDuesBdt, 800, 'Waived invoice must not count toward outstanding dues');
    assert.equal(finSummary.totalDonationsBdt, 5000);
    assert.equal(finSummary.totalPayrollPaidBdt, 19500);

    assert.equal(
      validateFinanceOperation({operation: 'income', amountBdt: 0}).valid,
      false,
      'Zero amount income must fail',
    );
    assert.equal(
      validateFinanceOperation({
        operation: 'transfer',
        amountBdt: 15000,
        fromAccountId: 'acc-cash',
        toAccountId: 'acc-cash',
        fromAccountBalance: 25000,
      }).valid,
      false,
      'Same-account transfer must fail',
    );
    assert.equal(
      validateFinanceOperation({
        operation: 'transfer',
        amountBdt: 30000,
        fromAccountId: 'acc-cash',
        toAccountId: 'acc-bank',
        fromAccountBalance: 25000,
      }).valid,
      false,
      'Insufficient balance transfer must fail',
    );
    assert.equal(
      validateFinanceOperation({
        operation: 'fee_payment',
        amountBdt: 900,
        targetInvoice: invoicesSample[0],
      }).valid,
      false,
      'Fee overpayment beyond remaining balance must fail',
    );
    assert.equal(
      validateFinanceOperation({
        operation: 'reversal',
        amountBdt: 5000,
        targetTransaction: txSample[1],
        reversalReason: 'Duplicate check',
      }).valid,
      false,
      'Double reversal must fail',
    );

    // 15. Stage 5 Finance Server APIs (Tenant Isolation & RBAC)
    const ustadMembershipA = makeMembership({
      tenantId: 'tenant-a',
      userId: 'uid-ustad-a',
      userEmail: 'ustad-a@rahmania.bd',
      roleKey: 'ustad',
    });
    const muhasibMembershipA = makeMembership({
      tenantId: 'tenant-a',
      userId: 'uid-muhasib-a',
      userEmail: 'muhasib-a@rahmania.bd',
      roleKey: 'muhasib',
    });

    const ustadFinanceSummaryDenied = await fetch(`${admBaseUrl}/api/tenants/tenant-a/finance/summary`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-ustad-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: ustadMembershipA,
        transactions: txSample,
      }),
    });
    assert.equal(ustadFinanceSummaryDenied.status, 403, 'Ustad must be denied finance summary endpoint');

    const crossTenantFinanceVal = await fetch(
      `${admBaseUrl}/api/tenants/tenant-b/finance/validate-transaction`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-muhasib-a',
          'x-tenant-id': 'tenant-b',
        },
        body: JSON.stringify({
          membership: muhasibMembershipA,
          operation: 'income',
          amountBdt: 1000,
        }),
      },
    );
    assert.equal(crossTenantFinanceVal.status, 403, 'Tenant A muhasib cannot validate Tenant B finance');

    const validMuhasibSummary = await fetch(`${admBaseUrl}/api/tenants/tenant-a/finance/summary`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhasib-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: muhasibMembershipA,
        transactions: [
          ...txSample,
          {...txSample[0], id: 'tx-injected-b', tenantId: 'tenant-b', amountBdt: 999999},
        ],
        accounts: accountsSample,
      }),
    });
    assert.equal(validMuhasibSummary.status, 200);
    const serverSummaryJson = (await validMuhasibSummary.json()) as {
      computedBy: string;
      summary: {totalIncomeBdt: number};
    };
    assert.equal(serverSummaryJson.computedBy, 'server');
    assert.equal(
      serverSummaryJson.summary.totalIncomeBdt,
      12000,
      'Server finance summary must strip cross-tenant injected rows',
    );

    const invalidOverpayRes = await fetch(
      `${admBaseUrl}/api/tenants/tenant-a/finance/validate-transaction`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-muhasib-a',
          'x-tenant-id': 'tenant-a',
        },
        body: JSON.stringify({
          membership: muhasibMembershipA,
          operation: 'fee_payment',
          amountBdt: 5000,
          targetInvoice: invoicesSample[0],
        }),
      },
    );
    assert.equal(invalidOverpayRes.status, 400, 'Over-payment must fail server financial validation');

    // 16. PWA Security Hardening Verification (offline.html + Workbox NetworkOnly)
    const offlineHtml = await fs.readFile(path.resolve('public/offline.html'), 'utf8');
    assert.match(offlineHtml, /Offline Mode/i);
    assert.match(offlineHtml, /ইন্টারনেট সংযোগ/);

    const viteConfigSrc = await fs.readFile(path.resolve('vite.config.ts'), 'utf8');
    assert.match(viteConfigSrc, /navigateFallback:\s*'\/offline\.html'/);
    assert.match(viteConfigSrc, /firestore\\\.googleapis\\\.com[\s\S]*handler:\s*'NetworkOnly'/);
    assert.match(viteConfigSrc, /identitytoolkit\\\.googleapis\\\.com[\s\S]*handler:\s*'NetworkOnly'/);

    console.log('STAGE 5 FINANCE, PAYROLL RBAC, HEALTH, PLANS & PWA SECURITY CHECKS PASSED');

    // 17. Stage 6 Modules: Rules, Integration Readiness, Automation Dispatch, Online Payments & Replay Protection
    const stage6Collections = [
      'hifz_logs',
      'hifz_evaluations',
      'hostel_rooms',
      'hostel_allocations',
      'mess_meals',
      'mess_expenses',
      'automation_settings',
      'communication_logs',
      'payment_gateway_config',
      'online_payments',
      'portal_links',
    ];
    for (const col of stage6Collections) {
      assert.match(rulesText, new RegExp(`match \\/${col}\\/`), `firestore.rules must cover ${col}`);
    }
    assert.match(
      rulesText,
      /function isLinkedPortalStudent\(tenantId, studentId\)/,
      'firestore.rules must define isLinkedPortalStudent helper',
    );
    assert.match(
      rulesText,
      /match \/communication_logs\/\{logId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/,
      'communication_logs must be immutable',
    );
    assert.match(
      rulesText,
      /match \/online_payments\/\{paymentId\}[\s\S]*allow delete: if false;/,
      'online_payments must forbid delete',
    );

    const statusRes = await fetch(`${admBaseUrl}/api/tenants/tenant-a/integrations/status`, {
      headers: {
        Authorization: 'Bearer token-muhtamim-a',
        'x-tenant-id': 'tenant-a',
      },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as Record<string, unknown>;
    assert.equal(typeof statusJson.smsConfigured, 'boolean');
    assert.equal(typeof statusJson.bkashConfigured, 'boolean');
    assert.equal('SMS_API_KEY' in statusJson, false, 'Must never leak env secret names or values');
    assert.equal('BKASH_APP_SECRET' in statusJson, false, 'Must never leak payment secrets');

    // Automation dispatch RBAC: student denied
    const studentMembershipA = makeMembership({
      tenantId: 'tenant-a',
      userId: 'uid-student-a',
      userEmail: 'student-a@rahmania.bd',
      roleKey: 'student',
    });
    const muhtamimMembershipA = makeMembership({
      tenantId: 'tenant-a',
      userId: 'uid-muhtamim-a',
      userEmail: 'muhtamim-a@rahmania.bd',
      roleKey: 'muhtamim',
    });
    const dispatchStudentDenied = await fetch(`${admBaseUrl}/api/tenants/tenant-a/automation/dispatch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-student-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: studentMembershipA,
        channel: 'sms',
        recipientName: 'Guardian',
        recipientAddress: '01711000000',
        message: 'Test',
      }),
    });
    assert.equal(dispatchStudentDenied.status, 403, 'Student role cannot dispatch automation alerts');

    // Automation dispatch simulation without env keys
    const dispatchSim = await fetch(`${admBaseUrl}/api/tenants/tenant-a/automation/dispatch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhtamim-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: muhtamimMembershipA,
        channel: 'sms',
        recipientName: 'Guardian',
        recipientAddress: '01711000000',
        message: 'Assalamu Alaikum test\u0007',
      }),
    });
    assert.equal(dispatchSim.status, 200);
    const dispatchSimJson = (await dispatchSim.json()) as {status: string; messagePreview: string};
    assert.equal(dispatchSimJson.status, 'simulated');
    assert.equal(dispatchSimJson.messagePreview.includes('\u0007'), false, 'Control characters stripped');

    // Public online donation honeypot + bounds
    const donHp = await fetch(`${admBaseUrl}/api/public/tenants/tenant-a/donations/checkout`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        gateway: 'bkash',
        donationCategory: 'lillah',
        amountBdt: 500,
        payerName: 'Bot',
        payerPhone: '01711000000',
        website: 'http://spam.example',
      }),
    });
    assert.equal(donHp.status, 400, 'Public donation honeypot must block spam');

    const donLow = await fetch(`${admBaseUrl}/api/public/tenants/tenant-a/donations/checkout`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        gateway: 'bkash',
        donationCategory: 'zakat',
        amountBdt: 5,
        payerName: 'Donor',
        payerPhone: '01711000000',
      }),
    });
    assert.equal(donLow.status, 400, 'Donation below 10 BDT must be rejected');

    const donOk = await fetch(`${admBaseUrl}/api/public/tenants/tenant-a/donations/checkout`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        gateway: 'nagad',
        donationCategory: 'sadaqah',
        amountBdt: 1500,
        payerName: 'Karim',
        payerPhone: '01711223344',
        mode: 'manual_verify',
        gatewayTrxId: 'NGD12345X',
      }),
    });
    assert.equal(donOk.status, 201);
    const donOkJson = (await donOk.json()) as {status: string; receiptNo: string};
    assert.equal(donOkJson.status, 'pending_verification');
    assert.ok(donOkJson.receiptNo.startsWith('ONR-'));

    // Student fee online checkout rejects overpayment
    const feeOverpay = await fetch(`${admBaseUrl}/api/tenants/tenant-a/payments/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-student-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        gateway: 'bkash',
        invoiceId: 'inv-1',
        studentId: 'st1',
        amountBdt: 2000,
        remainingBalance: 800,
      }),
    });
    assert.equal(feeOverpay.status, 400, 'Online fee overpayment must be rejected');

    // Duplicate TrxID replay blocked
    const replayRes = await fetch(`${admBaseUrl}/api/tenants/tenant-a/payments/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhasib-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({
        membership: muhasibMembershipA,
        gatewayTrxId: 'TRX99988',
        existingTrxIds: ['trx99988'],
      }),
    });
    assert.equal(replayRes.status, 409, 'Duplicate transaction ID replay must be blocked');

    console.log('STAGE 6 HIFZ, HOSTEL, AUTOMATION, ONLINE PAYMENTS & PORTAL SECURITY CHECKS PASSED');

    // 18. Stage 7 Security Rules, Public Fatwa Anti-Spam & QR Document Code Auth
    const stage7Collections = [
      'issued_documents',
      'library_books',
      'library_issues',
      'fatwa_questions',
      'alumni_records',
      'alumni_events',
      'madrasa_branches',
    ];
    for (const col of stage7Collections) {
      assert.ok(
        rulesText.includes(`match /${col}/`),
        `firestore.rules must protect Stage 7 collection ${col}`,
      );
    }
    assert.ok(
      /match \/issued_documents\/\{docId\}[\s\S]*?allow delete: if false;/.test(rulesText),
      'issued_documents must forbid hard deletes (audit/revocation only)',
    );

    const fatwaHp = await fetch(`${admBaseUrl}/api/public/tenants/tenant-a/fatwa/validate`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        category: 'ibadat',
        questionTitle: 'Spam title',
        questionText: 'This is a spam bot test message.',
        website: 'http://spam.example',
      }),
    });
    assert.equal(fatwaHp.status, 400, 'Fatwa honeypot must reject bot submissions');

    const fatwaShort = await fetch(`${admBaseUrl}/api/public/tenants/tenant-a/fatwa/validate`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        category: 'ibadat',
        questionTitle: 'Hi',
        questionText: 'Short',
      }),
    });
    assert.equal(fatwaShort.status, 400, 'Fatwa question below minimum length must return 400');

    const fatwaOk = await fetch(`${admBaseUrl}/api/public/tenants/tenant-a/fatwa/validate`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        category: 'muamalat',
        questionTitle: 'যাকাত সংক্রান্ত প্রশ্ন',
        questionText: 'ব্যবসায়িক পণ্যের ওপর যাকাত কীভাবে হিসাব করতে হবে?',
      }),
    });
    assert.equal(fatwaOk.status, 200, 'Valid fatwa question must pass validation');

    const docCodeUnauth = await fetch(`${admBaseUrl}/api/tenants/tenant-a/documents/generate-code`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({docType: 'faregeen_certificate'}),
    });
    assert.equal(docCodeUnauth.status, 401, 'Document code generation requires auth');

    const docCodeInvalidType = await fetch(`${admBaseUrl}/api/tenants/tenant-a/documents/generate-code`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhtamim-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({docType: 'unknown_doc'}),
    });
    assert.equal(docCodeInvalidType.status, 400, 'Unknown document type must return 400');

    const docCodeOk = await fetch(`${admBaseUrl}/api/tenants/tenant-a/documents/generate-code`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-muhtamim-a',
        'x-tenant-id': 'tenant-a',
      },
      body: JSON.stringify({docType: 'faregeen_certificate'}),
    });
    assert.equal(docCodeOk.status, 200, 'Authenticated user can generate prefixed QR verification code');
    const docCodeJson = (await docCodeOk.json()) as {verificationCode: string; tenantId: string};
    assert.equal(docCodeJson.tenantId, 'tenant-a');
    assert.ok(docCodeJson.verificationCode.startsWith('FRG-'), 'Faregeen code must use FRG- prefix');

    console.log('STAGE 7 QR DOCUMENTS, LIBRARY, DARUL IFTA, ALUMNI & BRANCHES SECURITY CHECKS PASSED');
  } finally {
    await new Promise<void>((resolve) => serverAdm.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
