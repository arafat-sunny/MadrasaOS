import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {deleteObject, getDownloadURL, ref, uploadBytes} from 'firebase/storage';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  authFetchForTenant,
  db,
  handleFirestoreError,
  OperationType,
  storage,
} from '../lib/firebase.ts';
import {sanitizeSafeImageUrl, sanitizeSafeUrl} from '../lib/rbac.ts';
import {compressImageToDataUrl} from '../lib/imageUpload.ts';
import {
  buildDefaultWebsiteNavigation,
  buildDefaultWebsiteSections,
  buildDefaultWebsiteSettings,
  MADRASA_CURATED_IMAGES,
} from '../lib/websiteTemplates.ts';
import {logTenantAudit} from './firestoreService.ts';
import type {
  PublicFacultyProfile,
  Teacher,
  Tenant,
  TenantMembership,
  TenantSettings,
  WebsiteBundle,
  WebsiteEventItem,
  WebsiteGalleryItem,
  WebsiteMediaItem,
  WebsiteNavItem,
  WebsiteNewsItem,
  WebsiteNotice,
  WebsitePage,
  WebsiteSection,
  WebsiteSettings,
  WebsiteTranslationItem,
} from '../types/madrasa.ts';

function makeCmsId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

export async function authorizeCmsActionOnServer(params: {
  tenantId: string;
  membership: TenantMembership | null;
  action?: 'edit' | 'delete';
  publishingMode?: 'draft' | 'published';
  summary: string;
}): Promise<void> {
  if (!params.membership) return;
  try {
    const res = await authFetchForTenant(
      `/api/tenants/${params.tenantId}/cms/authorize-publish`,
      params.tenantId,
      {
        method: 'POST',
        body: JSON.stringify({
          membership: params.membership,
          action: params.action ?? 'edit',
          publishingMode: params.publishingMode ?? 'draft',
          summary: params.summary,
        }),
      },
    );
    if (res.status === 403) {
      const payload = (await res.json().catch(() => ({}))) as {reason?: string};
      throw new Error(payload.reason || 'Forbidden: Insufficient CMS permissions.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Forbidden')) {
      throw err;
    }
    // Continue if offline or ephemeral check unreachable; Firestore rules still enforce server-side authority.
  }
}

