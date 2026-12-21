import type {
  CustomRole,
  RbacAction,
  RbacModule,
  RoleKey,
  TenantMembership,
} from '../types/madrasa.ts';

export const RBAC_MODULES: readonly RbacModule[] = [
  'students',
  'teachers',
  'attendance',
  'exams',
  'finance',
  'cms',
  'academics',
  'users',
  'roles',
  'reports',
  'settings',
] as const;

export const RBAC_ACTIONS: readonly RbacAction[] = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'export',
  'manage',
] as const;

export const ROLE_CATEGORY_LABELS: Record<
  RoleKey,
  {en: string; bn: string; ar: string; description: string}
> = {
  muhtamim: {
    en: 'Muhtamim (Owner / Principal)',
    bn: 'মুহতামিম (প্রতিষ্ঠাতা / প্রধান)',
    ar: 'المهتمم (المالك والمدير العام)',
    description: 'Full institutional authority, financial approvals, roles, and settings.',
  },
  madrasa_admin: {
    en: 'Madrasa Administrator',
    bn: 'মাদ্রাসা অ্যাডমিনিস্ট্রেটর',
    ar: 'مدير النظام بالمدرسة',
    description: 'Full operational administration across academics, staff, finance, and users.',
  },
  nazim_e_talimat: {
    en: 'Nazim-e-Talimat (Academic Admin)',
    bn: 'নাযিমে তা‘লীমাত (শিক্ষা সচিব)',
    ar: 'ناظم التعليمات',
    description: 'Manages departments, jamats, students, ustads, attendance, exams, and CMS.',
  },
  muhasib: {
    en: 'Muhasib (Accountant)',
    bn: 'মুহাসিব (হিসাবরক্ষক)',
    ar: 'المحاسب',
    description: 'Manages Lillah/Zakat/Sadaqah income, expenses, vouchers, and financial reports.',
  },
  ustad: {
    en: 'Ustad (Teacher)',
    bn: 'উস্তাদ (শিক্ষক)',
    ar: 'الأستاذ',
    description: 'Views students, marks daily jamat attendance, and records examination scores.',
  },
  katib: {
    en: 'Katib (Office Assistant)',
    bn: 'কাতিব (অফিস সহকারী)',
    ar: 'الكاتب',
    description: 'Handles admissions, daily attendance assistance, notices, and public inquiries.',
  },
  student: {
    en: 'Student',
    bn: 'ছাত্র / তালেবে ইলম',
    ar: 'طالب',
    description: 'View-only access to published notices, academic timetable, and exam grades.',
  },
  guardian: {
    en: 'Guardian / Parent',
    bn: 'অভিভাবক',
    ar: 'ولي الأمر',
    description: 'View-only access to notices, academic structure, and ward examination records.',
  },
};

export const RBAC_DEFAULT_PERMISSIONS: Record<RoleKey, string[]> = {
  muhtamim: ['*'],
  madrasa_admin: [
    'students.manage',
    'teachers.manage',
    'attendance.manage',
    'exams.manage',
    'finance.manage',
    'cms.manage',
    'academics.manage',
    'users.manage',
    'roles.manage',
    'reports.view',
    'reports.export',
    'settings.manage',
  ],
  nazim_e_talimat: [
    'students.manage',
    'teachers.manage',
    'attendance.manage',
    'exams.manage',
    'cms.manage',
    'academics.manage',
    'users.view',
    'users.create',
    'users.edit',
    'roles.view',
    'reports.view',
    'reports.export',
    'settings.view',
  ],
  muhasib: [
    'finance.view',
    'finance.create',
    'finance.edit',
    'finance.delete',
    'finance.approve',
    'finance.export',
    'reports.view',
    'reports.export',
    'students.view',
    'teachers.view',
  ],
  ustad: [
    'students.view',
    'teachers.view',
    'academics.view',
    'attendance.view',
    'attendance.create',
    'attendance.edit',
    'exams.view',
    'exams.create',
    'exams.edit',
    'cms.view',
  ],
  katib: [
    'students.view',
    'students.create',
    'students.edit',
    'attendance.view',
    'attendance.create',
    'cms.view',
    'cms.create',
    'cms.edit',
    'academics.view',
  ],
  student: ['academics.view', 'cms.view', 'exams.view'],
  guardian: ['academics.view', 'cms.view', 'exams.view'],
};

export interface PresetCustomRoleTemplate {
  key: string;
  baseCategory: RoleKey;
  nameEn: string;
  nameBn: string;
  nameAr: string;
  description: string;
  permissions: string[];
}

