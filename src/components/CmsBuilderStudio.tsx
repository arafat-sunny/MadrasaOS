import React, {useCallback, useEffect, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Megaphone,
  Monitor,
  Newspaper,
  Palette,
  Pin,
  Plus,
  RefreshCw,
  Save,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  MADRASA_CURATED_IMAGES,
  WEBSITE_TEMPLATES,
} from '../lib/websiteTemplates.ts';
import {ImageUploadField} from './ImageUploadField.tsx';
import {
  buildPublicFacultyFromTeachers,
  deleteTenantMediaItem,
  deleteWebsiteEvent,
  deleteWebsiteGalleryItem,
  deleteWebsiteNews,
  deleteWebsiteNotice,
  deleteWebsitePage,
  deleteWebsiteTranslation,
  fetchTenantMediaLibrary,
  fetchWebsiteBundle,
  registerExternalMediaItem,
  saveWebsiteEvent,
  saveWebsiteGalleryItem,
  saveWebsiteNavBatch,
  saveWebsiteNews,
  saveWebsiteNotice,
  saveWebsitePage,
  saveWebsiteSectionsBatch,
  saveWebsiteSettings,
  saveWebsiteTranslation,
  uploadTenantMediaFile,
} from '../services/cmsService.ts';
import {markInquiryReviewed} from '../services/firestoreService.ts';
import type {
  CmsPost,
  CmsPublishStatus,
  Department,
  JamatClass,
  Locale,
  PublicInquiry,
  RbacAction,
  RbacModule,
  Teacher,
  Tenant,
  TenantMembership,
  TenantSettings,
  WebsiteBundle,
  WebsiteEventItem,
  WebsiteHeaderStyle,
  WebsiteMediaItem,
  WebsiteNewsItem,
  WebsiteNotice,
  WebsitePage,
  WebsiteSection,
  WebsiteSettings,
  WebsiteTemplateId,
} from '../types/madrasa.ts';
import {MadrasaWebsiteRenderer} from './MadrasaWebsiteRenderer.tsx';

type StudioTab =
  | 'design'
  | 'sections'
  | 'pages'
  | 'notices'
  | 'news_events'
  | 'media_gallery'
  | 'translations'
  | 'inquiries';

interface CmsBuilderStudioProps {
  tenant: Tenant;
  fbUser: FirebaseUser;
  membership: TenantMembership | null;
  departments: Department[];
  classes: JamatClass[];
  teachers: Teacher[];
  tenantSettings: TenantSettings | null;
  legacyPosts: CmsPost[];
  inquiries: PublicInquiry[];
  can: (module: RbacModule, action: RbacAction) => boolean;
  onRefreshWorkspace: () => Promise<void>;
  onNotify: (msg: string, type: 'success' | 'error') => void;
}