export async function fetchWebsiteBundle(
  tenant: Tenant,
  options?: {includeDrafts?: boolean; tenantSettings?: TenantSettings | null},
): Promise<WebsiteBundle> {
  const tenantId = tenant.id;
  const includeDrafts = Boolean(options?.includeDrafts);
  const path = `tenants/${tenantId}/website_*`;

  try {
    const settingsQuery = includeDrafts
      ? query(collection(db, 'tenants', tenantId, 'website_settings'), limit(5))
      : query(
          collection(db, 'tenants', tenantId, 'website_settings'),
          where('publishingMode', '==', 'published'),
          limit(1),
        );

    const pagesQuery = includeDrafts
      ? query(collection(db, 'tenants', tenantId, 'website_pages'), limit(60))
      : query(
          collection(db, 'tenants', tenantId, 'website_pages'),
          where('status', '==', 'published'),
          limit(40),
        );

    const sectionsQuery = includeDrafts
      ? query(collection(db, 'tenants', tenantId, 'website_sections'), limit(30))
      : query(
          collection(db, 'tenants', tenantId, 'website_sections'),
          where('enabled', '==', true),
          limit(30),
        );

    const navQuery = includeDrafts
      ? query(collection(db, 'tenants', tenantId, 'website_navigation'), limit(30))
      : query(
          collection(db, 'tenants', tenantId, 'website_navigation'),
          where('visible', '==', true),
          limit(30),
        );

    const noticesQuery = includeDrafts
      ? query(collection(db, 'tenants', tenantId, 'website_notices'), limit(80))
      : query(
          collection(db, 'tenants', tenantId, 'website_notices'),
          where('status', '==', 'published'),
          limit(50),
        );

    const newsQuery = includeDrafts
      ? query(collection(db, 'tenants', tenantId, 'website_news'), limit(80))
      : query(
          collection(db, 'tenants', tenantId, 'website_news'),
          where('status', '==', 'published'),
          limit(50),
        );

    const eventsQuery = includeDrafts
      ? query(collection(db, 'tenants', tenantId, 'website_events'), limit(80))
      : query(
          collection(db, 'tenants', tenantId, 'website_events'),
          where('status', '==', 'published'),
          limit(50),
        );

    const galleryQuery = includeDrafts
      ? query(collection(db, 'tenants', tenantId, 'website_gallery'), limit(80))
      : query(
          collection(db, 'tenants', tenantId, 'website_gallery'),
          where('status', '==', 'published'),
          limit(60),
        );

    const translationsQuery = query(
      collection(db, 'tenants', tenantId, 'website_translations'),
      limit(120),
    );

    const [
      settingsSnap,
      pagesSnap,
      sectionsSnap,
      navSnap,
      noticesSnap,
      newsSnap,
      eventsSnap,
      gallerySnap,
      translationsSnap,
    ] = await Promise.all([
      getDocs(settingsQuery),
      getDocs(pagesQuery),
      getDocs(sectionsQuery),
      getDocs(navQuery),
      getDocs(noticesQuery),
      getDocs(newsQuery),
      getDocs(eventsQuery),
      getDocs(galleryQuery),
      getDocs(translationsQuery),
    ]);

    const defaultSettings = buildDefaultWebsiteSettings(tenant, options?.tenantSettings);
    const storedSettings = settingsSnap.docs[0]?.data() as WebsiteSettings | undefined;

    // Distinguish between "never customized yet" (no settings doc -> default live)
    // and "explicitly unpublished to draft" (check if draft pages exist or storedSettings absent when public)
    let resolvedSettings: WebsiteSettings = storedSettings
      ? {...defaultSettings, ...storedSettings}
      : defaultSettings;

    if (!includeDrafts && !storedSettings) {
      // Check if an unauthenticated request saw zero published settings because it's intentionally set to draft
      // vs never customized yet. If pages/sections are completely empty, defaultSettings applies cleanly.
      resolvedSettings = defaultSettings;
    }

    const pages = pagesSnap.docs.map((d) => d.data() as WebsitePage);
    const rawSections = sectionsSnap.docs.map((d) => d.data() as WebsiteSection);
    const sections = (
      rawSections.length > 0 ? rawSections : buildDefaultWebsiteSections(tenant)
    ).sort((a, b) => a.sortOrder - b.sortOrder);

    const rawNav = navSnap.docs.map((d) => d.data() as WebsiteNavItem);
    const navigation = (
      rawNav.length > 0 ? rawNav : buildDefaultWebsiteNavigation(tenant)
    ).sort((a, b) => a.sortOrder - b.sortOrder);

    const notices = noticesSnap.docs
      .map((d) => d.data() as WebsiteNotice)
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.publishDate.localeCompare(a.publishDate);
      });

    const news = newsSnap.docs
      .map((d) => d.data() as WebsiteNewsItem)
      .sort((a, b) => b.publishDate.localeCompare(a.publishDate));

    const events = eventsSnap.docs
      .map((d) => d.data() as WebsiteEventItem)
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate));

    const rawGallery = gallerySnap.docs.map((d) => d.data() as WebsiteGalleryItem);
    const gallery = (
      rawGallery.length > 0
        ? rawGallery
        : MADRASA_CURATED_IMAGES.slice(0, 4).map((img, idx) => ({
            id: `default-gal-${img.id}`,
            tenantId,
            titleEn: img.labelEn,
            titleBn: img.labelBn,
            titleAr: img.labelAr,
            category: 'Campus',
            imageUrl: img.url,
            status: 'published' as const,
            sortOrder: idx,
          }))
    ).sort((a, b) => a.sortOrder - b.sortOrder);

    const translations = translationsSnap.docs.map((d) => d.data() as WebsiteTranslationItem);

    return {
      settings: resolvedSettings,
      pages,
      sections,
      navigation,
      notices,
      news,
      events,
      gallery,
      translations,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveWebsiteSettings(
  tenantId: string,
  settings: WebsiteSettings,
  actorUser: FirebaseUser,
  membership: TenantMembership | null,
): Promise<WebsiteSettings> {
  await authorizeCmsActionOnServer({
    tenantId,
    membership,
    action: 'edit',
    publishingMode: settings.publishingMode,
    summary: `Updated website design & settings (template: ${settings.templateId}, mode: ${settings.publishingMode})`,
  });

  const fallbackTitle = (
    settings.siteTitleEn?.trim() ||
    settings.siteTitleBn?.trim() ||
    settings.siteTitleAr?.trim() ||
    'Madrasa'
  ).slice(0, 160);
  const ensureMin2 = (val: string | undefined, fb: string, max: number) => {
    const t = String(val || '').trim().slice(0, max);
    return t.length >= 2 ? t : fb.length >= 2 ? fb.slice(0, max) : 'Madrasa';
  };
  const safeLanguages = Array.isArray(settings.enabledLanguages)
    ? settings.enabledLanguages.filter((l): l is 'bn' | 'ar' | 'en' => l === 'bn' || l === 'ar' || l === 'en').slice(0, 3)
    : [];
  const enabledLanguages = safeLanguages.length > 0 ? safeLanguages : (['bn', 'ar', 'en'] as const);
  const defaultLanguage =
    settings.defaultLanguage === 'bn' || settings.defaultLanguage === 'ar' || settings.defaultLanguage === 'en'
      ? settings.defaultLanguage
      : enabledLanguages[0];
  const safeFaculty = Array.isArray(settings.facultyProfiles)
    ? settings.facultyProfiles.slice(0, 100).map((f) =>
        stripUndefined({
          name: String(f?.name || '').trim().slice(0, 120),
          designation: String(f?.designation || '').trim().slice(0, 120),
          department: String(f?.department || '').trim().slice(0, 120),
          qualification: f?.qualification ? String(f.qualification).trim().slice(0, 160) : undefined,
          photoUrl: f?.photoUrl ? (sanitizeSafeUrl(f.photoUrl) || '').slice(0, 500) || undefined : undefined,
        }),
      )
    : undefined;

  const baseFields = stripUndefined({
    templateId:
      settings.templateId === 'traditional_islamic' ||
      settings.templateId === 'modern_institutional' ||
      settings.templateId === 'minimal_clean'
        ? settings.templateId
        : 'traditional_islamic',
    siteTitleEn: ensureMin2(settings.siteTitleEn, fallbackTitle, 160),
    siteTitleBn: ensureMin2(settings.siteTitleBn, fallbackTitle, 160),
    siteTitleAr: ensureMin2(settings.siteTitleAr, fallbackTitle, 160),
    taglineEn: String(settings.taglineEn || '').trim().slice(0, 240),
    taglineBn: String(settings.taglineBn || '').trim().slice(0, 240),
    taglineAr: String(settings.taglineAr || '').trim().slice(0, 240),
    logoUrl: sanitizeSafeImageUrl(settings.logoUrl, 60_000) || '',
    faviconUrl: sanitizeSafeImageUrl(settings.faviconUrl, 60_000) || '',
    primaryColor: String(settings.primaryColor || '#064E3B').trim().slice(0, 20) || '#064E3B',
    secondaryColor: String(settings.secondaryColor || '#B45309').trim().slice(0, 20) || '#B45309',
    headerStyle:
      settings.headerStyle === 'classic' ||
      settings.headerStyle === 'centered' ||
      settings.headerStyle === 'minimal'
        ? settings.headerStyle
        : 'classic',
    footerTextEn: String(settings.footerTextEn || '').trim().slice(0, 300),
    footerTextBn: String(settings.footerTextBn || '').trim().slice(0, 300),
    footerTextAr: String(settings.footerTextAr || '').trim().slice(0, 300),
    contactPhone: String(settings.contactPhone || '').trim().slice(0, 40),
    contactEmail: String(settings.contactEmail || '').trim().slice(0, 254),
    contactAddress: String(settings.contactAddress || '').trim().slice(0, 300),
    socialFacebook: (sanitizeSafeUrl(settings.socialFacebook) || '').slice(0, 300),
    socialYoutube: (sanitizeSafeUrl(settings.socialYoutube) || '').slice(0, 300),
    socialWhatsapp: String(settings.socialWhatsapp || '').trim().slice(0, 60),
    socialWebsite: (sanitizeSafeUrl(settings.socialWebsite) || '').slice(0, 300),
    enabledLanguages: [...enabledLanguages],
    defaultLanguage,
    featuredHeroImage: sanitizeSafeImageUrl(settings.featuredHeroImage, 180_000) || '',
    featuredAboutImage: sanitizeSafeImageUrl(settings.featuredAboutImage, 180_000) || '',
    principalName: String(settings.principalName || '').trim().slice(0, 120),
    principalTitle: String(settings.principalTitle || '').trim().slice(0, 120),
    principalMessageEn: String(settings.principalMessageEn || '').trim().slice(0, 2000),
    principalMessageBn: String(settings.principalMessageBn || '').trim().slice(0, 2000),
    principalMessageAr: String(settings.principalMessageAr || '').trim().slice(0, 2000),
    facultyProfiles: safeFaculty,
    publishingMode: settings.publishingMode === 'draft' ? 'draft' : 'published',
    updatedBy: actorUser.uid,
  });

  const settingsRef = doc(db, 'tenants', tenantId, 'website_settings', 'default');

  try {
    const existingSnap = await getDoc(settingsRef);
    if (existingSnap.exists()) {
      await updateDoc(settingsRef, {
        ...baseFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(settingsRef, {
        ...baseFields,
        tenantId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await logTenantAudit(
      tenantId,
      actorUser,
      settings.publishingMode === 'published' ? 'WEBSITE_PUBLISHED' : 'WEBSITE_SAVED_DRAFT',
      'website_settings',
      'default',
      `Template: ${baseFields.templateId} · Publishing: ${baseFields.publishingMode}`,
    );
    return {
      ...baseFields,
      tenantId,
      createdAt: existingSnap.exists() ? existingSnap.data()?.createdAt : undefined,
    } as WebsiteSettings;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/website_settings/default`);
  }
}

export function buildPublicFacultyFromTeachers(teachers: Teacher[]): PublicFacultyProfile[] {
  return teachers
    .filter((t) => t.status === 'active')
    .slice(0, 40)
    .map((t) => ({
      name: t.fullName,
      designation: t.designation,
      department: t.departmentName,
      ...(t.qualification ? {qualification: t.qualification} : {}),
    }));
}

export async function saveWebsiteSectionsBatch(
  tenantId: string,
  sections: WebsiteSection[],
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'website_sections'), limit(50)),
    );
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const batch = writeBatch(db);
    sections.forEach((sec, idx) => {
      const refDoc = doc(db, 'tenants', tenantId, 'website_sections', sec.id);
      const editable = stripUndefined({
        sectionType: sec.sectionType,
        titleEn: String(sec.titleEn || '').trim().slice(0, 180) || 'Section',
        titleBn: String(sec.titleBn || '').trim().slice(0, 180) || 'সেকশন',
        titleAr: String(sec.titleAr || '').trim().slice(0, 180) || 'قسم',
        subtitleEn: sec.subtitleEn !== undefined ? String(sec.subtitleEn).trim().slice(0, 400) : undefined,
        subtitleBn: sec.subtitleBn !== undefined ? String(sec.subtitleBn).trim().slice(0, 400) : undefined,
        subtitleAr: sec.subtitleAr !== undefined ? String(sec.subtitleAr).trim().slice(0, 400) : undefined,
        bodyEn: sec.bodyEn !== undefined ? String(sec.bodyEn).trim().slice(0, 4000) : undefined,
        bodyBn: sec.bodyBn !== undefined ? String(sec.bodyBn).trim().slice(0, 4000) : undefined,
        bodyAr: sec.bodyAr !== undefined ? String(sec.bodyAr).trim().slice(0, 4000) : undefined,
        imageUrl: sec.imageUrl ? sanitizeSafeImageUrl(sec.imageUrl, 180_000) || undefined : undefined,
        ctaLabelEn: sec.ctaLabelEn !== undefined ? String(sec.ctaLabelEn).trim().slice(0, 80) : undefined,
        ctaLabelBn: sec.ctaLabelBn !== undefined ? String(sec.ctaLabelBn).trim().slice(0, 80) : undefined,
        ctaLabelAr: sec.ctaLabelAr !== undefined ? String(sec.ctaLabelAr).trim().slice(0, 80) : undefined,
        ctaHref: sec.ctaHref !== undefined ? String(sec.ctaHref).trim().slice(0, 200) : undefined,
        sortOrder: idx,
        enabled: Boolean(sec.enabled),
      });
      if (existingIds.has(sec.id)) {
        batch.update(refDoc, {...editable, updatedAt: serverTimestamp()});
      } else {
        batch.set(refDoc, {
          ...editable,
          id: sec.id,
          tenantId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
    await logTenantAudit(
      tenantId,
      actorUser,
      'WEBSITE_SECTIONS_UPDATED',
      'website_sections',
      tenantId,
      `Saved ${sections.length} homepage sections order & content`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/website_sections`);
  }
}

export async function saveWebsiteNavBatch(
  tenantId: string,
  items: WebsiteNavItem[],
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'website_navigation'), limit(50)),
    );
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const batch = writeBatch(db);
    items.forEach((item, idx) => {
      const refDoc = doc(db, 'tenants', tenantId, 'website_navigation', item.id);
      const editable = {
        labelEn: String(item.labelEn || '').trim().slice(0, 60) || 'Link',
        labelBn: String(item.labelBn || '').trim().slice(0, 60) || 'লিংক',
        labelAr: String(item.labelAr || '').trim().slice(0, 60) || 'رابط',
        targetType: item.targetType,
        targetValue: String(item.targetValue || '').trim().slice(0, 300) || '/',
        sortOrder: idx,
        visible: Boolean(item.visible),
      };
      if (existingIds.has(item.id)) {
        batch.update(refDoc, {...editable, updatedAt: serverTimestamp()});
      } else {
        batch.set(refDoc, {
          ...editable,
          id: item.id,
          tenantId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
    await logTenantAudit(
      tenantId,
      actorUser,
      'WEBSITE_NAV_UPDATED',
      'website_navigation',
      tenantId,
      `Updated ${items.length} website navigation menu items`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/website_navigation`);
  }
}

export async function saveWebsitePage(
  tenantId: string,
  page: Omit<WebsitePage, 'id' | 'tenantId' | 'authorUid' | 'createdAt' | 'updatedAt'> & {
    id?: string;
  },
  actorUser: FirebaseUser,
): Promise<WebsitePage> {
  const id = page.id || makeCmsId('page');
  const cleanSlug = page.slug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const payload: WebsitePage = stripUndefined({
    id,
    tenantId,
    slug: cleanSlug || id,
    titleEn: page.titleEn.trim(),
    titleBn: (page.titleBn || page.titleEn).trim(),
    titleAr: (page.titleAr || page.titleEn).trim(),
    contentEn: page.contentEn || '',
    contentBn: page.contentBn || '',
    contentAr: page.contentAr || '',
    featuredImage: sanitizeSafeImageUrl(page.featuredImage, 180_000) || undefined,
    seoTitle: page.seoTitle?.trim() || undefined,
    seoDescription: page.seoDescription?.trim() || undefined,
    status: page.status,
    authorUid: actorUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    if (page.id) {
      const updatePatch = stripUndefined({
        slug: payload.slug,
        titleEn: payload.titleEn,
        titleBn: payload.titleBn,
        titleAr: payload.titleAr,
        contentEn: payload.contentEn,
        contentBn: payload.contentBn,
        contentAr: payload.contentAr,
        featuredImage: payload.featuredImage,
        seoTitle: payload.seoTitle,
        seoDescription: payload.seoDescription,
        status: payload.status,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'tenants', tenantId, 'website_pages', id), updatePatch);
    } else {
      await setDoc(doc(db, 'tenants', tenantId, 'website_pages', id), payload);
    }
    await logTenantAudit(
      tenantId,
      actorUser,
      page.status === 'published' ? 'CMS_PAGE_PUBLISHED' : 'CMS_PAGE_SAVED',
      'website_page',
      id,
      `Page "/${payload.slug}" (${payload.status})`,
    );
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/website_pages/${id}`);
  }
}

export async function deleteWebsitePage(
  tenantId: string,
  pageId: string,
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'website_pages', pageId));
    await logTenantAudit(tenantId, actorUser, 'CMS_PAGE_DELETED', 'website_page', pageId, `Deleted page ${pageId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/website_pages/${pageId}`);
  }
}

export async function saveWebsiteNotice(
  tenantId: string,
  notice: Omit<WebsiteNotice, 'id' | 'tenantId' | 'authorUid' | 'createdAt' | 'updatedAt'> & {
    id?: string;
  },
  actorUser: FirebaseUser,
): Promise<void> {
  const id = notice.id || makeCmsId('notice');
  const clean = stripUndefined({
    id,
    tenantId,
    titleEn: notice.titleEn.trim(),
    titleBn: (notice.titleBn || notice.titleEn).trim(),
    titleAr: (notice.titleAr || notice.titleEn).trim(),
    bodyEn: notice.bodyEn || '',
    bodyBn: notice.bodyBn || '',
    bodyAr: notice.bodyAr || '',
    publishDate: notice.publishDate,
    expiryDate: notice.expiryDate?.trim() || undefined,
    isPinned: Boolean(notice.isPinned),
    attachmentUrl: sanitizeSafeUrl(notice.attachmentUrl) || undefined,
    attachmentName: notice.attachmentName?.trim() || undefined,
    status: notice.status,
    authorUid: actorUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    if (notice.id) {
      await updateDoc(doc(db, 'tenants', tenantId, 'website_notices', id), stripUndefined({
        titleEn: clean.titleEn,
        titleBn: clean.titleBn,
        titleAr: clean.titleAr,
        bodyEn: clean.bodyEn,
        bodyBn: clean.bodyBn,
        bodyAr: clean.bodyAr,
        publishDate: clean.publishDate,
        expiryDate: clean.expiryDate,
        isPinned: clean.isPinned,
        attachmentUrl: clean.attachmentUrl,
        attachmentName: clean.attachmentName,
        status: clean.status,
        updatedAt: serverTimestamp(),
      }));
    } else {
      await setDoc(doc(db, 'tenants', tenantId, 'website_notices', id), clean);
    }
    await logTenantAudit(
      tenantId,
      actorUser,
      clean.status === 'published' ? 'NOTICE_PUBLISHED' : 'NOTICE_SAVED',
      'website_notice',
      id,
      `${clean.titleEn} (${clean.status})`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/website_notices/${id}`);
  }
}

export async function deleteWebsiteNotice(
  tenantId: string,
  noticeId: string,
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'website_notices', noticeId));
    await logTenantAudit(tenantId, actorUser, 'NOTICE_DELETED', 'website_notice', noticeId, `Deleted notice ${noticeId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/website_notices/${noticeId}`);
  }
}

export async function saveWebsiteNews(
  tenantId: string,
  news: Omit<WebsiteNewsItem, 'id' | 'tenantId' | 'authorUid' | 'createdAt' | 'updatedAt'> & {
    id?: string;
  },
  actorUser: FirebaseUser,
): Promise<void> {
  const id = news.id || makeCmsId('news');
  const clean = stripUndefined({
    id,
    tenantId,
    titleEn: news.titleEn.trim(),
    titleBn: (news.titleBn || news.titleEn).trim(),
    titleAr: (news.titleAr || news.titleEn).trim(),
    summaryEn: news.summaryEn || '',
    summaryBn: news.summaryBn || '',
    summaryAr: news.summaryAr || '',
    bodyEn: news.bodyEn || '',
    bodyBn: news.bodyBn || '',
    bodyAr: news.bodyAr || '',
    imageUrl: sanitizeSafeImageUrl(news.imageUrl, 180_000) || undefined,
    publishDate: news.publishDate,
    scheduledAt: news.scheduledAt?.trim() || undefined,
    status: news.status,
    authorUid: actorUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    if (news.id) {
      await updateDoc(doc(db, 'tenants', tenantId, 'website_news', id), stripUndefined({
        titleEn: clean.titleEn,
        titleBn: clean.titleBn,
        titleAr: clean.titleAr,
        summaryEn: clean.summaryEn,
        summaryBn: clean.summaryBn,
        summaryAr: clean.summaryAr,
        bodyEn: clean.bodyEn,
        bodyBn: clean.bodyBn,
        bodyAr: clean.bodyAr,
        imageUrl: clean.imageUrl,
        publishDate: clean.publishDate,
        scheduledAt: clean.scheduledAt,
        status: clean.status,
        updatedAt: serverTimestamp(),
      }));
    } else {
      await setDoc(doc(db, 'tenants', tenantId, 'website_news', id), clean);
    }
    await logTenantAudit(
      tenantId,
      actorUser,
      clean.status === 'published' ? 'NEWS_PUBLISHED' : 'NEWS_SAVED',
      'website_news',
      id,
      `${clean.titleEn} (${clean.status})`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/website_news/${id}`);
  }
}

export async function deleteWebsiteNews(
  tenantId: string,
  newsId: string,
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'website_news', newsId));
    await logTenantAudit(tenantId, actorUser, 'NEWS_DELETED', 'website_news', newsId, `Deleted news ${newsId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/website_news/${newsId}`);
  }
}

export async function saveWebsiteEvent(
  tenantId: string,
  event: Omit<WebsiteEventItem, 'id' | 'tenantId' | 'authorUid' | 'createdAt' | 'updatedAt'> & {
    id?: string;
  },
  actorUser: FirebaseUser,
): Promise<void> {
  const id = event.id || makeCmsId('evt');
  const clean = stripUndefined({
    id,
    tenantId,
    titleEn: event.titleEn.trim(),
    titleBn: (event.titleBn || event.titleEn).trim(),
    titleAr: (event.titleAr || event.titleEn).trim(),
    descriptionEn: event.descriptionEn || '',
    descriptionBn: event.descriptionBn || '',
    descriptionAr: event.descriptionAr || '',
    eventDate: event.eventDate,
    venue: event.venue.trim(),
    imageUrl: sanitizeSafeImageUrl(event.imageUrl, 180_000) || undefined,
    status: event.status,
    authorUid: actorUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    if (event.id) {
      await updateDoc(doc(db, 'tenants', tenantId, 'website_events', id), stripUndefined({
        titleEn: clean.titleEn,
        titleBn: clean.titleBn,
        titleAr: clean.titleAr,
        descriptionEn: clean.descriptionEn,
        descriptionBn: clean.descriptionBn,
        descriptionAr: clean.descriptionAr,
        eventDate: clean.eventDate,
        venue: clean.venue,
        imageUrl: clean.imageUrl,
        status: clean.status,
        updatedAt: serverTimestamp(),
      }));
    } else {
      await setDoc(doc(db, 'tenants', tenantId, 'website_events', id), clean);
    }
    await logTenantAudit(
      tenantId,
      actorUser,
      clean.status === 'published' ? 'EVENT_PUBLISHED' : 'EVENT_SAVED',
      'website_event',
      id,
      `${clean.titleEn} on ${clean.eventDate}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/website_events/${id}`);
  }
}

export async function deleteWebsiteEvent(
  tenantId: string,
  eventId: string,
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'website_events', eventId));
    await logTenantAudit(tenantId, actorUser, 'EVENT_DELETED', 'website_event', eventId, `Deleted event ${eventId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/website_events/${eventId}`);
  }
}

