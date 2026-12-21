import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Download,
  ExternalLink,
  FileText,
  Globe,
  GraduationCap,
  Heart,
  Image as ImageIcon,
  Mail,
  MapPin,
  Menu,
  Phone,
  Pin,
  Printer,
  QrCode,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {sanitizeSafeImageUrl, sanitizeSafeUrl} from '../lib/rbac.ts';
import {getLocalizedText, MADRASA_CURATED_IMAGES} from '../lib/websiteTemplates.ts';
import {
  defaultPaymentGatewayConfig,
  getPaymentGatewayConfig,
  submitPublicOnlineDonation,
} from '../services/stage6Service.ts';
import {
  listPublishedFatwas,
  submitPublicFatwaQuestion,
  verifyPublicDocumentByCode,
} from '../services/stage7Service.ts';
import type {
  CmsPost,
  Department,
  DonationCategory,
  FatwaQuestion,
  IssuedDocument,
  JamatClass,
  Locale,
  OnlinePaymentRecord,
  PaymentGatewayConfig,
  PaymentGatewayId,
  Tenant,
  TenantSettings,
  WebsiteBundle,
  WebsiteEventItem,
  WebsiteGalleryItem,
  WebsiteNavItem,
  WebsiteNewsItem,
  WebsiteNotice,
  WebsitePage,
  WebsiteSection,
} from '../types/madrasa.ts';

interface MadrasaWebsiteRendererProps {
  tenant: Tenant;
  bundle: WebsiteBundle;
  departments: Department[];
  classes: JamatClass[];
  tenantSettings: TenantSettings | null;
  legacyPosts?: CmsPost[];
  initialPage?: string;
  isPreviewMode?: boolean;
  previewLocale?: Locale;
  onBackToDirectory?: () => void;
  onNavigateSubpath?: (subpath: string) => void;
  onSubmitInquiry?: (input: {
    senderName: string;
    phone: string;
    subject: string;
    message: string;
    website_hp: string;
  }) => Promise<void>;
  onNotify?: (msg: string, type: 'success' | 'error') => void;
}

