import express, {type NextFunction, type Request, type Response} from 'express';
import dotenv from 'dotenv';
import path from 'path';
import {fileURLToPath} from 'url';
import {getApp, getApps, initializeApp} from 'firebase-admin/app';
import {getAuth, type DecodedIdToken} from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with {type: 'json'};
import {
  canAccessTenantResource,
  parseMadrasaHostContext,
  PRESET_CUSTOM_ROLES,
  RBAC_ACTIONS,
  RBAC_DEFAULT_PERMISSIONS,
  RBAC_MODULES,
  ROLE_CATEGORY_LABELS,
} from './src/lib/rbac.ts';
import {
  calculateExamResults,
  computeFinancialSummary,
  detectRoutineConflict,
  validateFinanceOperation,
} from './src/lib/erpMath.ts';
import type {
  ClassRoutineSlot,
  DonationRecord,
  ExamMarkEntry,
  Examination,
  FinanceAccount,
  FinanceTransaction,
  GradingScale,
  PayrollRecord,
  RbacAction,
  RbacModule,
  RoleKey,
  RoutineDay,
  StudentFeeInvoice,
  TenantMembership,
} from './src/types/madrasa.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

const adminAuth = getAuth(adminApp);

const PLATFORM_ADMIN_EMAIL = 'saifuladobesunny@gmail.com';

export interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
  tenantContextId?: string;
}

export interface SecurityEventEntry {
  id: string;
  eventType:
    | 'LOGIN_SUCCESS'
    | 'LOGIN_FAILED'
    | 'LOGOUT'
    | 'PASSWORD_RESET_REQUESTED'
    | 'USER_REGISTERED'
    | 'DISABLED_USER_BLOCKED'
    | 'UNAUTHORIZED_ACCESS'
    | 'RATE_LIMIT_BLOCKED'
    | 'SPAM_BLOCKED'
    | 'CMS_PUBLISHED'
    | 'CMS_UPDATED';
  actorEmail: string;
  actorUid?: string;
  tenantId?: string;
  summary: string;
  ipHint: string;
  createdAt: string;
}

const SECURITY_EVENT_LIMIT = 200;
const securityEventsBuffer: SecurityEventEntry[] = [];

export function recordSecurityEvent(entry: Omit<SecurityEventEntry, 'id' | 'createdAt'>): void {
  const sanitizedEmail = entry.actorEmail.slice(0, 254).replace(/[\r\n]/g, '');
  const sanitizedSummary = entry.summary
    .replace(/password|token|secret|bearer/gi, '[redacted]')
    .slice(0, 240);
  securityEventsBuffer.unshift({
    id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...entry,
    actorEmail: sanitizedEmail,
    summary: sanitizedSummary,
    createdAt: new Date().toISOString(),
  });
  if (securityEventsBuffer.length > SECURITY_EVENT_LIMIT) {
    securityEventsBuffer.length = SECURITY_EVENT_LIMIT;
  }
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createSlidingRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
}) {
  const buckets = new Map<string, RateBucket>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, {count: 1, resetAt: now + options.windowMs});
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - 1)));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, options.maxRequests - existing.count);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (existing.count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      recordSecurityEvent({
        eventType: 'RATE_LIMIT_BLOCKED',
        actorEmail: 'anonymous',
        summary: `Rate limit exceeded on ${req.path}`,
        ipHint: (req.ip || 'unknown').slice(0, 45),
      });
      res.status(429).json({
        error: 'Too many requests. Please wait before trying again.',
        retryAfterSec,
      });
      return;
    }

    next();
  };
}

export type TokenVerifier = (token: string) => Promise<DecodedIdToken>;

export function createRequireFirebaseAuth(verifier: TokenVerifier) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({error: 'Unauthorized: Missing bearer token'});
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({error: 'Unauthorized: Empty token'});
      return;
    }

    try {
      const decoded = await verifier(token);
      req.authUser = decoded;
      next();
    } catch (error) {
      console.error('Firebase ID token verification failed:', error);
      res.status(401).json({error: 'Unauthorized: Invalid or expired token'});
    }
  };
}

export const resolveTenantContext = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void => {
  const paramTenant = typeof req.params?.tenantId === 'string' ? req.params.tenantId.trim() : '';
  const headerTenant =
    typeof req.headers['x-tenant-id'] === 'string' ? req.headers['x-tenant-id'].trim() : '';

  if (!paramTenant || !/^[a-zA-Z0-9_-]{1,128}$/.test(paramTenant)) {
    res.status(400).json({error: 'Invalid or missing tenant identifier'});
    return;
  }

  if (headerTenant && headerTenant !== paramTenant) {
    res.status(403).json({
      error: 'Forbidden: Cross-tenant header mismatch detected',
    });
    return;
  }

  req.tenantContextId = paramTenant;
  next();
};