export const PRESET_CUSTOM_ROLES: readonly PresetCustomRoleTemplate[] = [
  {
    key: 'principal',
    baseCategory: 'muhtamim',
    nameEn: 'Principal',
    nameBn: 'অধ্যক্ষ / মুহতামিম',
    nameAr: 'المدير العام',
    description: 'Institutional head with full administrative and approval permissions.',
    permissions: ['*'],
  },
  {
    key: 'vice_principal',
    baseCategory: 'madrasa_admin',
    nameEn: 'Vice Principal',
    nameBn: 'নায়েবে মুহতামিম (উপাধ্যক্ষ)',
    nameAr: 'نائب المدير',
    description: 'Oversees academics, staff, approvals, and institutional operations.',
    permissions: [
      'students.manage',
      'teachers.manage',
      'attendance.manage',
      'exams.manage',
      'finance.view',
      'finance.approve',
      'cms.manage',
      'academics.manage',
      'users.view',
      'users.edit',
      'reports.view',
      'reports.export',
    ],
  },
  {
    key: 'head_teacher',
    baseCategory: 'nazim_e_talimat',
    nameEn: 'Head Teacher',
    nameBn: 'প্রধান শিক্ষক / সিনিয়র মুহাদ্দিস',
    nameAr: 'كبير الأساتذة',
    description: 'Leads jamat scheduling, attendance oversight, and examination standards.',
    permissions: [
      'students.view',
      'students.edit',
      'teachers.view',
      'academics.manage',
      'attendance.manage',
      'exams.manage',
      'reports.view',
    ],
  },
  {
    key: 'office_assistant',
    baseCategory: 'katib',
    nameEn: 'Office Assistant',
    nameBn: 'দপ্তর সহকারী',
    nameAr: 'مساعد المكتب',
    description: 'Manages student admission records, notices, and guardian inquiries.',
    permissions: [
      'students.view',
      'students.create',
      'students.edit',
      'attendance.view',
      'attendance.create',
      'cms.manage',
      'academics.view',
    ],
  },
  {
    key: 'accountant',
    baseCategory: 'muhasib',
    nameEn: 'Accountant',
    nameBn: 'হিসাবরক্ষক',
    nameAr: 'المحاسب',
    description: 'Handles vouchers, income/expense ledgers, and financial reports.',
    permissions: [
      'finance.view',
      'finance.create',
      'finance.edit',
      'finance.export',
      'reports.view',
      'reports.export',
    ],
  },
  {
    key: 'class_teacher',
    baseCategory: 'ustad',
    nameEn: 'Class Teacher (Negran)',
    nameBn: 'শ্রেণি শিক্ষক (নেগরান)',
    nameAr: 'مشرف الصف',
    description: 'Records daily jamat attendance and enters term examination marks.',
    permissions: [
      'students.view',
      'academics.view',
      'attendance.view',
      'attendance.create',
      'attendance.edit',
      'exams.view',
      'exams.create',
    ],
  },
  {
    key: 'exam_controller',
    baseCategory: 'nazim_e_talimat',
    nameEn: 'Examination Controller',
    nameBn: 'পরীক্ষা নিয়ন্ত্রক',
    nameAr: 'مراقب الامتحانات',
    description: 'Manages examination schedules, mark entry, grading, and result exports.',
    permissions: [
      'exams.manage',
      'exams.approve',
      'exams.export',
      'students.view',
      'academics.view',
      'reports.view',
      'reports.export',
    ],
  },
];

export function resolveEffectivePermissions(
  membership: Pick<TenantMembership, 'roleKey' | 'permissions' | 'status'> | null | undefined,
  customRole?: Pick<CustomRole, 'permissions'> | null,
): string[] {
  if (!membership || membership.status !== 'active') {
    return [];
  }
  if (Array.isArray(membership.permissions) && membership.permissions.length > 0) {
    return membership.permissions;
  }
  if (customRole && Array.isArray(customRole.permissions) && customRole.permissions.length > 0) {
    return customRole.permissions;
  }
  return RBAC_DEFAULT_PERMISSIONS[membership.roleKey] ?? [];
}

export function hasPermissionList(
  permissions: readonly string[],
  module: RbacModule,
  action: RbacAction,
): boolean {
  if (permissions.includes('*')) return true;
  if (permissions.includes(`${module}.*`) || permissions.includes(`${module}.manage`)) {
    return true;
  }
  if (permissions.includes(`${module}.${action}`)) {
    return true;
  }
  // Legacy alias compatibility ('reports.read' -> 'reports.view')
  if (action === 'view' && permissions.includes(`${module}.read`)) {
    return true;
  }
  return false;
}

export function hasMembershipPermission(
  membership: Pick<TenantMembership, 'roleKey' | 'permissions' | 'status'> | null | undefined,
  module: RbacModule,
  action: RbacAction,
  customRole?: Pick<CustomRole, 'permissions'> | null,
): boolean {
  const perms = resolveEffectivePermissions(membership, customRole);
  return hasPermissionList(perms, module, action);
}

