import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {User as FirebaseUser} from 'firebase/auth';
import {db, handleFirestoreError, OperationType} from '../lib/firebase.ts';
import {sanitizeSafeUrl} from '../lib/rbac.ts';
import type {
  AttendanceRecord,
  AuditLog,
  CmsPost,
  CustomRole,
  Department,
  ExamRecord,
  FinanceTransaction,
  InstitutionType,
  JamatClass,
  Locale,
  PlanTier,
  PlatformSettings,
  PublicInquiry,
  RoleKey,
  Student,
  Teacher,
  Tenant,
  TenantMembership,
  TenantSettings,
  TenantStatus,
  UserProfile,
} from '../types/madrasa.ts';

const PLATFORM_ADMIN_EMAIL = 'saifuladobesunny@gmail.com';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

export async function syncUserProfile(
  fbUser: FirebaseUser,
  preferredLocale?: Locale,
): Promise<UserProfile> {
  const path = `users/${fbUser.uid}`;
  const userRef = doc(db, 'users', fbUser.uid);
  const email = fbUser.email || 'user@madrasaos.local';
  const displayName = (fbUser.displayName || email.split('@')[0] || 'User').slice(0, 120);
  const isBootstrappedAdmin =
    Boolean(fbUser.emailVerified) && email.toLowerCase() === PLATFORM_ADMIN_EMAIL;

  // Unverified email/password users cannot write Firestore documents under rules requiring email_verified == true
  if (!fbUser.emailVerified) {
    return {
      uid: fbUser.uid,
      email,
      displayName,
      preferredLocale: preferredLocale ?? 'bn',
      isPlatformAdmin: false,
      status: 'active',
    };
  }

  try {
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      const payload = {
        uid: fbUser.uid,
        email,
        displayName,
        preferredLocale: preferredLocale ?? 'bn',
        isPlatformAdmin: false,
        status: 'active' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, payload);
      return {
        uid: fbUser.uid,
        email,
        displayName,
        preferredLocale: preferredLocale ?? 'bn',
        isPlatformAdmin: isBootstrappedAdmin,
        status: 'active',
      };
    }

    const data = existingSnap.data() as UserProfile;
    if (data.status === 'disabled') {
      return {
        ...data,
        isPlatformAdmin: false,
      };
    }

    const nextLocale = preferredLocale ?? data.preferredLocale ?? 'bn';
    await updateDoc(userRef, {
      displayName,
      preferredLocale: nextLocale,
      updatedAt: serverTimestamp(),
    });
    return {
      ...data,
      displayName,
      preferredLocale: nextLocale,
      status: data.status ?? 'active',
      isPlatformAdmin: Boolean(data.isPlatformAdmin || isBootstrappedAdmin),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: {
    displayName?: string;
    phone?: string;
    preferredLocale?: Locale;
    activeTenantId?: string;
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(
      doc(db, 'users', uid),
      stripUndefined({
        ...updates,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserMemberships(uid: string): Promise<TenantMembership[]> {
  const path = 'tenant_memberships';
  try {
    const q = query(
      collection(db, 'tenant_memberships'),
      where('userId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TenantMembership);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchTenantById(tenantId: string): Promise<Tenant | null> {
  const path = `tenants/${tenantId}`;
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId));
    return snap.exists() ? (snap.data() as Tenant) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchPublicMadrasas(): Promise<Tenant[]> {
  const path = 'tenants';
  try {
    const q = query(
      collection(db, 'tenants'),
      where('isPublic', '==', true),
      where('status', '==', 'active'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Tenant);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPublicMadrasaBySlug(slug: string): Promise<Tenant | null> {
  const path = 'tenants';
  try {
    const q = query(
      collection(db, 'tenants'),
      where('slug', '==', slug),
      where('isPublic', '==', true),
      where('status', '==', 'active'),
      limit(1),
    );
    const snap = await getDocs(q);
    return snap.empty ? null : (snap.docs[0].data() as Tenant);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function provisionMadrasaTenant(params: {
  fbUser: FirebaseUser;
  nameEn: string;
  nameBn: string;
  nameAr: string;
  slug: string;
  institutionType?: InstitutionType;
  district: string;
  upazila?: string;
  boardAffiliation: string;
  establishedYear: number;
  email: string;
  phone: string;
  address: string;
  motto: string;
  logoUrl?: string;
  customDomain?: string;
  adminContactName?: string;
  defaultLocale: Locale;
}): Promise<Tenant> {
  const tenantId = makeId('madrasa');
  const membershipId = `${tenantId}_${params.fbUser.uid}`;
  const auditId = makeId('audit');
  const deptId = makeId('dept');
  const classId = makeId('cls');
  const cleanSlug = params.slug.toLowerCase().trim();
  const userEmail = params.fbUser.email || 'admin@madrasaos.local';
  const displayName = (
    params.adminContactName ||
    params.fbUser.displayName ||
    userEmail.split('@')[0] ||
    'Muhtamim'
  ).slice(0, 120);

  const safeLogo = sanitizeSafeUrl(params.logoUrl);
  const cleanNameEn = (params.nameEn.trim() || params.nameBn.trim() || cleanSlug).slice(0, 160);
  const cleanNameBn = (params.nameBn.trim() || cleanNameEn).slice(0, 160);
  const cleanNameAr = (params.nameAr.trim() || cleanNameEn).slice(0, 160);
  const rawYear = Math.round(Number(params.establishedYear));
  const safeYear =
    Number.isFinite(rawYear) && rawYear >= 1800 && rawYear <= 2100 ? rawYear : 2024;

  const tenantData: Tenant = {
    id: tenantId,
    slug: cleanSlug,
    nameEn: cleanNameEn,
    nameBn: cleanNameBn,
    nameAr: cleanNameAr,
    institutionType: params.institutionType || 'qawmi_kitab',
    motto: (params.motto.trim() || 'Ilm, Amal, and Khidmat-e-Khalq').slice(0, 240),
    boardAffiliation: (params.boardAffiliation.trim() || 'Befaqul Madarisil Arabia Bangladesh').slice(0, 160),
    establishedYear: safeYear,
    email: (params.email.trim() || userEmail).slice(0, 254),
    phone: (params.phone.trim() || '+880').slice(0, 40),
    address: (params.address.trim() || params.district.trim() || 'Bangladesh').slice(0, 300),
    district: (params.district.trim() || 'Dhaka').slice(0, 80),
    upazila: (params.upazila || '').trim().slice(0, 80) || undefined,
    logoUrl: safeLogo ? safeLogo.slice(0, 500) : undefined,
    subdomainHost: `${cleanSlug}.madrasaos.com`.slice(0, 120),
    customDomain: (params.customDomain || '').trim().toLowerCase().slice(0, 160) || undefined,
    adminContactName: displayName,
    primaryColor: '#064E3B',
    planTier: 'free',
    status: 'active',
    isPublic: true,
    ownerUid: params.fbUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Remove undefined optional keys before Firestore write
  const cleanedTenantData = Object.fromEntries(
    Object.entries(tenantData).filter(([, v]) => v !== undefined),
  ) as Tenant;

  const membershipData: TenantMembership = {
    id: membershipId,
    tenantId,
    userId: params.fbUser.uid,
    userEmail,
    displayName,
    roleKey: 'muhtamim',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const settingsData: TenantSettings = {
    tenantId,
    academicYear: '1447-1448 AH / 2026',
    currency: 'BDT',
    timezone: 'Asia/Dhaka',
    defaultPublicLocale: params.defaultLocale,
    admissionsOpen: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const userRoleData = {
    id: membershipId,
    tenantId,
    userId: params.fbUser.uid,
    roleKey: 'muhtamim',
    assignedBy: params.fbUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const auditData: AuditLog = {
    id: auditId,
    tenantId,
    actorUid: params.fbUser.uid,
    actorEmail: userEmail,
    action: 'TENANT_PROVISIONED',
    entityType: 'tenant',
    entityId: tenantId,
    summary: `Provisioned madrasa tenant ${tenantData.nameEn} (${tenantData.slug})`,
    createdAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'tenants', tenantId), cleanedTenantData);
  batch.set(doc(db, 'tenant_memberships', membershipId), membershipData);
  batch.set(doc(db, 'tenants', tenantId, 'members', params.fbUser.uid), membershipData);
  batch.set(doc(db, 'tenant_settings', tenantId), settingsData);
  batch.set(doc(db, 'user_roles', membershipId), userRoleData);
  batch.set(doc(db, 'tenants', tenantId, 'audit_logs', auditId), auditData);
  batch.set(doc(db, 'audit_logs', auditId), auditData);

  batch.set(doc(db, 'tenants', tenantId, 'departments', deptId), {
    id: deptId,
    tenantId,
    nameEn: 'Kitab Division (Dars-e-Nizami)',
    nameBn: 'কিতাব বিভাগ (দারসে নিজামী)',
    nameAr: 'قسم الكتب (الدرس النظامي)',
    description: 'Core Arabic, Fiqh, Tafsir, and Hadith curriculum.',
    headTeacher: displayName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'tenants', tenantId, 'classes', classId), {
    id: classId,
    tenantId,
    departmentId: deptId,
    nameEn: 'Mizan',
    nameBn: 'মীযান জামাত',
    nameAr: 'صف الميزان',
    capacity: 45,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return cleanedTenantData;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}`);
  }
}

export async function logTenantAudit(
  tenantId: string,
  fbUser: FirebaseUser,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
): Promise<void> {
  const id = makeId('audit');
  const cleanSummary = summary
    .replace(/password|token|secret/gi, '[redacted]')
    .slice(0, 300);
  const payload: AuditLog = {
    id,
    tenantId,
    actorUid: fbUser.uid,
    actorEmail: fbUser.email || 'user@madrasaos.local',
    action,
    entityType,
    entityId,
    summary: cleanSummary,
    createdAt: serverTimestamp(),
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'tenants', tenantId, 'audit_logs', id), payload);
    batch.set(doc(db, 'audit_logs', id), payload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/audit_logs/${id}`);
  }
}

export async function logAuthAudit(
  fbUser: FirebaseUser,
  action: string,
  summary: string,
): Promise<void> {
  if (!fbUser.emailVerified) return;
  const id = makeId('audit');
  const payload: AuditLog = {
    id,
    tenantId: 'auth',
    actorUid: fbUser.uid,
    actorEmail: fbUser.email || 'user@madrasaos.local',
    action,
    entityType: 'auth',
    entityId: fbUser.uid,
    summary: summary.replace(/password|token|secret/gi, '[redacted]').slice(0, 300),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'audit_logs', id), payload);
  } catch {
    // Do not disrupt auth UX if audit write fails
  }
}

// ============================================================================
// Platform Super Admin Operations
// ============================================================================
export async function fetchAllTenants(): Promise<Tenant[]> {
  try {
    const q = query(collection(db, 'tenants'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Tenant);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tenants');
  }
}

export async function updateTenantAdminFields(
  tenantId: string,
  updates: Partial<
    Pick<
      Tenant,
      | 'planTier'
      | 'status'
      | 'isPublic'
      | 'nameEn'
      | 'nameBn'
      | 'nameAr'
      | 'district'
      | 'upazila'
      | 'institutionType'
      | 'customDomain'
    >
  >,
  actorUser?: FirebaseUser,
): Promise<void> {
  try {
    const cleanUpdates = stripUndefined({...updates});
    await updateDoc(doc(db, 'tenants', tenantId), {
      ...cleanUpdates,
      updatedAt: serverTimestamp(),
    });
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'PLATFORM_TENANT_UPDATED',
        'tenant',
        tenantId,
        `Platform Super Admin updated tenant fields: ${Object.keys(cleanUpdates).join(', ')}`,
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}`);
  }
}

export async function logSupportAccessGrant(params: {
  fbUser: FirebaseUser;
  tenant: Tenant;
  reason: string;
}): Promise<void> {
  await logTenantAudit(
    params.tenant.id,
    params.fbUser,
    'SUPPORT_ACCESS_GRANTED',
    'tenant',
    params.tenant.id,
    `Super Admin support access opened for ${params.tenant.slug}: ${params.reason.trim()}`,
  );
}

export async function fetchAllPlatformUsers(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function toggleUserAccountStatus(
  targetUid: string,
  targetEmail: string,
  status: 'active' | 'disabled',
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAuthAudit(
      actorUser,
      status === 'disabled' ? 'USER_ACCOUNT_DISABLED' : 'USER_ACCOUNT_ACTIVATED',
      `Set platform account status=${status} for ${targetEmail}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function fetchPlatformAuditLogs(): Promise<AuditLog[]> {
  try {
    const q = query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audit_logs');
  }
}

export async function fetchPlatformSettings(): Promise<PlatformSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'platform_settings', 'global'));
    return snap.exists() ? (snap.data() as PlatformSettings) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'platform_settings/global');
  }
}

export async function savePlatformSettings(
  fbUser: FirebaseUser,
  settings: Omit<PlatformSettings, 'id' | 'updatedAt' | 'updatedBy'>,
): Promise<void> {
  try {
    await setDoc(doc(db, 'platform_settings', 'global'), {
      id: 'global',
      ...settings,
      updatedBy: fbUser.uid,
      updatedAt: serverTimestamp(),
    });
    await logAuthAudit(
      fbUser,
      'PLATFORM_SETTINGS_UPDATED',
      `Updated global settings (selfRegistration=${settings.allowSelfRegistration}, maintenance=${settings.maintenanceMode})`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platform_settings/global');
  }
}

// ============================================================================
// Madrasa Tenant-Scoped ERP Operations
// ============================================================================
export async function updateMadrasaProfile(
  tenantId: string,
  updates: Partial<
    Pick<
      Tenant,
      | 'nameEn'
      | 'nameBn'
      | 'nameAr'
      | 'institutionType'
      | 'motto'
      | 'boardAffiliation'
      | 'establishedYear'
      | 'email'
      | 'phone'
      | 'address'
      | 'district'
      | 'upazila'
      | 'logoUrl'
      | 'customDomain'
      | 'adminContactName'
      | 'primaryColor'
      | 'isPublic'
    >
  >,
): Promise<void> {
  const sanitized: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(updates)) {
    if (v !== undefined) sanitized[k] = v;
  }
  if ('logoUrl' in sanitized) {
    const safe = sanitizeSafeUrl(sanitized.logoUrl as string);
    sanitized.logoUrl = safe ? safe.slice(0, 500) : '';
  }
  if ('customDomain' in sanitized) {
    sanitized.customDomain = String(sanitized.customDomain || '').trim().toLowerCase().slice(0, 160);
  }
  if ('nameEn' in sanitized) {
    const val = String(sanitized.nameEn || '').trim().slice(0, 160);
    if (val.length >= 2) sanitized.nameEn = val;
    else delete sanitized.nameEn;
  }
  if ('nameBn' in sanitized) {
    const val = String(sanitized.nameBn || '').trim().slice(0, 160);
    if (val.length >= 2) sanitized.nameBn = val;
    else delete sanitized.nameBn;
  }
  if ('nameAr' in sanitized) {
    const val = String(sanitized.nameAr || '').trim().slice(0, 160);
    if (val.length >= 2) sanitized.nameAr = val;
    else delete sanitized.nameAr;
  }
  if ('motto' in sanitized) sanitized.motto = String(sanitized.motto || '').trim().slice(0, 240);
  if ('boardAffiliation' in sanitized) {
    sanitized.boardAffiliation = String(sanitized.boardAffiliation || '').trim().slice(0, 160);
  }
  if ('email' in sanitized) sanitized.email = String(sanitized.email || '').trim().slice(0, 254);
  if ('phone' in sanitized) sanitized.phone = String(sanitized.phone || '').trim().slice(0, 40);
  if ('address' in sanitized) sanitized.address = String(sanitized.address || '').trim().slice(0, 300);
  if ('district' in sanitized) sanitized.district = String(sanitized.district || '').trim().slice(0, 80);
  if ('upazila' in sanitized) sanitized.upazila = String(sanitized.upazila || '').trim().slice(0, 80);
  if ('adminContactName' in sanitized) {
    sanitized.adminContactName = String(sanitized.adminContactName || '').trim().slice(0, 120);
  }
  if ('primaryColor' in sanitized) {
    sanitized.primaryColor = String(sanitized.primaryColor || '').trim().slice(0, 20);
  }
  if ('establishedYear' in sanitized) {
    const rawYear = Math.round(Number(sanitized.establishedYear));
    if (Number.isFinite(rawYear) && rawYear >= 1800 && rawYear <= 2100) {
      sanitized.establishedYear = rawYear;
    } else {
      delete sanitized.establishedYear;
    }
  }
  try {
    await updateDoc(doc(db, 'tenants', tenantId), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}`);
  }
}

export async function fetchTenantSettings(tenantId: string): Promise<TenantSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'tenant_settings', tenantId));
    return snap.exists() ? (snap.data() as TenantSettings) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `tenant_settings/${tenantId}`);
  }
}

export async function saveTenantSettings(
  tenantId: string,
  updates: Pick<
    TenantSettings,
    'academicYear' | 'timezone' | 'defaultPublicLocale' | 'admissionsOpen'
  >,
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'tenant_settings', tenantId),
      stripUndefined({
        ...updates,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenant_settings/${tenantId}`);
  }
}

export async function fetchTenantMembers(tenantId: string): Promise<TenantMembership[]> {
  const path = `tenants/${tenantId}/members`;
  try {
    const q = query(collection(db, 'tenants', tenantId, 'members'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TenantMembership);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addTenantMember(
  tenantId: string,
  member: {
    userId: string;
    userEmail: string;
    displayName: string;
    roleKey: RoleKey;
    customRoleId?: string;
    customRoleName?: string;
    permissions?: string[];
  },
  actorUser?: FirebaseUser,
): Promise<void> {
  const membershipId = `${tenantId}_${member.userId}`;
  const payload: TenantMembership = {
    id: membershipId,
    tenantId,
    userId: member.userId,
    userEmail: member.userEmail.trim(),
    displayName: member.displayName.trim(),
    roleKey: member.roleKey,
    ...(member.customRoleId ? {customRoleId: member.customRoleId} : {}),
    ...(member.customRoleName ? {customRoleName: member.customRoleName} : {}),
    ...(member.permissions ? {permissions: member.permissions} : {}),
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'tenant_memberships', membershipId), payload);
    batch.set(doc(db, 'tenants', tenantId, 'members', member.userId), payload);
    await batch.commit();
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'MEMBER_ADDED',
        'tenant_membership',
        membershipId,
        `Added ${member.userEmail} with role ${member.customRoleName || member.roleKey}`,
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenant_memberships/${membershipId}`);
  }
}

export async function updateTenantMemberRole(
  tenantId: string,
  userId: string,
  updates: {
    roleKey: RoleKey;
    status: 'active' | 'invited' | 'suspended';
    displayName?: string;
    customRoleId?: string;
    customRoleName?: string;
    permissions?: string[];
  },
  actorUser?: FirebaseUser,
): Promise<void> {
  const membershipId = `${tenantId}_${userId}`;
  const patch: Record<string, unknown> = {
    roleKey: updates.roleKey,
    status: updates.status,
    updatedAt: serverTimestamp(),
  };
  if (updates.displayName !== undefined) patch.displayName = updates.displayName.trim();
  if (updates.customRoleId !== undefined) patch.customRoleId = updates.customRoleId;
  if (updates.customRoleName !== undefined) patch.customRoleName = updates.customRoleName;
  if (updates.permissions !== undefined) patch.permissions = updates.permissions;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tenant_memberships', membershipId), patch);
    batch.update(doc(db, 'tenants', tenantId, 'members', userId), patch);
    await batch.commit();
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'MEMBER_ROLE_UPDATED',
        'tenant_membership',
        membershipId,
        `Updated user ${userId} role=${updates.customRoleName || updates.roleKey}, status=${updates.status}`,
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenant_memberships/${membershipId}`);
  }
}

export async function removeTenantMember(
  tenantId: string,
  userId: string,
  actorUser: FirebaseUser,
): Promise<void> {
  const membershipId = `${tenantId}_${userId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'tenant_memberships', membershipId));
    batch.delete(doc(db, 'tenants', tenantId, 'members', userId));
    await batch.commit();
    await logTenantAudit(
      tenantId,
      actorUser,
      'MEMBER_REMOVED',
      'tenant_membership',
      membershipId,
      `Removed user ${userId} from tenant`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenant_memberships/${membershipId}`);
  }
}

export async function fetchCustomRoles(tenantId: string): Promise<CustomRole[]> {
  const path = `tenants/${tenantId}/roles`;
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'roles'), limit(60)));
    return snap.docs.map((d) => d.data() as CustomRole);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCustomRole(
  tenantId: string,
  input: {
    key: string;
    baseCategory: RoleKey;
    nameEn: string;
    nameBn: string;
    nameAr: string;
    description?: string;
    permissions: string[];
  },
  actorUser: FirebaseUser,
): Promise<CustomRole> {
  const id = makeId('role');
  const payload: CustomRole = {
    id,
    tenantId,
    key: input.key.toLowerCase().trim(),
    baseCategory: input.baseCategory,
    nameEn: input.nameEn.trim(),
    nameBn: input.nameBn.trim(),
    nameAr: input.nameAr.trim(),
    description: (input.description || '').trim(),
    permissions: input.permissions,
    isSystem: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'roles', id), payload);
    await logTenantAudit(
      tenantId,
      actorUser,
      'CUSTOM_ROLE_CREATED',
      'role',
      id,
      `Created custom role ${payload.nameEn} (${(payload.permissions ?? []).length} permissions)`,
    );
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/roles/${id}`);
  }
}

export async function updateCustomRole(
  tenantId: string,
  roleId: string,
  updates: Partial<
    Pick<CustomRole, 'baseCategory' | 'nameEn' | 'nameBn' | 'nameAr' | 'description' | 'permissions'>
  >,
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'tenants', tenantId, 'roles', roleId),
      stripUndefined({
        ...updates,
        updatedAt: serverTimestamp(),
      }),
    );
    await logTenantAudit(
      tenantId,
      actorUser,
      'CUSTOM_ROLE_UPDATED',
      'role',
      roleId,
      `Updated custom role ${roleId}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/roles/${roleId}`);
  }
}

export async function deleteCustomRole(
  tenantId: string,
  roleId: string,
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'roles', roleId));
    await logTenantAudit(
      tenantId,
      actorUser,
      'CUSTOM_ROLE_DELETED',
      'role',
      roleId,
      `Deleted custom role ${roleId}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/roles/${roleId}`);
  }
}

export async function fetchDepartments(tenantId: string): Promise<Department[]> {
  const path = `tenants/${tenantId}/departments`;
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'departments'), limit(50)));
    return snap.docs.map((d) => d.data() as Department);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createDepartment(
  tenantId: string,
  input: Omit<Department, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const id = makeId('dept');
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, 'departments', id),
      stripUndefined({
        id,
        tenantId,
        ...input,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/departments/${id}`);
  }
}

export async function fetchJamatClasses(tenantId: string): Promise<JamatClass[]> {
  const path = `tenants/${tenantId}/classes`;
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'classes'), limit(100)));
    return snap.docs.map((d) => d.data() as JamatClass);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createJamatClass(
  tenantId: string,
  input: Omit<JamatClass, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const id = makeId('cls');
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, 'classes', id),
      stripUndefined({
        id,
        tenantId,
        ...input,
        capacity: Math.max(1, Math.min(5000, Math.round(Number(input.capacity) || 45))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/classes/${id}`);
  }
}

export async function fetchStudents(tenantId: string): Promise<Student[]> {
  const path = `tenants/${tenantId}/students`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'students'), orderBy('createdAt', 'desc'), limit(200)),
    );
    return snap.docs.map((d) => d.data() as Student);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createStudent(
  tenantId: string,
  input: Omit<Student, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
  actorUser?: FirebaseUser,
): Promise<void> {
  const id = makeId('stu');
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, 'students', id),
      stripUndefined({
        id,
        tenantId,
        ...input,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'STUDENT_ADMITTED',
        'student',
        id,
        `Admitted student ${input.fullName} (${input.admissionNo})`,
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/students/${id}`);
  }
}