export const SUBSCRIPTION_PLANS = [
  {
    id: 'free',
    nameEn: 'Free Plan',
    nameBn: 'ফ্রি প্ল্যান (প্রাথমিক)',
    nameAr: 'الباقة المجانية',
    monthlyPriceBdt: 0,
    yearlyPriceBdt: 0,
    maxStudents: 150,
    maxStaff: 15,
    customDomain: false,
    publicPortal: true,
    storageQuotaMb: 250,
    featuresEn: [
      'Core Student & Ustad Directory',
      'Public Madrasa Website (1 Template)',
      'Basic Attendance & Cashbook',
    ],
  },
  {
    id: 'basic',
    nameEn: 'Basic Plan',
    nameBn: 'বেসিক প্ল্যান',
    nameAr: 'الباقة الأساسية',
    monthlyPriceBdt: 800,
    yearlyPriceBdt: 8000,
    maxStudents: 400,
    maxStaff: 35,
    customDomain: false,
    publicPortal: true,
    storageQuotaMb: 1024,
    featuresEn: [
      'All 3 Public Website Templates + CMS',
      'Student Fees & Partial Collection',
      'Qawmi Taqdir & GPA Exam Processing',
    ],
  },
  {
    id: 'standard',
    nameEn: 'Standard Plan',
    nameBn: 'স্ট্যান্ডার্ড প্ল্যান',
    nameAr: 'الباقة القياسية',
    monthlyPriceBdt: 1800,
    yearlyPriceBdt: 18000,
    maxStudents: 1200,
    maxStaff: 100,
    customDomain: true,
    publicPortal: true,
    storageQuotaMb: 4096,
    featuresEn: [
      'Custom Subdomain & Domain Readiness',
      'Full Income, Expense, Donations & Payroll',
      '12 Exportable Audit & Board Reports',
    ],
  },
  {
    id: 'premium',
    nameEn: 'Premium Markaz',
    nameBn: 'প্রিমিয়াম মারকায',
    nameAr: 'باقة المركز المميزة',
    monthlyPriceBdt: 4500,
    yearlyPriceBdt: 45000,
    maxStudents: 5000,
    maxStaff: 300,
    customDomain: true,
    publicPortal: true,
    storageQuotaMb: 15360,
    featuresEn: [
      'Unlimited Jamat & Hostel Operations',
      'Multi-Branch Ready & Priority Backups',
      'Custom Role Matrix & Dedicated Support',
    ],
  },
] as const;

export const RBAC_ROLE_CATALOG = (Object.keys(ROLE_CATEGORY_LABELS) as RoleKey[]).map((key) => ({
  key,
  nameEn: ROLE_CATEGORY_LABELS[key].en,
  nameBn: ROLE_CATEGORY_LABELS[key].bn,
  nameAr: ROLE_CATEGORY_LABELS[key].ar,
  description: ROLE_CATEGORY_LABELS[key].description,
  permissions: RBAC_DEFAULT_PERMISSIONS[key],
}));

