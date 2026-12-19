import type {
  Locale,
  Tenant,
  TenantSettings,
  WebsiteNavItem,
  WebsiteSection,
  WebsiteSettings,
  WebsiteTemplate,
} from '../types/madrasa.ts';

import traditionalArchImg from '../assets/images/traditional_arch_courtyard_1797561097396.jpg';
import modernClassroomImg from '../assets/images/modern_classroom_study_1797561097865.jpg';
import quranHifzImg from '../assets/images/quran_hifz_circle_1797561097858.jpg';
import libraryManuscriptsImg from '../assets/images/madrasa_library_manuscripts_1797561098527.jpg';
import heroCampusImg from '../assets/images/madrasa_hero_campus_1797559458637.jpg';
import libraryHallImg from '../assets/images/madrasa_library_hall_1797559459028.jpg';
import crestEmblemImg from '../assets/images/madrasa_crest_emblem_1797559459654.jpg';

export const MADRASA_CURATED_IMAGES = [
  {
    id: 'traditional-arch',
    labelEn: 'Traditional Arch & Courtyard',
    labelBn: 'ঐতিহ্যবাহী খিলান ও আঙিনা',
    labelAr: 'فناء المدرسة التقليدي',
    url: traditionalArchImg,
  },
  {
    id: 'modern-classroom',
    labelEn: 'Modern Classroom Study',
    labelBn: 'আধুনিক শ্রেণিকক্ষ পাঠদান',
    labelAr: 'قاعة الدراسة الحديثة',
    url: modernClassroomImg,
  },
  {
    id: 'quran-hifz',
    labelEn: 'Hifzul Quran Halqa',
    labelBn: 'হিফজুল কুরআন হালকা',
    labelAr: 'حلقة تحفيظ القرآن الكريم',
    url: quranHifzImg,
  },
  {
    id: 'manuscript-library',
    labelEn: 'Classical Kitab Library',
    labelBn: 'কিতাবখানা ও পাঠাগার',
    labelAr: 'مكتبة المخطوطات والكتب',
    url: libraryManuscriptsImg,
  },
  {
    id: 'hero-campus',
    labelEn: 'Madrasa Campus Architecture',
    labelBn: 'মাদ্রাসা ক্যাম্পাস ভবন',
    labelAr: 'مبنى المدرسة الرئيسي',
    url: heroCampusImg,
  },
  {
    id: 'library-hall',
    labelEn: 'Darul Mutala Reading Hall',
    labelBn: 'দারুল মুতালাআ পাঠকক্ষ',
    labelAr: 'قاعة المطالعة',
    url: libraryHallImg,
  },
  {
    id: 'crest-emblem',
    labelEn: 'Institutional Crest Emblem',
    labelBn: 'প্রতিষ্ঠানের প্রতীক',
    labelAr: 'شعار المؤسسة',
    url: crestEmblemImg,
  },
] as const;