export function CmsBuilderStudio({
  tenant,
  fbUser,
  membership,
  departments,
  classes,
  teachers,
  tenantSettings,
  legacyPosts,
  inquiries,
  can,
  onRefreshWorkspace,
  onNotify,
}: CmsBuilderStudioProps) {
  const [studioTab, setStudioTab] = useState<StudioTab>('design');
  const [bundle, setBundle] = useState<WebsiteBundle | null>(null);
  const [mediaItems, setMediaItems] = useState<WebsiteMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Live preview modal
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [previewLocale, setPreviewLocale] = useState<Locale>('bn');

  // Local editable drafts for Settings, Sections, Nav
  const [draftSettings, setDraftSettings] = useState<WebsiteSettings | null>(null);
  const [draftSections, setDraftSections] = useState<WebsiteSection[]>([]);
  const [draftNav, setDraftNav] = useState<WebsiteBundle['navigation']>([]);

  // Page editor
  const [editingPageId, setEditingPageId] = useState<string | undefined>(undefined);
  const [pageSlug, setPageSlug] = useState('');
  const [pageTitleEn, setPageTitleEn] = useState('');
  const [pageTitleBn, setPageTitleBn] = useState('');
  const [pageTitleAr, setPageTitleAr] = useState('');
  const [pageContentEn, setPageContentEn] = useState('');
  const [pageContentBn, setPageContentBn] = useState('');
  const [pageContentAr, setPageContentAr] = useState('');
  const [pageFeaturedImage, setPageFeaturedImage] = useState('');
  const [pageSeoTitle, setPageSeoTitle] = useState('');
  const [pageSeoDesc, setPageSeoDesc] = useState('');
  const [pageStatus, setPageStatus] = useState<CmsPublishStatus>('published');

  // Notice editor
  const [editingNoticeId, setEditingNoticeId] = useState<string | undefined>(undefined);
  const [noticeTitleEn, setNoticeTitleEn] = useState('');
  const [noticeTitleBn, setNoticeTitleBn] = useState('');
  const [noticeTitleAr, setNoticeTitleAr] = useState('');
  const [noticeBodyEn, setNoticeBodyEn] = useState('');
  const [noticeBodyBn, setNoticeBodyBn] = useState('');
  const [noticeBodyAr, setNoticeBodyAr] = useState('');
  const [noticePublishDate, setNoticePublishDate] = useState(
    () => new Date().toISOString().split('T')[0],
  );
  const [noticeExpiryDate, setNoticeExpiryDate] = useState('');
  const [noticePinned, setNoticePinned] = useState(false);
  const [noticeAttachmentUrl, setNoticeAttachmentUrl] = useState('');
  const [noticeAttachmentName, setNoticeAttachmentName] = useState('');
  const [noticeStatus, setNoticeStatus] = useState<'draft' | 'published'>('published');

  // News & Event editor
  const [newsTitleEn, setNewsTitleEn] = useState('');
  const [newsTitleBn, setNewsTitleBn] = useState('');
  const [newsTitleAr, setNewsTitleAr] = useState('');
  const [newsSummaryEn, setNewsSummaryEn] = useState('');
  const [newsBodyEn, setNewsBodyEn] = useState('');
  const [newsDate, setNewsDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [newsScheduledAt, setNewsScheduledAt] = useState('');
  const [newsImageUrl, setNewsImageUrl] = useState('');
  const [newsStatus, setNewsStatus] = useState<'draft' | 'published'>('published');

  const [eventTitleEn, setEventTitleEn] = useState('');
  const [eventTitleBn, setEventTitleBn] = useState('');
  const [eventTitleAr, setEventTitleAr] = useState('');
  const [eventDescEn, setEventDescEn] = useState('');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [eventVenue, setEventVenue] = useState('');
  const [eventStatus, setEventStatus] = useState<'draft' | 'published'>('published');

  // Media & Gallery
  const [mediaScope, setMediaScope] = useState<'public' | 'private'>('public');
  const [mediaExtName, setMediaExtName] = useState('');
  const [mediaExtType, setMediaExtType] = useState<'image' | 'pdf'>('image');
  const [mediaExtUrl, setMediaExtUrl] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const [galTitleEn, setGalTitleEn] = useState('');
  const [galTitleBn, setGalTitleBn] = useState('');
  const [galTitleAr, setGalTitleAr] = useState('');
  const [galCategory, setGalCategory] = useState('Campus');
  const [galImageUrl, setGalImageUrl] = useState<string>(MADRASA_CURATED_IMAGES[0].url);

  // Translations
  const [trKey, setTrKey] = useState('');
  const [trEn, setTrEn] = useState('');
  const [trBn, setTrBn] = useState('');
  const [trAr, setTrAr] = useState('');

  const canEdit = can('cms', 'edit') || can('cms', 'create');
  const canDelete = can('cms', 'delete');

  const loadStudio = useCallback(async () => {
    setLoading(true);
    try {
      const [loadedBundle, loadedMedia] = await Promise.all([
        fetchWebsiteBundle(tenant, {includeDrafts: true, tenantSettings}),
        fetchTenantMediaLibrary(tenant.id),
      ]);
      setBundle(loadedBundle);
      setDraftSettings(loadedBundle.settings);
      setDraftSections(loadedBundle.sections);
      setDraftNav(loadedBundle.navigation);
      setMediaItems(loadedMedia);
      setPreviewLocale(loadedBundle.settings.defaultLanguage || 'bn');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to load website CMS bundle.',
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [tenant, tenantSettings, onNotify]);

  useEffect(() => {
    void loadStudio();
  }, [loadStudio]);

  const handleSaveSettings = async (overrideMode?: 'draft' | 'published') => {
    if (!draftSettings) return;
    setSaving(true);
    try {
      const nextSettings: WebsiteSettings = {
        ...draftSettings,
        publishingMode: overrideMode ?? draftSettings.publishingMode,
      };
      const saved = await saveWebsiteSettings(tenant.id, nextSettings, fbUser, membership);
      setDraftSettings(saved);
      // Keep hero/about section imageUrls synced so changing Branding images updates the website immediately
      const syncedSections = draftSections.map((sec) => {
        if (sec.sectionType === 'hero' && nextSettings.featuredHeroImage) {
          return {...sec, imageUrl: nextSettings.featuredHeroImage};
        }
        if (sec.sectionType === 'about' && nextSettings.featuredAboutImage) {
          return {...sec, imageUrl: nextSettings.featuredAboutImage};
        }
        return sec;
      });
      if (syncedSections.some((sec, i) => sec.imageUrl !== draftSections[i]?.imageUrl)) {
        setDraftSections(syncedSections);
        await saveWebsiteSectionsBatch(tenant.id, syncedSections, fbUser).catch(() => undefined);
      }
      onNotify(
        saved.publishingMode === 'published'
          ? 'ওয়েবসাইটের ডিজাইন ও ছবি সফলভাবে সেভ ও প্রকাশিত হয়েছে!'
          : 'ওয়েবসাইটের সেটিংস ড্রাফট হিসেবে সেভ হয়েছে।',
        'success',
      );
      await loadStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save website settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyTemplate = (templateId: WebsiteTemplateId) => {
    if (!draftSettings) return;
    const tpl = WEBSITE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setDraftSettings({
      ...draftSettings,
      templateId,
      primaryColor: tpl.defaultPrimaryColor,
      secondaryColor: tpl.defaultSecondaryColor,
      headerStyle: tpl.defaultHeaderStyle,
    });
    onNotify(`Switched template to "${tpl.nameEn}" — all content preserved. Save to apply.`, 'success');
  };

  const handleSyncFaculty = () => {
    if (!draftSettings) return;
    const synced = buildPublicFacultyFromTeachers(teachers);
    if (synced.length === 0) {
      onNotify('No active teachers in ERP Teachers module to sync yet.', 'error');
      return;
    }
    setDraftSettings({...draftSettings, facultyProfiles: synced});
    onNotify(`Synced ${synced.length} active faculty profiles (without salary/private PII).`, 'success');
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draftSections.length) return;
    const next = [...draftSections];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setDraftSections(next.map((s, idx) => ({...s, sortOrder: idx})));
  };

  const handleSaveSections = async () => {
    setSaving(true);
    try {
      await saveWebsiteSectionsBatch(tenant.id, draftSections, fbUser);
      onNotify('Homepage sections layout and copy saved.', 'success');
      await loadStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save sections.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const moveNav = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draftNav.length) return;
    const next = [...draftNav];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setDraftNav(next.map((item, idx) => ({...item, sortOrder: idx})));
  };

  const handleSaveNav = async () => {
    setSaving(true);
    try {
      await saveWebsiteNavBatch(tenant.id, draftNav, fbUser);
      onNotify('Navigation menu order & labels saved.', 'success');
      await loadStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save navigation.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const resetPageForm = () => {
    setEditingPageId(undefined);
    setPageSlug('');
    setPageTitleEn('');
    setPageTitleBn('');
    setPageTitleAr('');
    setPageContentEn('');
    setPageContentBn('');
    setPageContentAr('');
    setPageFeaturedImage('');
    setPageSeoTitle('');
    setPageSeoDesc('');
    setPageStatus('published');
  };

  const startEditPage = (p: WebsitePage) => {
    setEditingPageId(p.id);
    setPageSlug(p.slug);
    setPageTitleEn(p.titleEn);
    setPageTitleBn(p.titleBn);
    setPageTitleAr(p.titleAr);
    setPageContentEn(p.contentEn);
    setPageContentBn(p.contentBn);
    setPageContentAr(p.contentAr);
    setPageFeaturedImage(p.featuredImage || '');
    setPageSeoTitle(p.seoTitle || '');
    setPageSeoDesc(p.seoDescription || '');
    setPageStatus(p.status);
  };

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveWebsitePage(
        tenant.id,
        {
          id: editingPageId,
          slug: pageSlug,
          titleEn: pageTitleEn,
          titleBn: pageTitleBn,
          titleAr: pageTitleAr,
          contentEn: pageContentEn,
          contentBn: pageContentBn,
          contentAr: pageContentAr,
          featuredImage: pageFeaturedImage,
          seoTitle: pageSeoTitle,
          seoDescription: pageSeoDesc,
          status: pageStatus,
        },
        fbUser,
      );
      resetPageForm();
      onNotify('CMS Page saved.', 'success');
      await loadStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save page.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const resetNoticeForm = () => {
    setEditingNoticeId(undefined);
    setNoticeTitleEn('');
    setNoticeTitleBn('');
    setNoticeTitleAr('');
    setNoticeBodyEn('');
    setNoticeBodyBn('');
    setNoticeBodyAr('');
    setNoticePublishDate(new Date().toISOString().split('T')[0]);
    setNoticeExpiryDate('');
    setNoticePinned(false);
    setNoticeAttachmentUrl('');
    setNoticeAttachmentName('');
    setNoticeStatus('published');
  };

  const startEditNotice = (n: WebsiteNotice) => {
    setEditingNoticeId(n.id);
    setNoticeTitleEn(n.titleEn);
    setNoticeTitleBn(n.titleBn);
    setNoticeTitleAr(n.titleAr);
    setNoticeBodyEn(n.bodyEn);
    setNoticeBodyBn(n.bodyBn);
    setNoticeBodyAr(n.bodyAr);
    setNoticePublishDate(n.publishDate);
    setNoticeExpiryDate(n.expiryDate || '');
    setNoticePinned(n.isPinned);
    setNoticeAttachmentUrl(n.attachmentUrl || '');
    setNoticeAttachmentName(n.attachmentName || '');
    setNoticeStatus(n.status);
  };

  const handleSaveNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveWebsiteNotice(
        tenant.id,
        {
          id: editingNoticeId,
          titleEn: noticeTitleEn,
          titleBn: noticeTitleBn,
          titleAr: noticeTitleAr,
          bodyEn: noticeBodyEn,
          bodyBn: noticeBodyBn,
          bodyAr: noticeBodyAr,
          publishDate: noticePublishDate,
          expiryDate: noticeExpiryDate,
          isPinned: noticePinned,
          attachmentUrl: noticeAttachmentUrl,
          attachmentName: noticeAttachmentName,
          status: noticeStatus,
        },
        fbUser,
      );
      resetNoticeForm();
      onNotify('Official notice saved.', 'success');
      await loadStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save notice.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddNews = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveWebsiteNews(
        tenant.id,
        {
          titleEn: newsTitleEn,
          titleBn: newsTitleBn || newsTitleEn,
          titleAr: newsTitleAr || newsTitleEn,
          summaryEn: newsSummaryEn,
          summaryBn: newsSummaryEn,
          summaryAr: newsSummaryEn,
          bodyEn: newsBodyEn || newsSummaryEn,
          bodyBn: newsBodyEn || newsSummaryEn,
          bodyAr: newsBodyEn || newsSummaryEn,
          imageUrl: newsImageUrl,
          publishDate: newsDate,
          scheduledAt: newsScheduledAt,
          status: newsStatus,
        },
        fbUser,
      );
      setNewsTitleEn('');
      setNewsTitleBn('');
      setNewsTitleAr('');
      setNewsSummaryEn('');
      setNewsBodyEn('');
      setNewsScheduledAt('');
      setNewsImageUrl('');
      onNotify('News article saved.', 'success');
      await loadStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save news.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveWebsiteEvent(
        tenant.id,
        {
          titleEn: eventTitleEn,
          titleBn: eventTitleBn || eventTitleEn,
          titleAr: eventTitleAr || eventTitleEn,
          descriptionEn: eventDescEn,
          descriptionBn: eventDescEn,
          descriptionAr: eventDescEn,
          eventDate,
          venue: eventVenue,
          status: eventStatus,
        },
        fbUser,
      );
      setEventTitleEn('');
      setEventTitleBn('');
      setEventTitleAr('');
      setEventDescEn('');
      setEventVenue('');
      onNotify('Event saved.', 'success');
      await loadStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save event.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    try {
      await uploadTenantMediaFile({
        tenantId: tenant.id,
        file,
        accessScope: mediaScope,
        actorUser: fbUser,
      });
      onNotify(`"${file.name}" সফলভাবে মিডিয়া লাইব্রেরিতে আপলোড হয়েছে।`, 'success');
      await loadStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleRegisterExternalMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadingMedia(true);
    try {
      await registerExternalMediaItem({
        tenantId: tenant.id,
        fileName: mediaExtName,
        fileType: mediaExtType,
        url: mediaExtUrl,
        accessScope: mediaScope,
        actorUser: fbUser,
      });
      setMediaExtName('');
      setMediaExtUrl('');
      onNotify('Registered media asset in Media Library.', 'success');
      await loadStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to register media.', 'error');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleAddGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveWebsiteGalleryItem(
        tenant.id,
        {
          titleEn: galTitleEn,
          titleBn: galTitleBn || galTitleEn,
          titleAr: galTitleAr || galTitleEn,
          category: galCategory,
          imageUrl: galImageUrl,
          status: 'published',
          sortOrder: bundle?.gallery.length ?? 0,
        },
        fbUser,
      );
      setGalTitleEn('');
      setGalTitleBn('');
      setGalTitleAr('');
      onNotify('Photo added to public gallery.', 'success');
      await loadStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save gallery photo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTranslation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveWebsiteTranslation(
        tenant.id,
        {key: trKey, en: trEn, bn: trBn, ar: trAr},
        fbUser,
      );
      setTrKey('');
      setTrEn('');
      setTrBn('');
      setTrAr('');
      onNotify('Approved multilingual phrase saved.', 'success');
      await loadStudio();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save translation.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !draftSettings || !bundle) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
        Loading Website & CMS Studio...
      </div>
    );
  }

  const liveBundle: WebsiteBundle = {
    ...bundle,
    settings: draftSettings,
    sections: draftSections,
    navigation: draftNav,
  };

  const studioTabs: Array<{id: StudioTab; label: string; icon: React.ReactNode}> = [
    {id: 'design', label: 'Design & Templates', icon: <Palette className="h-4 w-4" />},
    {id: 'sections', label: 'Homepage Builder', icon: <Layers className="h-4 w-4" />},
    {id: 'pages', label: 'Pages & Nav', icon: <FileText className="h-4 w-4" />},
    {id: 'notices', label: 'Notices', icon: <Megaphone className="h-4 w-4" />},
    {id: 'news_events', label: 'News & Events', icon: <Newspaper className="h-4 w-4" />},
    {id: 'media_gallery', label: 'Media & Gallery', icon: <ImageIcon className="h-4 w-4" />},
    {id: 'translations', label: 'Translations', icon: <Globe className="h-4 w-4" />},
    {id: 'inquiries', label: `Inquiries (${inquiries.filter((i) => i.status === 'new').length})`, icon: <CheckCircle2 className="h-4 w-4" />},
  ];

  const availableImages = [
    ...MADRASA_CURATED_IMAGES.map((img) => ({label: img.labelEn, url: img.url})),
    ...mediaItems
      .filter((m) => m.fileType === 'image')
      .map((m) => ({label: m.fileName, url: m.url})),
  ];

  const availablePdfs = mediaItems.filter((m) => m.fileType === 'pdf');

  return (
    <div className="space-y-6">
      {/* Studio Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <div className="flex items-center gap-2.5">
            <LayoutTemplate className="h-5 w-5 text-emerald-900" />
            <h2 className="text-lg font-semibold text-slate-900">
              Independent Website & CMS Studio
            </h2>
            <span
              className={`rounded-sm px-2 py-0.5 text-xs font-semibold uppercase ${
                draftSettings.publishingMode === 'published'
                  ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                  : 'bg-amber-50 text-amber-900 border border-amber-200'
              }`}
            >
              {draftSettings.publishingMode === 'published' ? 'Published' : 'Draft'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Public URL: <span className="font-mono-tabular">/madrasa/{tenant.slug}</span> · Future subdomain:{' '}
            <span className="font-mono-tabular">{tenant.slug}.madrasaos.com</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Eye className="h-4 w-4" />
            Live Preview
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void handleSaveSettings(
                    draftSettings.publishingMode === 'published' ? 'draft' : 'published',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                {draftSettings.publishingMode === 'published' ? 'Unpublish to Draft' : 'Publish Website'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveSettings()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                Save Changes
              </button>
            </>
          )}
        </div>
      </div>

      {/* Studio Sub-Navigation */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2">
        {studioTabs.map((tab) => (
          <button
            type="button"
            key={tab.id}
            onClick={() => setStudioTab(tab.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
              studioTab === tab.id
                ? 'bg-emerald-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: DESIGN & TEMPLATES */}
      {studioTab === 'design' && (
        <div className="space-y-6">
          {/* Template Selector */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-semibold text-slate-900">
              1. Choose Madrasa Website Template (Non-Destructive)
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Switching templates updates layout and styling while preserving all pages, notices, news, and gallery content.
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {WEBSITE_TEMPLATES.map((tpl) => {
                const selected = draftSettings.templateId === tpl.id;
                return (
                  <button
                    type="button"
                    key={tpl.id}
                    disabled={!canEdit}
                    onClick={() => handleApplyTemplate(tpl.id)}
                    className={`overflow-hidden rounded-xl border text-start transition ${
                      selected
                        ? 'border-emerald-900 ring-2 ring-emerald-900/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <img
                      src={tpl.previewImageUrl}
                      alt={tpl.nameEn}
                      referrerPolicy="no-referrer"
                      className="h-36 w-full object-cover"
                    />
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{tpl.nameEn}</span>
                        {selected && (
                          <span className="rounded-sm bg-emerald-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{tpl.descriptionEn}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Branding, Colors, Languages & Footer */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-semibold text-slate-900">
                2. Branding, Colors & Header Style
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Title (EN)</label>
                  <input
                    type="text"
                    value={draftSettings.siteTitleEn}
                    onChange={(e) => setDraftSettings({...draftSettings, siteTitleEn: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Title (BN)</label>
                  <input
                    type="text"
                    value={draftSettings.siteTitleBn}
                    onChange={(e) => setDraftSettings({...draftSettings, siteTitleBn: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Title (AR)</label>
                  <input
                    type="text"
                    dir="rtl"
                    value={draftSettings.siteTitleAr}
                    onChange={(e) => setDraftSettings({...draftSettings, siteTitleAr: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Tagline (EN)</label>
                  <input
                    type="text"
                    value={draftSettings.taglineEn}
                    onChange={(e) => setDraftSettings({...draftSettings, taglineEn: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Tagline (BN)</label>
                  <input
                    type="text"
                    value={draftSettings.taglineBn}
                    onChange={(e) => setDraftSettings({...draftSettings, taglineBn: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Tagline (AR)</label>
                  <input
                    type="text"
                    dir="rtl"
                    value={draftSettings.taglineAr}
                    onChange={(e) => setDraftSettings({...draftSettings, taglineAr: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Primary Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draftSettings.primaryColor}
                      onChange={(e) => setDraftSettings({...draftSettings, primaryColor: e.target.value})}
                      className="h-9 w-12 cursor-pointer rounded border border-slate-300"
                    />
                    <input
                      type="text"
                      value={draftSettings.primaryColor}
                      onChange={(e) => setDraftSettings({...draftSettings, primaryColor: e.target.value})}
                      className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-mono-tabular"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Secondary Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draftSettings.secondaryColor}
                      onChange={(e) => setDraftSettings({...draftSettings, secondaryColor: e.target.value})}
                      className="h-9 w-12 cursor-pointer rounded border border-slate-300"
                    />
                    <input
                      type="text"
                      value={draftSettings.secondaryColor}
                      onChange={(e) => setDraftSettings({...draftSettings, secondaryColor: e.target.value})}
                      className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-mono-tabular"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Header Style</label>
                  <select
                    value={draftSettings.headerStyle}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        headerStyle: e.target.value as WebsiteHeaderStyle,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="classic">Classic Institutional</option>
                    <option value="centered">Centered Crest</option>
                    <option value="minimal">Minimal Clean</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <ImageUploadField
                  label="হিরো ব্যানার ছবি (Hero Banner)"
                  value={draftSettings.featuredHeroImage || ''}
                  onChange={(url) =>
                    setDraftSettings({...draftSettings, featuredHeroImage: url})
                  }
                  preset="banner"
                  tenantId={tenant.id}
                  presets={availableImages}
                  onNotify={(type, msg) => onNotify(msg, type)}
                />
                <ImageUploadField
                  label="পরিচিতি / ক্যাম্পাস ছবি (About Image)"
                  value={draftSettings.featuredAboutImage || ''}
                  onChange={(url) =>
                    setDraftSettings({...draftSettings, featuredAboutImage: url})
                  }
                  preset="banner"
                  tenantId={tenant.id}
                  presets={availableImages}
                  onNotify={(type, msg) => onNotify(msg, type)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <ImageUploadField
                  label="ওয়েবসাইট লোগো (Logo)"
                  value={draftSettings.logoUrl || ''}
                  onChange={(url) => setDraftSettings({...draftSettings, logoUrl: url})}
                  preset="logo"
                  tenantId={tenant.id}
                  presets={availableImages}
                  onNotify={(type, msg) => onNotify(msg, type)}
                />
                <ImageUploadField
                  label="ফ্যাভিকন (Favicon / Emblem)"
                  value={draftSettings.faviconUrl || ''}
                  onChange={(url) => setDraftSettings({...draftSettings, faviconUrl: url})}
                  preset="logo"
                  tenantId={tenant.id}
                  presets={availableImages}
                  onNotify={(type, msg) => onNotify(msg, type)}
                />
              </div>
            </div>

            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-semibold text-slate-900">
                3. Contact, Social Links, Languages & Faculty Sync
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Contact Phone</label>
                  <input
                    type="text"
                    value={draftSettings.contactPhone}
                    onChange={(e) => setDraftSettings({...draftSettings, contactPhone: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Contact Email</label>
                  <input
                    type="email"
                    value={draftSettings.contactEmail}
                    onChange={(e) => setDraftSettings({...draftSettings, contactEmail: e.target.value})}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Address</label>
                <input
                  type="text"
                  value={draftSettings.contactAddress}
                  onChange={(e) => setDraftSettings({...draftSettings, contactAddress: e.target.value})}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="url"
                  placeholder="Facebook HTTPS URL"
                  value={draftSettings.socialFacebook || ''}
                  onChange={(e) => setDraftSettings({...draftSettings, socialFacebook: e.target.value})}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="url"
                  placeholder="YouTube HTTPS URL"
                  value={draftSettings.socialYoutube || ''}
                  onChange={(e) => setDraftSettings({...draftSettings, socialYoutube: e.target.value})}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  placeholder="WhatsApp Number"
                  value={draftSettings.socialWhatsapp || ''}
                  onChange={(e) => setDraftSettings({...draftSettings, socialWhatsapp: e.target.value})}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                />
              </div>

              <div className="border-t border-slate-100 pt-3">
                <label className="mb-2 block text-xs font-medium text-slate-700">
                  Website Enabled Languages & Default Language
                </label>
                <div className="flex flex-wrap items-center gap-4">
                  {(['bn', 'ar', 'en'] as Locale[]).map((loc) => {
                    const checked = draftSettings.enabledLanguages.includes(loc);
                    return (
                      <label key={loc} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? Array.from(new Set([...draftSettings.enabledLanguages, loc]))
                              : draftSettings.enabledLanguages.filter((l) => l !== loc);
                            if (next.length === 0) return;
                            setDraftSettings({
                              ...draftSettings,
                              enabledLanguages: next,
                              defaultLanguage: next.includes(draftSettings.defaultLanguage)
                                ? draftSettings.defaultLanguage
                                : next[0],
                            });
                          }}
                        />
                        {loc.toUpperCase()}
                      </label>
                    );
                  })}
                  <select
                    value={draftSettings.defaultLanguage}
                    onChange={(e) =>
                      setDraftSettings({...draftSettings, defaultLanguage: e.target.value as Locale})
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {draftSettings.enabledLanguages.map((loc) => (
                      <option key={loc} value={loc}>
                        Default: {loc.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Public Faculty Showcase ({(draftSettings.facultyProfiles || []).length})
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Publishes designations & qualifications safely (never salaries or private phones).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSyncFaculty}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Sync from Teachers
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Footer Copyright / Note (EN)
                </label>
                <input
                  type="text"
                  value={draftSettings.footerTextEn}
                  onChange={(e) => setDraftSettings({...draftSettings, footerTextEn: e.target.value})}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HOMEPAGE SECTION BUILDER */}
      {studioTab === 'sections' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Dynamic Homepage Sections ({draftSections.filter((s) => s.enabled).length} enabled)
              </h3>
              <p className="text-xs text-slate-500">
                Reorder sections, toggle visibility, or customize localized headings and CTAs.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveSections()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                Save Section Layout
              </button>
            )}
          </div>

          <div className="space-y-4">
            {draftSections.map((sec, idx) => (
              <div
                key={sec.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={sec.enabled}
                      onChange={(e) => {
                        const next = [...draftSections];
                        next[idx] = {...sec, enabled: e.target.checked};
                        setDraftSections(next);
                      }}
                    />
                    <span className="rounded-sm bg-slate-200 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-700">
                      {sec.sectionType.replace('_', ' ')}
                    </span>
                    <span className="text-sm font-semibold text-slate-900">{sec.titleEn}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSection(idx, -1)}
                      className="rounded border border-slate-300 bg-white p-1.5 text-slate-700 disabled:opacity-40"
                      aria-label="Move section up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draftSections.length - 1}
                      onClick={() => moveSection(idx, 1)}
                      className="rounded border border-slate-300 bg-white p-1.5 text-slate-700 disabled:opacity-40"
                      aria-label="Move section down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    placeholder="Title (EN)"
                    value={sec.titleEn}
                    onChange={(e) => {
                      const next = [...draftSections];
                      next[idx] = {...sec, titleEn: e.target.value};
                      setDraftSections(next);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Title (BN)"
                    value={sec.titleBn}
                    onChange={(e) => {
                      const next = [...draftSections];
                      next[idx] = {...sec, titleBn: e.target.value};
                      setDraftSections(next);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    dir="rtl"
                    placeholder="Title (AR)"
                    value={sec.titleAr}
                    onChange={(e) => {
                      const next = [...draftSections];
                      next[idx] = {...sec, titleAr: e.target.value};
                      setDraftSections(next);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Subtitle (EN)"
                    value={sec.subtitleEn || ''}
                    onChange={(e) => {
                      const next = [...draftSections];
                      next[idx] = {...sec, subtitleEn: e.target.value};
                      setDraftSections(next);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Button CTA Label (EN)"
                    value={sec.ctaLabelEn || ''}
                    onChange={(e) => {
                      const next = [...draftSections];
                      next[idx] = {...sec, ctaLabelEn: e.target.value};
                      setDraftSections(next);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
                {(sec.sectionType === 'hero' || sec.sectionType === 'about' || sec.sectionType === 'principal_message') && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <ImageUploadField
                      label="সেকশনের ছবি (Section Image)"
                      value={sec.imageUrl || ''}
                      onChange={(url) => {
                        const next = [...draftSections];
                        next[idx] = {...sec, imageUrl: url};
                        setDraftSections(next);
                        if (draftSettings && sec.sectionType === 'hero' && url) {
                          setDraftSettings({...draftSettings, featuredHeroImage: url});
                        } else if (draftSettings && sec.sectionType === 'about' && url) {
                          setDraftSettings({...draftSettings, featuredAboutImage: url});
                        }
                      }}
                      preset="banner"
                      tenantId={tenant.id}
                      presets={availableImages}
                      onNotify={(type, msg) => onNotify(msg, type)}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: PAGES & NAVIGATION */}
      {studioTab === 'pages' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            {canEdit && (
              <form
                onSubmit={handleSavePage}
                className="space-y-4 rounded-xl border border-slate-200 bg-white p-6"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-slate-900">
                    {editingPageId ? 'Edit Custom CMS Page' : 'Create Custom CMS Page'}
                  </h3>
                  {editingPageId && (
                    <button
                      type="button"
                      onClick={resetPageForm}
                      className="text-xs font-medium text-slate-600 hover:underline"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    placeholder="Page Slug (e.g. darul-ifta)"
                    value={pageSlug}
                    onChange={(e) => setPageSlug(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                  />
                  <select
                    value={pageStatus}
                    onChange={(e) => setPageStatus(e.target.value as CmsPublishStatus)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    placeholder="Title (EN) *"
                    value={pageTitleEn}
                    onChange={(e) => setPageTitleEn(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Title (BN) *"
                    value={pageTitleBn}
                    onChange={(e) => setPageTitleBn(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    dir="rtl"
                    placeholder="Title (AR) *"
                    value={pageTitleAr}
                    onChange={(e) => setPageTitleAr(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <textarea
                  rows={4}
                  required
                  placeholder="Page Content (English)..."
                  value={pageContentEn}
                  onChange={(e) => setPageContentEn(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <textarea
                    rows={3}
                    placeholder="Content (Bangla — optional)"
                    value={pageContentBn}
                    onChange={(e) => setPageContentBn(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <textarea
                    rows={3}
                    dir="rtl"
                    placeholder="Content (Arabic — optional)"
                    value={pageContentAr}
                    onChange={(e) => setPageContentAr(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-3">
                  <ImageUploadField
                    label="পেজের কভার ছবি (Featured Image)"
                    value={pageFeaturedImage}
                    onChange={setPageFeaturedImage}
                    preset="banner"
                    tenantId={tenant.id}
                    presets={availableImages}
                    onNotify={(type, msg) => onNotify(msg, type)}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="SEO Title (optional)"
                    value={pageSeoTitle}
                    onChange={(e) => setPageSeoTitle(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="SEO Meta Description"
                    value={pageSeoDesc}
                    onChange={(e) => setPageSeoDesc(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  {editingPageId ? 'Update Page' : 'Save Page'}
                </button>
              </form>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
                Custom CMS Pages ({bundle.pages.length})
              </h3>
              {bundle.pages.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">No custom pages created yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 mt-2">
                  {bundle.pages.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-3 py-3">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{p.titleEn}</div>
                        <div className="text-xs text-slate-500 font-mono-tabular">
                          /madrasa/{tenant.slug}/page/{p.slug} · {p.status.toUpperCase()}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => startEditPage(p)}
                            className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() =>
                              void deleteWebsitePage(tenant.id, p.id, fbUser).then(() => loadStudio())
                            }
                            className="text-slate-400 hover:text-red-600"
                            aria-label="Delete page"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Navigation Menu Builder */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Header Menu Builder</h3>
              {canEdit && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveNav()}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Save className="h-3.5 w-3.5" /> Save Menu
                </button>
              )}
            </div>
            <div className="space-y-2.5">
              {draftNav.map((item, idx) => (
                <div key={item.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={item.visible}
                        onChange={(e) => {
                          const next = [...draftNav];
                          next[idx] = {...item, visible: e.target.checked};
                          setDraftNav(next);
                        }}
                      />
                      {item.labelEn}
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveNav(idx, -1)}
                        className="rounded border border-slate-300 bg-white p-1 disabled:opacity-40"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draftNav.length - 1}
                        onClick={() => moveNav(idx, 1)}
                        className="rounded border border-slate-300 bg-white p-1 disabled:opacity-40"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={item.labelEn}
                      onChange={(e) => {
                        const next = [...draftNav];
                        next[idx] = {...item, labelEn: e.target.value};
                        setDraftNav(next);
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      value={item.labelBn}
                      onChange={(e) => {
                        const next = [...draftNav];
                        next[idx] = {...item, labelBn: e.target.value};
                        setDraftNav(next);
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      dir="rtl"
                      value={item.labelAr}
                      onChange={(e) => {
                        const next = [...draftNav];
                        next[idx] = {...item, labelAr: e.target.value};
                        setDraftNav(next);
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: NOTICES */}
      {studioTab === 'notices' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {canEdit && (
            <form
              onSubmit={handleSaveNotice}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">
                  {editingNoticeId ? 'Edit Notice' : 'Publish Official Notice'}
                </h3>
                {editingNoticeId && (
                  <button type="button" onClick={resetNoticeForm} className="text-xs text-slate-500 underline">
                    Cancel
                  </button>
                )}
              </div>
              <input
                type="text"
                required
                placeholder="Notice Title (English) *"
                value={noticeTitleEn}
                onChange={(e) => setNoticeTitleEn(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  placeholder="Title (Bangla)"
                  value={noticeTitleBn}
                  onChange={(e) => setNoticeTitleBn(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  dir="rtl"
                  placeholder="Title (Arabic)"
                  value={noticeTitleAr}
                  onChange={(e) => setNoticeTitleAr(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <textarea
                rows={4}
                required
                placeholder="Notice Body (English) *"
                value={noticeBodyEn}
                onChange={(e) => setNoticeBodyEn(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <textarea
                rows={2}
                placeholder="Notice Body (Bangla — optional)"
                value={noticeBodyBn}
                onChange={(e) => setNoticeBodyBn(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Publish Date</label>
                  <input
                    type="date"
                    required
                    value={noticePublishDate}
                    onChange={(e) => setNoticePublishDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Expiry Date (Optional)</label>
                  <input
                    type="date"
                    value={noticeExpiryDate}
                    onChange={(e) => setNoticeExpiryDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={noticeAttachmentUrl}
                  onChange={(e) => {
                    const url = e.target.value;
                    setNoticeAttachmentUrl(url);
                    const matched = availablePdfs.find((p) => p.url === url);
                    setNoticeAttachmentName(matched ? matched.fileName : '');
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">No PDF Attachment</option>
                  {availablePdfs.map((pdf) => (
                    <option key={pdf.id} value={pdf.url}>
                      {pdf.fileName}
                    </option>
                  ))}
                </select>
                <select
                  value={noticeStatus}
                  onChange={(e) => setNoticeStatus(e.target.value as 'draft' | 'published')}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={noticePinned}
                  onChange={(e) => setNoticePinned(e.target.checked)}
                />
                Pin Notice to Top of Board
              </label>
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {editingNoticeId ? 'Update Notice' : 'Save Official Notice'}
              </button>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
            <h3 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Notice Board Entries ({bundle.notices.length})
            </h3>
            {bundle.notices.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">No structured notices created yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 mt-2">
                {bundle.notices.map((n) => (
                  <div key={n.id} className="flex items-start justify-between gap-3 py-3.5">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono-tabular">{n.publishDate}</span>
                        {n.isPinned && (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <Pin className="h-3 w-3" /> Pinned
                          </span>
                        )}
                        <span className="uppercase font-semibold">{n.status}</span>
                      </div>
                      <div className="mt-1 font-semibold text-slate-900">{n.titleEn}</div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{n.bodyEn}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => startEditNotice(n)}
                          className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
                        >
                          Edit
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() =>
                            void deleteWebsiteNotice(tenant.id, n.id, fbUser).then(() => loadStudio())
                          }
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: NEWS & EVENTS */}
      {studioTab === 'news_events' && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* News */}
          <div className="space-y-4">
            {canEdit && (
              <form
                onSubmit={handleAddNews}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-6"
              >
                <h3 className="text-base font-semibold text-slate-900">Publish News Article</h3>
                <input
                  type="text"
                  required
                  placeholder="Headline (EN) *"
                  value={newsTitleEn}
                  onChange={(e) => setNewsTitleEn(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Headline (BN)"
                    value={newsTitleBn}
                    onChange={(e) => setNewsTitleBn(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    dir="rtl"
                    placeholder="Headline (AR)"
                    value={newsTitleAr}
                    onChange={(e) => setNewsTitleAr(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  placeholder="Short Summary *"
                  value={newsSummaryEn}
                  onChange={(e) => setNewsSummaryEn(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <textarea
                  rows={3}
                  placeholder="Full Article Body..."
                  value={newsBodyEn}
                  onChange={(e) => setNewsBodyEn(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="space-y-3">
                  <ImageUploadField
                    label="সংবাদের ছবি (Cover Image)"
                    value={newsImageUrl}
                    onChange={setNewsImageUrl}
                    preset="gallery"
                    tenantId={tenant.id}
                    presets={availableImages}
                    onNotify={(type, msg) => onNotify(msg, type)}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="date"
                      value={newsDate}
                      onChange={(e) => setNewsDate(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                    />
                    <select
                      value={newsStatus}
                      onChange={(e) => setNewsStatus(e.target.value as 'draft' | 'published')}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white"
                >
                  Save News Article
                </button>
              </form>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
                News Articles ({bundle.news.length})
              </h3>
              <div className="divide-y divide-slate-100 mt-2">
                {bundle.news.map((item: WebsiteNewsItem) => (
                  <div key={item.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <div className="text-xs text-slate-500 font-mono-tabular">
                        {item.publishDate} · {item.status.toUpperCase()}
                      </div>
                      <div className="font-semibold text-sm text-slate-900">{item.titleEn}</div>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() =>
                          void deleteWebsiteNews(tenant.id, item.id, fbUser).then(() => loadStudio())
                        }
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Events */}
          <div className="space-y-4">
            {canEdit && (
              <form
                onSubmit={handleAddEvent}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-6"
              >
                <h3 className="text-base font-semibold text-slate-900">
                  Schedule Event / Annual Mahfil
                </h3>
                <input
                  type="text"
                  required
                  placeholder="Event Title (EN) *"
                  value={eventTitleEn}
                  onChange={(e) => setEventTitleEn(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Title (BN)"
                    value={eventTitleBn}
                    onChange={(e) => setEventTitleBn(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    dir="rtl"
                    placeholder="Title (AR)"
                    value={eventTitleAr}
                    onChange={(e) => setEventTitleAr(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  placeholder="Event Schedule & Speakers *"
                  value={eventDescEn}
                  onChange={(e) => setEventDescEn(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Venue (e.g. Jamia Ground)"
                    value={eventVenue}
                    onChange={(e) => setEventVenue(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <select
                    value={eventStatus}
                    onChange={(e) => setEventStatus(e.target.value as 'draft' | 'published')}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white"
                >
                  Save Event
                </button>
              </form>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
                Scheduled Events ({bundle.events.length})
              </h3>
              <div className="divide-y divide-slate-100 mt-2">
                {bundle.events.map((evt: WebsiteEventItem) => (
                  <div key={evt.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <div className="text-xs text-slate-500 font-mono-tabular">
                        {evt.eventDate} · {evt.venue} · {evt.status.toUpperCase()}
                      </div>
                      <div className="font-semibold text-sm text-slate-900">{evt.titleEn}</div>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() =>
                          void deleteWebsiteEvent(tenant.id, evt.id, fbUser).then(() => loadStudio())
                        }
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: MEDIA LIBRARY & PHOTO GALLERY */}
      {studioTab === 'media_gallery' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="text-base font-semibold text-slate-900">
                Tenant Media Library (Persistent Cloud Storage)
              </h3>
              {canEdit && (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      value={mediaScope}
                      onChange={(e) => setMediaScope(e.target.value as 'public' | 'private')}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="public">Public Website Asset</option>
                      <option value="private">Private Madrasa Only</option>
                    </select>
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800">
                      <Upload className="h-4 w-4" />
                      {uploadingMedia ? 'Uploading...' : 'Upload Image / PDF'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={(e) => void handleFileUpload(e)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <form onSubmit={handleRegisterExternalMedia} className="grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-4">
                    <input
                      type="text"
                      required
                      placeholder="Asset Name"
                      value={mediaExtName}
                      onChange={(e) => setMediaExtName(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={mediaExtType}
                      onChange={(e) => setMediaExtType(e.target.value as 'image' | 'pdf')}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="image">Image</option>
                      <option value="pdf">PDF</option>
                    </select>
                    <input
                      type="url"
                      required
                      placeholder="https://... asset URL"
                      value={mediaExtUrl}
                      onChange={(e) => setMediaExtUrl(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={uploadingMedia}
                      className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      Add HTTPS URL
                    </button>
                  </form>
                </>
              )}

              <div className="divide-y divide-slate-100">
                {mediaItems.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">
                    No uploaded files yet. Curated campus photos are available in all pickers, or upload your own JPG/PNG/WebP/PDF above.
                  </p>
                ) : (
                  mediaItems.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        {m.fileType === 'image' ? (
                          <img
                            src={m.url}
                            alt={m.fileName}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded border border-slate-200 bg-slate-100 text-xs font-bold text-slate-600">
                            PDF
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-900">
                            {m.fileName}
                          </div>
                          <div className="text-[11px] text-slate-500 uppercase">{m.accessScope}</div>
                        </div>
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() =>
                            void deleteTenantMediaItem(tenant.id, m, fbUser).then(() => loadStudio())
                          }
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="space-y-5 lg:col-span-6">
            {canEdit && (
              <form
                onSubmit={handleAddGallery}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-6"
              >
                <h3 className="text-base font-semibold text-slate-900">Add to Photo Gallery</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    placeholder="Caption (EN) *"
                    value={galTitleEn}
                    onChange={(e) => setGalTitleEn(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Caption (BN)"
                    value={galTitleBn}
                    onChange={(e) => setGalTitleBn(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    dir="rtl"
                    placeholder="Caption (AR)"
                    value={galTitleAr}
                    onChange={(e) => setGalTitleAr(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="space-y-3">
                  <input
                    type="text"
                    required
                    placeholder="Category (Campus, Hifz, Mahfil)"
                    value={galCategory}
                    onChange={(e) => setGalCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <ImageUploadField
                    label="গ্যালারি ছবি"
                    value={galImageUrl}
                    onChange={setGalImageUrl}
                    preset="gallery"
                    tenantId={tenant.id}
                    presets={availableImages}
                    onNotify={(type, msg) => onNotify(msg, type)}
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white"
                >
                  Add Gallery Photo
                </button>
              </form>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                Public Gallery ({bundle.gallery.length})
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {bundle.gallery.map((g) => (
                  <div key={g.id} className="overflow-hidden rounded-lg border border-slate-200">
                    <img
                      src={g.imageUrl}
                      alt={g.titleEn}
                      referrerPolicy="no-referrer"
                      className="h-28 w-full object-cover"
                    />
                    <div className="flex items-center justify-between p-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-900">{g.titleEn}</div>
                        <div className="text-[11px] text-slate-500">{g.category}</div>
                      </div>
                      {canDelete && !g.id.startsWith('default-gal-') && (
                        <button
                          type="button"
                          onClick={() =>
                            void deleteWebsiteGalleryItem(tenant.id, g.id, fbUser).then(() =>
                              loadStudio(),
                            )
                          }
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: APPROVED MULTILINGUAL TRANSLATIONS */}
      {studioTab === 'translations' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {canEdit && (
            <form
              onSubmit={handleSaveTranslation}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5"
            >
              <h3 className="text-base font-semibold text-slate-900">
                Approved Phrase Overrides
              </h3>
              <p className="text-xs text-slate-500">
                Review and approve custom trilingual labels shown on your public website (no unapproved machine auto-translation).
              </p>
              <input
                type="text"
                required
                placeholder="Phrase Key (e.g. admissionsOpen, submitInquiry)"
                value={trKey}
                onChange={(e) => setTrKey(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
              />
              <input
                type="text"
                required
                placeholder="English Text *"
                value={trEn}
                onChange={(e) => setTrEn(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Bangla Text *"
                value={trBn}
                onChange={(e) => setTrBn(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                dir="rtl"
                placeholder="Arabic Text *"
                value={trAr}
                onChange={(e) => setTrAr(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white"
              >
                Approve & Save Phrase
              </button>
            </form>
          )}
          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
            <h3 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Approved Website Overrides ({bundle.translations.length})
            </h3>
            {bundle.translations.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                Using default verified translations. Add custom institutional wording on the left if needed.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 mt-2">
                {bundle.translations.map((tr) => (
                  <div key={tr.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="space-y-0.5 text-xs">
                      <div className="font-mono-tabular font-semibold text-emerald-900">{tr.key}</div>
                      <div className="text-slate-700">EN: {tr.en}</div>
                      <div className="text-slate-700">BN: {tr.bn}</div>
                      <div className="text-slate-700" dir="rtl">AR: {tr.ar}</div>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() =>
                          void deleteWebsiteTranslation(tenant.id, tr.id, fbUser).then(() =>
                            loadStudio(),
                          )
                        }
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 8: INQUIRIES & LEGACY ARCHIVE */}
      {studioTab === 'inquiries' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Public Website Inquiries ({inquiries.length})
            </h3>
            {inquiries.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">No guardian or admission inquiries yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 mt-2">
                {inquiries.map((inq) => (
                  <div key={inq.id} className="py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-slate-900">{inq.subject}</p>
                      {inq.status === 'new' ? (
                        canEdit ? (
                          <button
                            type="button"
                            onClick={() =>
                              void markInquiryReviewed(tenant.id, inq.id).then(() =>
                                onRefreshWorkspace(),
                              )
                            }
                            className="text-xs font-semibold text-emerald-900 hover:underline"
                          >
                            Mark Reviewed
                          </button>
                        ) : (
                          <span className="text-xs text-amber-700">New</span>
                        )
                      ) : (
                        <span className="text-xs text-slate-500">Reviewed</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {inq.senderName} · <span className="font-mono-tabular">{inq.phone}</span>
                    </p>
                    <p className="text-xs text-slate-600">{inq.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Legacy CMS Entries ({legacyPosts.length})
            </h3>
            <p className="mt-2 text-xs text-slate-500">
              Backward-compatible announcements created in earlier versions continue displaying automatically when structured notices/news are empty.
            </p>
            <div className="divide-y divide-slate-100 mt-2">
              {legacyPosts.map((post) => (
                <div key={post.id} className="py-3">
                  <div className="text-xs text-slate-500">
                    {post.postType.toUpperCase()} · {post.isPublished ? 'Published' : 'Draft'}
                  </div>
                  <div className="text-sm font-semibold text-slate-900">{post.title}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* LIVE PREVIEW MODAL */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/85">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 text-white">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold">Live Website Preview</span>
              <span className="rounded-sm bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                {draftSettings.templateId}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-lg border border-slate-700 bg-slate-800 p-0.5 text-xs">
                {(['bn', 'ar', 'en'] as Locale[]).map((loc) => (
                  <button
                    type="button"
                    key={loc}
                    onClick={() => setPreviewLocale(loc)}
                    className={`rounded px-2 py-1 ${
                      previewLocale === loc ? 'bg-emerald-700 text-white' : 'text-slate-300'
                    }`}
                  >
                    {loc.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="flex items-center rounded-lg border border-slate-700 bg-slate-800 p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  className={`rounded p-1.5 ${
                    previewDevice === 'desktop' ? 'bg-slate-700 text-white' : 'text-slate-400'
                  }`}
                  aria-label="Desktop preview"
                >
                  <Monitor className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  className={`rounded p-1.5 ${
                    previewDevice === 'mobile' ? 'bg-slate-700 text-white' : 'text-slate-400'
                  }`}
                  aria-label="Mobile preview"
                >
                  <Smartphone className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" /> Close Preview
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 flex justify-center">
            <div
              className={`overflow-y-auto rounded-lg border border-slate-700 bg-white shadow-2xl transition-all ${
                previewDevice === 'mobile' ? 'w-[390px]' : 'w-full max-w-6xl'
              }`}
            >
              <MadrasaWebsiteRenderer
                tenant={tenant}
                bundle={liveBundle}
                departments={departments}
                classes={classes}
                tenantSettings={tenantSettings}
                legacyPosts={legacyPosts}
                isPreviewMode={true}
                previewLocale={previewLocale}
                onNotify={onNotify}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