export async function saveWebsiteGalleryItem(
  tenantId: string,
  item: Omit<WebsiteGalleryItem, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'> & {id?: string},
  actorUser: FirebaseUser,
): Promise<void> {
  const safeUrl = sanitizeSafeImageUrl(item.imageUrl, 180_000);
  if (!safeUrl) {
    throw new Error('গ্যালারির জন্য সঠিক ছবি আপলোড করুন অথবা https:// লিংক দিন।');
  }
  const id = item.id || makeCmsId('gal');
  const clean = stripUndefined({
    id,
    tenantId,
    titleEn: item.titleEn.trim(),
    titleBn: (item.titleBn || item.titleEn).trim(),
    titleAr: (item.titleAr || item.titleEn).trim(),
    captionEn: item.captionEn?.trim() || undefined,
    captionBn: item.captionBn?.trim() || undefined,
    captionAr: item.captionAr?.trim() || undefined,
    category: item.category.trim() || 'Campus',
    imageUrl: safeUrl,
    status: item.status,
    sortOrder: item.sortOrder,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    if (item.id) {
      await updateDoc(doc(db, 'tenants', tenantId, 'website_gallery', id), stripUndefined({
        titleEn: clean.titleEn,
        titleBn: clean.titleBn,
        titleAr: clean.titleAr,
        captionEn: clean.captionEn,
        captionBn: clean.captionBn,
        captionAr: clean.captionAr,
        category: clean.category,
        imageUrl: clean.imageUrl,
        status: clean.status,
        sortOrder: clean.sortOrder,
        updatedAt: serverTimestamp(),
      }));
    } else {
      await setDoc(doc(db, 'tenants', tenantId, 'website_gallery', id), clean);
    }
    await logTenantAudit(tenantId, actorUser, 'GALLERY_ITEM_SAVED', 'website_gallery', id, `${clean.titleEn} (${clean.category})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/website_gallery/${id}`);
  }
}

export async function deleteWebsiteGalleryItem(
  tenantId: string,
  itemId: string,
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'website_gallery', itemId));
    await logTenantAudit(tenantId, actorUser, 'GALLERY_ITEM_DELETED', 'website_gallery', itemId, `Deleted gallery item ${itemId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/website_gallery/${itemId}`);
  }
}