export async function deleteStudent(
  tenantId: string,
  studentId: string,
  actorUser?: FirebaseUser,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'students', studentId));
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'STUDENT_REMOVED',
        'student',
        studentId,
        `Removed student record ${studentId}`,
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/students/${studentId}`);
  }
}

export async function fetchTeachers(tenantId: string): Promise<Teacher[]> {
  const path = `tenants/${tenantId}/teachers`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'teachers'), orderBy('createdAt', 'desc'), limit(100)),
    );
    return snap.docs.map((d) => d.data() as Teacher);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createTeacher(
  tenantId: string,
  input: Omit<Teacher, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const id = makeId('tch');
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, 'teachers', id),
      stripUndefined({
        id,
        tenantId,
        ...input,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/teachers/${id}`);
  }
}

export async function deleteTeacher(tenantId: string, teacherId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'teachers', teacherId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/teachers/${teacherId}`);
  }
}

export async function fetchAttendance(tenantId: string): Promise<AttendanceRecord[]> {
  const path = `tenants/${tenantId}/attendance`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'attendance'), orderBy('createdAt', 'desc'), limit(100)),
    );
    return snap.docs.map((d) => d.data() as AttendanceRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAttendance(
  tenantId: string,
  input: Omit<AttendanceRecord, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const id = makeId('att');
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, 'attendance', id),
      stripUndefined({
        id,
        tenantId,
        ...input,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/attendance/${id}`);
  }
}