function SafeImage({
  src,
  alt,
  className = '',
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  const safeSrc = sanitizeSafeImageUrl(src) || MADRASA_CURATED_IMAGES[0].url;
  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-stone-100 text-stone-400 ${className}`}
        aria-label={alt}
      >
        <ImageIcon className="h-8 w-8" />
      </div>
    );
  }
  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

const LOCALE_LABELS: Record<Locale, string> = {
  bn: 'বাংলা',
  ar: 'العربية',
  en: 'English',
};

const BUILTIN_LABELS: Record<string, {en: string; bn: string; ar: string}> = {
  home: {en: 'Home', bn: 'হোম', ar: 'الرئيسية'},
  about: {en: 'About Us', bn: 'পরিচিতি', ar: 'عن المدرسة'},
  academics: {en: 'Academics', bn: 'শিক্ষা বিভাগ', ar: 'الأقسام العلمية'},
  teachers: {en: 'Faculty & Staff', bn: 'উস্তাদমণ্ডলী', ar: 'هيئة التدريس'},
  notices: {en: 'Notice Board', bn: 'নোটিশ বোর্ড', ar: 'لوحة الإعلانات'},
  news: {en: 'News & Events', bn: 'সংবাদ ও অনুষ্ঠান', ar: 'الأخبار والفعاليات'},
  gallery: {en: 'Photo Gallery', bn: 'ফটো গ্যালারি', ar: 'معرض الصور'},
  contact: {en: 'Contact Office', bn: 'যোগাযোগ', ar: 'التواصل'},
};

export function MadrasaWebsiteRenderer({
  tenant,
  bundle,
  departments,
  classes,
  tenantSettings,
  legacyPosts = [],
  initialPage = 'home',
  isPreviewMode = false,
  previewLocale,
  onBackToDirectory,
  onNavigateSubpath,
  onSubmitInquiry,
  onNotify,
}: MadrasaWebsiteRendererProps) {
  const {settings} = bundle;
  const enabledLanguages: Locale[] =
    settings.enabledLanguages && settings.enabledLanguages.length > 0
      ? settings.enabledLanguages
      : ['bn', 'ar', 'en'];

  const [siteLocale, setSiteLocale] = useState<Locale>(() => {
    if (previewLocale && enabledLanguages.includes(previewLocale)) return previewLocale;
    return enabledLanguages.includes(settings.defaultLanguage)
      ? settings.defaultLanguage
      : enabledLanguages[0] || 'bn';
  });

  useEffect(() => {
    if (previewLocale && enabledLanguages.includes(previewLocale)) {
      setSiteLocale(previewLocale);
    }
  }, [previewLocale, settings.defaultLanguage]);

  // Public Online Donation state
  const [gatewayConfig, setGatewayConfig] = useState<PaymentGatewayConfig>(() =>
    defaultPaymentGatewayConfig(tenant.id),
  );
  const [donateOpen, setDonateOpen] = useState(false);
  const [donateCategory, setDonateCategory] = useState<DonationCategory>('lillah');
  const [donateGateway, setDonateGateway] = useState<PaymentGatewayId>('bkash');
  const [donateAmount, setDonateAmount] = useState<number>(500);
  const [donorName, setDonorName] = useState('');
  const [donorPhone, setDonorPhone] = useState('');
  const [donorEmail, setDonorEmail] = useState('');
  const [donorAnon, setDonorAnon] = useState(false);
  const [donateTrxId, setDonateTrxId] = useState('');
  const [donateHoneypot, setDonateHoneypot] = useState('');
  const [donating, setDonating] = useState(false);
  const [donationReceipt, setDonationReceipt] = useState<OnlinePaymentRecord | null>(null);

  useEffect(() => {
    let active = true;
    getPaymentGatewayConfig(tenant.id)
      .then((cfg) => {
        if (active) setGatewayConfig(cfg);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [tenant.id]);

  // Stage 7: Public Darul Ifta & QR Document Verification
  const [fatwaOpen, setFatwaOpen] = useState(false);
  const [fatwaTab, setFatwaTab] = useState<'archive' | 'ask'>('archive');
  const [publishedFatwas, setPublishedFatwas] = useState<FatwaQuestion[]>([]);
  const [fatwaSearch, setFatwaSearch] = useState('');
  const [fatwaCatFilter, setFatwaCatFilter] = useState<'all' | FatwaQuestion['category']>('all');
  const [fatwaLoading, setFatwaLoading] = useState(false);
  const [expandedFatwaId, setExpandedFatwaId] = useState<string | null>(null);
  const [askerName, setAskerName] = useState('');
  const [askerPhone, setAskerPhone] = useState('');
  const [askerDistrict, setAskerDistrict] = useState('');
  const [askerAnon, setAskerAnon] = useState(false);
  const [askCategory, setAskCategory] = useState<FatwaQuestion['category']>('general');
  const [askTitle, setAskTitle] = useState('');
  const [askText, setAskText] = useState('');
  const [askHoneypot, setAskHoneypot] = useState('');
  const [submittingFatwa, setSubmittingFatwa] = useState(false);
  const [fatwaSubmittedId, setFatwaSubmittedId] = useState<string | null>(null);

  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyCodeInput, setVerifyCodeInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifySearched, setVerifySearched] = useState(false);
  const [verifiedDoc, setVerifiedDoc] = useState<IssuedDocument | null>(null);

  const loadFatwaArchive = async () => {
    setFatwaLoading(true);
    try {
      const list = await listPublishedFatwas(tenant.id);
      setPublishedFatwas(list);
    } finally {
      setFatwaLoading(false);
    }
  };

  useEffect(() => {
    if (fatwaOpen) void loadFatwaArchive();
  }, [fatwaOpen, tenant.id]);

  const runVerification = async (code: string) => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;
    setVerifying(true);
    setVerifySearched(true);
    try {
      const found = await verifyPublicDocumentByCode(tenant.id, trimmed);
      setVerifiedDoc(found);
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined' || isPreviewMode) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('verify');
    if (code) {
      setVerifyCodeInput(code.toUpperCase());
      setVerifyOpen(true);
      void runVerification(code);
    }
  }, [tenant.id, isPreviewMode]);

  const handleFatwaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingFatwa(true);
    try {
      const id = await submitPublicFatwaQuestion({
        tenantId: tenant.id,
        askerName: askerAnon ? 'নাম প্রকাশে অনিচ্ছুক' : askerName,
        askerPhone,
        askerDistrict,
        isAnonymous: askerAnon,
        category: askCategory,
        questionTitle: askTitle,
        questionText: askText,
        honeypot: askHoneypot,
      });
      setFatwaSubmittedId(id);
      setAskerName('');
      setAskerPhone('');
      setAskerDistrict('');
      setAskTitle('');
      setAskText('');
      onNotify?.('আপনার প্রশ্নটি দারুল ইফতায় সফলভাবে জমা হয়েছে।', 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'প্রশ্ন জমা দেওয়া যায়নি।',
        'error',
      );
    } finally {
      setSubmittingFatwa(false);
    }
  };

  const filteredPublishedFatwas = useMemo(() => {
    const q = fatwaSearch.trim().toLowerCase();
    return publishedFatwas.filter((f) => {
      if (fatwaCatFilter !== 'all' && f.category !== fatwaCatFilter) return false;
      if (!q) return true;
      return (
        f.questionTitle.toLowerCase().includes(q) ||
        f.questionText.toLowerCase().includes(q) ||
        (f.answerText || '').toLowerCase().includes(q) ||
        (f.fatwaNo || '').toLowerCase().includes(q)
      );
    });
  }, [publishedFatwas, fatwaSearch, fatwaCatFilter]);

  const handleOnlineDonationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDonating(true);
    try {
      const rec = await submitPublicOnlineDonation({
        tenantId: tenant.id,
        gateway: donateGateway,
        donationCategory: donateCategory,
        amountBdt: donateAmount,
        payerName: donorAnon ? 'Anonymous Donor' : donorName,
        payerPhone: donorPhone,
        payerEmail: donorEmail,
        isAnonymous: donorAnon,
        gatewayTrxId: donateTrxId,
        mode: gatewayConfig.mode,
        honeypot: donateHoneypot,
      });
      setDonationReceipt(rec);
      onNotify?.(
        siteLocale === 'bn'
          ? `আপনার দান রেকর্ড হয়েছে! রসিদ নং: ${rec.receiptNo}`
          : `Donation submitted! Receipt: ${rec.receiptNo}`,
        'success',
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Unable to submit online donation.',
        'error',
      );
    } finally {
      setDonating(false);
    }
  };

  useEffect(() => {
    if (previewLocale && enabledLanguages.includes(previewLocale)) {
      setSiteLocale(previewLocale);
    }
  }, [previewLocale, enabledLanguages]);

  const [activeRoute, setActiveRoute] = useState<string>(initialPage || 'home');
  useEffect(() => {
    if (initialPage) {
      setActiveRoute(initialPage);
    }
  }, [initialPage]);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [noticeSearch, setNoticeSearch] = useState('');
  const [selectedNotice, setSelectedNotice] = useState<WebsiteNotice | null>(null);
  const [galleryCategory, setGalleryCategory] = useState<string>('ALL');
  const [lightboxItem, setLightboxItem] = useState<WebsiteGalleryItem | null>(null);

  // Contact Inquiry Form (includes honeypot field website_hp)
  const [senderName, setSenderName] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [websiteHp, setWebsiteHp] = useState('');
  const [submittingInquiry, setSubmittingInquiry] = useState(false);

  const isRtl = siteLocale === 'ar';
  const primaryColor = settings.primaryColor || '#064E3B';
  const secondaryColor = settings.secondaryColor || '#B45309';

  const templateStyle = useMemo(() => {
    switch (settings.templateId) {
      case 'traditional_islamic':
        return {
          pageBg: 'bg-[#FBF9F5] text-stone-900',
          headerBg: 'bg-[#FBF9F5]/95 border-b border-stone-200/90',
          cardBg: 'bg-white border border-[#E5DFD3] rounded-md',
          mutedBg: 'bg-[#F3EFE6] border border-[#E5DFD3]',
          headingClass: siteLocale === 'en' ? 'font-editorial font-semibold tracking-tight' : 'font-bold tracking-tight',
          buttonRadius: 'rounded-sm',
        };
      case 'modern_institutional':
        return {
          pageBg: 'bg-slate-50 text-slate-900',
          headerBg: 'bg-white/95 border-b border-slate-200',
          cardBg: 'bg-white border border-slate-200 rounded-xl shadow-xs',
          mutedBg: 'bg-slate-100/80 border border-slate-200',
          headingClass: 'font-bold tracking-tight',
          buttonRadius: 'rounded-lg',
        };
      case 'minimal_clean':
      default:
        return {
          pageBg: 'bg-white text-neutral-900',
          headerBg: 'bg-white/95 border-b border-neutral-200',
          cardBg: 'bg-white border border-neutral-200 rounded-none',
          mutedBg: 'bg-neutral-50 border border-neutral-200',
          headingClass: 'font-semibold tracking-tight',
          buttonRadius: 'rounded-sm',
        };
    }
  }, [settings.templateId, siteLocale]);

  const trPhrase = (key: string, fallback: {en: string; bn: string; ar: string}): string => {
    const custom = bundle.translations.find((t) => t.key === key);
    if (custom) {
      return getLocalizedText(custom.en, custom.bn, custom.ar, siteLocale);
    }
    return fallback[siteLocale] || fallback.en;
  };

  const siteTitle = getLocalizedText(
    settings.siteTitleEn,
    settings.siteTitleBn,
    settings.siteTitleAr,
    siteLocale,
  );
  const tagline = getLocalizedText(
    settings.taglineEn,
    settings.taglineBn,
    settings.taglineAr,
    siteLocale,
  );
  const footerText = getLocalizedText(
    settings.footerTextEn,
    settings.footerTextBn,
    settings.footerTextAr,
    siteLocale,
  );

  const navigateTo = (target: string) => {
    setActiveRoute(target);
    setMobileMenuOpen(false);
    if (onNavigateSubpath) {
      onNavigateSubpath(target);
    }
  };

  const nowIso = new Date().toISOString();
  const todayDate = nowIso.slice(0, 10);

  // Merge modern notices + backward-compatible legacy notices if needed
  const visibleNotices = useMemo<WebsiteNotice[]>(() => {
    const modern = bundle.notices.filter((n) => {
      if (!isPreviewMode && n.status !== 'published') return false;
      if (!isPreviewMode && n.expiryDate && n.expiryDate < todayDate) return false;
      return true;
    });
    if (modern.length > 0) return modern;
    return legacyPosts
      .filter((p) => p.postType === 'notice' && (isPreviewMode || p.isPublished))
      .map((p): WebsiteNotice => ({
        id: p.id,
        tenantId: p.tenantId,
        titleEn: p.title,
        titleBn: p.title,
        titleAr: p.title,
        bodyEn: p.summary,
        bodyBn: p.summary,
        bodyAr: p.summary,
        publishDate: p.eventDate || todayDate,
        isPinned: false,
        status: p.isPublished ? 'published' : 'draft',
        authorUid: p.authorUid,
      }));
  }, [bundle.notices, legacyPosts, isPreviewMode, todayDate]);

  const visibleNews = useMemo<WebsiteNewsItem[]>(() => {
    const modern = bundle.news.filter((n) => {
      if (!isPreviewMode && n.status !== 'published') return false;
      if (!isPreviewMode && n.scheduledAt && n.scheduledAt > nowIso) return false;
      return true;
    });
    if (modern.length > 0) return modern;
    return legacyPosts
      .filter((p) => p.postType === 'news' && (isPreviewMode || p.isPublished))
      .map((p): WebsiteNewsItem => ({
        id: p.id,
        tenantId: p.tenantId,
        titleEn: p.title,
        titleBn: p.title,
        titleAr: p.title,
        summaryEn: p.summary,
        summaryBn: p.summary,
        summaryAr: p.summary,
        bodyEn: p.summary,
        bodyBn: p.summary,
        bodyAr: p.summary,
        publishDate: p.eventDate || todayDate,
        status: p.isPublished ? 'published' : 'draft',
        authorUid: p.authorUid,
      }));
  }, [bundle.news, legacyPosts, isPreviewMode, nowIso, todayDate]);

  const visibleEvents = useMemo<WebsiteEventItem[]>(() => {
    const modern = bundle.events.filter((e) => isPreviewMode || e.status === 'published');
    if (modern.length > 0) return modern;
    return legacyPosts
      .filter((p) => p.postType === 'event' && (isPreviewMode || p.isPublished))
      .map((p): WebsiteEventItem => ({
        id: p.id,
        tenantId: p.tenantId,
        titleEn: p.title,
        titleBn: p.title,
        titleAr: p.title,
        descriptionEn: p.summary,
        descriptionBn: p.summary,
        descriptionAr: p.summary,
        eventDate: p.eventDate || todayDate,
        venue: tenant.district || 'Madrasa Campus',
        status: p.isPublished ? 'published' : 'draft',
        authorUid: p.authorUid,
      }));
  }, [bundle.events, legacyPosts, isPreviewMode, tenant.district, todayDate]);

  const visibleGallery = useMemo(
    () => bundle.gallery.filter((g) => isPreviewMode || g.status === 'published'),
    [bundle.gallery, isPreviewMode],
  );

  const visiblePages = useMemo(
    () => bundle.pages.filter((p) => isPreviewMode || p.status === 'published'),
    [bundle.pages, isPreviewMode],
  );

  const navItems = useMemo(() => {
    const base = bundle.navigation
      .filter((n) => n.visible)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    // Append published custom pages not explicitly added in nav
    const customInNav = new Set(base.filter((n) => n.targetType === 'page').map((n) => n.targetValue));
    const extraPages: WebsiteNavItem[] = visiblePages
      .filter((p) => !customInNav.has(p.slug))
      .slice(0, 3)
      .map((p, idx) => ({
        id: `auto-nav-${p.id}`,
        tenantId: tenant.id,
        labelEn: p.titleEn,
        labelBn: p.titleBn,
        labelAr: p.titleAr,
        targetType: 'page',
        targetValue: p.slug,
        sortOrder: 100 + idx,
        visible: true,
      }));
    return [...base, ...extraPages];
  }, [bundle.navigation, visiblePages, tenant.id]);

  const handleInquiryFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitInquiry) return;
    setSubmittingInquiry(true);
    try {
      await onSubmitInquiry({
        senderName,
        phone,
        subject,
        message,
        website_hp: websiteHp,
      });
      setSenderName('');
      setPhone('');
      setSubject('');
      setMessage('');
      setWebsiteHp('');
      onNotify?.(
        trPhrase('inquirySuccess', {
          en: 'Your inquiry has been sent to the madrasa office.',
          bn: 'আপনার বার্তাটি মাদ্রাসা দপ্তরে পাঠানো হয়েছে।',
          ar: 'تم إرسال استفسارك إلى مكتب المدرسة بنجاح.',
        }),
        'success',
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Unable to send inquiry right now.',
        'error',
      );
    } finally {
      setSubmittingInquiry(false);
    }
  };

  const renderSection = (section: WebsiteSection) => {
    if (!section.enabled) return null;
    const secTitle = getLocalizedText(section.titleEn, section.titleBn, section.titleAr, siteLocale);
    const secSub = getLocalizedText(
      section.subtitleEn,
      section.subtitleBn,
      section.subtitleAr,
      siteLocale,
    );
    const secBody = getLocalizedText(section.bodyEn, section.bodyBn, section.bodyAr, siteLocale);
    const ctaLabel = getLocalizedText(
      section.ctaLabelEn,
      section.ctaLabelBn,
      section.ctaLabelAr,
      siteLocale,
    );

    switch (section.sectionType) {
      case 'hero': {
        const heroImg = settings.featuredHeroImage || section.imageUrl;
        if (settings.templateId === 'traditional_islamic') {
          return (
            <section
              key={section.id}
              className="border-b border-[#E5DFD3] bg-[#F5F1E8] py-12 md:py-16"
            >
              <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 md:grid-cols-12 md:px-6">
                <div className="space-y-5 md:col-span-7">
                  <div
                    className="inline-block border-b pb-1 text-xs font-semibold uppercase tracking-[0.16em]"
                    style={{borderColor: secondaryColor, color: secondaryColor}}
                  >
                    {tenant.boardAffiliation || 'Qawmi Madrasa'} · Est.{' '}
                    {tenant.establishedYear || 2010}
                  </div>
                  <h1
                    className={`text-3xl leading-tight text-stone-900 md:text-5xl ${templateStyle.headingClass}`}
                  >
                    {secTitle || siteTitle}
                  </h1>
                  <p className="max-w-2xl text-base leading-relaxed text-stone-700 md:text-lg">
                    {secSub || tagline}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => navigateTo(section.ctaHref || 'contact')}
                      className={`inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white transition hover:opacity-95 ${templateStyle.buttonRadius}`}
                      style={{backgroundColor: primaryColor}}
                    >
                      {ctaLabel || BUILTIN_LABELS.contact[siteLocale]}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('academics')}
                      className={`inline-flex items-center gap-2 border border-stone-400 bg-white px-5 py-3 text-sm font-medium text-stone-800 hover:bg-stone-50 ${templateStyle.buttonRadius}`}
                    >
                      <BookOpen className="h-4 w-4" />
                      {BUILTIN_LABELS.academics[siteLocale]}
                    </button>
                  </div>
                </div>
                <div className="md:col-span-5">
                  <div className="overflow-hidden rounded-t-[4rem] rounded-b-md border border-[#D9D0C1] bg-white p-2 shadow-sm">
                    <SafeImage
                      src={heroImg}
                      alt={siteTitle}
                      className="h-72 w-full rounded-t-[3.5rem] rounded-b-sm object-cover md:h-80"
                    />
                  </div>
                </div>
              </div>
            </section>
          );
        }

        if (settings.templateId === 'modern_institutional') {
          return (
            <section
              key={section.id}
              className="relative overflow-hidden border-b border-slate-200 bg-slate-900 py-14 text-white md:py-20"
            >
              <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 md:grid-cols-12 md:px-6">
                <div className="space-y-5 md:col-span-7">
                  <span
                    className="inline-block rounded-md px-3 py-1 text-xs font-semibold uppercase tracking-wider text-white"
                    style={{backgroundColor: primaryColor}}
                  >
                    {tenantSettings?.admissionsOpen
                      ? trPhrase('admissionsOpen', {
                          en: 'Admissions Open',
                          bn: 'ভর্তি চলছে',
                          ar: 'القبول مفتوح',
                        })
                      : tenant.boardAffiliation || 'Islamic Institution'}
                  </span>
                  <h1 className="text-3xl font-bold leading-tight text-white md:text-5xl">
                    {secTitle || siteTitle}
                  </h1>
                  <p className="max-w-2xl text-base leading-relaxed text-slate-300 md:text-lg">
                    {secSub || tagline}
                  </p>
                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => navigateTo(section.ctaHref || 'contact')}
                      className="inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
                      style={{backgroundColor: secondaryColor}}
                    >
                      {ctaLabel || BUILTIN_LABELS.contact[siteLocale]}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('notices')}
                      className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-5 py-3 text-sm font-medium text-white hover:bg-white/20"
                    >
                      {BUILTIN_LABELS.notices[siteLocale]}
                    </button>
                  </div>
                </div>
                <div className="md:col-span-5">
                  <SafeImage
                    src={heroImg}
                    alt={siteTitle}
                    className="h-72 w-full rounded-xl border border-white/15 object-cover shadow-lg md:h-80"
                  />
                </div>
              </div>
            </section>
          );
        }

        // minimal_clean
        return (
          <section key={section.id} className="border-b border-neutral-200 bg-white py-14 md:py-20">
            <div className="mx-auto max-w-5xl px-4 md:px-6">
              <div className="space-y-4">
                <p
                  className="text-xs font-semibold uppercase tracking-[0.18em]"
                  style={{color: primaryColor}}
                >
                  {tenant.district || 'Bangladesh'} · {tenant.boardAffiliation || 'Qawmi Madrasa'}
                </p>
                <h1 className="max-w-3xl text-3xl font-semibold leading-tight text-neutral-900 md:text-5xl">
                  {secTitle || siteTitle}
                </h1>
                <p className="max-w-2xl text-base leading-relaxed text-neutral-600 md:text-lg">
                  {secSub || tagline}
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => navigateTo(section.ctaHref || 'contact')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white"
                    style={{backgroundColor: primaryColor}}
                  >
                    {ctaLabel || BUILTIN_LABELS.contact[siteLocale]}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('about')}
                    className="inline-flex items-center gap-2 border border-neutral-300 px-5 py-2.5 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
                  >
                    {BUILTIN_LABELS.about[siteLocale]}
                  </button>
                </div>
              </div>
              <div className="mt-10 overflow-hidden border border-neutral-200">
                <SafeImage src={heroImg} alt={siteTitle} className="h-64 w-full object-cover md:h-96" />
              </div>
            </div>
          </section>
        );
      }

      case 'about': {
        const aboutImg = settings.featuredAboutImage || section.imageUrl;
        return (
          <section key={section.id} className="py-12 md:py-16">
            <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 md:grid-cols-12 md:px-6">
              <div className="md:col-span-5">
                <div className={`overflow-hidden ${templateStyle.cardBg}`}>
                  <SafeImage src={aboutImg} alt={secTitle} className="h-72 w-full object-cover" />
                </div>
              </div>
              <div className="space-y-4 md:col-span-7">
                <p
                  className="text-xs font-semibold uppercase tracking-widest"
                  style={{color: secondaryColor}}
                >
                  {secSub}
                </p>
                <h2 className={`text-2xl text-slate-900 md:text-3xl ${templateStyle.headingClass}`}>
                  {secTitle}
                </h2>
                <p className="leading-relaxed text-slate-600">{secBody}</p>
                <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-5">
                  <div>
                    <div className="text-xs uppercase text-slate-500">Established</div>
                    <div className="mt-1 text-lg font-semibold tabular-nums">
                      {tenant.establishedYear || 2010}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs uppercase text-slate-500">Departments</div>
                    <div className="mt-1 text-lg font-semibold tabular-nums">
                      {departments.length || 3}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs uppercase text-slate-500">Faculty</div>
                    <div className="mt-1 text-lg font-semibold tabular-nums">
                      {(settings.facultyProfiles || []).length || 3}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case 'principal_message': {
        const msg = getLocalizedText(
          settings.principalMessageEn,
          settings.principalMessageBn,
          settings.principalMessageAr,
          siteLocale,
        );
        return (
          <section key={section.id} className="py-10">
            <div className="mx-auto max-w-5xl px-4 md:px-6">
              <div className={`p-7 md:p-10 ${templateStyle.mutedBg}`}>
                <div className="space-y-4">
                  <p
                    className="text-xs font-semibold uppercase tracking-widest"
                    style={{color: primaryColor}}
                  >
                    {secTitle}
                  </p>
                  <blockquote className={`text-lg leading-relaxed text-slate-800 md:text-xl ${templateStyle.headingClass}`}>
                    “{msg}”
                  </blockquote>
                  <div className="border-t border-slate-300/70 pt-4 text-sm">
                    <div className="font-semibold text-slate-900">{settings.principalName}</div>
                    <div className="text-slate-600">{settings.principalTitle}</div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case 'departments':
      case 'programs':
        return (
          <section key={section.id} className="py-12">
            <div className="mx-auto max-w-6xl px-4 md:px-6">
              <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className={`text-2xl text-slate-900 md:text-3xl ${templateStyle.headingClass}`}>
                    {secTitle}
                  </h2>
                  {secSub && <p className="mt-1 text-sm text-slate-600">{secSub}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('academics')}
                  className="text-sm font-semibold hover:underline"
                  style={{color: primaryColor}}
                >
                  {ctaLabel || BUILTIN_LABELS.academics[siteLocale]} →
                </button>
              </div>
              <div className="grid gap-5 md:grid-cols-3">
                {departments.slice(0, 6).map((dept) => {
                  const deptName = getLocalizedText(dept.nameEn, dept.nameBn, dept.nameAr, siteLocale);
                  const deptClasses = classes.filter((c) => c.departmentId === dept.id);
                  return (
                    <div key={dept.id} className={`p-5 ${templateStyle.cardBg}`}>
                      <div className="flex items-center justify-between gap-2">
                        <GraduationCap className="h-5 w-5" style={{color: primaryColor}} />
                        <span className="text-xs font-medium text-slate-500 tabular-nums">
                          {deptClasses.length} Jamats
                        </span>
                      </div>
                      <h3 className="mt-3 text-lg font-semibold text-slate-900">{deptName}</h3>
                      {dept.description && (
                        <p className="mt-2 line-clamp-2 text-sm text-slate-600">{dept.description}</p>
                      )}
                      {dept.headTeacher && (
                        <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
                          Head: {dept.headTeacher}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );

      case 'teachers':
        return (
          <section key={section.id} className="border-t border-slate-200/70 py-12">
            <div className="mx-auto max-w-6xl px-4 md:px-6">
              <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className={`text-2xl text-slate-900 md:text-3xl ${templateStyle.headingClass}`}>
                    {secTitle}
                  </h2>
                  {secSub && <p className="mt-1 text-sm text-slate-600">{secSub}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('teachers')}
                  className="text-sm font-semibold hover:underline"
                  style={{color: primaryColor}}
                >
                  {ctaLabel || BUILTIN_LABELS.teachers[siteLocale]} →
                </button>
              </div>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {(settings.facultyProfiles || []).slice(0, 6).map((prof, idx) => (
                  <div key={`${prof.name}-${idx}`} className={`p-5 ${templateStyle.cardBg}`}>
                    <div className="flex items-start gap-3">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-sm font-bold text-white"
                        style={{backgroundColor: primaryColor}}
                      >
                        {prof.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate font-semibold text-slate-900">{prof.name}</h3>
                        <p className="text-sm font-medium" style={{color: secondaryColor}}>
                          {prof.designation}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">{prof.department}</p>
                        {prof.qualification && (
                          <p className="mt-1 text-xs text-slate-500">{prof.qualification}</p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );

      case 'notices':
        return (
          <section key={section.id} className="border-t border-slate-200/70 py-12">
            <div className="mx-auto max-w-6xl px-4 md:px-6">
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className={`text-2xl text-slate-900 md:text-3xl ${templateStyle.headingClass}`}>
                    {secTitle}
                  </h2>
                  {secSub && <p className="mt-1 text-sm text-slate-600">{secSub}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('notices')}
                  className="text-sm font-semibold hover:underline"
                  style={{color: primaryColor}}
                >
                  {ctaLabel || BUILTIN_LABELS.notices[siteLocale]} →
                </button>
              </div>
              {visibleNotices.length === 0 ? (
                <div className={`p-6 text-sm text-slate-500 ${templateStyle.cardBg}`}>
                  No notices published yet.
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {visibleNotices.slice(0, 4).map((notice) => (
                    <button
                      type="button"
                      key={notice.id}
                      onClick={() => {
                        setSelectedNotice(notice);
                        navigateTo('notices');
                      }}
                      className={`p-5 text-start transition hover:border-slate-400 ${templateStyle.cardBg}`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-mono-tabular">{notice.publishDate}</span>
                        {notice.isPinned && (
                          <span
                            className="inline-flex items-center gap-1 font-semibold"
                            style={{color: secondaryColor}}
                          >
                            <Pin className="h-3.5 w-3.5" /> Pinned
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 font-semibold text-slate-900">
                        {getLocalizedText(notice.titleEn, notice.titleBn, notice.titleAr, siteLocale)}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">
                        {getLocalizedText(notice.bodyEn, notice.bodyBn, notice.bodyAr, siteLocale)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        );

      case 'news_events':
        return (
          <section key={section.id} className="border-t border-slate-200/70 py-12">
            <div className="mx-auto max-w-6xl px-4 md:px-6">
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className={`text-2xl text-slate-900 md:text-3xl ${templateStyle.headingClass}`}>
                    {secTitle}
                  </h2>
                  {secSub && <p className="mt-1 text-sm text-slate-600">{secSub}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('news')}
                  className="text-sm font-semibold hover:underline"
                  style={{color: primaryColor}}
                >
                  {ctaLabel || BUILTIN_LABELS.news[siteLocale]} →
                </button>
              </div>
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                    Latest News
                  </h3>
                  {visibleNews.length === 0 ? (
                    <div className={`p-5 text-sm text-slate-500 ${templateStyle.cardBg}`}>
                      No news articles published yet.
                    </div>
                  ) : (
                    visibleNews.slice(0, 3).map((item) => (
                      <div key={item.id} className={`p-5 ${templateStyle.cardBg}`}>
                        <div className="text-xs text-slate-500 font-mono-tabular">
                          {item.publishDate}
                        </div>
                        <h4 className="mt-1 font-semibold text-slate-900">
                          {getLocalizedText(item.titleEn, item.titleBn, item.titleAr, siteLocale)}
                        </h4>
                        <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">
                          {getLocalizedText(
                            item.summaryEn || item.bodyEn,
                            item.summaryBn || item.bodyBn,
                            item.summaryAr || item.bodyAr,
                            siteLocale,
                          )}
                        </p>
                      </div>
                    ))
                  )}
                </div>
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                    Upcoming Events & Mahfils
                  </h3>
                  {visibleEvents.length === 0 ? (
                    <div className={`p-5 text-sm text-slate-500 ${templateStyle.cardBg}`}>
                      No upcoming events scheduled.
                    </div>
                  ) : (
                    visibleEvents.slice(0, 3).map((evt) => (
                      <div key={evt.id} className={`p-5 ${templateStyle.cardBg}`}>
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1 font-mono-tabular">
                            <Calendar className="h-3.5 w-3.5" /> {evt.eventDate}
                          </span>
                          <span>{evt.venue}</span>
                        </div>
                        <h4 className="mt-1.5 font-semibold text-slate-900">
                          {getLocalizedText(evt.titleEn, evt.titleBn, evt.titleAr, siteLocale)}
                        </h4>
                        <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                          {getLocalizedText(
                            evt.descriptionEn,
                            evt.descriptionBn,
                            evt.descriptionAr,
                            siteLocale,
                          )}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </section>
        );

      case 'gallery':
        return (
          <section key={section.id} className="border-t border-slate-200/70 py-12">
            <div className="mx-auto max-w-6xl px-4 md:px-6">
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className={`text-2xl text-slate-900 md:text-3xl ${templateStyle.headingClass}`}>
                    {secTitle}
                  </h2>
                  {secSub && <p className="mt-1 text-sm text-slate-600">{secSub}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('gallery')}
                  className="text-sm font-semibold hover:underline"
                  style={{color: primaryColor}}
                >
                  {ctaLabel || BUILTIN_LABELS.gallery[siteLocale]} →
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {visibleGallery.slice(0, 4).map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => setLightboxItem(item)}
                    className={`group overflow-hidden text-start ${templateStyle.cardBg}`}
                  >
                    <SafeImage
                      src={item.imageUrl}
                      alt={getLocalizedText(item.titleEn, item.titleBn, item.titleAr, siteLocale)}
                      className="h-44 w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="p-3">
                      <div className="text-xs font-medium uppercase text-slate-500">
                        {item.category}
                      </div>
                      <div className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                        {getLocalizedText(item.titleEn, item.titleBn, item.titleAr, siteLocale)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        );

      case 'admissions':
        return (
          <section key={section.id} className="py-10">
            <div className="mx-auto max-w-6xl px-4 md:px-6">
              <div
                className="flex flex-col items-start justify-between gap-6 rounded-lg p-7 text-white md:flex-row md:items-center"
                style={{backgroundColor: primaryColor}}
              >
                <div className="max-w-2xl space-y-2">
                  <h2 className="text-2xl font-semibold">{secTitle}</h2>
                  <p className="text-sm leading-relaxed text-white/90">{secBody}</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo(section.ctaHref || 'contact')}
                  className={`shrink-0 bg-white px-5 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100 ${templateStyle.buttonRadius}`}
                >
                  {ctaLabel || BUILTIN_LABELS.contact[siteLocale]}
                </button>
              </div>
            </div>
          </section>
        );

      case 'contact':
        return (
          <section key={section.id} className="border-t border-slate-200/70 py-12">
            <div className="mx-auto max-w-6xl px-4 md:px-6">
              <div className={`grid gap-8 p-6 md:grid-cols-12 md:p-8 ${templateStyle.cardBg}`}>
                <div className="space-y-4 md:col-span-5">
                  <h2 className={`text-2xl text-slate-900 ${templateStyle.headingClass}`}>
                    {secTitle}
                  </h2>
                  {secSub && <p className="text-sm text-slate-600">{secSub}</p>}
                  <div className="space-y-2.5 text-sm text-slate-700">
                    <div className="flex items-start gap-2.5">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{color: primaryColor}} />
                      <span>{settings.contactAddress || tenant.address}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Phone className="h-4 w-4 shrink-0" style={{color: primaryColor}} />
                      <span className="font-mono-tabular">{settings.contactPhone || tenant.phone}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Mail className="h-4 w-4 shrink-0" style={{color: primaryColor}} />
                      <span>{settings.contactEmail || tenant.email}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-end md:col-span-7">
                  <button
                    type="button"
                    onClick={() => navigateTo('contact')}
                    className={`inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white ${templateStyle.buttonRadius}`}
                    style={{backgroundColor: primaryColor}}
                  >
                    <Send className="h-4 w-4" />
                    {trPhrase('submitInquiry', {
                      en: 'Open Admission & Contact Form',
                      bn: 'ভর্তি ও যোগাযোগ ফর্ম খুলুন',
                      ar: 'فتح نموذج التواصل والقبول',
                    })}
                  </button>
                </div>
              </div>
            </div>
          </section>
        );

      default:
        return null;
    }
  };

  const renderRouteBody = () => {
    if (activeRoute === 'home') {
      return (
        <div>
          {bundle.sections
            .filter((s) => s.enabled)
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((sec) => renderSection(sec))}
        </div>
      );
    }

    if (activeRoute === 'about') {
      const aboutSec = bundle.sections.find((s) => s.sectionType === 'about');
      const principalMsg = getLocalizedText(
        settings.principalMessageEn,
        settings.principalMessageBn,
        settings.principalMessageAr,
        siteLocale,
      );
      return (
        <div className="mx-auto max-w-5xl space-y-10 px-4 py-12 md:px-6">
          <div className="space-y-3">
            <h1 className={`text-3xl text-slate-900 md:text-4xl ${templateStyle.headingClass}`}>
              {BUILTIN_LABELS.about[siteLocale]} — {siteTitle}
            </h1>
            <p className="text-base text-slate-600">{tagline}</p>
          </div>
          <div className={`overflow-hidden ${templateStyle.cardBg}`}>
            <SafeImage
              src={settings.featuredAboutImage}
              alt={siteTitle}
              className="h-72 w-full object-cover md:h-96"
            />
            <div className="space-y-4 p-6 md:p-8">
              <p className="leading-relaxed text-slate-700">
                {aboutSec
                  ? getLocalizedText(aboutSec.bodyEn, aboutSec.bodyBn, aboutSec.bodyAr, siteLocale)
                  : tenant.motto}
              </p>
              <div className="grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3">
                <div>
                  <div className="text-xs uppercase text-slate-500">Board Affiliation</div>
                  <div className="mt-1 font-medium text-slate-900">
                    {tenant.boardAffiliation || 'Befaqul Madaris'}
                  </div>
                </div>
                <div>
                  <div className="text-xs uppercase text-slate-500">Location</div>
                  <div className="mt-1 font-medium text-slate-900">
                    {[tenant.upazila, tenant.district].filter(Boolean).join(', ') || 'Bangladesh'}
                  </div>
                </div>
                <div>
                  <div className="text-xs uppercase text-slate-500">Established</div>
                  <div className="mt-1 font-medium text-slate-900 tabular-nums">
                    {tenant.establishedYear || 2010}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className={`p-6 md:p-8 ${templateStyle.mutedBg}`}>
            <h2 className={`text-xl text-slate-900 ${templateStyle.headingClass}`}>
              {settings.principalName} — {settings.principalTitle}
            </h2>
            <p className="mt-3 leading-relaxed text-slate-700">“{principalMsg}”</p>
          </div>
        </div>
      );
    }

    if (activeRoute === 'academics') {
      return (
        <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 md:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className={`text-3xl text-slate-900 ${templateStyle.headingClass}`}>
                {BUILTIN_LABELS.academics[siteLocale]}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Academic Year: {tenantSettings?.academicYear || '1447-1448 AH'} ·{' '}
                {tenantSettings?.admissionsOpen ? 'Admissions Open' : 'Admissions Closed'}
              </p>
            </div>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            {departments.map((dept) => {
              const deptClasses = classes.filter((c) => c.departmentId === dept.id);
              return (
                <div key={dept.id} className={`p-6 ${templateStyle.cardBg}`}>
                  <h2 className="text-xl font-semibold text-slate-900">
                    {getLocalizedText(dept.nameEn, dept.nameBn, dept.nameAr, siteLocale)}
                  </h2>
                  {dept.description && (
                    <p className="mt-2 text-sm text-slate-600">{dept.description}</p>
                  )}
                  <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Jamats & Seat Capacity
                    </div>
                    {deptClasses.length === 0 ? (
                      <p className="text-xs text-slate-500">Curriculum details available at office.</p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {deptClasses.map((cls) => (
                          <div
                            key={cls.id}
                            className="flex items-center justify-between border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                          >
                            <span className="font-medium text-slate-800">
                              {getLocalizedText(cls.nameEn, cls.nameBn, cls.nameAr, siteLocale)}
                            </span>
                            <span className="text-xs text-slate-500 tabular-nums">
                              Cap: {cls.capacity}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (activeRoute === 'teachers') {
      return (
        <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 md:px-6">
          <div>
            <h1 className={`text-3xl text-slate-900 ${templateStyle.headingClass}`}>
              {BUILTIN_LABELS.teachers[siteLocale]}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Verified administration and teaching faculty of {siteTitle}.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(settings.facultyProfiles || []).map((prof, idx) => (
              <div key={`${prof.name}-${idx}`} className={`p-6 ${templateStyle.cardBg}`}>
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-sm font-bold text-white"
                    style={{backgroundColor: primaryColor}}
                  >
                    <Users className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-semibold text-slate-900">{prof.name}</h2>
                    <p className="text-sm font-medium" style={{color: secondaryColor}}>
                      {prof.designation}
                    </p>
                  </div>
                </div>
                <div className="mt-4 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <div>Department: {prof.department}</div>
                  {prof.qualification && <div>Qualification: {prof.qualification}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (activeRoute === 'notices') {
      const q = noticeSearch.trim().toLowerCase();
      const filtered = visibleNotices.filter((n) => {
        if (!q) return true;
        return (
          n.titleEn.toLowerCase().includes(q) ||
          n.titleBn.toLowerCase().includes(q) ||
          n.titleAr.toLowerCase().includes(q) ||
          n.bodyEn.toLowerCase().includes(q)
        );
      });
      return (
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-12 md:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className={`text-3xl text-slate-900 ${templateStyle.headingClass}`}>
              {BUILTIN_LABELS.notices[siteLocale]}
            </h1>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={noticeSearch}
                onChange={(e) => setNoticeSearch(e.target.value)}
                placeholder="Search notices..."
                className="w-full rounded-md border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>
          {filtered.length === 0 ? (
            <div className={`p-8 text-center text-sm text-slate-500 ${templateStyle.cardBg}`}>
              No matching notices available.
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map((notice) => {
                const safeAttachment = sanitizeSafeUrl(notice.attachmentUrl);
                return (
                  <article key={notice.id} className={`p-6 ${templateStyle.cardBg}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <div className="flex items-center gap-3">
                        <span className="font-mono-tabular">Published: {notice.publishDate}</span>
                        {notice.expiryDate && (
                          <span className="font-mono-tabular">Valid until: {notice.expiryDate}</span>
                        )}
                      </div>
                      {notice.isPinned && (
                        <span
                          className="inline-flex items-center gap-1 font-semibold"
                          style={{color: secondaryColor}}
                        >
                          <Pin className="h-3.5 w-3.5" /> Pinned Notice
                        </span>
                      )}
                    </div>
                    <h2 className="mt-2 text-lg font-semibold text-slate-900">
                      {getLocalizedText(notice.titleEn, notice.titleBn, notice.titleAr, siteLocale)}
                    </h2>
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {getLocalizedText(notice.bodyEn, notice.bodyBn, notice.bodyAr, siteLocale)}
                    </p>
                    {safeAttachment && (
                      <div className="mt-4">
                        <a
                          href={safeAttachment}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                        >
                          <Download className="h-3.5 w-3.5" />
                          {notice.attachmentName || 'Download Official Attachment (PDF)'}
                        </a>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (activeRoute === 'news') {
      return (
        <div className="mx-auto max-w-6xl space-y-10 px-4 py-12 md:px-6">
          <h1 className={`text-3xl text-slate-900 ${templateStyle.headingClass}`}>
            {BUILTIN_LABELS.news[siteLocale]}
          </h1>
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                News & Publications
              </h2>
              {visibleNews.length === 0 ? (
                <div className={`p-6 text-sm text-slate-500 ${templateStyle.cardBg}`}>
                  No news published yet.
                </div>
              ) : (
                visibleNews.map((item) => (
                  <article key={item.id} className={`overflow-hidden ${templateStyle.cardBg}`}>
                    {item.imageUrl && (
                      <SafeImage
                        src={item.imageUrl}
                        alt={item.titleEn}
                        className="h-52 w-full object-cover"
                      />
                    )}
                    <div className="p-6">
                      <div className="text-xs text-slate-500 font-mono-tabular">
                        {item.publishDate}
                      </div>
                      <h3 className="mt-1 text-xl font-semibold text-slate-900">
                        {getLocalizedText(item.titleEn, item.titleBn, item.titleAr, siteLocale)}
                      </h3>
                      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                        {getLocalizedText(item.bodyEn || item.summaryEn, item.bodyBn || item.summaryBn, item.bodyAr || item.summaryAr, siteLocale)}
                      </p>
                    </div>
                  </article>
                ))
              )}
            </div>
            <div className="space-y-5 lg:col-span-5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                Upcoming Events & Mahfils
              </h2>
              {visibleEvents.length === 0 ? (
                <div className={`p-6 text-sm text-slate-500 ${templateStyle.cardBg}`}>
                  No upcoming events scheduled.
                </div>
              ) : (
                visibleEvents.map((evt) => (
                  <div key={evt.id} className={`p-5 ${templateStyle.cardBg}`}>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold" style={{color: primaryColor}}>
                        <Calendar className="h-3.5 w-3.5" /> {evt.eventDate}
                      </span>
                      <span>{evt.venue}</span>
                    </div>
                    <h3 className="mt-2 text-lg font-semibold text-slate-900">
                      {getLocalizedText(evt.titleEn, evt.titleBn, evt.titleAr, siteLocale)}
                    </h3>
                    <p className="mt-2 text-sm text-slate-600">
                      {getLocalizedText(
                        evt.descriptionEn,
                        evt.descriptionBn,
                        evt.descriptionAr,
                        siteLocale,
                      )}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      );
    }

    if (activeRoute === 'gallery') {
      const categories = ['ALL', ...Array.from(new Set(visibleGallery.map((g) => g.category)))];
      const filtered =
        galleryCategory === 'ALL'
          ? visibleGallery
          : visibleGallery.filter((g) => g.category === galleryCategory);
      return (
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-12 md:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className={`text-3xl text-slate-900 ${templateStyle.headingClass}`}>
              {BUILTIN_LABELS.gallery[siteLocale]}
            </h1>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  type="button"
                  key={cat}
                  onClick={() => setGalleryCategory(cat)}
                  className={`border px-3 py-1.5 text-xs font-semibold transition ${
                    galleryCategory === cat
                      ? 'border-transparent text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                  style={galleryCategory === cat ? {backgroundColor: primaryColor} : undefined}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => setLightboxItem(item)}
                className={`overflow-hidden text-start ${templateStyle.cardBg}`}
              >
                <SafeImage
                  src={item.imageUrl}
                  alt={item.titleEn}
                  className="h-56 w-full object-cover"
                />
                <div className="p-4">
                  <div className="text-xs font-medium uppercase text-slate-500">{item.category}</div>
                  <div className="mt-1 font-semibold text-slate-900">
                    {getLocalizedText(item.titleEn, item.titleBn, item.titleAr, siteLocale)}
                  </div>
                  {(item.captionEn || item.captionBn || item.captionAr) && (
                    <p className="mt-1 text-xs text-slate-600">
                      {getLocalizedText(item.captionEn, item.captionBn, item.captionAr, siteLocale)}
                    </p>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (activeRoute === 'contact') {
      const safeFb = sanitizeSafeUrl(settings.socialFacebook);
      const safeYt = sanitizeSafeUrl(settings.socialYoutube);
      const safeWeb = sanitizeSafeUrl(settings.socialWebsite);
      return (
        <div className="mx-auto max-w-5xl px-4 py-12 md:px-6">
          <div className="grid gap-8 md:grid-cols-12">
            <div className="space-y-6 md:col-span-5">
              <h1 className={`text-3xl text-slate-900 ${templateStyle.headingClass}`}>
                {BUILTIN_LABELS.contact[siteLocale]}
              </h1>
              <div className={`space-y-4 p-6 ${templateStyle.cardBg}`}>
                <div className="flex items-start gap-3 text-sm text-slate-700">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{color: primaryColor}} />
                  <span>{settings.contactAddress || tenant.address}</span>
                </div>
                <div className="flex items-center gap-3 text-sm text-slate-700">
                  <Phone className="h-4 w-4 shrink-0" style={{color: primaryColor}} />
                  <span className="font-mono-tabular">{settings.contactPhone || tenant.phone}</span>
                </div>
                <div className="flex items-center gap-3 text-sm text-slate-700">
                  <Mail className="h-4 w-4 shrink-0" style={{color: primaryColor}} />
                  <span>{settings.contactEmail || tenant.email}</span>
                </div>
                {(safeFb || safeYt || safeWeb || settings.socialWhatsapp) && (
                  <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-4 text-xs font-semibold">
                    {safeFb && (
                      <a href={safeFb} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline" style={{color: primaryColor}}>
                        Facebook <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {safeYt && (
                      <a href={safeYt} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline" style={{color: primaryColor}}>
                        YouTube <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {safeWeb && (
                      <a href={safeWeb} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline" style={{color: primaryColor}}>
                        Portal <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {settings.socialWhatsapp && (
                      <span className="text-slate-600 font-mono-tabular">
                        WhatsApp: {settings.socialWhatsapp}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <form
              onSubmit={handleInquiryFormSubmit}
              className={`space-y-4 p-6 md:col-span-7 ${templateStyle.cardBg}`}
            >
              <h2 className="text-lg font-semibold text-slate-900">
                {trPhrase('submitInquiry', {
                  en: 'Send Admission or Office Inquiry',
                  bn: 'ভর্তি বা দাপ্তরিক বার্তা পাঠান',
                  ar: 'إرسال استفسار للإدارة',
                })}
              </h2>
              {/* Honeypot anti-spam field */}
              <div className="hidden" aria-hidden="true">
                <label>
                  Website URL
                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={websiteHp}
                    onChange={(e) => setWebsiteHp(e.target.value)}
                  />
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Mobile Number *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={30}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Subject *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={140}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Message *</label>
                <textarea
                  rows={4}
                  required
                  minLength={4}
                  maxLength={1000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submittingInquiry || isPreviewMode}
                className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 ${templateStyle.buttonRadius}`}
                style={{backgroundColor: primaryColor}}
              >
                <Send className="h-4 w-4" />
                {isPreviewMode
                  ? 'Preview Mode (Submit Disabled)'
                  : submittingInquiry
                    ? 'Sending...'
                    : 'Submit Inquiry'}
              </button>
            </form>
          </div>
        </div>
      );
    }

    if (activeRoute.startsWith('page/')) {
      const slug = activeRoute.slice('page/'.length);
      const customPage: WebsitePage | undefined = visiblePages.find((p) => p.slug === slug);
      if (customPage) {
        return (
          <article className="mx-auto max-w-4xl space-y-6 px-4 py-12 md:px-6">
            <h1 className={`text-3xl text-slate-900 md:text-4xl ${templateStyle.headingClass}`}>
              {getLocalizedText(
                customPage.titleEn,
                customPage.titleBn,
                customPage.titleAr,
                siteLocale,
              )}
            </h1>
            {customPage.featuredImage && (
              <SafeImage
                src={customPage.featuredImage}
                alt={customPage.titleEn}
                className="h-72 w-full rounded-md object-cover"
              />
            )}
            <div className="whitespace-pre-line text-base leading-relaxed text-slate-700">
              {getLocalizedText(
                customPage.contentEn,
                customPage.contentBn,
                customPage.contentAr,
                siteLocale,
              )}
            </div>
          </article>
        );
      }
    }

    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center">
        <FileText className="mx-auto h-10 w-10 text-slate-400" />
        <h2 className="mt-3 text-xl font-semibold text-slate-800">Page Not Found</h2>
        <button
          type="button"
          onClick={() => navigateTo('home')}
          className="mt-4 text-sm font-semibold underline"
          style={{color: primaryColor}}
        >
          Return to Homepage
        </button>
      </div>
    );
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className={`min-h-screen flex flex-col ${templateStyle.pageBg}`}>
      {isPreviewMode && (
        <div className="bg-amber-900 px-4 py-2 text-center text-xs font-medium text-amber-50">
          Live Preview Mode — Viewing {settings.templateId.replace('_', ' ')} template ({settings.publishingMode.toUpperCase()})
        </div>
      )}

      {/* 3-Zone Header */}
      <header className={`sticky top-0 z-30 backdrop-blur-md ${templateStyle.headerBg}`}>
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 md:px-6">
          {/* Left: Brand */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex min-w-0 items-center gap-3 text-start"
          >
            <SafeImage
              src={settings.logoUrl || tenant.logoUrl}
              alt={siteTitle}
              className="h-9 w-9 shrink-0 rounded-md border border-slate-200 object-cover bg-white"
            />
            <div className="min-w-0">
              <div className={`truncate text-sm text-slate-900 sm:text-base ${templateStyle.headingClass}`}>
                {siteTitle}
              </div>
              <div className="hidden truncate text-xs text-slate-500 sm:block">
                {tenant.district || 'Bangladesh'}
              </div>
            </div>
          </button>

          {/* Center: Navigation */}
          <nav
            aria-label="Website Navigation"
            className="hidden items-center gap-5 lg:flex"
          >
            {navItems.slice(0, 7).map((item) => {
              const target =
                item.targetType === 'page' ? `page/${item.targetValue}` : item.targetValue;
              const isActive = activeRoute === target;
              if (item.targetType === 'external') {
                const safeExt = sanitizeSafeUrl(item.targetValue);
                if (!safeExt) return null;
                return (
                  <a
                    key={item.id}
                    href={safeExt}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="whitespace-nowrap text-sm font-medium text-slate-600 hover:text-slate-900"
                  >
                    {getLocalizedText(item.labelEn, item.labelBn, item.labelAr, siteLocale)}
                  </a>
                );
              }
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => navigateTo(target)}
                  className={`whitespace-nowrap border-b-2 py-1 text-sm transition ${
                    isActive
                      ? 'font-semibold text-slate-950'
                      : 'border-transparent font-medium text-slate-600 hover:text-slate-900'
                  }`}
                  style={isActive ? {borderColor: primaryColor, color: primaryColor} : undefined}
                >
                  {getLocalizedText(item.labelEn, item.labelBn, item.labelAr, siteLocale)}
                </button>
              );
            })}
          </nav>

          {/* Right: Language Switcher + Back + Mobile Hamburger */}
          <div className="flex shrink-0 items-center gap-2">
            {enabledLanguages.length > 1 && (
              <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5 text-xs">
                <Globe className="mx-1.5 hidden h-3.5 w-3.5 text-slate-400 sm:block" />
                {enabledLanguages.map((loc) => (
                  <button
                    type="button"
                    key={loc}
                    onClick={() => setSiteLocale(loc)}
                    className={`rounded-sm px-2 py-1 font-medium transition ${
                      siteLocale === loc ? 'text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                    style={siteLocale === loc ? {backgroundColor: primaryColor} : undefined}
                  >
                    {LOCALE_LABELS[loc]}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setFatwaSubmittedId(null);
                setFatwaOpen(true);
              }}
              className="hidden sm:inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Scale className="h-3.5 w-3.5" style={{color: primaryColor}} />
              {siteLocale === 'bn' ? 'দারুল ইফতা' : siteLocale === 'ar' ? 'دار الإفتاء' : 'Darul Ifta'}
            </button>

            <button
              type="button"
              onClick={() => setVerifyOpen(true)}
              className="hidden md:inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <QrCode className="h-3.5 w-3.5" style={{color: primaryColor}} />
              {siteLocale === 'bn' ? 'সনদ যাচাই' : siteLocale === 'ar' ? 'تحقق' : 'Verify'}
            </button>

            {gatewayConfig.publicDonationEnabled && (
              <button
                type="button"
                onClick={() => {
                  setDonationReceipt(null);
                  setDonateOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90"
                style={{backgroundColor: primaryColor}}
              >
                <Heart className="h-3.5 w-3.5" />
                {siteLocale === 'bn' ? 'অনলাইন দান' : siteLocale === 'ar' ? 'تبرع' : 'Donate'}
              </button>
            )}

            {onBackToDirectory && (
              <button
                type="button"
                onClick={onBackToDirectory}
                className="hidden items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:inline-flex"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Directory
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-md border border-slate-200 p-2 text-slate-700 lg:hidden"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
            <div className="flex flex-col gap-1">
              {navItems.map((item) => {
                const target =
                  item.targetType === 'page' ? `page/${item.targetValue}` : item.targetValue;
                return (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => navigateTo(target)}
                    className={`rounded-md px-3 py-2 text-start text-sm font-medium ${
                      activeRoute === target
                        ? 'bg-slate-100 text-slate-950 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {getLocalizedText(item.labelEn, item.labelBn, item.labelAr, siteLocale)}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setFatwaSubmittedId(null);
                  setFatwaOpen(true);
                }}
                className="mt-1 flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-start text-sm font-semibold text-slate-800"
              >
                <Scale className="h-4 w-4" style={{color: primaryColor}} />
                {siteLocale === 'bn' ? 'দারুল ইফতা ও ফতোয়া' : 'Darul Ifta & Fatwa'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setVerifyOpen(true);
                }}
                className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-start text-sm font-semibold text-slate-800"
              >
                <QrCode className="h-4 w-4" style={{color: primaryColor}} />
                {siteLocale === 'bn' ? 'QR সনদ ও কার্ড যাচাই' : 'Verify Certificate / ID'}
              </button>
              {onBackToDirectory && (
                <button
                  type="button"
                  onClick={onBackToDirectory}
                  className="mt-2 border-t border-slate-200 px-3 pt-3 text-start text-xs font-semibold text-slate-600"
                >
                  ← Back to MadrasaOS Directory
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">{renderRouteBody()}</main>

      {/* Online Donation Modal */}
      {donateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-4">
            <div className="no-print flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Heart className="h-4 w-4 text-emerald-700" />
                {siteLocale === 'bn' ? 'অনলাইন দান / সদকা / লিল্লাহ' : 'Donate Online'}
              </h3>
              <button
                type="button"
                onClick={() => setDonateOpen(false)}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {donationReceipt ? (
              <div className="print-container space-y-4">
                <div className="rounded-lg border-2 border-emerald-700 bg-emerald-50/40 p-4 space-y-2 text-sm">
                  <div className="text-center border-b border-emerald-200 pb-2">
                    <div className="font-bold text-slate-900">{siteTitle}</div>
                    <div className="text-xs text-emerald-800">
                      {siteLocale === 'bn' ? 'ডিজিটাল দান রসিদ' : 'Digital Donation Receipt'}
                    </div>
                  </div>
                  <div className="flex justify-between">
                    <span>রসিদ নং / Receipt:</span>
                    <strong className="tabular-nums">{donationReceipt.receiptNo}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>দাতা / Donor:</span>
                    <strong>{donationReceipt.payerName}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>খাত / Category:</span>
                    <strong className="capitalize">{donationReceipt.donationCategory}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>মাধ্যম / Gateway:</span>
                    <strong className="uppercase">{donationReceipt.gateway}</strong>
                  </div>
                  <div className="flex justify-between border-t border-emerald-200 pt-2 text-base font-bold">
                    <span>পরিমাণ / Amount:</span>
                    <span className="tabular-nums">৳{donationReceipt.amountBdt.toLocaleString()}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 text-center pt-1">
                    {donationReceipt.status === 'sandbox_completed'
                      ? 'স্যান্ডবক্স/ডেমো রসিদ — কোনো বাস্তব টাকা কাটা হয়নি।'
                      : 'অ্যাডমিন যাচাইয়ের পর চূড়ান্ত হিসাব খাতায় যুক্ত হবে।'}
                  </p>
                </div>
                <div className="no-print flex gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800"
                  >
                    <Printer className="h-4 w-4" />
                    রসিদ প্রিন্ট
                  </button>
                  <button
                    type="button"
                    onClick={() => setDonateOpen(false)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                  >
                    বন্ধ করুন
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleOnlineDonationSubmit} className="space-y-3">
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                  {gatewayConfig.instructionsBn ||
                    'স্যান্ডবক্স মোডে বাস্তব টাকা কাটা হবে না। ম্যানুয়াল মোডে পেমেন্ট করে TrxID দিন।'}
                </p>
                {/* Honeypot anti-spam field */}
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={donateHoneypot}
                  onChange={(e) => setDonateHoneypot(e.target.value)}
                  className="hidden"
                  aria-hidden="true"
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">দানের খাত</label>
                    <select
                      value={donateCategory}
                      onChange={(e) => setDonateCategory(e.target.value as DonationCategory)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="lillah">লিল্লাহ বোর্ডিং</option>
                      <option value="zakat">যাকাত তহবিল</option>
                      <option value="sadaqah">সদকা ও দান</option>
                      <option value="construction">মসজিদ/ভবন নির্মাণ</option>
                      <option value="general">সাধারণ তহবিল</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">পেমেন্ট মাধ্যম</label>
                    <select
                      value={donateGateway}
                      onChange={(e) => setDonateGateway(e.target.value as PaymentGatewayId)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {gatewayConfig.bkashEnabled && (
                        <option value="bkash">bKash {gatewayConfig.bkashMerchantNo ? `(${gatewayConfig.bkashMerchantNo})` : ''}</option>
                      )}
                      {gatewayConfig.nagadEnabled && (
                        <option value="nagad">Nagad {gatewayConfig.nagadMerchantNo ? `(${gatewayConfig.nagadMerchantNo})` : ''}</option>
                      )}
                      {gatewayConfig.rocketEnabled && (
                        <option value="rocket">Rocket {gatewayConfig.rocketMerchantNo ? `(${gatewayConfig.rocketMerchantNo})` : ''}</option>
                      )}
                      {gatewayConfig.sslcommerzEnabled && <option value="sslcommerz">SSLCommerz</option>}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">পরিমাণ (৳)</label>
                    <input
                      type="number"
                      min={10}
                      max={5000000}
                      value={donateAmount}
                      onChange={(e) => setDonateAmount(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">মোবাইল নম্বর *</label>
                    <input
                      value={donorPhone}
                      onChange={(e) => setDonorPhone(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      required
                    />
                  </div>
                </div>
                {!donorAnon && (
                  <input
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    placeholder="দাতার নাম *"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    required
                  />
                )}
                <input
                  type="email"
                  value={donorEmail}
                  onChange={(e) => setDonorEmail(e.target.value)}
                  placeholder="ইমেইল (ঐচ্ছিক)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                {gatewayConfig.mode === 'manual_verify' && (
                  <input
                    value={donateTrxId}
                    onChange={(e) => setDonateTrxId(e.target.value)}
                    placeholder="ট্রানজেকশন আইডি (TrxID) *"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    required
                  />
                )}
                <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={donorAnon}
                    onChange={(e) => setDonorAnon(e.target.checked)}
                  />
                  নাম গোপন রাখতে চাই (Anonymous)
                </label>
                <button
                  type="submit"
                  disabled={donating}
                  className="w-full rounded-lg py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
                  style={{backgroundColor: primaryColor}}
                >
                  {donating ? 'প্রসেস হচ্ছে...' : `৳${donateAmount} দান করুন`}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Stage 7: Public Darul Ifta Modal (Archive + Question Intake) */}
      {fatwaOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Scale className="h-5 w-5" style={{color: primaryColor}} />
                  দারুল ইফতা ও অনলাইন ফতোয়া
                </h3>
                <p className="text-xs text-slate-500">{siteTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setFatwaOpen(false)}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-2 border-b border-slate-200 px-5 py-2.5 bg-slate-50">
              <button
                type="button"
                onClick={() => setFatwaTab('archive')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  fatwaTab === 'archive' ? 'text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
                style={fatwaTab === 'archive' ? {backgroundColor: primaryColor} : undefined}
              >
                প্রকাশিত ফতোয়া আর্কাইভ ({publishedFatwas.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFatwaSubmittedId(null);
                  setFatwaTab('ask');
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  fatwaTab === 'ask' ? 'text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
                style={fatwaTab === 'ask' ? {backgroundColor: primaryColor} : undefined}
              >
                নতুন প্রশ্ন (ইস্তিফতা) করুন
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {fatwaTab === 'archive' ? (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={fatwaSearch}
                        onChange={(e) => setFatwaSearch(e.target.value)}
                        placeholder="বিষয়, ফতোয়া নং বা কীওয়ার্ড দিয়ে খুঁজুন..."
                        className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
                      />
                    </div>
                    <select
                      value={fatwaCatFilter}
                      onChange={(e) => setFatwaCatFilter(e.target.value as 'all' | FatwaQuestion['category'])}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="all">সব বিভাগ</option>
                      <option value="ibadat">ইবাদাত</option>
                      <option value="muamalat">মুআমালাত</option>
                      <option value="nikah_talaq">নিকাহ ও তালাক</option>
                      <option value="inheritance">মীরাস</option>
                      <option value="aqeedah">আকীদাহ</option>
                      <option value="general">সাধারণ</option>
                    </select>
                  </div>
                  {fatwaLoading ? (
                    <p className="text-sm text-slate-500 py-8 text-center">লোড হচ্ছে...</p>
                  ) : filteredPublishedFatwas.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">
                      এখনো কোনো প্রকাশিত ফতোয়া পাওয়া যায়নি।
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {filteredPublishedFatwas.map((f) => {
                        const expanded = expandedFatwaId === f.id;
                        return (
                          <div key={f.id} className="rounded-lg border border-slate-200 p-4 space-y-2">
                            <button
                              type="button"
                              onClick={() => setExpandedFatwaId(expanded ? null : f.id)}
                              className="w-full text-start"
                            >
                              <div className="flex items-center justify-between text-xs text-slate-500">
                                <span className="font-mono font-semibold">{f.fatwaNo || 'FTW'}</span>
                                <span>{f.publishedAt || ''}</span>
                              </div>
                              <h4 className="mt-1 text-sm font-bold text-slate-900">{f.questionTitle}</h4>
                            </button>
                            {expanded && (
                              <div className="pt-2 border-t border-slate-100 space-y-2 text-sm">
                                <p className="text-slate-600 whitespace-pre-wrap">
                                  <strong>প্রশ্ন:</strong> {f.questionText}
                                </p>
                                <div className="rounded-lg bg-emerald-50/70 border border-emerald-100 p-3 text-slate-800 whitespace-pre-wrap leading-relaxed">
                                  <strong>উত্তর:</strong> {f.answerText}
                                  {f.kitabReferences && (
                                    <p className="mt-2 text-xs text-emerald-900">
                                      <strong>তথ্যসূত্র:</strong> {f.kitabReferences}
                                    </p>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : fatwaSubmittedId ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-6 text-center space-y-3">
                  <ShieldCheck className="mx-auto h-10 w-10 text-emerald-700" />
                  <h4 className="text-base font-bold text-emerald-950">
                    আপনার প্রশ্নটি সফলভাবে জমা হয়েছে!
                  </h4>
                  <p className="text-xs text-emerald-800">
                    রেফারেন্স নং: <strong className="font-mono">{fatwaSubmittedId}</strong>
                    <br />
                    আমাদের মুফতি সাহেবান প্রশ্নটি পর্যালোচনা করে উত্তর প্রদান করবেন।
                  </p>
                  <button
                    type="button"
                    onClick={() => setFatwaSubmittedId(null)}
                    className="rounded-lg border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-emerald-900"
                  >
                    আরেকটি প্রশ্ন করুন
                  </button>
                </div>
              ) : (
                <form onSubmit={handleFatwaSubmit} className="space-y-3">
                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={askHoneypot}
                    onChange={(e) => setAskHoneypot(e.target.value)}
                    className="hidden"
                    aria-hidden="true"
                  />
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">বিভাগ</label>
                      <select
                        value={askCategory}
                        onChange={(e) => setAskCategory(e.target.value as FatwaQuestion['category'])}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="ibadat">ইবাদাত (নামাজ, রোজা, যাকাত)</option>
                        <option value="muamalat">মুআমালাত (লেনদেন)</option>
                        <option value="nikah_talaq">নিকাহ ও তালাক</option>
                        <option value="inheritance">মীরাস / উত্তরাধিকার</option>
                        <option value="aqeedah">আকীদাহ</option>
                        <option value="general">সাধারণ মাসআলা</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">জেলা (ঐচ্ছিক)</label>
                      <input
                        type="text"
                        value={askerDistrict}
                        onChange={(e) => setAskerDistrict(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  {!askerAnon && (
                    <div className="grid sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={askerName}
                        onChange={(e) => setAskerName(e.target.value)}
                        placeholder="আপনার নাম *"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        type="text"
                        value={askerPhone}
                        onChange={(e) => setAskerPhone(e.target.value)}
                        placeholder="মোবাইল নম্বর (ঐচ্ছিক)"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  )}
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={askerAnon}
                      onChange={(e) => setAskerAnon(e.target.checked)}
                    />
                    আমার নাম গোপন রাখুন
                  </label>
                  <input
                    type="text"
                    required
                    value={askTitle}
                    onChange={(e) => setAskTitle(e.target.value)}
                    placeholder="প্রশ্নের সংক্ষিপ্ত শিরোনাম *"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <textarea
                    rows={5}
                    required
                    value={askText}
                    onChange={(e) => setAskText(e.target.value)}
                    placeholder="আপনার বিস্তারিত প্রশ্ন লিখুন (কমপক্ষে ১০ অক্ষর) *"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={submittingFatwa}
                    className="w-full rounded-lg py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
                    style={{backgroundColor: primaryColor}}
                  >
                    {submittingFatwa ? 'জমা হচ্ছে...' : 'প্রশ্ন জমা দিন'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Stage 7: Public QR Document Verification Modal */}
      {verifyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <QrCode className="h-5 w-5" style={{color: primaryColor}} />
                সনদ ও আইডি কার্ড যাচাই
              </h3>
              <button
                type="button"
                onClick={() => setVerifyOpen(false)}
                className="rounded-lg border border-slate-200 p-1 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runVerification(verifyCodeInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={verifyCodeInput}
                onChange={(e) => setVerifyCodeInput(e.target.value.toUpperCase())}
                placeholder="যেমন: FRG-2612-AB12CD"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                required
              />
              <button
                type="submit"
                disabled={verifying}
                className="rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                style={{backgroundColor: primaryColor}}
              >
                {verifying ? '...' : 'যাচাই'}
              </button>
            </form>
            {verifySearched && !verifying && (
              verifiedDoc ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-sm">
                  <div className="flex items-center gap-2 text-emerald-900 font-bold">
                    <ShieldCheck className="h-5 w-5 text-emerald-700" />
                    সনদটি বৈধ ও আসল (Verified Authentic)
                  </div>
                  <div className="space-y-1 text-xs text-slate-800 pt-1">
                    <p><strong>যাচাই কোড:</strong> <span className="font-mono">{verifiedDoc.verificationCode}</span></p>
                    <p><strong>নাম:</strong> {verifiedDoc.subjectName}</p>
                    <p><strong>পরিচিতি/ভর্তি নং:</strong> {verifiedDoc.subjectCode}</p>
                    <p><strong>জামাত / পদবি:</strong> {verifiedDoc.jamatOrDesignation}</p>
                    {verifiedDoc.sessionLabel && <p><strong>শিক্ষাবর্ষ:</strong> {verifiedDoc.sessionLabel}</p>}
                    {verifiedDoc.resultSummary && <p><strong>ফলাফল:</strong> {verifiedDoc.resultSummary}</p>}
                    <p><strong>ইস্যু তারিখ:</strong> {verifiedDoc.issueDate}</p>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 font-medium">
                  এই কোডের কোনো বৈধ সনদ পাওয়া যায়নি অথবা এটি বাতিল (Revoked) করা হয়েছে।
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* Notice Modal */}
      {selectedNotice && activeRoute !== 'notices' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div className="text-xs text-slate-500 font-mono-tabular">
                {selectedNotice.publishDate}
              </div>
              <button
                type="button"
                onClick={() => setSelectedNotice(null)}
                className="text-slate-500 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <h3 className="mt-2 text-xl font-semibold text-slate-900">
              {getLocalizedText(
                selectedNotice.titleEn,
                selectedNotice.titleBn,
                selectedNotice.titleAr,
                siteLocale,
              )}
            </h3>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {getLocalizedText(
                selectedNotice.bodyEn,
                selectedNotice.bodyBn,
                selectedNotice.bodyAr,
                siteLocale,
              )}
            </p>
          </div>
        </div>
      )}

      {/* Gallery Lightbox Modal */}
      {lightboxItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="relative w-full max-w-3xl overflow-hidden rounded-lg bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setLightboxItem(null)}
              className="absolute top-3 right-3 z-10 rounded-full bg-white/90 p-2 text-slate-800 shadow"
              aria-label="Close lightbox"
            >
              <X className="h-4 w-4" />
            </button>
            <SafeImage
              src={lightboxItem.imageUrl}
              alt={lightboxItem.titleEn}
              className="max-h-[70vh] w-full bg-slate-950 object-contain"
            />
            <div className="p-4">
              <div className="text-xs font-medium uppercase text-slate-500">
                {lightboxItem.category}
              </div>
              <div className="mt-1 font-semibold text-slate-900">
                {getLocalizedText(
                  lightboxItem.titleEn,
                  lightboxItem.titleBn,
                  lightboxItem.titleAr,
                  siteLocale,
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-slate-900 text-slate-300">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-12 md:px-6">
          <div className="space-y-2 md:col-span-5">
            <div className="text-base font-semibold text-white">{siteTitle}</div>
            <p className="text-xs leading-relaxed text-slate-400">{footerText}</p>
          </div>
          <div className="space-y-2 text-xs md:col-span-4">
            <div className="font-semibold uppercase tracking-wider text-slate-400">
              Quick Navigation
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {navItems.slice(0, 6).map((item) => {
                const target =
                  item.targetType === 'page' ? `page/${item.targetValue}` : item.targetValue;
                return (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => navigateTo(target)}
                    className="text-start text-slate-300 hover:text-white"
                  >
                    {getLocalizedText(item.labelEn, item.labelBn, item.labelAr, siteLocale)}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-1.5 text-xs md:col-span-3">
            <div className="font-semibold uppercase tracking-wider text-slate-400">
              Office Contact
            </div>
            <div>{settings.contactPhone || tenant.phone}</div>
            <div>{settings.contactEmail || tenant.email}</div>
            <div className="text-slate-400">{settings.contactAddress || tenant.address}</div>
          </div>
        </div>
      </footer>
    </div>
  );
}