export const WEBSITE_TEMPLATES: readonly WebsiteTemplate[] = [
  {
    id: 'traditional_islamic',
    nameEn: 'Traditional Islamic Heritage',
    nameBn: 'ঐতিহ্যবাহী ইসলামি ডিজাইন',
    nameAr: 'التصميم الإسلامي التراثي',
    descriptionEn:
      'Archival warm paper tones, editorial serif headings, classical Islamic arch framing, and serene reading hierarchy tailored for historic Qawmi Jamias.',
    descriptionBn:
      'উষ্ণ কাগজের রঙ, অভিজাত সেরিফ শিরোনাম এবং ঐতিহ্যবাহী ইসলামি স্থাপত্যের ছোঁয়ায় সাজানো কওমি জামিয়ার উপযোগী ডিজাইন।',
    descriptionAr:
      'ألوان دافئة وعناوين كلاسيكية مستوحاة من العمارة الإسلامية مع تنسيق رصين يليق بالمدارس القومية العريقة.',
    defaultPrimaryColor: '#064E3B',
    defaultSecondaryColor: '#B45309',
    defaultHeaderStyle: 'classic',
    previewImageUrl: traditionalArchImg,
  },
  {
    id: 'modern_institutional',
    nameEn: 'Modern Institutional',
    nameBn: 'আধুনিক প্রাতিষ্ঠানিক ডিজাইন',
    nameAr: 'التصميم المؤسسي الحديث',
    descriptionEn:
      'Structured high-contrast institutional grid with clean academic cards, department pathways, and crisp responsive utility navigation.',
    descriptionBn:
      'আধুনিক গ্রিড লেআউট, সুস্পষ্ট বিভাগীয় পরিচিতি এবং তথ্যসমৃদ্ধ প্রাতিষ্ঠানিক ওয়েবসাইট কাঠামো।',
    descriptionAr:
      'شبكة مؤسسية منظمة وعالية التباين مع بطاقات أكاديمية واضحة وتنقل سلس عبر الأجهزة.',
    defaultPrimaryColor: '#0F172A',
    defaultSecondaryColor: '#059669',
    defaultHeaderStyle: 'centered',
    previewImageUrl: modernClassroomImg,
  },
  {
    id: 'minimal_clean',
    nameEn: 'Minimal Gallery Clean',
    nameBn: 'মিনিমাল ও পরিচ্ছন্ন ডিজাইন',
    nameAr: 'التصميم البسيط الأنيق',
    descriptionEn:
      'Airy white gallery layout with hairline dividers, balanced typography, and distraction-free focus on scholarship and notices.',
    descriptionBn:
      'হালকা ও পরিচ্ছন্ন সাদা ক্যানভাস, সূক্ষ্ম বিভাজক রেখা এবং নির্মল পাঠযোগ্যতার ওপর গুরুত্ব দেওয়া আধুনিক ডিজাইন।',
    descriptionAr:
      'مساحات بيضاء رحبة وفواصل دقيقة مع تركيز هادئ على المحتوى العلمي والإعلانات الرسمية.',
    defaultPrimaryColor: '#047857',
    defaultSecondaryColor: '#334155',
    defaultHeaderStyle: 'minimal',
    previewImageUrl: quranHifzImg,
  },
];

export function getLocalizedText(
  en: string | undefined,
  bn: string | undefined,
  ar: string | undefined,
  locale: Locale,
): string {
  const cleanEn = (en || '').trim();
  const cleanBn = (bn || '').trim();
  const cleanAr = (ar || '').trim();
  if (locale === 'bn') return cleanBn || cleanEn || cleanAr;
  if (locale === 'ar') return cleanAr || cleanEn || cleanBn;
  return cleanEn || cleanBn || cleanAr;
}