export async function fetchExams(tenantId: string): Promise<ExamRecord[]> {
  const path = `tenants/${tenantId}/exams`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'exams'), orderBy('createdAt', 'desc'), limit(150)),
    );
    return snap.docs.map((d) => d.data() as ExamRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createExam(
  tenantId: string,
  input: Omit<ExamRecord, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const id = makeId('exm');
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, 'exams', id),
      stripUndefined({
        id,
        tenantId,
        ...input,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/exams/${id}`);
  }
}

export async function fetchFinance(tenantId: string): Promise<FinanceTransaction[]> {
  const path = `tenants/${tenantId}/finance`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'finance'), orderBy('createdAt', 'desc'), limit(150)),
    );
    return snap.docs.map((d) => d.data() as FinanceTransaction);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createFinance(
  tenantId: string,
  input: Omit<FinanceTransaction, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
  actorUser?: FirebaseUser,
): Promise<void> {
  const id = makeId('fin');
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, 'finance', id),
      stripUndefined({
        id,
        tenantId,
        approvalStatus: 'pending',
        ...input,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'FINANCE_VOUCHER_CREATED',
        'finance',
        id,
        `${input.txType} voucher ${input.voucherNo} (${input.category}) for ৳${input.amountBdt}`,
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/finance/${id}`);
  }
}