export async function createExpressApp(options?: {
  tokenVerifier?: TokenVerifier;
  rateLimitMax?: number;
  inquiryRateLimitMax?: number;
  attachVite?: boolean;
}) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({limit: '1mb'}));

  const verifyToken = options?.tokenVerifier ?? ((t: string) => adminAuth.verifyIdToken(t));
  const requireFirebaseAuth = createRequireFirebaseAuth(verifyToken);

  const apiRateLimiter = createSlidingRateLimiter({
    windowMs: 60_000,
    maxRequests: options?.rateLimitMax ?? 120,
  });
  const authAuditLimiter = createSlidingRateLimiter({
    windowMs: 60_000,
    maxRequests: options?.rateLimitMax ?? 30,
  });
  const publicInquiryLimiter = createSlidingRateLimiter({
    windowMs: 60_000,
    maxRequests: options?.inquiryRateLimitMax ?? 10,
  });

  app.use('/api', apiRateLimiter);

  const resolvePublicOrigin = (req: Request): string => {
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl && /^https?:\/\//i.test(envUrl)) {
      return envUrl.replace(/\/+$/, '');
    }
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers.host as string) || 'madrasaos.com';
    return `${proto}://${host}`.replace(/\/+$/, '');
  };

  app.get('/robots.txt', (req: Request, res: Response) => {
    const origin = resolvePublicOrigin(req);
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        `Sitemap: ${origin}/sitemap.xml`,
        '',
      ].join('\n'),
    );
  });

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const origin = resolvePublicOrigin(req);
    const rawSlugs =
      typeof req.query.slugs === 'string'
        ? req.query.slugs
        : typeof req.query.slug === 'string'
          ? req.query.slug
          : '';
    const slugs = rawSlugs
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[a-z0-9-]{3,64}$/.test(s))
      .slice(0, 50);

    const escapeXml = (val: string) =>
      val.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const nowDate = new Date().toISOString().split('T')[0];
    const urls: string[] = [`${origin}/`];
    const subSections = ['', '/about', '/academics', '/teachers', '/notices', '/news', '/gallery', '/contact'];
    for (const slug of slugs) {
      for (const sec of subSections) {
        urls.push(`${origin}/madrasa/${slug}${sec}`);
      }
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeXml(u)}</loc>
    <lastmod>${nowDate}</lastmod>
    <changefreq>daily</changefreq>
  </url>`,
  )
  .join('\n')}
</urlset>`;

    res.type('application/xml').send(xml);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const mem = process.memoryUsage();
    res.json({
      ok: true,
      service: 'MadrasaOS API',
      databaseIdentifier: 'my-madrasa-os-bd',
      uptimeSeconds: Math.round(process.uptime()),
      memoryUsageMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
      nodeVersion: process.version,
      securityEventsCount: securityEventsBuffer.length,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/plans', (_req: Request, res: Response) => {
    res.json({plans: SUBSCRIPTION_PLANS});
  });

  app.get('/api/rbac/catalog', (_req: Request, res: Response) => {
    res.json({
      roles: RBAC_ROLE_CATALOG,
      presets: PRESET_CUSTOM_ROLES,
      modules: RBAC_MODULES,
      actions: RBAC_ACTIONS,
    });
  });

  app.get('/api/tenants/resolve-host', (req: Request, res: Response) => {
    const host = typeof req.headers.host === 'string' ? req.headers.host : '';
    const pathname = typeof req.query.path === 'string' ? req.query.path : '/';
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const context = parseMadrasaHostContext({
      hostHeader: host,
      pathname,
      search,
    });
    res.json({
      ...context,
      host: host.split(':')[0] || '',
      domainArchitecture: {
        pathPattern: '/madrasa/<slug>',
        subdomainPattern: '<slug>.madrasaos.com',
        customDomainReady: true,
      },
    });
  });

  app.get('/api/auth/session', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const email = (user.email || '').toLowerCase();
    const isPlatformAdmin =
      Boolean(user.email_verified) && email === PLATFORM_ADMIN_EMAIL.toLowerCase();

    res.json({
      uid: user.uid,
      email: user.email || '',
      emailVerified: Boolean(user.email_verified),
      name: user.name || '',
      isPlatformAdmin,
      verifiedAt: new Date().toISOString(),
    });
  });

  app.post('/api/tenants/validate-slug', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const rawSlug = typeof req.body?.slug === 'string' ? req.body.slug : '';
    const normalized = rawSlug
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (normalized.length < 3 || normalized.length > 64) {
      res.status(400).json({
        valid: false,
        error: 'Slug must be between 3 and 64 lowercase alphanumeric characters or hyphens.',
      });
      return;
    }

    const reserved = new Set([
      'admin',
      'platform',
      'api',
      'login',
      'register',
      'public',
      'system',
      'profile',
      'madrasa',
      'www',
      'app',
    ]);
    if (reserved.has(normalized)) {
      res.status(400).json({
        valid: false,
        error: 'This slug is reserved by MadrasaOS.',
      });
      return;
    }

    res.json({
      valid: true,
      slug: normalized,
      portalPath: `/madrasa/${normalized}`,
      subdomainHost: `${normalized}.madrasaos.com`,
    });
  });

  // Server-side RBAC + Tenant Isolation verification endpoint
  app.post(
    '/api/tenants/:tenantId/authorize-action',
    requireFirebaseAuth,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const targetTenantId = req.tenantContextId!;
      const body = req.body ?? {};
      const module = body.module as RbacModule;
      const action = body.action as RbacAction;
      const accountStatus = body.accountStatus === 'disabled' ? 'disabled' : 'active';
      const membership = body.membership as TenantMembership | undefined;

      if (!RBAC_MODULES.includes(module) || !RBAC_ACTIONS.includes(action)) {
        res.status(400).json({allowed: false, error: 'Invalid RBAC module or action.'});
        return;
      }

      const decision = canAccessTenantResource({
        actorUid: user.uid,
        accountStatus,
        membership,
        targetTenantId,
        module,
        action,
      });

      if (!decision.allowed) {
        recordSecurityEvent({
          eventType: 'UNAUTHORIZED_ACCESS',
          actorEmail: user.email || user.uid,
          actorUid: user.uid,
          tenantId: targetTenantId,
          summary: `${module}.${action} denied: ${decision.reason || 'Forbidden'}`,
          ipHint: (req.ip || 'unknown').slice(0, 45),
        });
        res.status(403).json(decision);
        return;
      }

      res.json(decision);
    },
  );

  // Server-side CMS Publishing & Website Customization Authorization + Audit Hook
  app.post(
    '/api/tenants/:tenantId/cms/authorize-publish',
    requireFirebaseAuth,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const targetTenantId = req.tenantContextId!;
      const body = req.body ?? {};
      const accountStatus = body.accountStatus === 'disabled' ? 'disabled' : 'active';
      const membership = body.membership as TenantMembership | undefined;
      const action: RbacAction = body.action === 'delete' ? 'delete' : 'edit';
      const publishingMode = body.publishingMode === 'published' ? 'published' : 'draft';
      const summary =
        typeof body.summary === 'string' && body.summary.trim()
          ? body.summary.trim().slice(0, 200)
          : `CMS ${publishingMode} action`;

      const decision = canAccessTenantResource({
        actorUid: user.uid,
        accountStatus,
        membership,
        targetTenantId,
        module: 'cms',
        action,
      });

      if (!decision.allowed) {
        recordSecurityEvent({
          eventType: 'UNAUTHORIZED_ACCESS',
          actorEmail: user.email || user.uid,
          actorUid: user.uid,
          tenantId: targetTenantId,
          summary: `CMS publish/edit denied: ${decision.reason || 'Forbidden'}`,
          ipHint: (req.ip || 'unknown').slice(0, 45),
        });
        res.status(403).json({authorized: false, ...decision});
        return;
      }

      recordSecurityEvent({
        eventType: publishingMode === 'published' ? 'CMS_PUBLISHED' : 'CMS_UPDATED',
        actorEmail: user.email || user.uid,
        actorUid: user.uid,
        tenantId: targetTenantId,
        summary,
        ipHint: (req.ip || 'unknown').slice(0, 45),
      });

      res.json({
        authorized: true,
        actorUid: user.uid,
        tenantId: targetTenantId,
        publishingMode,
      });
    },
  );

  // Public Contact Form Pre-Validation (Rate Limit + Honeypot + Input Sanitization)
  app.post(
    '/api/public/tenants/:tenantId/validate-inquiry',
    publicInquiryLimiter,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      const targetTenantId = req.tenantContextId!;
      const body = req.body ?? {};
      const honeypot = typeof body.website_hp === 'string' ? body.website_hp.trim() : '';

      if (honeypot.length > 0) {
        recordSecurityEvent({
          eventType: 'SPAM_BLOCKED',
          actorEmail: 'anonymous',
          tenantId: targetTenantId,
          summary: 'Public inquiry dropped via honeypot trigger',
          ipHint: (req.ip || 'unknown').slice(0, 45),
        });
        res.status(400).json({valid: false, error: 'Invalid form submission detected.'});
        return;
      }

      const stripControls = (val: unknown) =>
        typeof val === 'string' ? val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim() : '';

      const senderName = stripControls(body.senderName);
      const phone = stripControls(body.phone);
      const subject = stripControls(body.subject);
      const message = stripControls(body.message);

      if (senderName.length < 2 || senderName.length > 120) {
        res.status(400).json({valid: false, error: 'Sender name must be between 2 and 120 characters.'});
        return;
      }
      if (phone.length < 5 || phone.length > 30) {
        res.status(400).json({valid: false, error: 'Please enter a valid contact phone number.'});
        return;
      }
      if (subject.length < 2 || subject.length > 140) {
        res.status(400).json({valid: false, error: 'Subject must be between 2 and 140 characters.'});
        return;
      }
      if (message.length < 4 || message.length > 1000) {
        res.status(400).json({valid: false, error: 'Message must be between 4 and 1000 characters.'});
        return;
      }

      const urlMatches = message.match(/https?:\/\//gi) || [];
      if (urlMatches.length > 2) {
        recordSecurityEvent({
          eventType: 'SPAM_BLOCKED',
          actorEmail: 'anonymous',
          tenantId: targetTenantId,
          summary: 'Public inquiry rejected due to excessive external links',
          ipHint: (req.ip || 'unknown').slice(0, 45),
        });
        res.status(400).json({valid: false, error: 'Too many links in inquiry message.'});
        return;
      }

      res.json({
        valid: true,
        tenantId: targetTenantId,
        sanitized: {senderName, phone, subject, message},
      });
    },
  );

  // Public Admission Application Pre-Validation (Rate Limit + Honeypot + Input Sanitization)
  app.post(
    '/api/public/tenants/:tenantId/validate-admission',
    publicInquiryLimiter,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      const targetTenantId = req.tenantContextId!;
      const body = req.body ?? {};
      const honeypot = typeof body.website_hp === 'string' ? body.website_hp.trim() : '';

      if (honeypot.length > 0) {
        recordSecurityEvent({
          eventType: 'SPAM_BLOCKED',
          actorEmail: 'anonymous',
          tenantId: targetTenantId,
          summary: 'Public admission submission dropped via honeypot trigger',
          ipHint: (req.ip || 'unknown').slice(0, 45),
        });
        res.status(400).json({valid: false, error: 'Invalid form submission detected.'});
        return;
      }

      const stripControls = (val: unknown) =>
        typeof val === 'string' ? val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim() : '';

      const applicantNameEn = stripControls(body.applicantNameEn);
      const fatherName = stripControls(body.fatherName);
      const guardianName = stripControls(body.guardianName);
      const guardianPhone = stripControls(body.guardianPhone);
      const desiredDepartmentName = stripControls(body.desiredDepartmentName);
      const desiredJamatName = stripControls(body.desiredJamatName);

      if (applicantNameEn.length < 2 || applicantNameEn.length > 120) {
        res.status(400).json({valid: false, error: 'Applicant name must be between 2 and 120 characters.'});
        return;
      }
      if (fatherName.length < 2 || fatherName.length > 120) {
        res.status(400).json({valid: false, error: 'Father name must be between 2 and 120 characters.'});
        return;
      }
      if (guardianName.length < 2 || guardianName.length > 120) {
        res.status(400).json({valid: false, error: 'Guardian name must be between 2 and 120 characters.'});
        return;
      }
      if (guardianPhone.length < 5 || guardianPhone.length > 30) {
        res.status(400).json({valid: false, error: 'Please provide a valid guardian phone number.'});
        return;
      }
      if (desiredDepartmentName.length < 2 || desiredJamatName.length < 2) {
        res.status(400).json({valid: false, error: 'Please select a desired department and Jamat/class.'});
        return;
      }

      res.json({
        valid: true,
        tenantId: targetTenantId,
        sanitized: {
          applicantNameEn,
          fatherName,
          guardianName,
          guardianPhone,
          desiredDepartmentName,
          desiredJamatName,
        },
      });
    },
  );

  // Server-authoritative Examination Results, GPA/Taqdir Grading & Merit Ranking
  app.post(
    '/api/tenants/:tenantId/exams/calculate-results',
    requireFirebaseAuth,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const targetTenantId = req.tenantContextId!;
      const body = req.body ?? {};
      const accountStatus = body.accountStatus === 'disabled' ? 'disabled' : 'active';
      const membership = body.membership as TenantMembership | undefined;

      const decision = canAccessTenantResource({
        actorUid: user.uid,
        accountStatus,
        membership,
        targetTenantId,
        module: 'exams',
        action: 'view',
      });

      if (!decision.allowed) {
        recordSecurityEvent({
          eventType: 'UNAUTHORIZED_ACCESS',
          actorEmail: user.email || user.uid,
          actorUid: user.uid,
          tenantId: targetTenantId,
          summary: `Exam calculation denied: ${decision.reason || 'Forbidden'}`,
          ipHint: (req.ip || 'unknown').slice(0, 45),
        });
        res.status(403).json({error: decision.reason || 'Forbidden'});
        return;
      }

      const examination = body.examination as Examination | undefined;
      const gradingScale = body.gradingScale as GradingScale | undefined;
      const markEntries = Array.isArray(body.markEntries) ? (body.markEntries as ExamMarkEntry[]) : [];

      if (!examination || !examination.id || examination.tenantId !== targetTenantId) {
        res.status(400).json({error: 'Invalid examination payload for tenant.'});
        return;
      }

      if (gradingScale && gradingScale.tenantId !== targetTenantId) {
        res.status(403).json({error: 'Forbidden: Cross-tenant grading scale mismatch.'});
        return;
      }

      const safeMarks = markEntries.filter((m) => m && m.tenantId === targetTenantId);
      const calculated = calculateExamResults({
        examination,
        gradingScale,
        markEntries: safeMarks,
      });

      res.json({
        computedBy: 'server',
        actorUid: user.uid,
        tenantId: targetTenantId,
        ...calculated,
      });
    },
  );

  // Server-authoritative Class Routine Conflict Detection (Teacher, Room, and Class/Section overlap)
  app.post(
    '/api/tenants/:tenantId/routines/validate-conflict',
    requireFirebaseAuth,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const targetTenantId = req.tenantContextId!;
      const body = req.body ?? {};
      const accountStatus = body.accountStatus === 'disabled' ? 'disabled' : 'active';
      const membership = body.membership as TenantMembership | undefined;

      const decision = canAccessTenantResource({
        actorUid: user.uid,
        accountStatus,
        membership,
        targetTenantId,
        module: 'academics',
        action: 'edit',
      });

      if (!decision.allowed) {
        recordSecurityEvent({
          eventType: 'UNAUTHORIZED_ACCESS',
          actorEmail: user.email || user.uid,
          actorUid: user.uid,
          tenantId: targetTenantId,
          summary: `Routine validation denied: ${decision.reason || 'Forbidden'}`,
          ipHint: (req.ip || 'unknown').slice(0, 45),
        });
        res.status(403).json({hasConflict: true, error: decision.reason || 'Forbidden'});
        return;
      }

      const candidate = body.candidate as
        | {
            id?: string;
            classId: string;
            sectionId?: string;
            teacherId: string;
            dayOfWeek: RoutineDay;
            startTime: string;
            endTime: string;
            roomNo?: string;
          }
        | undefined;
      const existingSlots = Array.isArray(body.existingSlots)
        ? (body.existingSlots as ClassRoutineSlot[]).filter((s) => s && s.tenantId === targetTenantId)
        : [];

      if (!candidate || !candidate.classId || !candidate.teacherId || !candidate.dayOfWeek) {
        res.status(400).json({hasConflict: true, error: 'Missing required routine slot fields.'});
        return;
      }

      const result = detectRoutineConflict({candidate, existingSlots});
      if (result.hasConflict) {
        res.status(409).json(result);
        return;
      }

      res.json(result);
    },
  );

  // Server-authoritative Financial Operation Validation (Immutability, Transfers, Payroll, Fees)
  app.post(
    '/api/tenants/:tenantId/finance/validate-transaction',
    requireFirebaseAuth,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const targetTenantId = req.tenantContextId!;
      const body = req.body ?? {};
      const accountStatus = body.accountStatus === 'disabled' ? 'disabled' : 'active';
      const membership = body.membership as TenantMembership | undefined;
      const operation = String(body.operation || 'income');

      const requiredAction: RbacAction =
        operation === 'reversal' || operation === 'payroll_payment' ? 'approve' : 'create';

      const decision = canAccessTenantResource({
        actorUid: user.uid,
        accountStatus,
        membership,
        targetTenantId,
        module: 'finance',
        action: requiredAction,
      });

      if (!decision.allowed) {
        recordSecurityEvent({
          eventType: 'UNAUTHORIZED_ACCESS',
          actorEmail: user.email || user.uid,
          actorUid: user.uid,
          tenantId: targetTenantId,
          summary: `Finance operation "${operation}" denied: ${decision.reason || 'Forbidden'}`,
          ipHint: (req.ip || 'unknown').slice(0, 45),
        });
        res.status(403).json({valid: false, error: decision.reason || 'Forbidden'});
        return;
      }

      const validOps = new Set([
        'income',
        'expense',
        'transfer',
        'fee_payment',
        'donation',
        'payroll_payment',
        'reversal',
      ]);
      if (!validOps.has(operation)) {
        res.status(400).json({valid: false, error: 'Unsupported financial operation type.'});
        return;
      }

      const validation = validateFinanceOperation({
        operation: operation as
          | 'income'
          | 'expense'
          | 'transfer'
          | 'fee_payment'
          | 'donation'
          | 'payroll_payment'
          | 'reversal',
        amountBdt: Number(body.amountBdt),
        category: typeof body.category === 'string' ? body.category : undefined,
        fromAccountId: typeof body.fromAccountId === 'string' ? body.fromAccountId : undefined,
        toAccountId: typeof body.toAccountId === 'string' ? body.toAccountId : undefined,
        fromAccountBalance:
          typeof body.fromAccountBalance === 'number' ? body.fromAccountBalance : undefined,
        targetInvoice: body.targetInvoice,
        targetTransaction: body.targetTransaction,
        targetPayroll: body.targetPayroll,
        reversalReason: typeof body.reversalReason === 'string' ? body.reversalReason : undefined,
      });

      if (!validation.valid) {
        res.status(400).json(validation);
        return;
      }

      res.json({
        valid: true,
        actorUid: user.uid,
        tenantId: targetTenantId,
        operation,
      });
    },
  );

  // Server-authoritative Tenant Financial Summary & Monthly Cashflow Computation
  app.post(
    '/api/tenants/:tenantId/finance/summary',
    requireFirebaseAuth,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const targetTenantId = req.tenantContextId!;
      const body = req.body ?? {};
      const accountStatus = body.accountStatus === 'disabled' ? 'disabled' : 'active';
      const membership = body.membership as TenantMembership | undefined;

      const decision = canAccessTenantResource({
        actorUid: user.uid,
        accountStatus,
        membership,
        targetTenantId,
        module: 'finance',
        action: 'view',
      });

      if (!decision.allowed) {
        recordSecurityEvent({
          eventType: 'UNAUTHORIZED_ACCESS',
          actorEmail: user.email || user.uid,
          actorUid: user.uid,
          tenantId: targetTenantId,
          summary: `Finance summary denied: ${decision.reason || 'Forbidden'}`,
          ipHint: (req.ip || 'unknown').slice(0, 45),
        });
        res.status(403).json({error: decision.reason || 'Forbidden'});
        return;
      }

      const transactions = Array.isArray(body.transactions)
        ? (body.transactions as FinanceTransaction[]).filter((t) => t && t.tenantId === targetTenantId)
        : [];
      const accounts = Array.isArray(body.accounts)
        ? (body.accounts as FinanceAccount[]).filter((a) => a && a.tenantId === targetTenantId)
        : [];
      const invoices = Array.isArray(body.invoices)
        ? (body.invoices as StudentFeeInvoice[]).filter((i) => i && i.tenantId === targetTenantId)
        : [];
      const donations = Array.isArray(body.donations)
        ? (body.donations as DonationRecord[]).filter((d) => d && d.tenantId === targetTenantId)
        : [];
      const payrollRecords = Array.isArray(body.payrollRecords)
        ? (body.payrollRecords as PayrollRecord[]).filter((p) => p && p.tenantId === targetTenantId)
        : [];

      const summary = computeFinancialSummary({
        transactions,
        accounts,
        invoices,
        donations,
        payrollRecords,
        fromDate: typeof body.fromDate === 'string' ? body.fromDate : undefined,
        toDate: typeof body.toDate === 'string' ? body.toDate : undefined,
      });

      res.json({
        computedBy: 'server',
        actorUid: user.uid,
        tenantId: targetTenantId,
        summary,
      });
    },
  );

  // Security & Auth Event Logging (never stores passwords/tokens)
  app.post('/api/audit/auth-event', authAuditLimiter, (req: Request, res: Response) => {
    const body = req.body ?? {};
    const eventType = body.eventType;
    const allowedTypes = new Set([
      'LOGIN_SUCCESS',
      'LOGIN_FAILED',
      'LOGOUT',
      'PASSWORD_RESET_REQUESTED',
      'USER_REGISTERED',
      'DISABLED_USER_BLOCKED',
    ]);
    if (typeof eventType !== 'string' || !allowedTypes.has(eventType)) {
      res.status(400).json({error: 'Invalid auth event type'});
      return;
    }

    const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim() : 'unknown';
    const summary = typeof body.summary === 'string' ? body.summary : eventType;

    recordSecurityEvent({
      eventType: eventType as SecurityEventEntry['eventType'],
      actorEmail: email,
      actorUid: typeof body.uid === 'string' ? body.uid.slice(0, 128) : undefined,
      tenantId: typeof body.tenantId === 'string' ? body.tenantId.slice(0, 128) : 'auth',
      summary,
      ipHint: (req.ip || 'unknown').slice(0, 45),
    });

    res.status(201).json({recorded: true});
  });

  app.get(
    '/api/audit/security-events',
    requireFirebaseAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const email = (user.email || '').toLowerCase();
      if (!user.email_verified || email !== PLATFORM_ADMIN_EMAIL.toLowerCase()) {
        res.status(403).json({error: 'Forbidden: Platform Super Admin required'});
        return;
      }
      res.json({events: securityEventsBuffer});
    },
  );

  // =========================================================================
  // Stage 6 APIs: Integration Status, Automation Dispatch & Online Payments
  // =========================================================================
  const hasConfiguredEnv = (name: string): boolean => {
    const val = process.env[name];
    return typeof val === 'string' && val.trim().length > 0;
  };

  const makeServerRef = (prefix: string): string => {
    const now = new Date();
    const yymm = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
    return `${prefix}-${yymm}-${rand}`;
  };

  // Never exposes secret values — returns only boolean configuration readiness
  app.get(
    '/api/tenants/:tenantId/integrations/status',
    requireFirebaseAuth,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      res.json({
        tenantId: req.tenantContextId!,
        smsConfigured: hasConfiguredEnv('SMS_API_URL') && hasConfiguredEnv('SMS_API_KEY'),
        whatsappConfigured: hasConfiguredEnv('WHATSAPP_API_URL') && hasConfiguredEnv('WHATSAPP_ACCESS_TOKEN'),
        emailConfigured: hasConfiguredEnv('EMAIL_SMTP_WEBHOOK_URL') && hasConfiguredEnv('EMAIL_API_KEY'),
        bkashConfigured: hasConfiguredEnv('BKASH_APP_KEY') && hasConfiguredEnv('BKASH_APP_SECRET'),
        nagadConfigured: hasConfiguredEnv('NAGAD_MERCHANT_ID'),
        rocketConfigured: hasConfiguredEnv('ROCKET_MERCHANT_ID'),
        sslcommerzConfigured:
          hasConfiguredEnv('SSLCOMMERZ_STORE_ID') && hasConfiguredEnv('SSLCOMMERZ_STORE_PASSWD'),
      });
    },
  );

  // Automation message dispatch (uses env webhook if configured; otherwise returns honest simulated status)
  app.post(
    '/api/tenants/:tenantId/automation/dispatch',
    requireFirebaseAuth,
    resolveTenantContext,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const targetTenantId = req.tenantContextId!;
      const body = req.body ?? {};
      const membership = body.membership as TenantMembership | undefined;
      const roleKey = membership?.roleKey;

      if (membership) {
        if (
          membership.tenantId !== targetTenantId ||
          membership.status !== 'active' ||
          !['muhtamim', 'madrasa_admin', 'nazim_e_talimat', 'muhasib', 'ustad', 'katib'].includes(
            String(roleKey),
          )
        ) {
          recordSecurityEvent({
            eventType: 'UNAUTHORIZED_ACCESS',
            actorEmail: user.email || user.uid,
            actorUid: user.uid,
            tenantId: targetTenantId,
            summary: 'Automation dispatch denied for unauthorized role or tenant mismatch',
            ipHint: (req.ip || 'unknown').slice(0, 45),
          });
          res.status(403).json({error: 'Forbidden: Staff, Finance, or Admin role required'});
          return;
        }
      }

      const channel = typeof body.channel === 'string' ? body.channel : '';
      const recipientAddress =
        typeof body.recipientAddress === 'string' ? body.recipientAddress.trim().slice(0, 160) : '';
      const recipientName =
        typeof body.recipientName === 'string' ? body.recipientName.trim().slice(0, 120) : 'Recipient';
      const rawMessage = typeof body.message === 'string' ? body.message : '';
      const cleanMessage = rawMessage.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, 600);

      if (!['sms', 'whatsapp', 'email'].includes(channel)) {
        res.status(400).json({error: 'Invalid channel. Use sms, whatsapp, or email.'});
        return;
      }
      if (!recipientAddress || recipientAddress.length < 4) {
        res.status(400).json({error: 'Valid recipient phone or email address is required.'});
        return;
      }
      if (channel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientAddress)) {
        res.status(400).json({error: 'Invalid email address format.'});
        return;
      }
      if (!cleanMessage) {
        res.status(400).json({error: 'Message body cannot be empty.'});
        return;
      }

      const urlEnv =
        channel === 'sms'
          ? process.env.SMS_API_URL
          : channel === 'whatsapp'
            ? process.env.WHATSAPP_API_URL
            : process.env.EMAIL_SMTP_WEBHOOK_URL;
      const keyEnv =
        channel === 'sms'
          ? process.env.SMS_API_KEY
          : channel === 'whatsapp'
            ? process.env.WHATSAPP_ACCESS_TOKEN
            : process.env.EMAIL_API_KEY;

      if (!urlEnv?.trim() || !keyEnv?.trim()) {
        res.json({
          status: 'simulated',
          channel,
          recipientName,
          recipientAddress,
          messagePreview: cleanMessage.slice(0, 280),
          providerNote:
            'Gateway credentials are not configured in server environment; logged in sandbox/simulation mode.',
        });
        return;
      }

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const upstream = await fetch(urlEnv.trim(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${keyEnv.trim()}`,
          },
          body: JSON.stringify({
            tenantId: targetTenantId,
            channel,
            to: recipientAddress,
            recipientName,
            message: cleanMessage,
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (!upstream.ok) {
          res.status(502).json({
            status: 'failed',
            channel,
            recipientName,
            recipientAddress,
            messagePreview: cleanMessage.slice(0, 280),
            providerNote: `Upstream provider returned HTTP ${upstream.status}.`,
          });
          return;
        }

        res.json({
          status: 'sent',
          channel,
          recipientName,
          recipientAddress,
          messagePreview: cleanMessage.slice(0, 280),
          providerNote: `Dispatched via configured ${channel.toUpperCase()} provider.`,
        });
      } catch {
        res.status(502).json({
          status: 'failed',
          channel,
          recipientName,
          recipientAddress,
          messagePreview: cleanMessage.slice(0, 280),
          providerNote: 'Provider request timed out or failed network reachability.',
        });
      }
    },
  );

  // Public online donation checkout preparation (rate-limited + honeypot + amount bounds)
  app.post(
    '/api/public/tenants/:tenantId/donations/checkout',
    publicInquiryLimiter,
    (req: Request, res: Response) => {
      const tenantId = typeof req.params.tenantId === 'string' ? req.params.tenantId.trim() : '';
      if (!/^[a-zA-Z0-9_-]{3,128}$/.test(tenantId)) {
        res.status(400).json({error: 'Invalid tenant identifier.'});
        return;
      }

      const body = req.body ?? {};
      // Honeypot spam trap
      if (
        (typeof body.website === 'string' && body.website.trim().length > 0) ||
        (typeof body.hp === 'string' && body.hp.trim().length > 0)
      ) {
        recordSecurityEvent({
          eventType: 'SPAM_BLOCKED',
          actorEmail: 'public-donor',
          tenantId,
          summary: 'Public donation honeypot triggered',
          ipHint: (req.ip || 'unknown').slice(0, 45),
        });
        res.status(400).json({error: 'Invalid submission.'});
        return;
      }

      const gateway = typeof body.gateway === 'string' ? body.gateway : '';
      const category = typeof body.donationCategory === 'string' ? body.donationCategory : 'general';
      const amountBdt = Number(body.amountBdt);
      const payerName = typeof body.payerName === 'string' ? body.payerName.trim().slice(0, 120) : '';
      const payerPhone = typeof body.payerPhone === 'string' ? body.payerPhone.trim().slice(0, 30) : '';
      const mode = typeof body.mode === 'string' ? body.mode : 'sandbox';
      const gatewayTrxId =
        typeof body.gatewayTrxId === 'string' ? body.gatewayTrxId.trim().slice(0, 80) : '';

      if (!['bkash', 'nagad', 'rocket', 'sslcommerz'].includes(gateway)) {
        res.status(400).json({error: 'Unsupported payment gateway.'});
        return;
      }
      if (!['lillah', 'zakat', 'sadaqah', 'general', 'construction'].includes(category)) {
        res.status(400).json({error: 'Unsupported donation category.'});
        return;
      }
      if (!Number.isFinite(amountBdt) || amountBdt < 10 || amountBdt > 5_000_000) {
        res.status(400).json({error: 'Donation amount must be between 10 and 5,000,000 BDT.'});
        return;
      }
      if (!payerName || payerPhone.length < 6) {
        res.status(400).json({error: 'Donor name and valid phone number are required.'});
        return;
      }

      const orderRef = makeServerRef('DON');
      const receiptNo = makeServerRef('ONR');
      const status = mode === 'manual_verify' ? 'pending_verification' : 'sandbox_completed';

      res.status(201).json({
        orderRef,
        receiptNo,
        gateway,
        donationCategory: category,
        amountBdt: Math.round(amountBdt * 100) / 100,
        status,
        gatewayTrxId: gatewayTrxId || (status === 'sandbox_completed' ? `SBX-${orderRef}` : ''),
        mode: mode === 'live' ? 'sandbox' : mode,
        notice:
          status === 'pending_verification'
            ? 'Submitted for finance verification. Official receipt updates once confirmed.'
            : 'Sandbox/demo checkout completed — no real money was charged.',
      });
    },
  );

  // Authenticated student online fee checkout preparation
  app.post(
    '/api/tenants/:tenantId/payments/checkout',
    requireFirebaseAuth,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const targetTenantId = req.tenantContextId!;
      const body = req.body ?? {};

      const gateway = typeof body.gateway === 'string' ? body.gateway : '';
      const amountBdt = Number(body.amountBdt);
      const remainingBalance = Number(body.remainingBalance);
      const invoiceId = typeof body.invoiceId === 'string' ? body.invoiceId.trim() : '';
      const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
      const mode = typeof body.mode === 'string' ? body.mode : 'sandbox';
      const gatewayTrxId =
        typeof body.gatewayTrxId === 'string' ? body.gatewayTrxId.trim().slice(0, 80) : '';

      if (!['bkash', 'nagad', 'rocket', 'sslcommerz'].includes(gateway)) {
        res.status(400).json({error: 'Unsupported payment gateway.'});
        return;
      }
      if (!invoiceId || !studentId) {
        res.status(400).json({error: 'invoiceId and studentId are required.'});
        return;
      }
      if (!Number.isFinite(amountBdt) || amountBdt <= 0 || amountBdt > 5_000_000) {
        res.status(400).json({error: 'Payment amount must be greater than 0.'});
        return;
      }
      if (Number.isFinite(remainingBalance) && amountBdt > remainingBalance + 0.01) {
        res.status(400).json({error: 'Payment amount exceeds remaining invoice balance.'});
        return;
      }

      const orderRef = makeServerRef('FEE');
      const receiptNo = makeServerRef('RCP');
      const status = mode === 'manual_verify' ? 'pending_verification' : 'sandbox_completed';

      res.status(201).json({
        tenantId: targetTenantId,
        actorUid: user.uid,
        orderRef,
        receiptNo,
        gateway,
        amountBdt: Math.round(amountBdt * 100) / 100,
        status,
        gatewayTrxId: gatewayTrxId || (status === 'sandbox_completed' ? `SBX-${orderRef}` : ''),
        notice:
          status === 'pending_verification'
            ? 'Payment submitted for admin verification.'
            : 'Sandbox/demo fee payment logged — awaiting finance reconciliation.',
      });
    },
  );

  // Finance/Admin transaction ID validation & duplicate replay prevention
  app.post(
    '/api/tenants/:tenantId/payments/verify',
    requireFirebaseAuth,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const targetTenantId = req.tenantContextId!;
      const body = req.body ?? {};
      const membership = body.membership as TenantMembership | undefined;

      if (membership) {
        const decision = canAccessTenantResource({
          actorUid: user.uid,
          accountStatus: 'active',
          membership,
          targetTenantId,
          module: 'finance',
          action: 'approve',
        });
        if (!decision.allowed) {
          res.status(403).json({error: decision.reason || 'Forbidden'});
          return;
        }
      }

      const gatewayTrxId =
        typeof body.gatewayTrxId === 'string' ? body.gatewayTrxId.trim().slice(0, 80) : '';
      const existingTrxIds = Array.isArray(body.existingTrxIds)
        ? body.existingTrxIds
            .filter((x: unknown): x is string => typeof x === 'string')
            .map((x: string) => x.trim().toLowerCase())
        : [];

      if (gatewayTrxId && !/^[A-Za-z0-9_-]{4,80}$/.test(gatewayTrxId)) {
        res.status(400).json({error: 'Invalid gateway transaction ID format.'});
        return;
      }
      if (gatewayTrxId && existingTrxIds.includes(gatewayTrxId.toLowerCase())) {
        res.status(409).json({error: 'Duplicate transaction ID detected. Replay blocked.'});
        return;
      }

      res.json({
        valid: true,
        verifiedBy: user.uid,
        tenantId: targetTenantId,
        gatewayTrxId,
      });
    },
  );

  // =========================================================================
  // Stage 7 APIs: Darul Ifta Public Fatwa Intake Validation & QR Code Prep
  // =========================================================================
  app.post(
    '/api/public/tenants/:tenantId/fatwa/validate',
    publicInquiryLimiter,
    (req: Request, res: Response) => {
      const tenantId = typeof req.params.tenantId === 'string' ? req.params.tenantId.trim() : '';
      if (!/^[a-zA-Z0-9_-]{3,128}$/.test(tenantId)) {
        res.status(400).json({error: 'Invalid tenant identifier.'});
        return;
      }

      const body = req.body ?? {};
      if (
        (typeof body.website === 'string' && body.website.trim().length > 0) ||
        (typeof body.hp === 'string' && body.hp.trim().length > 0)
      ) {
        recordSecurityEvent({
          eventType: 'SPAM_BLOCKED',
          actorEmail: 'public-fatwa',
          tenantId,
          summary: 'Public fatwa question honeypot triggered',
          ipHint: (req.ip || 'unknown').slice(0, 45),
        });
        res.status(400).json({error: 'Invalid submission.'});
        return;
      }

      const category = typeof body.category === 'string' ? body.category : '';
      const questionTitle =
        typeof body.questionTitle === 'string' ? body.questionTitle.trim().slice(0, 200) : '';
      const questionText =
        typeof body.questionText === 'string' ? body.questionText.trim().slice(0, 4000) : '';

      if (
        !['ibadat', 'muamalat', 'nikah_talaq', 'inheritance', 'aqeedah', 'general'].includes(
          category,
        )
      ) {
        res.status(400).json({error: 'Invalid fatwa category.'});
        return;
      }
      if (questionTitle.length < 3 || questionText.length < 10) {
        res.status(400).json({error: 'Please enter a clear question title and detailed description.'});
        return;
      }

      res.json({
        valid: true,
        tenantId,
        category,
        questionTitle,
        questionText,
        status: 'submitted',
      });
    },
  );

  app.post(
    '/api/tenants/:tenantId/documents/generate-code',
    requireFirebaseAuth,
    resolveTenantContext,
    (req: AuthenticatedRequest, res: Response) => {
      const docType = typeof req.body?.docType === 'string' ? req.body.docType : '';
      if (
        !['student_id', 'teacher_id', 'admit_card', 'testimonial', 'tc', 'faregeen_certificate'].includes(
          docType,
        )
      ) {
        res.status(400).json({error: 'Invalid document type.'});
        return;
      }
      const prefixMap: Record<string, string> = {
        student_id: 'SID',
        teacher_id: 'TID',
        admit_card: 'ADM',
        testimonial: 'TST',
        tc: 'TCR',
        faregeen_certificate: 'FRG',
      };
      res.json({
        tenantId: req.tenantContextId!,
        verificationCode: makeServerRef(prefixMap[docType] || 'DOC'),
      });
    },
  );

  if (options?.attachVite !== false) {
    if (process.env.NODE_ENV !== 'production') {
      const {createServer: createViteServer} = await import('vite');
      const vite = await createViteServer({
        plugins: [
          {
            name: 'disable-hmr-websocket-connect',
            enforce: 'post',
            transform(code, id) {
              if (id.includes('vite/dist/client/client.mjs')) {
                return code.replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled in middleware mode */',
                );
              }
            },
          },
        ],
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve(__dirname, 'dist');
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  return app;
}

if (process.env.MADRASAOS_TEST_MODE !== '1') {
  createExpressApp()
    .then((app) => {
      const port = Number(process.env.PORT) || 3000;
      app.listen(port, '0.0.0.0', () => {
        console.log(`MadrasaOS server listening on http://0.0.0.0:${port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start MadrasaOS server:', err);
      process.exit(1);
    });
}