export function buildDefaultWebsiteSettings(
  tenant: Tenant,
  tenantSettings?: TenantSettings | null,
): WebsiteSettings {
  const defaultLang = tenantSettings?.defaultPublicLocale ?? 'bn';
  return {
    tenantId: tenant.id,
    templateId: 'traditional_islamic',
    siteTitleEn: tenant.nameEn,
    siteTitleBn: tenant.nameBn || tenant.nameEn,
    siteTitleAr: tenant.nameAr || tenant.nameEn,
    taglineEn:
      tenant.motto ||
      `${tenant.boardAffiliation || 'Qawmi Madrasa'} · Est. ${tenant.establishedYear || 2010}`,
    taglineBn: `ইলম, আমল ও খিদমতে খালকের বিশ্বস্ত দ্বীনি শিক্ষাপ্রতিষ্ঠান · প্রতিষ্ঠা ${tenant.establishedYear || 2010}`,
    taglineAr: `صرح علمي وتربوي على منهج أهل السنة والجماعة · تأسست ${tenant.establishedYear || 2010}`,
    logoUrl: tenant.logoUrl || crestEmblemImg,
    faviconUrl: tenant.logoUrl || crestEmblemImg,
    primaryColor: tenant.primaryColor || '#064E3B',
    secondaryColor: '#B45309',
    headerStyle: 'classic',
    footerTextEn: `© ${new Date().getFullYear()} ${tenant.nameEn}. Preserving Sacred Knowledge & Character.`,
    footerTextBn: `© ${new Date().getFullYear()} ${tenant.nameBn || tenant.nameEn}। দ্বীনি ইলম ও আদর্শ চরিত্র গঠনে নিবেদিত।`,
    footerTextAr: `© ${new Date().getFullYear()} ${tenant.nameAr || tenant.nameEn}. في خدمة العلم الشرعي والتربية.`,
    contactPhone: tenant.phone || '+880 1700-000000',
    contactEmail: tenant.email || `office@${tenant.slug}.madrasaos.com`,
    contactAddress:
      tenant.address ||
      [tenant.upazila, tenant.district, 'Bangladesh'].filter(Boolean).join(', '),
    socialFacebook: '',
    socialYoutube: '',
    socialWhatsapp: tenant.phone || '',
    socialWebsite: '',
    enabledLanguages: ['bn', 'ar', 'en'],
    defaultLanguage: defaultLang,
    featuredHeroImage: heroCampusImg,
    featuredAboutImage: libraryManuscriptsImg,
    principalName: tenant.adminContactName || 'Muhtamim Sahib',
    principalTitle: 'Muhtamim (Principal)',
    principalMessageEn:
      'Welcome to our Jamia. With unwavering dedication to the Quran, Sunnah, and classical Dars-e-Nizami scholarship, we nurture students in both sacred knowledge and moral discipline.',
    principalMessageBn:
      'আমাদের জামিয়ায় স্বাগতম। কুরআন, সুন্নাহ ও দরসে নিযামীর বিশুদ্ধ ইলম শিক্ষাদানের পাশাপাশি আদর্শ মানুষ গড়ে তোলাই আমাদের প্রধান লক্ষ্য।',
    principalMessageAr:
      'مرحباً بكم في جامعتنا الإسلامية. نسعى بعون الله إلى الجمع بين تحفيظ القرآن الكريم والتمكن في العلوم الشرعية والأخلاق الفاضلة.',
    facultyProfiles: [
      {
        name: tenant.adminContactName || 'Maulana Muhtamim Sahib',
        designation: 'Muhtamim & Shaykhul Hadith',
        department: 'Dawra-e-Hadith (Takmil)',
        qualification: 'Takmil Fil Hadith, Ifta',
      },
      {
        name: 'Maulana Nazim-e-Talimat',
        designation: 'Nazim-e-Talimat (Academic Dean)',
        department: 'Kitab Division',
        qualification: 'Dawra-e-Hadith (Befaq)',
      },
      {
        name: 'Hafez Qari Senior Ustad',
        designation: 'Head of Hifz Division',
        department: 'Hifzul Quran & Tajwid',
        qualification: 'Hifz & Sanad Qiraat',
      },
    ],
    publishingMode: 'published',
  };
}