export async function approveFinanceTransaction(
  tenantId: string,
  txId: string,
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'finance', txId), {
      approvalStatus: 'approved',
      updatedAt: serverTimestamp(),
    });
    await logTenantAudit(
      tenantId,
      actorUser,
      'FINANCE_VOUCHER_APPROVED',
      'finance',
      txId,
      `Approved finance voucher ${txId}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/finance/${txId}`);
  }
}

export async function deleteFinance(
  tenantId: string,
  txId: string,
  actorUser?: FirebaseUser,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'finance', txId));
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'FINANCE_VOUCHER_DELETED',
        'finance',
        txId,
        `Deleted finance voucher ${txId}`,
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/finance/${txId}`);
  }
}

export async function fetchCmsPosts(tenantId: string, publicOnly = false): Promise<CmsPost[]> {
  const path = `tenants/${tenantId}/cms_posts`;
  try {
    const q = publicOnly
      ? query(
          collection(db, 'tenants', tenantId, 'cms_posts'),
          where('isPublished', '==', true),
          limit(50),
        )
      : query(
          collection(db, 'tenants', tenantId, 'cms_posts'),
          orderBy('createdAt', 'desc'),
          limit(100),
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CmsPost);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCmsPost(
  tenantId: string,
  input: Omit<CmsPost, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const id = makeId('cms');
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, 'cms_posts', id),
      stripUndefined({
        id,
        tenantId,
        ...input,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/cms_posts/${id}`);
  }
}