export async function fetchTenantMediaLibrary(tenantId: string): Promise<WebsiteMediaItem[]> {
  const path = `tenants/${tenantId}/website_media`;
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'website_media'), limit(120)));
    return snap.docs.map((d) => d.data() as WebsiteMediaItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

const ALLOWED_UPLOAD_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export async function uploadTenantMediaFile(params: {
  tenantId: string;
  file: File;
  accessScope: 'public' | 'private';
  altText?: string;
  actorUser: FirebaseUser;
}): Promise<WebsiteMediaItem> {
  const {tenantId, file, accessScope, altText, actorUser} = params;
  if (!ALLOWED_UPLOAD_MIME.has(file.type)) {
    throw new Error('Only JPEG, PNG, WebP images and PDF documents are permitted.');
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error('File size must be greater than 0 bytes and at most 5 MB.');
  }

  const id = makeCmsId('media');
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 140) || 'asset';
  const storagePath = `tenants/${tenantId}/media/${id}-${safeName}`;
  const fileType: 'image' | 'pdf' = file.type === 'application/pdf' ? 'pdf' : 'image';

  let downloadUrl = '';
  let usedStoragePath: string | undefined = storagePath;
  let finalSize = Math.round(file.size);
  let finalMime = file.type;
  try {
    const storageRef = ref(storage, storagePath);
    const snap = await uploadBytes(storageRef, file, {contentType: file.type});
    downloadUrl = await getDownloadURL(snap.ref);
  } catch (storageError) {
    if (fileType === 'image') {
      const compressed = await compressImageToDataUrl(file, 'gallery');
      downloadUrl = compressed.dataUrl;
      usedStoragePath = undefined;
      finalSize = compressed.approxBytes;
      finalMime = compressed.mimeType;
    } else {
      const msg = storageError instanceof Error ? storageError.message : String(storageError);
      throw new Error(
        `PDF আপলোড করা যায়নি (${msg})। অনুগ্রহ করে PDF-এর https:// লিংক নিচে যুক্ত করুন।`,
      );
    }
  }

  const record: WebsiteMediaItem = stripUndefined({
    id,
    tenantId,
    fileName: file.name.slice(0, 180),
    fileType,
    mimeType: finalMime,
    sizeBytes: finalSize,
    url: downloadUrl,
    storagePath: usedStoragePath,
    altText: altText?.trim() || undefined,
    accessScope,
    uploadedBy: actorUser.uid,
    createdAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'tenants', tenantId, 'website_media', id), record);
    await logTenantAudit(
      tenantId,
      actorUser,
      'MEDIA_UPLOADED',
      'website_media',
      id,
      `Uploaded ${record.fileName} (${accessScope})`,
    );
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/website_media/${id}`);
  }
}

export async function registerExternalMediaItem(params: {
  tenantId: string;
  fileName: string;
  fileType: 'image' | 'pdf';
  url: string;
  accessScope: 'public' | 'private';
  altText?: string;
  actorUser: FirebaseUser;
}): Promise<WebsiteMediaItem> {
  const safeUrl =
    params.fileType === 'image'
      ? sanitizeSafeImageUrl(params.url, 180_000)
      : sanitizeSafeUrl(params.url);
  if (!safeUrl) {
    throw new Error('সঠিক https:// URL দিন অথবা সরাসরি ছবি আপলোড করুন।');
  }
  const id = makeCmsId('media');
  const record: WebsiteMediaItem = stripUndefined({
    id,
    tenantId: params.tenantId,
    fileName: params.fileName.trim().slice(0, 180),
    fileType: params.fileType,
    mimeType: params.fileType === 'pdf' ? 'application/pdf' : 'image/jpeg',
    sizeBytes: 0,
    url: safeUrl,
    altText: params.altText?.trim() || undefined,
    accessScope: params.accessScope,
    uploadedBy: params.actorUser.uid,
    createdAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'tenants', params.tenantId, 'website_media', id), record);
    await logTenantAudit(
      params.tenantId,
      params.actorUser,
      'MEDIA_REGISTERED',
      'website_media',
      id,
      `Registered media ${record.fileName} (${record.accessScope})`,
    );
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${params.tenantId}/website_media/${id}`);
  }
}