export function buildDefaultWebsiteSections(tenant: Tenant): WebsiteSection[] {
  return [
    {
      id: 'sec-hero',
      tenantId: tenant.id,
      sectionType: 'hero',
      titleEn: tenant.nameEn,
      titleBn: tenant.nameBn || tenant.nameEn,
      titleAr: tenant.nameAr || tenant.nameEn,
      subtitleEn:
        tenant.motto || 'Authentic Islamic Scholarship, Hifzul Quran, and Character Formation.',
      subtitleBn: 'কুরআন-সুন্নাহর বিশুদ্ধ জ্ঞানার্জন ও চরিত্র গঠনের নির্ভরযোগ্য দ্বীনি মারকায।',
      subtitleAr: 'منارة للعلم الشرعي الصحيح وتحفيظ القرآن الكريم والتربية الإسلامية.',
      imageUrl: heroCampusImg,
      ctaLabelEn: 'Admission & Inquiry',
      ctaLabelBn: 'ভর্তি ও যোগাযোগ',
      ctaLabelAr: 'القبول والتواصل',
      ctaHref: 'contact',
      sortOrder: 0,
      enabled: true,
    },
    {
      id: 'sec-about',
      tenantId: tenant.id,
      sectionType: 'about',
      titleEn: 'About Our Madrasa',
      titleBn: 'আমাদের মাদ্রাসা পরিচিতি',
      titleAr: 'نبذة عن المدرسة',
      subtitleEn: `${tenant.boardAffiliation || 'Befaqul Madaris'} · Established ${tenant.establishedYear || 2010}`,
      subtitleBn: `${tenant.boardAffiliation || 'বেফাকুল মাদারিস'} · প্রতিষ্ঠা ${tenant.establishedYear || 2010}`,
      subtitleAr: `${tenant.boardAffiliation || 'وفاق المدارس'} · تأسست عام ${tenant.establishedYear || 2010}`,
      bodyEn:
        'Our institution blends traditional residential tarbiyat with structured Noorani, Hifz, and Dars-e-Nizami (Kitab) divisions under experienced Muhaddithin and Huffaz.',
      bodyBn:
        'আমাদের প্রতিষ্ঠানে নূরানি, হিফজুল কুরআন এবং কিতাব (দরসে নিযামী) বিভাগে অভিজ্ঞ উস্তাদগণের নিবিড় তত্ত্বাবধানে আবাসিক ও অনাবাসিক পাঠদান পরিচালিত হয়।',
      bodyAr:
        'تجمع مدرستنا بين التربية السكنية الأصيلة وبرامج النورانية وتحفيظ القرآن الكريم والدرس النظامي بإشراف أساتذة متخصصين.',
      imageUrl: libraryManuscriptsImg,
      ctaLabelEn: 'Read Full History',
      ctaLabelBn: 'বিস্তারিত জানুন',
      ctaLabelAr: 'اقرأ المزيد',
      ctaHref: 'about',
      sortOrder: 1,
      enabled: true,
    },
    {
      id: 'sec-principal',
      tenantId: tenant.id,
      sectionType: 'principal_message',
      titleEn: 'Message from the Muhtamim',
      titleBn: 'মুহতামিমের বাণী',
      titleAr: 'كلمة المهتمم',
      subtitleEn: 'Leadership & Spiritual Guidance',
      subtitleBn: 'দিকনির্দেশনা ও শিক্ষাদর্শন',
      subtitleAr: 'القيادة والتوجيه التربوي',
      sortOrder: 2,
      enabled: true,
    },
    {
      id: 'sec-departments',
      tenantId: tenant.id,
      sectionType: 'departments',
      titleEn: 'Academic Departments & Jamats',
      titleBn: 'শিক্ষা বিভাগ ও জামাতসমূহ',
      titleAr: 'الأقسام العلمية والصفوف',
      subtitleEn: 'Structured progression from Noorani Maktab and Hifz to Takmil.',
      subtitleBn: 'নূরানি ও হিফজ থেকে শুরু করে কিতাব বিভাগের ধারাবাহিক পাঠ্যক্রম।',
      subtitleAr: 'مسار علمي متدرج من المكتب النوراني والتحفيظ إلى التكميل.',
      ctaLabelEn: 'Explore Academics',
      ctaLabelBn: 'সকল বিভাগ দেখুন',
      ctaLabelAr: 'استعراض البرامج',
      ctaHref: 'academics',
      sortOrder: 3,
      enabled: true,
    },
    {
      id: 'sec-teachers',
      tenantId: tenant.id,
      sectionType: 'teachers',
      titleEn: 'Faculty & Administration',
      titleBn: 'উস্তাদমণ্ডলী ও পরিচালনা পর্ষদ',
      titleAr: 'هيئة التدريس والإدارة',
      subtitleEn: 'Dedicated Ulama and Huffaz mentoring our students.',
      subtitleBn: 'অভিজ্ঞ ও মুত্তাকি উলামায়ে কেরাম ও হাফেজগণের সমন্বয়ে গঠিত শিক্ষকমণ্ডলী।',
      subtitleAr: 'نخبة من العلماء والحفاظ المشرفين على تعليم الطلبة.',
      ctaLabelEn: 'View All Faculty',
      ctaLabelBn: 'সকল উস্তাদ দেখুন',
      ctaLabelAr: 'جميع الأساتذة',
      ctaHref: 'teachers',
      sortOrder: 4,
      enabled: true,
    },
    {
      id: 'sec-notices',
      tenantId: tenant.id,
      sectionType: 'notices',
      titleEn: 'Official Notice Board',
      titleBn: 'প্রাতিষ্ঠানিক নোটিশ বোর্ড',
      titleAr: 'لوحة الإعلانات الرسمية',
      subtitleEn: 'Important academic circulars, exam timetables, and admission notices.',
      subtitleBn: 'পরীক্ষার সময়সূচি, ছুটি ও ভর্তি সংক্রান্ত জরুরি বিজ্ঞপ্তিসমূহ।',
      subtitleAr: 'التعاميم الرسمية ومواعيد الاختبارات وإعلانات القبول.',
      ctaLabelEn: 'All Notices',
      ctaLabelBn: 'সকল নোটিশ',
      ctaLabelAr: 'كل الإعلانات',
      ctaHref: 'notices',
      sortOrder: 5,
      enabled: true,
    },
    {
      id: 'sec-news',
      tenantId: tenant.id,
      sectionType: 'news_events',
      titleEn: 'News, Mahfils & Events',
      titleBn: 'সংবাদ, মাহফিল ও অনুষ্ঠানমালা',
      titleAr: 'الأخبار والفعاليات والمحافل',
      subtitleEn: 'Dastarbandi ceremonies, annual waz mahfils, and campus updates.',
      subtitleBn: 'বার্ষিক দস্তারবন্দী সম্মেলন, ওয়াজ মাহফিল ও ক্যাম্পাসের সাম্প্রতিক সংবাদ।',
      subtitleAr: 'حفلات التكريم والندوات العلمية وأخبار الحرم المدرسي.',
      ctaLabelEn: 'News & Events',
      ctaLabelBn: 'সংবাদ ও অনুষ্ঠান',
      ctaLabelAr: 'الأخبار والفعاليات',
      ctaHref: 'news',
      sortOrder: 6,
      enabled: true,
    },
    {
      id: 'sec-gallery',
      tenantId: tenant.id,
      sectionType: 'gallery',
      titleEn: 'Campus Photo Gallery',
      titleBn: 'ক্যাম্পাস ফটো গ্যালারি',
      titleAr: 'معرض الصور',
      subtitleEn: 'Glimpses of Hifz halqas, Darul Mutala, and student life.',
      subtitleBn: 'হিফজুল কুরআন হালকা, কিতাবখানা ও মাদ্রাসার শিক্ষা কার্যক্রমের খণ্ডচিত্র।',
      subtitleAr: 'لقطات من حلقات التحفيظ والمكتبة والحياة الدراسية.',
      ctaLabelEn: 'Open Gallery',
      ctaLabelBn: 'গ্যালারি দেখুন',
      ctaLabelAr: 'فتح المعرض',
      ctaHref: 'gallery',
      sortOrder: 7,
      enabled: true,
    },
    {
      id: 'sec-admissions',
      tenantId: tenant.id,
      sectionType: 'admissions',
      titleEn: 'Admissions & Residential Care',
      titleBn: 'ভর্তি তথ্য ও আবাসিক ব্যবস্থা',
      titleAr: 'القبول والرعاية السكنية',
      bodyEn:
        'Guardians may inquire about residential, non-residential, and Lillah boarder admissions for the upcoming academic year.',
      bodyBn:
        'নতুন শিক্ষাবর্ষে আবাসিক, অনাবাসিক ও লিল্লাহ বোর্ডিংয়ে ভর্তির জন্য দপ্তরে সরাসরি যোগাযোগ অথবা অনলাইনে আবেদন/জিজ্ঞাসা পাঠাতে পারেন।',
      bodyAr:
        'يمكن لأولياء الأمور الاستفسار عن القبول السكني وغير السكني ورعاية الأيتام للعام الدراسي الجديد.',
      ctaLabelEn: 'Send Admission Inquiry',
      ctaLabelBn: 'ভর্তি জিজ্ঞাসা পাঠান',
      ctaLabelAr: 'إرسال استفسار القبول',
      ctaHref: 'contact',
      sortOrder: 8,
      enabled: true,
    },
    {
      id: 'sec-contact',
      tenantId: tenant.id,
      sectionType: 'contact',
      titleEn: 'Contact Madrasa Office',
      titleBn: 'মাদ্রাসা দপ্তরে যোগাযোগ',
      titleAr: 'التواصل مع إدارة المدرسة',
      subtitleEn: 'Reach our office for guardian inquiries, visits, or Lillah support.',
      subtitleBn: 'ভর্তি, ছাত্রসংক্রান্ত তথ্য বা লিল্লাহ সহায়তার জন্য যোগাযোগ করুন।',
      subtitleAr: 'تواصل معنا للاستفسارات والزيارات أو دعم الطلاب.',
      sortOrder: 9,
      enabled: true,
    },
  ];
}