export async function toggleCmsPostPublish(
  tenantId: string,
  postId: string,
  isPublished: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'cms_posts', postId), {
      isPublished,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/cms_posts/${postId}`);
  }
}

export async function deleteCmsPost(tenantId: string, postId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'cms_posts', postId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/cms_posts/${postId}`);
  }
}

export async function fetchInquiries(tenantId: string): Promise<PublicInquiry[]> {
  const path = `tenants/${tenantId}/inquiries`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'inquiries'), orderBy('createdAt', 'desc'), limit(100)),
    );
    return snap.docs.map((d) => d.data() as PublicInquiry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitPublicInquiry(
  tenantId: string,
  input: Omit<PublicInquiry, 'id' | 'tenantId' | 'status' | 'createdAt'>,
): Promise<void> {
  const id = makeId('inq');
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, 'inquiries', id),
      stripUndefined({
        id,
        tenantId,
        ...input,
        status: 'new',
        createdAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/inquiries/${id}`);
  }
}

export async function markInquiryReviewed(tenantId: string, inquiryId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'inquiries', inquiryId), {
      status: 'reviewed',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/inquiries/${inquiryId}`);
  }
}

export async function fetchTenantAuditLogs(tenantId: string): Promise<AuditLog[]> {
  const path = `tenants/${tenantId}/audit_logs`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'audit_logs'), orderBy('createdAt', 'desc'), limit(60)),
    );
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function getLocalizedTenantName(tenant: Tenant, locale: Locale): string {
  if (locale === 'bn') return tenant.nameBn || tenant.nameEn;
  if (locale === 'ar') return tenant.nameAr || tenant.nameEn;
  return tenant.nameEn;
}