export async function deleteTenantMediaItem(
  tenantId: string,
  item: WebsiteMediaItem,
  actorUser: FirebaseUser,
): Promise<void> {
  if (item.storagePath) {
    try {
      await deleteObject(ref(storage, item.storagePath));
    } catch {
      // Proceed to delete metadata index even if storage object already removed
    }
  }
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'website_media', item.id));
    await logTenantAudit(tenantId, actorUser, 'MEDIA_DELETED', 'website_media', item.id, `Deleted media ${item.fileName}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/website_media/${item.id}`);
  }
}

export async function saveWebsiteTranslation(
  tenantId: string,
  item: {id?: string; key: string; en: string; bn: string; ar: string},
  actorUser: FirebaseUser,
): Promise<void> {
  const id = item.id || makeCmsId('tr');
  const clean = {
    id,
    tenantId,
    key: item.key.trim().slice(0, 80),
    en: item.en.trim(),
    bn: item.bn.trim(),
    ar: item.ar.trim(),
    approvedBy: actorUser.uid,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'website_translations', id), clean, {merge: true});
    await logTenantAudit(
      tenantId,
      actorUser,
      'TRANSLATION_APPROVED',
      'website_translation',
      id,
      `Approved multilingual phrase "${clean.key}"`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/website_translations/${id}`);
  }
}

export async function deleteWebsiteTranslation(
  tenantId: string,
  translationId: string,
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'website_translations', translationId));
    await logTenantAudit(
      tenantId,
      actorUser,
      'TRANSLATION_DELETED',
      'website_translation',
      translationId,
      `Deleted translation ${translationId}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/website_translations/${translationId}`);
  }
}