export function buildDefaultWebsiteNavigation(tenant: Tenant): WebsiteNavItem[] {
  const items: Array<Omit<WebsiteNavItem, 'tenantId' | 'createdAt' | 'updatedAt'>> = [
    {id: 'nav-home', labelEn: 'Home', labelBn: 'হোম', labelAr: 'الرئيسية', targetType: 'builtin', targetValue: 'home', sortOrder: 0, visible: true},
    {id: 'nav-about', labelEn: 'About', labelBn: 'পরিচিতি', labelAr: 'عن المدرسة', targetType: 'builtin', targetValue: 'about', sortOrder: 1, visible: true},
    {id: 'nav-academics', labelEn: 'Academics', labelBn: 'শিক্ষা বিভাগ', labelAr: 'الأقسام', targetType: 'builtin', targetValue: 'academics', sortOrder: 2, visible: true},
    {id: 'nav-teachers', labelEn: 'Teachers', labelBn: 'উস্তাদমণ্ডলী', labelAr: 'الأساتذة', targetType: 'builtin', targetValue: 'teachers', sortOrder: 3, visible: true},
    {id: 'nav-notices', labelEn: 'Notices', labelBn: 'নোটিশ', labelAr: 'الإعلانات', targetType: 'builtin', targetValue: 'notices', sortOrder: 4, visible: true},
    {id: 'nav-news', labelEn: 'News & Events', labelBn: 'সংবাদ ও অনুষ্ঠান', labelAr: 'الأخبار والفعاليات', targetType: 'builtin', targetValue: 'news', sortOrder: 5, visible: true},
    {id: 'nav-gallery', labelEn: 'Gallery', labelBn: 'গ্যালারি', labelAr: 'المعرض', targetType: 'builtin', targetValue: 'gallery', sortOrder: 6, visible: true},
    {id: 'nav-contact', labelEn: 'Contact', labelBn: 'যোগাযোগ', labelAr: 'التواصل', targetType: 'builtin', targetValue: 'contact', sortOrder: 7, visible: true},
  ];
  return items.map((item) => ({...item, tenantId: tenant.id}));
}