export function canAccessTenantResource(params: {
  actorUid: string | null | undefined;
  accountStatus?: 'active' | 'disabled';
  membership: TenantMembership | null | undefined;
  targetTenantId: string;
  module: RbacModule;
  action: RbacAction;
  customRole?: CustomRole | null;
}): {allowed: boolean; reason?: string} {
  if (!params.actorUid) {
    return {allowed: false, reason: 'Unauthenticated user'};
  }
  if (params.accountStatus === 'disabled') {
    return {allowed: false, reason: 'Account is disabled'};
  }
  if (!params.membership) {
    return {allowed: false, reason: 'No membership for target madrasa'};
  }
  if (params.membership.userId !== params.actorUid) {
    return {allowed: false, reason: 'Membership user mismatch'};
  }
  if (params.membership.tenantId !== params.targetTenantId) {
    return {allowed: false, reason: 'Cross-tenant access denied'};
  }
  if (params.membership.status !== 'active') {
    return {allowed: false, reason: 'Tenant membership is suspended or inactive'};
  }
  if (!hasMembershipPermission(params.membership, params.module, params.action, params.customRole)) {
    return {
      allowed: false,
      reason: `Role "${params.membership.roleKey}" lacks "${params.module}.${params.action}" permission`,
    };
  }
  return {allowed: true};
}

export function sanitizeSafeUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/') || trimmed === '/icon.svg') &&
    !trimmed.startsWith('//')
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export const MAX_IMAGE_DATA_URL_LENGTH = 180_000;

export function normalizeImageUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Convert common Google Drive sharing links to direct image view URLs
  const driveFileMatch = trimmed.match(/^https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveFileMatch?.[1]) {
    return `https://drive.google.com/uc?export=view&id=${driveFileMatch[1]}`;
  }
  const driveOpenMatch = trimmed.match(/^https:\/\/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
  if (driveOpenMatch?.[1]) {
    return `https://drive.google.com/uc?export=view&id=${driveOpenMatch[1]}`;
  }
  return trimmed;
}

export function sanitizeSafeImageUrl(
  raw: string | undefined | null,
  maxLength: number = MAX_IMAGE_DATA_URL_LENGTH,
): string | null {
  if (!raw) return null;
  const normalized = normalizeImageUrl(raw);
  if (!normalized || normalized.length > maxLength) return null;
  if (SAFE_IMAGE_DATA_URL_RE.test(normalized)) {
    return normalized;
  }
  if (
    (normalized.startsWith('/src/assets/') ||
      normalized.startsWith('/assets/') ||
      /^\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp|svg)$/i.test(normalized) ||
      normalized === '/icon.svg') &&
    !normalized.startsWith('//')
  ) {
    return normalized;
  }
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function parseMadrasaHostContext(params: {
  hostHeader?: string;
  pathname?: string;
  search?: string;
}): {
  slug: string | null;
  subpath: string | null;
  source: 'path' | 'query' | 'subdomain' | 'custom_domain' | 'none';
} {
  const cleanHost = (params.hostHeader || '').split(':')[0].toLowerCase().trim();
  const pathname = params.pathname || '/';
  const pathMatch = pathname.match(/^\/madrasa\/([a-z0-9-]+)(?:\/(.*))?$/i);
  if (pathMatch && pathMatch[1]) {
    const cleanSubpath = (pathMatch[2] || '').replace(/^\/+|\/+$/g, '').toLowerCase() || null;
    return {slug: pathMatch[1].toLowerCase(), subpath: cleanSubpath, source: 'path'};
  }

  if (params.search) {
    const sp = new URLSearchParams(params.search);
    const qSlug = sp.get('madrasa');
    if (qSlug && /^[a-z0-9-]+$/i.test(qSlug)) {
      const qSub = sp.get('section')?.toLowerCase().trim() || null;
      return {slug: qSlug.toLowerCase(), subpath: qSub, source: 'query'};
    }
  }

  // Subdomain routing readiness: e.g. rahmania.madrasaos.com
  if (cleanHost.endsWith('.madrasaos.com') && cleanHost !== 'www.madrasaos.com') {
    const sub = cleanHost.slice(0, -'.madrasaos.com'.length);
    if (/^[a-z0-9-]+$/.test(sub) && sub !== 'app' && sub !== 'api') {
      const cleanSubpath = pathname.replace(/^\/+|\/+$/g, '').toLowerCase() || null;
      return {slug: sub, subpath: cleanSubpath, source: 'subdomain'};
    }
  }

  if (
    cleanHost &&
    cleanHost !== 'localhost' &&
    cleanHost !== '127.0.0.1' &&
    !cleanHost.endsWith('.run.app') &&
    !cleanHost.endsWith('.madrasaos.com') &&
    cleanHost !== 'madrasaos.com'
  ) {
    const cleanSubpath = pathname.replace(/^\/+|\/+$/g, '').toLowerCase() || null;
    return {slug: null, subpath: cleanSubpath, source: 'custom_domain'};
  }

  return {slug: null, subpath: null, source: 'none'};
}
