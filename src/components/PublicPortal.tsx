import React, {useCallback, useEffect, useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  ArrowLeft,
  BookOpen,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  Megaphone,
  Pause,
  Phone,
  Play,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext.tsx';
import {authFetch} from '../lib/firebase.ts';
import {parseJsonOrUnavailable, validateSlugLocally} from '../lib/apiClient.ts';
import {sanitizeSafeUrl} from '../lib/rbac.ts';
import {
  fetchCmsPosts,
  fetchDepartments,
  fetchJamatClasses,
  fetchPublicMadrasas,
  fetchTenantSettings,
  getLocalizedTenantName,
  provisionMadrasaTenant,
  submitPublicInquiry,
} from '../services/firestoreService.ts';
import {fetchWebsiteBundle} from '../services/cmsService.ts';
import type {
  CmsPost,
  Department,
  InstitutionType,
  JamatClass,
  Tenant,
  TenantSettings,
  WebsiteBundle,
} from '../types/madrasa.ts';
import {LanguageSwitcher, TableSkeleton} from './UIPrimitives.tsx';
import {PWAInstallButton} from './PWAInstallButton.tsx';
import {MadrasaWebsiteRenderer} from './MadrasaWebsiteRenderer.tsx';
import heroCourtyardImg from '../assets/images/hero_madrasa_courtyard_1797689168716.jpg';
import heroMosqueImg from '../assets/images/hero_madrasa_mosque_1797689171195.jpg';
import heroStudyhallImg from '../assets/images/hero_madrasa_studyhall_1797689170046.jpg';
import heroLibraryImg from '../assets/images/hero_madrasa_library_1797689168261.jpg';
import heroCampusImg from '../assets/images/madrasa_hero_campus_1797559458637.jpg';

interface PlanSpec {
  id: string;
  nameEn: string;
  nameBn: string;
  nameAr: string;
  monthlyPriceBdt: number;
  maxStudents: number;
  maxStaff: number;
  storageQuotaMb: number;
}

interface PublicPortalProps {
  fbUser: FirebaseUser | null;
  selectedMadrasaSlug: string | null;
  selectedMadrasaSubpath?: string | null;
  onSelectMadrasaSlug: (slug: string | null) => void;
  onNavigateSubpath?: (subpath: string) => void;
  onSignIn: () => void;
  onOpenConsole: (tenantId?: string) => void;
  onOpenProfile?: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const HERO_SLIDES: Array<{
  src: string;
  alt: string;
  label: {bn: string; ar: string; en: string};
}> = [
  {
    src: heroCourtyardImg,
    alt: 'Grand Qawmi madrasa arched courtyard at golden hour',
    label: {
      bn: 'মাদ্রাসা প্রাঙ্গণ ও খিলান',
      ar: 'فناء المدرسة وأروقتها',
      en: 'Madrasa Courtyard',
    },
  },
  {
    src: heroMosqueImg,
    alt: 'White and emerald madrasa campus mosque reflected at dawn',
    label: {
      bn: 'জামে মসজিদ ও প্রাঙ্গণ',
      ar: 'المسجد الجامع للمدرسة',
      en: 'Campus Mosque at Dawn',
    },
  },
  {
    src: heroStudyhallImg,
    alt: 'Sunlit madrasa study hall with wooden rehal stands on emerald carpets',
    label: {
      bn: 'দরসগাহ ও হিফজখানা',
      ar: 'قاعة الدرس والتحفيظ',
      en: 'Darsgah & Hifz Hall',
    },
  },
  {
    src: heroLibraryImg,
    alt: 'Traditional sunlit Kutubkhana library with classical Arabic kitabs',
    label: {
      bn: 'কুতুবখানা (লাইব্রেরি)',
      ar: 'دار الكتب والمكتبة',
      en: 'Kutubkhana Library',
    },
  },
  {
    src: heroCampusImg,
    alt: 'Architectural campus of a modern Qawmi Madrasa in Bangladesh',
    label: {
      bn: 'মারকায ক্যাম্পাস',
      ar: 'الحرم الأكاديمي',
      en: 'Markaz Campus',
    },
  },
];

const HERO_STRIP_META = [
  {
    bn: 'আর্কিটেকচার',
    ar: 'البنية السحابية',
    en: 'Architecture',
    statKey: 'statTenants',
  },
  {
    bn: 'বহুভাষিকতা',
    ar: 'تعدد اللغات',
    en: 'Internationalization',
    statKey: 'statLanguages',
  },
  {
    bn: 'নিরাপত্তা ও নিয়ন্ত্রণ',
    ar: 'الصلاحيات والأمان',
    en: 'Access Control',
    statKey: 'statIsolation',
  },
  {
    bn: 'হিসাব ও ভাউচার',
    ar: 'المحاسبة والسندات',
    en: 'Ledger & Vouchers',
    statKey: 'statCurrency',
  },
] as const;

export const PublicPortal: React.FC<PublicPortalProps> = ({
  fbUser,
  selectedMadrasaSlug,
  selectedMadrasaSubpath,
  onSelectMadrasaSlug,
  onNavigateSubpath,
  onSignIn,
  onOpenConsole,
  onOpenProfile,
  onNotify,
}) => {
  const {t, locale} = useI18n();
  const [madrasas, setMadrasas] = useState<Tenant[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [directorySearch, setDirectorySearch] = useState('');
  const [plans, setPlans] = useState<PlanSpec[]>([]);
  const [heroSlideIdx, setHeroSlideIdx] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

  useEffect(() => {
    if (heroPaused || selectedMadrasaSlug) return;
    const timer = window.setInterval(() => {
      setHeroSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [heroPaused, selectedMadrasaSlug]);

  // Registration form state
  const [regOpen, setRegOpen] = useState(false);
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [nameEn, setNameEn] = useState('');
  const [nameBn, setNameBn] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [slug, setSlug] = useState('');
  const [institutionType, setInstitutionType] = useState<InstitutionType>('qawmi_kitab');
  const [district, setDistrict] = useState('');
  const [upazila, setUpazila] = useState('');
  const [boardAffiliation, setBoardAffiliation] = useState('Befaqul Madarisil Arabia Bangladesh');
  const [establishedYear, setEstablishedYear] = useState('2012');
  const [contactEmail, setContactEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [motto, setMotto] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [adminContactName, setAdminContactName] = useState('');

  // Individual madrasa site state
  const [sitePosts, setSitePosts] = useState<CmsPost[]>([]);
  const [siteDepts, setSiteDepts] = useState<Department[]>([]);
  const [siteClasses, setSiteClasses] = useState<JamatClass[]>([]);
  const [siteSettings, setSiteSettings] = useState<TenantSettings | null>(null);
  const [websiteBundle, setWebsiteBundle] = useState<WebsiteBundle | null>(null);
  const [loadingSite, setLoadingSite] = useState(false);

  const loadDirectory = useCallback(async () => {
    setLoadingDirectory(true);
    try {
      const list = await fetchPublicMadrasas();
      setMadrasas(list);
    } catch {
      onNotify('error', 'Failed to load public madrasa directory.');
    } finally {
      setLoadingDirectory(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadDirectory();
    fetch('/api/plans')
      .then(async (r) => {
        const parsed = await parseJsonOrUnavailable<{plans?: PlanSpec[]}>(r);
        return parsed.available && r.ok ? parsed.data : {plans: []};
      })
      .then((data) => setPlans(data.plans || []))
      .catch(() => setPlans([]));
  }, [loadDirectory]);

  const activeMadrasa = useMemo(
    () => (selectedMadrasaSlug ? madrasas.find((m) => m.slug === selectedMadrasaSlug) ?? null : null),
    [madrasas, selectedMadrasaSlug],
  );

  useEffect(() => {
    if (!activeMadrasa) {
      setWebsiteBundle(null);
      return;
    }
    let cancelled = false;
    setLoadingSite(true);
    Promise.all([
      fetchCmsPosts(activeMadrasa.id, true),
      fetchDepartments(activeMadrasa.id),
      fetchJamatClasses(activeMadrasa.id),
      fetchTenantSettings(activeMadrasa.id),
    ])
      .then(async ([posts, depts, classes, settings]) => {
        if (cancelled) return;
        setSitePosts(posts);
        setSiteDepts(depts);
        setSiteClasses(classes);
        setSiteSettings(settings);
        const bundle = await fetchWebsiteBundle(activeMadrasa, {
          includeDrafts: false,
          tenantSettings: settings,
        });
        if (!cancelled) {
          setWebsiteBundle(bundle);
        }
      })
      .catch(() => {
        if (!cancelled) onNotify('error', 'Unable to load madrasa public details.');
      })
      .finally(() => {
        if (!cancelled) setLoadingSite(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeMadrasa, onNotify]);

  // Dynamic per-tenant SEO, OpenGraph, Canonical, and JSON-LD EducationalOrganization schema
  useEffect(() => {
    const defaultTitle = 'MadrasaOS — Qawmi Madrasa Multi-Tenant SaaS Platform';
    const defaultDesc =
      'Multi-tenant SaaS ERP, CMS, and Public Website Platform for Qawmi Madrasas in Bangladesh.';

    if (!activeMadrasa || !websiteBundle) {
      document.title = defaultTitle;
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc) metaDesc.setAttribute('content', defaultDesc);
      const existingLd = document.getElementById('madrasa-jsonld');
      if (existingLd) existingLd.remove();
      return;
    }

    const siteTitle = websiteBundle.settings.siteTitleEn || activeMadrasa.nameEn;
    const siteDesc =
      websiteBundle.settings.taglineEn ||
      activeMadrasa.motto ||
      `${siteTitle} — ${activeMadrasa.district || 'Bangladesh'}`;

    document.title = `${siteTitle} | MadrasaOS`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', siteDesc);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', siteTitle);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', siteDesc);

    const ldScriptId = 'madrasa-jsonld';
    let scriptEl = document.getElementById(ldScriptId) as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = ldScriptId;
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    const ldPayload = {
      '@context': 'https://schema.org',
      '@type': 'EducationalOrganization',
      name: siteTitle,
      description: siteDesc,
      url: `${window.location.origin}/madrasa/${activeMadrasa.slug}`,
      email: websiteBundle.settings.contactEmail || activeMadrasa.email || undefined,
      telephone: websiteBundle.settings.contactPhone || activeMadrasa.phone || undefined,
      address: {
        '@type': 'PostalAddress',
        streetAddress: websiteBundle.settings.contactAddress || activeMadrasa.address || undefined,
        addressLocality: activeMadrasa.district || 'Dhaka',
        addressCountry: 'BD',
      },
    };
    scriptEl.textContent = JSON.stringify(ldPayload);

    return () => {
      const existingLd = document.getElementById(ldScriptId);
      if (existingLd) existingLd.remove();
    };
  }, [activeMadrasa, websiteBundle]);

  const filteredMadrasas = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    if (!q) return madrasas;
    return madrasas.filter(
      (m) =>
        m.nameEn.toLowerCase().includes(q) ||
        m.nameBn.toLowerCase().includes(q) ||
        m.nameAr.toLowerCase().includes(q) ||
        m.slug.toLowerCase().includes(q) ||
        (m.district ?? '').toLowerCase().includes(q),
    );
  }, [madrasas, directorySearch]);

  const handleAutoSlug = (val: string) => {
    setNameEn(val);
    const cleaned = val
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    setSlug(cleaned);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbUser) {
      onSignIn();
      return;
    }
    if (!fbUser.emailVerified) {
      onNotify('error', 'Please verify your email address before creating a madrasa tenant.');
      return;
    }
    if (!nameEn.trim() || !nameBn.trim() || !nameAr.trim() || slug.trim().length < 3) {
      onNotify('error', 'Please complete all required madrasa names and a valid portal slug.');
      return;
    }
    if (logoUrl.trim() && !sanitizeSafeUrl(logoUrl)) {
      onNotify('error', 'Logo URL must start with https:// (or leave blank for default crest).');
      return;
    }

    setRegSubmitting(true);
    try {
      let validatedSlug = '';
      try {
        const validateRes = await authFetch('/api/tenants/validate-slug', {
          method: 'POST',
          body: JSON.stringify({slug}),
        });
        const parsed = await parseJsonOrUnavailable<{valid?: boolean; slug?: string; error?: string}>(
          validateRes,
        );
        if (parsed.available) {
          if (!validateRes.ok || !parsed.data.valid || !parsed.data.slug) {
            onNotify('error', parsed.data.error || 'Invalid portal slug.');
            setRegSubmitting(false);
            return;
          }
          validatedSlug = parsed.data.slug;
        } else {
          const localCheck = validateSlugLocally(slug);
          if (!localCheck.valid || !localCheck.slug) {
            onNotify('error', localCheck.error || 'Invalid portal slug.');
            setRegSubmitting(false);
            return;
          }
          validatedSlug = localCheck.slug;
        }
      } catch {
        const localCheck = validateSlugLocally(slug);
        if (!localCheck.valid || !localCheck.slug) {
          onNotify('error', localCheck.error || 'Invalid portal slug.');
          setRegSubmitting(false);
          return;
        }
        validatedSlug = localCheck.slug;
      }

      if (madrasas.some((m) => m.slug === validatedSlug)) {
        onNotify('error', 'This portal slug is already in use by another madrasa.');
        setRegSubmitting(false);
        return;
      }

      const created = await provisionMadrasaTenant({
        fbUser,
        nameEn,
        nameBn,
        nameAr,
        slug: validatedSlug,
        institutionType,
        district: district || 'Dhaka',
        upazila,
        boardAffiliation,
        establishedYear: Number(establishedYear) || 2024,
        email: contactEmail || fbUser.email || '',
        phone: phone || '+880',
        address: address || district || 'Bangladesh',
        motto: motto || 'Ilm, Taqwa, and Khidmat-e-Khalq',
        logoUrl: logoUrl.trim() || undefined,
        customDomain: customDomain.trim() || undefined,
        adminContactName: adminContactName.trim() || undefined,
        defaultLocale: locale,
      });

      onNotify('success', `${created.nameEn} workspace created with isolated tenant ID.`);
      setRegOpen(false);
      await loadDirectory();
      onOpenConsole(created.id);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to provision madrasa.');
    } finally {
      setRegSubmitting(false);
    }
  };

  const handleValidatedInquirySubmit = async (input: {
    senderName: string;
    phone: string;
    subject: string;
    message: string;
    website_hp: string;
  }) => {
    if (!activeMadrasa) return;
    if (input.website_hp && input.website_hp.trim().length > 0) {
      throw new Error('Invalid submission.');
    }
    try {
      const valRes = await fetch(`/api/public/tenants/${activeMadrasa.id}/validate-inquiry`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(input),
      });
      const parsed = await parseJsonOrUnavailable<{
        valid?: boolean;
        error?: string;
        sanitized?: {
          senderName: string;
          phone: string;
          subject: string;
          message: string;
        };
      }>(valRes);
      if (parsed.available) {
        if (!valRes.ok || !parsed.data.valid || !parsed.data.sanitized) {
          throw new Error(parsed.data.error || 'Please check your inquiry fields and try again.');
        }
        await submitPublicInquiry(activeMadrasa.id, parsed.data.sanitized);
        return;
      }
    } catch (err) {
      if (err instanceof Error && !err.message.includes('Failed to fetch')) {
        throw err;
      }
    }
    if (!input.senderName.trim() || !input.phone.trim() || input.message.trim().length < 5) {
      throw new Error('Please check your inquiry fields and try again.');
    }
    await submitPublicInquiry(activeMadrasa.id, {
      senderName: input.senderName.trim().slice(0, 120),
      phone: input.phone.trim().slice(0, 30),
      subject: input.subject.trim().slice(0, 160),
      message: input.message.trim().slice(0, 2000),
    });
  };

  // =========================================================================
  // View 1: Independent Madrasa Public Website (3 Responsive Templates)
  // =========================================================================
  if (selectedMadrasaSlug) {
    if (loadingDirectory || (activeMadrasa && (loadingSite || !websiteBundle))) {
      return (
        <div className="min-h-screen bg-slate-50 p-8">
          <div className="max-w-6xl mx-auto">
            <TableSkeleton rows={5} />
          </div>
        </div>
      );
    }

    if (!activeMadrasa || !websiteBundle) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-8 text-center">
            <Building2 className="h-10 w-10 text-emerald-800 mx-auto" />
            <h2 className="mt-4 text-lg font-semibold text-slate-900">Madrasa Portal Not Found</h2>
            <p className="mt-2 text-sm text-slate-600">
              No active public website matched the slug &quot;{selectedMadrasaSlug}&quot;.
            </p>
            <button
              type="button"
              onClick={() => onSelectMadrasaSlug(null)}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{t('backToDirectory')}</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <MadrasaWebsiteRenderer
        tenant={activeMadrasa}
        bundle={websiteBundle}
        departments={siteDepts}
        classes={siteClasses}
        tenantSettings={siteSettings}
        legacyPosts={sitePosts}
        initialPage={selectedMadrasaSubpath || 'home'}
        onBackToDirectory={() => onSelectMadrasaSlug(null)}
        onNavigateSubpath={onNavigateSubpath}
        onSubmitInquiry={handleValidatedInquirySubmit}
        onNotify={(msg, type) => onNotify(type, msg)}
      />
    );
  }

  // =========================================================================
  // View 2: Platform Landing + Public Madrasa Directory + Onboarding
  // =========================================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-emerald-950 whitespace-nowrap shrink-0"
          >
            {t('brandName')}
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#directory" className="hover:text-slate-900 whitespace-nowrap shrink-0">
              {t('navDirectory')}
            </a>
            <a href="#architecture" className="hover:text-slate-900 whitespace-nowrap shrink-0">
              {t('navCapabilities')}
            </a>
            <a href="#plans" className="hover:text-slate-900 whitespace-nowrap shrink-0">
              {t('navPlans')}
            </a>
            <button
              type="button"
              onClick={() => (fbUser ? onOpenConsole() : onSignIn())}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              {t('navConsole')}
            </button>
          </nav>

          <div className="shrink-0">
            {fbUser ? (
              <button
                type="button"
                onClick={() => onOpenConsole()}
                className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
              >
                {t('navConsole')}
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
              >
                {t('signInAccount')}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Utility Toolbar Below Header (Language Switcher, Profile & PWA Install) */}
      <div className="border-b border-slate-200 bg-white/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600">{t('heroKicker')}</p>
          <div className="flex items-center gap-3">
            {fbUser && onOpenProfile && (
              <button
                type="button"
                onClick={onOpenProfile}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t('userProfile')}
              </button>
            )}
            <PWAInstallButton />
            <LanguageSwitcher />
          </div>
        </div>
      </div>

      <main id="top" className="flex-1">
        {/* Full-Bleed Animated Islamic Hero Section */}
        <section className="relative overflow-hidden bg-[#022C22] text-white">
          {/* Animated Crossfading Madrasa Background Slides */}
          <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
            {HERO_SLIDES.map((slide, idx) => {
              const isActive = idx === heroSlideIdx;
              return (
                <div
                  key={slide.src}
                  className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${
                    isActive ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  <img
                    src={slide.src}
                    alt={slide.alt}
                    referrerPolicy="no-referrer"
                    className={`h-full w-full object-cover ${isActive && !heroPaused ? 'hero-ken-burns' : ''}`}
                  />
                </div>
              );
            })}
            {/* Deep Emerald + Warm Vignette Scrim for Crisp WCAG AA Contrast */}
            <div className="absolute inset-0 bg-gradient-to-b from-[#022C22]/85 via-[#04362B]/72 to-[#022C22]/92" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(217,119,6,0.14),transparent_58%)]" />
            {/* Subtle Islamic 8-Point Star Geometric Lattice */}
            <svg
              className="absolute inset-0 h-full w-full opacity-[0.065] pointer-events-none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <pattern
                  id="madrasa-islamic-grid"
                  width="64"
                  height="64"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M32 4 L40 24 L60 32 L40 40 L32 60 L24 40 L4 32 L24 24 Z"
                    fill="none"
                    stroke="#F5D08A"
                    strokeWidth="0.8"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r="11"
                    fill="none"
                    stroke="#F5D08A"
                    strokeWidth="0.6"
                  />
                  <rect
                    x="22"
                    y="22"
                    width="20"
                    height="20"
                    transform="rotate(45 32 32)"
                    fill="none"
                    stroke="#F5D08A"
                    strokeWidth="0.5"
                  />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#madrasa-islamic-grid)" />
            </svg>
          </div>

          {/* Foreground Content */}
          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-14 lg:pt-24 lg:pb-20">
            <div className="mx-auto max-w-4xl text-center">
              {/* Respectful Arabic Bismillah with Subtle Gold Hairlines */}
              <div className="flex items-center justify-center gap-4 mb-5">
                <span className="h-px w-10 sm:w-20 bg-gradient-to-r from-transparent to-[#F5D08A]/70" aria-hidden="true" />
                <p
                  className="text-lg sm:text-xl md:text-2xl font-medium text-[#F5D08A] tracking-wide"
                  dir="rtl"
                  style={{fontFamily: "'Noto Naskh Arabic', serif"}}
                >
                  بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
                </p>
                <span className="h-px w-10 sm:w-20 bg-gradient-to-l from-transparent to-[#F5D08A]/70" aria-hidden="true" />
              </div>

              <p className="text-xs sm:text-sm font-medium text-emerald-100/90 tracking-wide mb-3">
                {t('heroKicker')}
              </p>

              <h1
                className="text-3xl sm:text-5xl lg:text-[54px] font-bold tracking-tight text-white leading-[1.18] text-balance"
                style={{textShadow: '0 2px 24px rgba(0, 0, 0, 0.35)'}}
              >
                {t('heroTitle')}
              </h1>

              <p className="mt-5 mx-auto text-base sm:text-lg text-emerald-50/90 leading-relaxed max-w-2xl">
                {t('heroSubtitle')}
              </p>

              <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setRegOpen(true);
                    document.getElementById('register-madrasa')?.scrollIntoView({behavior: 'smooth'});
                  }}
                  className="rounded-lg bg-[#D97706] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-black/25 hover:bg-[#B45309] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5D08A]"
                >
                  {t('heroPrimaryCta')}
                </button>
                <a
                  href="#directory"
                  className="rounded-lg border border-white/35 bg-white/10 backdrop-blur-sm px-6 py-3.5 text-sm font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                  {t('heroSecondaryCta')}
                </a>
              </div>
            </div>

            {/* Slideshow Scene Caption & Controls */}
            <div className="mt-12 lg:mt-16 pt-5 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-4">
              <p className="text-xs sm:text-sm text-emerald-100/90 font-medium">
                <span className="text-[#F5D08A] tabular-nums">
                  {String(heroSlideIdx + 1).padStart(2, '0')} / {String(HERO_SLIDES.length).padStart(2, '0')}
                </span>
                <span className="mx-2 text-white/40" aria-hidden="true">·</span>
                <span>{HERO_SLIDES[heroSlideIdx].label[locale]}</span>
              </p>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 mr-2">
                  {HERO_SLIDES.map((slide, idx) => (
                    <button
                      key={slide.src}
                      type="button"
                      onClick={() => setHeroSlideIdx(idx)}
                      aria-label={slide.label[locale]}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        idx === heroSlideIdx ? 'w-7 bg-[#F5D08A]' : 'w-2 bg-white/40 hover:bg-white/70'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setHeroSlideIdx((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)
                  }
                  aria-label="Previous madrasa photo"
                  className="rounded-md border border-white/25 bg-white/10 p-1.5 text-white hover:bg-white/20 transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setHeroPaused((p) => !p)}
                  aria-label={heroPaused ? 'Play slideshow' : 'Pause slideshow'}
                  className="rounded-md border border-white/25 bg-white/10 p-1.5 text-white hover:bg-white/20 transition-colors"
                >
                  {heroPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setHeroSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length)}
                  aria-label="Next madrasa photo"
                  className="rounded-md border border-white/25 bg-white/10 p-1.5 text-white hover:bg-white/20 transition-colors"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
          {/* Fine Gold Islamic Bottom Border */}
          <div className="h-1 w-full bg-gradient-to-r from-[#064E3B] via-[#D97706] to-[#064E3B]" aria-hidden="true" />
        </section>

        {/* 4-Column Capability Strip Directly Below Hero */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-6 relative z-20 pb-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {HERO_STRIP_META.map((item) => (
              <div
                key={item.statKey}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <p className="text-xs font-medium text-emerald-800">{item[locale]}</p>
                <p className="mt-1 text-base font-semibold text-slate-900">{t(item.statKey)}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Registered Public Madrasas Directory */}
        <section id="directory" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 border-t border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">{t('directoryTitle')}</h2>
              <p className="mt-1.5 text-sm text-slate-600">{t('directorySubtitle')}</p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="h-4 w-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={directorySearch}
                onChange={(e) => setDirectorySearch(e.target.value)}
                placeholder={t('searchPlaceholder')}
                className="w-full rounded-lg border border-slate-300 bg-white ps-9 pe-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-8">
            {loadingDirectory ? (
              <TableSkeleton rows={4} />
            ) : filteredMadrasas.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
                <Building2 className="h-10 w-10 text-slate-400 mx-auto" />
                <p className="mt-3 text-sm text-slate-600">{t('directoryEmpty')}</p>
                <button
                  type="button"
                  onClick={() => setRegOpen(true)}
                  className="mt-4 rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  {t('heroPrimaryCta')}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredMadrasas.map((m) => (
                  <article
                    key={m.id}
                    className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between"
                  >
                    <div>
                      <p className="text-xs text-slate-500">
                        <span>{m.district || 'Bangladesh'}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="tabular-nums">Est. {m.establishedYear || 2024}</span>
                      </p>
                      <h3 className="mt-2 text-lg font-semibold text-slate-900">
                        {getLocalizedTenantName(m, locale)}
                      </h3>
                      <p className="mt-1 text-xs font-mono text-slate-500">/madrasa/{m.slug}</p>
                      <p className="mt-3 text-sm text-slate-600 line-clamp-2">
                        {m.motto || m.boardAffiliation || 'Qawmi Madrasa'}
                      </p>
                    </div>

                    <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onSelectMadrasaSlug(m.slug)}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-900 hover:underline"
                      >
                        <span>{t('visitPublicSite')}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                      {fbUser && m.ownerUid === fbUser.uid && (
                        <button
                          type="button"
                          onClick={() => onOpenConsole(m.id)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900"
                        >
                          {t('openWorkspace')}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Register New Madrasa Section */}
        <section id="register-madrasa" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 border-t border-slate-200">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">{t('registerMadrasaTitle')}</h2>
                <p className="mt-1 text-sm text-slate-600">{t('registerMadrasaDesc')}</p>
              </div>
              {!regOpen && (
                <button
                  type="button"
                  onClick={() => setRegOpen(true)}
                  className="rounded-lg bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
                >
                  {t('heroPrimaryCta')}
                </button>
              )}
            </div>

            {regOpen && (
              <form onSubmit={handleRegisterSubmit} className="mt-6 pt-6 border-t border-slate-100 space-y-5">
                {!fbUser && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-amber-950">
                      Sign in with Email or Google to link your Muhtamim administrator account to the new madrasa tenant.
                    </p>
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      {t('signInAccount')}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('madrasaNameEn')} *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={160}
                      value={nameEn}
                      onChange={(e) => handleAutoSlug(e.target.value)}
                      placeholder="Jamia Arabia Darul Ulum"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('madrasaNameBn')} *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={160}
                      value={nameBn}
                      onChange={(e) => setNameBn(e.target.value)}
                      placeholder="জামিয়া আরাবিয়া দারুল উলূম"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('madrasaNameAr')} *
                    </label>
                    <input
                      type="text"
                      required
                      dir="rtl"
                      minLength={2}
                      maxLength={160}
                      value={nameAr}
                      onChange={(e) => setNameAr(e.target.value)}
                      placeholder="الجامعة العربية دار العلوم"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('slugLabel')} *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={64}
                      pattern="^[a-z0-9\-]+$"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value.toLowerCase())}
                      placeholder="rahmania"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-800 focus:outline-none"
                    />
                    {slug && (
                      <p className="mt-1 text-[11px] font-mono text-emerald-800">
                        /madrasa/{slug} · {slug}.madrasaos.com
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('institutionTypeLabel')}
                    </label>
                    <select
                      value={institutionType}
                      onChange={(e) => setInstitutionType(e.target.value as InstitutionType)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    >
                      <option value="qawmi_kitab">Qawmi Kitab (Dars-e-Nizami)</option>
                      <option value="hifz_noorani">Hifz & Noorani Madrasa</option>
                      <option value="mohila_madrasa">Mohila Madrasa</option>
                      <option value="darul_ifta">Darul Ifta & Takhasus</option>
                      <option value="maktab">Maktab / Forkania</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('districtLabel')}
                    </label>
                    <input
                      type="text"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="Dhaka / Chattogram / Sylhet"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('upazilaLabel')}
                    </label>
                    <input
                      type="text"
                      value={upazila}
                      onChange={(e) => setUpazila(e.target.value)}
                      placeholder="Mohammadpur / Hathazari"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('boardLabel')}
                    </label>
                    <input
                      type="text"
                      value={boardAffiliation}
                      onChange={(e) => setBoardAffiliation(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('establishedLabel')}
                    </label>
                    <input
                      type="number"
                      min={1850}
                      max={2030}
                      value={establishedYear}
                      onChange={(e) => setEstablishedYear(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Initial Muhtamim / Admin Name
                    </label>
                    <input
                      type="text"
                      value={adminContactName}
                      onChange={(e) => setAdminContactName(e.target.value)}
                      placeholder={fbUser?.displayName || 'Maulana Muhammad Yusuf'}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Institution Email
                    </label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder={fbUser?.email || 'office@madrasa.org'}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+880 1XXX-XXXXXX"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Full campus address"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('logoUrlLabel')}
                    </label>
                    <input
                      type="url"
                      value={logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('customDomainLabel')}
                    </label>
                    <input
                      type="text"
                      value={customDomain}
                      onChange={(e) => setCustomDomain(e.target.value)}
                      placeholder="www.rahmaniamadrasa.com"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Motto</label>
                  <input
                    type="text"
                    value={motto}
                    onChange={(e) => setMotto(e.target.value)}
                    placeholder="Ilm, Amal, and Khidmat"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setRegOpen(false)}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={regSubmitting}
                    className="rounded-lg bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {regSubmitting ? t('loading') : t('createMadrasaBtn')}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* Architecture & Multi-Tenant Pillars */}
        <section id="architecture" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 border-t border-slate-200">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Core Multi-Tenant SaaS Capabilities
          </h2>
          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <ShieldCheck className="h-5 w-5 text-emerald-800" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">
                01. Strict Tenant Data Isolation
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Every madrasa operates inside a verified tenant boundary with role-checked membership records, immutable audit logs, and zero cross-tenant data leakage.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <BookOpen className="h-5 w-5 text-emerald-800" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">
                02. Qawmi Academic & Finance ERP
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Structured for Noorani, Hifz, Kitab, and Ifta departments alongside Lillah, Zakat, Sadaqah, and institutional expense ledgers in BDT.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <Globe className="h-5 w-5 text-emerald-800" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">
                03. Dedicated Public Portal & CMS
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Each registered madrasa immediately receives a public notice board, news & events stream, academic prospectus, and admission inquiry form in Bangla, Arabic, and English.
              </p>
            </div>
          </div>
        </section>

        {/* Subscription Architecture Section */}
        <section id="plans" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 border-t border-slate-200">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Subscription Tiers</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Designed to remain accessible for rural and urban Qawmi Madrasas across Bangladesh.
          </p>
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {plans.map((plan) => (
              <div key={plan.id} className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {plan.id === 'free'
                      ? 'For emerging maktabs & madrasas'
                      : plan.id === 'basic'
                        ? 'For growing Noorani & Hifz madrasas'
                        : plan.id === 'standard'
                          ? 'For established residential jamias'
                          : 'For multi-branch markaz institutions'}
                  </p>
                  <h3 className="mt-1.5 text-lg font-semibold text-slate-900">
                    {locale === 'bn' ? plan.nameBn : locale === 'ar' ? plan.nameAr : plan.nameEn}
                  </h3>
                  <p className="mt-3 text-2xl font-bold text-slate-900 font-mono-tabular">
                    ৳{plan.monthlyPriceBdt.toLocaleString()}
                    <span className="text-xs font-normal text-slate-500"> / month</span>
                  </p>
                  <dl className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-600">
                    <div className="flex justify-between">
                      <dt>Student Capacity</dt>
                      <dd className="font-mono-tabular font-medium text-slate-900">{plan.maxStudents}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Staff & Ustads</dt>
                      <dd className="font-mono-tabular font-medium text-slate-900">{plan.maxStaff}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Document Storage</dt>
                      <dd className="font-mono-tabular font-medium text-slate-900">{plan.storageQuotaMb} MB</dd>
                    </div>
                  </dl>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>MadrasaOS · Multi-Tenant Qawmi Madrasa SaaS Platform</span>
          <span>my-madrasa-os-bd</span>
        </div>
      </footer>
    </div>
  );
};
