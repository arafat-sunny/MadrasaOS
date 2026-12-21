import React, {lazy, Suspense, useCallback, useEffect, useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  Activity,
  BarChart3,
  BedDouble,
  BellRing,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Coins,
  CreditCard,
  ExternalLink,
  FileBadge2,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Library,
  Menu,
  Plus,
  Scale,
  Search,
  Settings,
  Shield,
  Sliders,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext.tsx';
import {emitAuthSecurityEvent, requestPasswordReset} from '../lib/firebase.ts';
import {
  hasMembershipPermission,
  PRESET_CUSTOM_ROLES,
  RBAC_ACTIONS,
  RBAC_DEFAULT_PERMISSIONS,
  RBAC_MODULES,
  ROLE_CATEGORY_LABELS,
  sanitizeSafeImageUrl,
} from '../lib/rbac.ts';
import {
  addTenantMember,
  createCustomRole,
  deleteCustomRole,
  fetchCmsPosts,
  fetchCustomRoles,
  fetchDepartments,
  fetchFinance,
  fetchInquiries,
  fetchJamatClasses,
  fetchStudents,
  fetchTeachers,
  fetchTenantAuditLogs,
  fetchTenantMembers,
  fetchTenantSettings,
  getLocalizedTenantName,
  logTenantAudit,
  removeTenantMember,
  saveTenantSettings,
  updateMadrasaProfile,
  updateTenantMemberRole,
} from '../services/firestoreService.ts';
import {ImageUploadField} from './ImageUploadField.tsx';
import {
  fetchAcademicCalendar,
  fetchAcademicSections,
  fetchAcademicTerms,
  fetchAcademicYears,
  fetchAdmissions,
  fetchClassRoutines,
  fetchClassSubjects,
  fetchExamMarks,
  fetchExaminations,
  fetchGradingScales,
  fetchStaffAttendance,
  fetchStudentAttendance,
  fetchSubjects,
  fetchSyllabuses,
} from '../services/erpService.ts';
import {
  ensureDefaultFinanceSetup,
  fetchDonations,
  fetchFeePayments,
  fetchFeeStructures,
  fetchFinanceAccounts,
  fetchFinanceCategories,
  fetchFinanceTransfers,
  fetchPayrollRecords,
  fetchSalaryStructures,
  fetchStudentFees,
  fetchTenantNotifications,
} from '../services/financeService.ts';
import {
  defaultPaymentGatewayConfig,
  getAutomationSettings,
  getPaymentGatewayConfig,
  listCommunicationLogs,
  listHifzEvaluations,
  listHifzLogs,
  listHostelAllocations,
  listHostelRooms,
  listMessExpenses,
  listMessMealLogs,
  listOnlinePayments,
  listWebsiteNotices,
} from '../services/stage6Service.ts';
import {
  listAlumniEvents,
  listAlumniRecords,
  listFatwaQuestions,
  listIssuedDocuments,
  listLibraryBooks,
  listLibraryIssues,
  listMadrasaBranches,
} from '../services/stage7Service.ts';
import type {
  AcademicCalendarEvent,
  AcademicSection,
  AcademicTerm,
  AcademicYear,
  AdmissionApplication,
  AuditLog,
  AutomationSettings,
  ClassRoutineSlot,
  ClassSubject,
  CmsPost,
  CommunicationLog,
  CustomRole,
  Department,
  DonationRecord,
  ExamMarkEntry,
  Examination,
  FeePayment,
  FeeStructure,
  FinanceAccount,
  FinanceCategory,
  FinanceTransaction,
  FinanceTransfer,
  GradingScale,
  HifzDailyLog,
  HifzEvaluation,
  HostelAllocation,
  HostelRoom,
  InstitutionType,
  JamatClass,
  Locale,
  MessExpense,
  AlumniEvent,
  AlumniRecord,
  FatwaQuestion,
  IssuedDocument,
  LibraryBook,
  LibraryIssue,
  MadrasaBranch,
  MessMealLog,
  OnlinePaymentRecord,
  PaymentGatewayConfig,
  PayrollRecord,
  PublicInquiry,
  RbacAction,
  RbacModule,
  RoleKey,
  SalaryStructure,
  StaffAttendance,
  Student,
  StudentAttendance,
  StudentFeeInvoice,
  Subject,
  Syllabus,
  Teacher,
  Tenant,
  TenantMembership,
  TenantNotification,
  TenantSettings,
  WebsiteNotice,
} from '../types/madrasa.ts';
import {
  ConfirmDialog,
  ErrorBanner,
  LanguageSwitcher,
  TableSkeleton,
} from './UIPrimitives.tsx';
import {PWAInstallButton} from './PWAInstallButton.tsx';
import {NotificationCenter} from './NotificationCenter.tsx';
import {RoleDashboards} from './erp/RoleDashboards.tsx';

const CmsBuilderStudio = lazy(() =>
  import('./CmsBuilderStudio.tsx').then((m) => ({default: m.CmsBuilderStudio})),
);
const AcademicsStudio = lazy(() =>
  import('./erp/AcademicsStudio.tsx').then((m) => ({default: m.AcademicsStudio})),
);
const AdmissionsManager = lazy(() =>
  import('./erp/AdmissionsManager.tsx').then((m) => ({default: m.AdmissionsManager})),
);
const StudentsManager = lazy(() =>
  import('./erp/StudentsManager.tsx').then((m) => ({default: m.StudentsManager})),
);
const TeachersManager = lazy(() =>
  import('./erp/TeachersManager.tsx').then((m) => ({default: m.TeachersManager})),
);
const AttendanceManager = lazy(() =>
  import('./erp/AttendanceManager.tsx').then((m) => ({default: m.AttendanceManager})),
);
const ExamsResultsManager = lazy(() =>
  import('./erp/ExamsResultsManager.tsx').then((m) => ({default: m.ExamsResultsManager})),
);
const TimetableCalendarPanel = lazy(() =>
  import('./erp/TimetableCalendarPanel.tsx').then((m) => ({default: m.TimetableCalendarPanel})),
);
const FinanceSuiteManager = lazy(() =>
  import('./erp/FinanceSuiteManager.tsx').then((m) => ({default: m.FinanceSuiteManager})),
);
const ErpReportsCenter = lazy(() =>
  import('./erp/ErpReportsCenter.tsx').then((m) => ({default: m.ErpReportsCenter})),
);
const HifzTrackerManager = lazy(() =>
  import('./erp/HifzTrackerManager.tsx').then((m) => ({default: m.HifzTrackerManager})),
);
const HostelMessManager = lazy(() =>
  import('./erp/HostelMessManager.tsx').then((m) => ({default: m.HostelMessManager})),
);
const AutomationManager = lazy(() =>
  import('./erp/AutomationManager.tsx').then((m) => ({default: m.AutomationManager})),
);
const OnlinePaymentsManager = lazy(() =>
  import('./erp/OnlinePaymentsManager.tsx').then((m) => ({default: m.OnlinePaymentsManager})),
);
const GuardianStudentPortal = lazy(() =>
  import('./GuardianStudentPortal.tsx').then((m) => ({default: m.GuardianStudentPortal})),
);
const DocumentGeneratorManager = lazy(() =>
  import('./erp/DocumentGeneratorManager.tsx').then((m) => ({default: m.DocumentGeneratorManager})),
);
const LibraryManager = lazy(() =>
  import('./erp/LibraryManager.tsx').then((m) => ({default: m.LibraryManager})),
);
const DarulIftaManager = lazy(() =>
  import('./erp/DarulIftaManager.tsx').then((m) => ({default: m.DarulIftaManager})),
);
const AlumniBranchesManager = lazy(() =>
  import('./erp/AlumniBranchesManager.tsx').then((m) => ({default: m.AlumniBranchesManager})),
);

type ErpTab =
  | 'dashboard'
  | 'profile'
  | 'users'
  | 'academics'
  | 'hifz'
  | 'hostel'
  | 'admissions'
  | 'students'
  | 'teachers'
  | 'attendance'
  | 'exams'
  | 'timetable'
  | 'calendar'
  | 'documents'
  | 'library'
  | 'darul_ifta'
  | 'alumni_branches'
  | 'finance'
  | 'online_payments'
  | 'automation'
  | 'portal'
  | 'cms'
  | 'reports'
  | 'settings';

interface MadrasaAdminProps {
  fbUser: FirebaseUser;
  isPlatformAdmin: boolean;
  tenants: Tenant[];
  memberships: TenantMembership[];
  activeTenant: Tenant | null;
  onSelectTenant: (tenantId: string) => void;
  onRefreshTenants: () => Promise<void>;
  onOpenPlatformAdmin: () => void;
  onOpenProfile?: () => void;
  onVisitPublicSite: (slug: string) => void;
  onBackToPublicHome: () => void;
  onSignOut: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const MadrasaAdmin: React.FC<MadrasaAdminProps> = ({
  fbUser,
  isPlatformAdmin,
  tenants,
  memberships,
  activeTenant,
  onSelectTenant,
  onRefreshTenants,
  onOpenPlatformAdmin,
  onOpenProfile,
  onVisitPublicSite,
  onBackToPublicHome,
  onSignOut,
  onNotify,
}) => {
  const {t, locale} = useI18n();
  const [activeTab, setActiveTab] = useState<ErpTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tenant-scoped state
  const [members, setMembers] = useState<TenantMembership[]>([]);
  const [customRoles, setCustomRoles] = useState<CustomRole[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [classes, setClasses] = useState<JamatClass[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [academicTerms, setAcademicTerms] = useState<AcademicTerm[]>([]);
  const [sections, setSections] = useState<AcademicSection[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classSubjects, setClassSubjects] = useState<ClassSubject[]>([]);
  const [syllabuses, setSyllabuses] = useState<Syllabus[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [studentAttendance, setStudentAttendance] = useState<StudentAttendance[]>([]);
  const [staffAttendance, setStaffAttendance] = useState<StaffAttendance[]>([]);
  const [gradingScales, setGradingScales] = useState<GradingScale[]>([]);
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [examMarks, setExamMarks] = useState<ExamMarkEntry[]>([]);
  const [routines, setRoutines] = useState<ClassRoutineSlot[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<AcademicCalendarEvent[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionApplication[]>([]);
  const [finance, setFinance] = useState<FinanceTransaction[]>([]);
  const [financeCategories, setFinanceCategories] = useState<FinanceCategory[]>([]);
  const [financeAccounts, setFinanceAccounts] = useState<FinanceAccount[]>([]);
  const [financeTransfers, setFinanceTransfers] = useState<FinanceTransfer[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [studentFees, setStudentFees] = useState<StudentFeeInvoice[]>([]);
  const [feePayments, setFeePayments] = useState<FeePayment[]>([]);
  const [donations, setDonations] = useState<DonationRecord[]>([]);
  const [salaryStructures, setSalaryStructures] = useState<SalaryStructure[]>([]);
  const [payrollRecords, setPayrollRecords] = useState<PayrollRecord[]>([]);
  const [notifications, setNotifications] = useState<TenantNotification[]>([]);
  const [cmsPosts, setCmsPosts] = useState<CmsPost[]>([]);
  const [inquiries, setInquiries] = useState<PublicInquiry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  // Stage 6 state
  const [hifzLogs, setHifzLogs] = useState<HifzDailyLog[]>([]);
  const [hifzEvaluations, setHifzEvaluations] = useState<HifzEvaluation[]>([]);
  const [hostelRooms, setHostelRooms] = useState<HostelRoom[]>([]);
  const [hostelAllocations, setHostelAllocations] = useState<HostelAllocation[]>([]);
  const [messMeals, setMessMeals] = useState<MessMealLog[]>([]);
  const [messExpenses, setMessExpenses] = useState<MessExpense[]>([]);
  const [automationSettings, setAutomationSettings] = useState<AutomationSettings | null>(null);
  const [commLogs, setCommLogs] = useState<CommunicationLog[]>([]);
  const [paymentGatewayConfig, setPaymentGatewayConfig] = useState<PaymentGatewayConfig>(() =>
    defaultPaymentGatewayConfig(activeTenant?.id || 'default'),
  );
  const [onlinePayments, setOnlinePayments] = useState<OnlinePaymentRecord[]>([]);
  const [websiteNotices, setWebsiteNotices] = useState<WebsiteNotice[]>([]);
  // Stage 7 state
  const [issuedDocuments, setIssuedDocuments] = useState<IssuedDocument[]>([]);
  const [libraryBooks, setLibraryBooks] = useState<LibraryBook[]>([]);
  const [libraryIssues, setLibraryIssues] = useState<LibraryIssue[]>([]);
  const [fatwaQuestions, setFatwaQuestions] = useState<FatwaQuestion[]>([]);
  const [alumniRecords, setAlumniRecords] = useState<AlumniRecord[]>([]);
  const [alumniEvents, setAlumniEvents] = useState<AlumniEvent[]>([]);
  const [madrasaBranches, setMadrasaBranches] = useState<MadrasaBranch[]>([]);

  // User & RBAC filtering/editing state
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('all');
  const [activityMember, setActivityMember] = useState<TenantMembership | null>(null);
  const [editingMemberPerms, setEditingMemberPerms] = useState<TenantMembership | null>(null);
  const [memberPermDraft, setMemberPermDraft] = useState<string[]>([]);

  // Custom role creator state
  const [roleKey, setRoleKey] = useState('');
  const [roleBaseCat, setRoleBaseCat] = useState<RoleKey>('ustad');
  const [roleNameEn, setRoleNameEn] = useState('');
  const [roleNameBn, setRoleNameBn] = useState('');
  const [roleNameAr, setRoleNameAr] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [rolePerms, setRolePerms] = useState<string[]>(RBAC_DEFAULT_PERMISSIONS.ustad);

  // Confirmation modal state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    onConfirm: () => Promise<void>;
  }>({open: false, title: '', onConfirm: async () => {}});

  // Profile form state
  const [profNameEn, setProfNameEn] = useState('');
  const [profNameBn, setProfNameBn] = useState('');
  const [profNameAr, setProfNameAr] = useState('');
  const [profType, setProfType] = useState<InstitutionType>('qawmi_kitab');
  const [profMotto, setProfMotto] = useState('');
  const [profBoard, setProfBoard] = useState('');
  const [profYear, setProfYear] = useState('2024');
  const [profPhone, setProfPhone] = useState('');
  const [profEmail, setProfEmail] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profDistrict, setProfDistrict] = useState('');
  const [profUpazila, setProfUpazila] = useState('');
  const [profLogoUrl, setProfLogoUrl] = useState('');
  const [profCustomDomain, setProfCustomDomain] = useState('');
  const [profPublic, setProfPublic] = useState(true);

  // Settings form state
  const [setAcYear, setSetAcYear] = useState('1447-1448 AH / 2026');
  const [setTimezone, setSetTimezone] = useState('Asia/Dhaka');
  const [setPubLocale, setSetPubLocale] = useState<Locale>('bn');
  const [setAdmissionsOpen, setSetAdmissionsOpen] = useState(true);

  const [memUid, setMemUid] = useState('');
  const [memEmail, setMemEmail] = useState('');
  const [memName, setMemName] = useState('');
  const [memRole, setMemRole] = useState<RoleKey>('ustad');
  const [memCustomRoleId, setMemCustomRoleId] = useState<string>('');

  useEffect(() => {
    if (!activeTenant) return;
    setProfNameEn(activeTenant.nameEn);
    setProfNameBn(activeTenant.nameBn);
    setProfNameAr(activeTenant.nameAr);
    setProfType(activeTenant.institutionType || 'qawmi_kitab');
    setProfMotto(activeTenant.motto || '');
    setProfBoard(activeTenant.boardAffiliation || '');
    setProfYear(String(activeTenant.establishedYear || 2024));
    setProfPhone(activeTenant.phone || '');
    setProfEmail(activeTenant.email || '');
    setProfAddress(activeTenant.address || '');
    setProfDistrict(activeTenant.district || '');
    setProfUpazila(activeTenant.upazila || '');
    setProfLogoUrl(activeTenant.logoUrl || '');
    setProfCustomDomain(activeTenant.customDomain || '');
    setProfPublic(activeTenant.isPublic);
  }, [activeTenant]);

  const activeMembership = useMemo(() => {
    if (!activeTenant) return null;
    return memberships.find((m) => m.tenantId === activeTenant.id) ?? null;
  }, [activeTenant, memberships]);

  const activeCustomRole = useMemo(() => {
    if (!activeMembership?.customRoleId) return null;
    return customRoles.find((r) => r.id === activeMembership.customRoleId) ?? null;
  }, [activeMembership, customRoles]);

  const can = useCallback(
    (module: RbacModule, action: RbacAction): boolean => {
      return hasMembershipPermission(activeMembership, module, action, activeCustomRole);
    },
    [activeMembership, activeCustomRole],
  );

  const loadTenantWorkspace = useCallback(async () => {
    if (!activeTenant) return;
    setLoading(true);
    setError(null);
    try {
      const tid = activeTenant.id;
      const canFinance = hasMembershipPermission(activeMembership, 'finance', 'view', activeCustomRole);
      const canFinanceCreate = hasMembershipPermission(activeMembership, 'finance', 'create', activeCustomRole);
      const canSalary =
        canFinance &&
        (activeMembership?.roleKey === 'muhtamim' ||
          activeMembership?.roleKey === 'madrasa_admin' ||
          activeMembership?.roleKey === 'muhasib');
      const canStudents = hasMembershipPermission(activeMembership, 'students', 'view', activeCustomRole);
      const canTeachers = hasMembershipPermission(activeMembership, 'teachers', 'view', activeCustomRole);
      const canAttendance = hasMembershipPermission(activeMembership, 'attendance', 'view', activeCustomRole);
      const canExams = hasMembershipPermission(activeMembership, 'exams', 'view', activeCustomRole);

      if (canFinanceCreate) {
        await ensureDefaultFinanceSetup(tid).catch(() => ({seeded: false}));
      }

      const [
        mList,
        rList,
        dList,
        cList,
        ayList,
        atList,
        secList,
        subList,
        csList,
        sylList,
        sList,
        tList,
        stuAttList,
        stfAttList,
        scaleList,
        exList,
        marksList,
        rtnList,
        calList,
        admList,
        fList,
        fCatList,
        fAccList,
        fTrfList,
        fStrList,
        fInvList,
        fPayList,
        donList,
        salStrList,
        payRecList,
        notifList,
        pList,
        inqList,
        tSet,
        logs,
      ] = await Promise.all([
        fetchTenantMembers(tid).catch(() => []),
        fetchCustomRoles(tid).catch(() => []),
        fetchDepartments(tid).catch(() => []),
        fetchJamatClasses(tid).catch(() => []),
        fetchAcademicYears(tid).catch(() => []),
        fetchAcademicTerms(tid).catch(() => []),
        fetchAcademicSections(tid).catch(() => []),
        fetchSubjects(tid).catch(() => []),
        fetchClassSubjects(tid).catch(() => []),
        fetchSyllabuses(tid).catch(() => []),
        canStudents ? fetchStudents(tid).catch(() => []) : Promise.resolve([]),
        canTeachers ? fetchTeachers(tid).catch(() => []) : Promise.resolve([]),
        canAttendance ? fetchStudentAttendance(tid).catch(() => []) : Promise.resolve([]),
        canAttendance ? fetchStaffAttendance(tid).catch(() => []) : Promise.resolve([]),
        canExams ? fetchGradingScales(tid).catch(() => []) : Promise.resolve([]),
        canExams ? fetchExaminations(tid).catch(() => []) : Promise.resolve([]),
        canExams ? fetchExamMarks(tid).catch(() => []) : Promise.resolve([]),
        fetchClassRoutines(tid).catch(() => []),
        fetchAcademicCalendar(tid).catch(() => []),
        canStudents ? fetchAdmissions(tid).catch(() => []) : Promise.resolve([]),
        canFinance ? fetchFinance(tid).catch(() => []) : Promise.resolve([]),
        canFinance ? fetchFinanceCategories(tid).catch(() => []) : Promise.resolve([]),
        canFinance ? fetchFinanceAccounts(tid).catch(() => []) : Promise.resolve([]),
        canFinance ? fetchFinanceTransfers(tid).catch(() => []) : Promise.resolve([]),
        canFinance ? fetchFeeStructures(tid).catch(() => []) : Promise.resolve([]),
        canFinance ? fetchStudentFees(tid).catch(() => []) : Promise.resolve([]),
        canFinance ? fetchFeePayments(tid).catch(() => []) : Promise.resolve([]),
        canFinance ? fetchDonations(tid).catch(() => []) : Promise.resolve([]),
        canSalary ? fetchSalaryStructures(tid).catch(() => []) : Promise.resolve([]),
        canSalary ? fetchPayrollRecords(tid).catch(() => []) : Promise.resolve([]),
        fetchTenantNotifications(tid).catch(() => []),
        fetchCmsPosts(tid, false).catch(() => []),
        fetchInquiries(tid).catch(() => []),
        fetchTenantSettings(tid).catch(() => null),
        fetchTenantAuditLogs(tid).catch(() => []),
      ]);
      setMembers(mList);
      setCustomRoles(rList);
      setDepartments(dList);
      setClasses(cList);
      setAcademicYears(ayList);
      setAcademicTerms(atList);
      setSections(secList);
      setSubjects(subList);
      setClassSubjects(csList);
      setSyllabuses(sylList);
      setStudents(sList);
      setTeachers(tList);
      setStudentAttendance(stuAttList);
      setStaffAttendance(stfAttList);
      setGradingScales(scaleList);
      setExaminations(exList);
      setExamMarks(marksList);
      setRoutines(rtnList);
      setCalendarEvents(calList);
      setAdmissions(admList);
      setFinance(fList);
      setFinanceCategories(fCatList);
      setFinanceAccounts(fAccList);
      setFinanceTransfers(fTrfList);
      setFeeStructures(fStrList);
      setStudentFees(fInvList);
      setFeePayments(fPayList);
      setDonations(donList);
      setSalaryStructures(salStrList);
      setPayrollRecords(payRecList);
      setNotifications(notifList);
      setCmsPosts(pList);
      setInquiries(inqList);
      setAuditLogs(logs);
      const isPortalOnly =
        activeMembership?.roleKey === 'guardian' || activeMembership?.roleKey === 'student';
      const [
        hfzLogList,
        hfzEvalList,
        hRoomList,
        hAllocList,
        mMealList,
        mExpList,
        autoSet,
        cLogList,
        pgCfg,
        onpList,
        wNotices,
      ] = await Promise.all([
        listHifzLogs(tid).catch(() => []),
        listHifzEvaluations(tid).catch(() => []),
        !isPortalOnly ? listHostelRooms(tid).catch(() => []) : Promise.resolve([]),
        !isPortalOnly ? listHostelAllocations(tid).catch(() => []) : Promise.resolve([]),
        !isPortalOnly ? listMessMealLogs(tid).catch(() => []) : Promise.resolve([]),
        !isPortalOnly ? listMessExpenses(tid).catch(() => []) : Promise.resolve([]),
        !isPortalOnly ? getAutomationSettings(tid, activeTenant.nameBn || activeTenant.nameEn).catch(() => null) : Promise.resolve(null),
        !isPortalOnly ? listCommunicationLogs(tid).catch(() => []) : Promise.resolve([]),
        getPaymentGatewayConfig(tid).catch(() => defaultPaymentGatewayConfig(tid)),
        canFinance ? listOnlinePayments(tid).catch(() => []) : Promise.resolve([]),
        listWebsiteNotices(tid).catch(() => []),
      ]);
      setHifzLogs(hfzLogList);
      setHifzEvaluations(hfzEvalList);
      setHostelRooms(hRoomList);
      setHostelAllocations(hAllocList);
      setMessMeals(mMealList);
      setMessExpenses(mExpList);
      setAutomationSettings(autoSet);
      setCommLogs(cLogList);
      setPaymentGatewayConfig(pgCfg);
      setOnlinePayments(onpList);
      setWebsiteNotices(wNotices);
      if (!isPortalOnly) {
        const [docList, bookList, issueList, ftwList, almList, aevList, brnList] = await Promise.all([
          listIssuedDocuments(tid).catch(() => []),
          listLibraryBooks(tid).catch(() => []),
          listLibraryIssues(tid).catch(() => []),
          listFatwaQuestions(tid).catch(() => []),
          listAlumniRecords(tid).catch(() => []),
          listAlumniEvents(tid).catch(() => []),
          listMadrasaBranches(tid).catch(() => []),
        ]);
        setIssuedDocuments(docList);
        setLibraryBooks(bookList);
        setLibraryIssues(issueList);
        setFatwaQuestions(ftwList);
        setAlumniRecords(almList);
        setAlumniEvents(aevList);
        setMadrasaBranches(brnList);
      }
      if (isPortalOnly) {
        setActiveTab('portal');
      }
      if (tSet) {
        setSettings(tSet);
        setSetAcYear(tSet.academicYear);
        setSetTimezone(tSet.timezone);
        setSetPubLocale(tSet.defaultPublicLocale);
        setSetAdmissionsOpen(tSet.admissionsOpen);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load madrasa workspace.');
    } finally {
      setLoading(false);
    }
  }, [activeTenant, activeMembership, activeCustomRole]);

  useEffect(() => {
    void loadTenantWorkspace();
  }, [activeTenant?.id, loadTenantWorkspace]);

  const navItems = useMemo(() => {
    const all: {id: ErpTab; label: string; icon: React.ReactNode; visible: boolean}[] = [
      {id: 'dashboard', label: t('erDashboard'), icon: <LayoutDashboard className="h-4 w-4" />, visible: true},
      {id: 'profile', label: t('erProfile'), icon: <Building2 className="h-4 w-4" />, visible: can('settings', 'view')},
      {id: 'users', label: t('erUsers'), icon: <Shield className="h-4 w-4" />, visible: can('users', 'view') || can('roles', 'view')},
      {id: 'academics', label: t('erAcademics'), icon: <BookOpen className="h-4 w-4" />, visible: can('academics', 'view')},
      {id: 'hifz', label: t('erHifz'), icon: <BookOpen className="h-4 w-4" />, visible: can('academics', 'view') || can('students', 'view')},
      {id: 'hostel', label: t('erHostel'), icon: <BedDouble className="h-4 w-4" />, visible: can('students', 'view') || can('finance', 'view')},
      {id: 'admissions', label: t('erAdmissions'), icon: <UserPlus className="h-4 w-4" />, visible: can('students', 'view') || can('students', 'create')},
      {id: 'students', label: t('erStudents'), icon: <GraduationCap className="h-4 w-4" />, visible: can('students', 'view')},
      {id: 'teachers', label: t('erTeachers'), icon: <UserCheck className="h-4 w-4" />, visible: can('teachers', 'view')},
      {id: 'attendance', label: t('erAttendance'), icon: <CalendarCheck className="h-4 w-4" />, visible: can('attendance', 'view')},
      {id: 'exams', label: t('erExams'), icon: <ClipboardCheck className="h-4 w-4" />, visible: can('exams', 'view')},
      {id: 'timetable', label: t('erTimetable'), icon: <Clock className="h-4 w-4" />, visible: can('academics', 'view')},
      {id: 'calendar', label: t('erCalendar'), icon: <CalendarDays className="h-4 w-4" />, visible: can('academics', 'view')},
      {id: 'documents', label: t('erDocuments'), icon: <FileBadge2 className="h-4 w-4" />, visible: can('students', 'view') || can('teachers', 'view')},
      {id: 'library', label: t('erLibrary'), icon: <Library className="h-4 w-4" />, visible: can('academics', 'view') || can('students', 'view')},
      {id: 'darul_ifta', label: t('erDarulIfta'), icon: <Scale className="h-4 w-4" />, visible: can('cms', 'view') || can('academics', 'view')},
      {id: 'alumni_branches', label: t('erAlumniBranches'), icon: <Building2 className="h-4 w-4" />, visible: can('students', 'view') || can('settings', 'view')},
      {id: 'finance', label: t('erFinance'), icon: <Coins className="h-4 w-4" />, visible: can('finance', 'view')},
      {id: 'online_payments', label: t('erOnlinePayments'), icon: <CreditCard className="h-4 w-4" />, visible: can('finance', 'view')},
      {id: 'automation', label: t('erAutomation'), icon: <BellRing className="h-4 w-4" />, visible: can('settings', 'view') || can('students', 'view') || can('finance', 'view')},
      {id: 'portal', label: t('erPortal'), icon: <GraduationCap className="h-4 w-4" />, visible: true},
      {id: 'cms', label: t('erCms'), icon: <FileText className="h-4 w-4" />, visible: can('cms', 'view')},
      {id: 'reports', label: t('erReports'), icon: <BarChart3 className="h-4 w-4" />, visible: can('reports', 'view')},
      {id: 'settings', label: t('erSettings'), icon: <Settings className="h-4 w-4" />, visible: can('settings', 'view')},
    ];
    return all.filter((item) => item.visible);
  }, [can, t]);

  const pendingAdmissionsCount = useMemo(
    () => admissions.filter((a) => a.status === 'pending' || a.status === 'under_review').length,
    [admissions],
  );

  const filteredMembers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return members.filter((m) => {
      const matchesRole = userRoleFilter === 'all' || m.roleKey === userRoleFilter;
      const matchesQuery =
        !q ||
        (m.displayName || '').toLowerCase().includes(q) ||
        m.userEmail.toLowerCase().includes(q) ||
        m.userId.toLowerCase().includes(q) ||
        (m.customRoleName || '').toLowerCase().includes(q);
      return matchesRole && matchesQuery;
    });
  }, [members, userSearch, userRoleFilter]);

  if (!activeTenant) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-8 text-center">
          <Building2 className="h-10 w-10 text-emerald-800 mx-auto" />
          <h2 className="mt-4 text-lg font-semibold text-slate-900">{t('noTenantTitle')}</h2>
          <p className="mt-2 text-sm text-slate-600">{t('noTenantDesc')}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={onBackToPublicHome}
              className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              {t('heroPrimaryCta')}
            </button>
            {isPlatformAdmin && (
              <button
                type="button"
                onClick={onOpenPlatformAdmin}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t('platformAdmin')}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Action handlers
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profLogoUrl.trim() && !sanitizeSafeImageUrl(profLogoUrl, 60_000)) {
      onNotify('error', 'সঠিক লোগো আপলোড করুন অথবা https:// লিংক দিন।');
      return;
    }
    try {
      await updateMadrasaProfile(activeTenant.id, {
        nameEn: profNameEn.trim(),
        nameBn: profNameBn.trim(),
        nameAr: profNameAr.trim(),
        institutionType: profType,
        motto: profMotto.trim(),
        boardAffiliation: profBoard.trim(),
        establishedYear: Number(profYear) || 2024,
        phone: profPhone.trim(),
        email: profEmail.trim(),
        address: profAddress.trim(),
        district: profDistrict.trim(),
        upazila: profUpazila.trim(),
        logoUrl: profLogoUrl.trim(),
        customDomain: profCustomDomain.trim().toLowerCase(),
        isPublic: profPublic,
      });
      await logTenantAudit(
        activeTenant.id,
        fbUser,
        'PROFILE_UPDATED',
        'tenant',
        activeTenant.id,
        `Updated profile for ${profNameEn.trim()}`,
      );
      await onRefreshTenants();
      onNotify('success', 'Institution profile updated.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? `Failed to update institution profile: ${err.message}`
          : 'Failed to update institution profile.',
      );
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('users', 'create') && !can('users', 'manage')) {
      onNotify('error', 'Access denied: User management permission required.');
      return;
    }
    if (!memUid.trim() || !memEmail.trim()) {
      onNotify('error', 'Firebase User UID and email are required to bind membership.');
      return;
    }
    const chosenCustomRole = customRoles.find((r) => r.id === memCustomRoleId);
    try {
      await addTenantMember(
        activeTenant.id,
        {
          userId: memUid.trim(),
          userEmail: memEmail.trim(),
          displayName: memName.trim() || memEmail.split('@')[0],
          roleKey: chosenCustomRole?.baseCategory || memRole,
          ...(chosenCustomRole
            ? {
                customRoleId: chosenCustomRole.id,
                customRoleName: chosenCustomRole.nameEn,
                permissions: chosenCustomRole.permissions,
              }
            : {}),
        },
        fbUser,
      );
      setMemUid('');
      setMemEmail('');
      setMemName('');
      setMemCustomRoleId('');
      onNotify('success', 'Tenant member added.');
      await loadTenantWorkspace();
    } catch {
      onNotify('error', 'Could not add tenant member.');
    }
  };

  const handleCreateCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('roles', 'create') && !can('roles', 'manage')) {
      onNotify('error', 'Access denied: Role management permission required.');
      return;
    }
    if (!roleNameEn.trim() || !roleKey.trim()) {
      onNotify('error', 'Role key and English role title are required.');
      return;
    }
    try {
      await createCustomRole(
        activeTenant.id,
        {
          key: roleKey,
          baseCategory: roleBaseCat,
          nameEn: roleNameEn,
          nameBn: roleNameBn.trim() || roleNameEn,
          nameAr: roleNameAr.trim() || roleNameEn,
          description: roleDesc,
          permissions: rolePerms,
        },
        fbUser,
      );
      setRoleKey('');
      setRoleNameEn('');
      setRoleNameBn('');
      setRoleNameAr('');
      setRoleDesc('');
      onNotify('success', 'Custom role created with granular permissions.');
      await loadTenantWorkspace();
    } catch {
      onNotify('error', 'Failed to create custom role.');
    }
  };

  const handleTriggerMemberPasswordReset = async (email: string) => {
    try {
      await requestPasswordReset(email);
      await emitAuthSecurityEvent({
        eventType: 'PASSWORD_RESET_REQUESTED',
        email,
        uid: fbUser.uid,
        tenantId: activeTenant.id,
        summary: `Admin triggered password reset for ${email}`,
      });
      await logTenantAudit(
        activeTenant.id,
        fbUser,
        'MEMBER_PASSWORD_RESET_SENT',
        'user',
        email,
        `Sent password reset email to ${email}`,
      );
      onNotify('success', `Password reset email sent to ${email}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveTenantSettings(activeTenant.id, {
        academicYear: setAcYear.trim(),
        timezone: setTimezone.trim(),
        defaultPublicLocale: setPubLocale,
        admissionsOpen: setAdmissionsOpen,
      });
      await logTenantAudit(
        activeTenant.id,
        fbUser,
        'TENANT_SETTINGS_UPDATED',
        'tenant_settings',
        activeTenant.id,
        `Updated academic year=${setAcYear.trim()}, admissionsOpen=${setAdmissionsOpen}`,
      );
      onNotify('success', 'Tenant settings updated.');
      await loadTenantWorkspace();
    } catch {
      onNotify('error', 'Could not save tenant settings.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-e border-slate-200 bg-white no-print">
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200">
          <button
            type="button"
            onClick={onBackToPublicHome}
            className="text-base font-bold tracking-tight text-emerald-950 truncate"
          >
            {t('brandName')}
          </button>
          <span className="text-xs font-mono text-slate-500">ERP</span>
        </div>

        {/* Tenant Switcher */}
        <div className="p-4 border-b border-slate-100">
          <label className="block text-xs font-medium text-slate-500 mb-1.5">
            {t('switchMadrasa')}
          </label>
          <select
            value={activeTenant.id}
            onChange={(e) => onSelectTenant(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
          >
            {tenants.map((ten) => (
              <option key={ten.id} value={ten.id}>
                {getLocalizedTenantName(ten, locale)}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-slate-500">
            Role:{' '}
            <span className="font-medium text-emerald-900">
              {activeMembership?.customRoleName || activeMembership?.roleKey || 'muhtamim'}
            </span>
          </p>
        </div>

        <nav className="p-3 flex-1 overflow-y-auto space-y-0.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                activeTab === item.id
                  ? 'bg-emerald-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-1.5">
          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 text-start"
            >
              {t('userProfile')}
            </button>
          )}
          <button
            type="button"
            onClick={() => onVisitPublicSite(activeTenant.slug)}
            className="w-full flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <span>{t('publicWebsite')}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
          {isPlatformAdmin && (
            <button
              type="button"
              onClick={onOpenPlatformAdmin}
              className="w-full rounded-lg border border-emerald-800/20 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 text-start"
            >
              {t('platformAdmin')}
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="w-full rounded-lg px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 text-start"
          >
            {t('signOut')}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 w-72 bg-white h-full flex flex-col border-e border-slate-200">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="font-bold text-emerald-950 truncate">
                {getLocalizedTenantName(activeTenant, locale)}
              </span>
              <button type="button" onClick={() => setMobileNavOpen(false)} aria-label="Close">
                <X className="h-5 w-5 text-slate-600" />
              </button>
            </div>
            <div className="p-3 flex-1 overflow-y-auto space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
                    activeTab === item.id
                      ? 'bg-emerald-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
            <div className="p-3 border-t border-slate-200 space-y-2">
              {isPlatformAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    onOpenPlatformAdmin();
                  }}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  {t('platformAdmin')}
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="w-full rounded-lg px-3 py-2 text-xs font-medium text-red-700"
              >
                {t('signOut')}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-slate-200 bg-white px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-700"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span className="hidden sm:inline">{getLocalizedTenantName(activeTenant, locale)}</span>
              <span className="hidden sm:inline mx-2">/</span>
              <span className="font-semibold text-slate-900">
                {navItems.find((n) => n.id === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <NotificationCenter
              tenantId={activeTenant.id}
              fbUser={fbUser}
              userRole={activeMembership?.roleKey ?? 'student'}
              canBroadcast={can('settings', 'edit') || can('cms', 'create') || can('finance', 'create')}
              notifications={notifications}
              onRefresh={loadTenantWorkspace}
              onNavigateTab={(tab) => setActiveTab(tab as ErpTab)}
              onNotify={onNotify}
            />
            <PWAInstallButton />
            <LanguageSwitcher compact />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          <ErrorBanner message={error} onRetry={() => void loadTenantWorkspace()} />

          {loading ? (
            <TableSkeleton rows={5} />
          ) : (
            <Suspense fallback={<TableSkeleton rows={5} />}>
              {/* 1. ROLE-AWARE DASHBOARD */}
              {activeTab === 'dashboard' && (
                <RoleDashboards
                  tenant={activeTenant}
                  membership={activeMembership}
                  userEmail={fbUser.email || ''}
                  canViewFinance={can('finance', 'view')}
                  canViewSalary={
                    can('finance', 'view') &&
                    (activeMembership?.roleKey === 'muhtamim' ||
                      activeMembership?.roleKey === 'madrasa_admin' ||
                      activeMembership?.roleKey === 'muhasib')
                  }
                  departments={departments}
                  classes={classes}
                  academicYears={academicYears}
                  subjects={subjects}
                  students={students}
                  teachers={teachers}
                  studentAttendance={studentAttendance}
                  examinations={examinations}
                  routines={routines}
                  admissions={admissions}
                  cmsPosts={cmsPosts}
                  auditLogs={auditLogs}
                  finance={finance}
                  accounts={financeAccounts}
                  studentFees={studentFees}
                  donations={donations}
                  payrollRecords={payrollRecords}
                  onNavigateTab={(tab) => setActiveTab(tab as ErpTab)}
                />
              )}

              {/* 2. INSTITUTION PROFILE */}
              {activeTab === 'profile' && (
                <form
                  onSubmit={handleSaveProfile}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 max-w-4xl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold text-slate-900">{t('erProfile')}</h2>
                    <span className="text-xs font-mono text-emerald-900">
                      /madrasa/{activeTenant.slug} · {activeTenant.subdomainHost || `${activeTenant.slug}.madrasaos.com`}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('madrasaNameEn')}
                      </label>
                      <input
                        type="text"
                        required
                        value={profNameEn}
                        onChange={(e) => setProfNameEn(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('madrasaNameBn')}
                      </label>
                      <input
                        type="text"
                        required
                        value={profNameBn}
                        onChange={(e) => setProfNameBn(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('madrasaNameAr')}
                      </label>
                      <input
                        type="text"
                        required
                        dir="rtl"
                        value={profNameAr}
                        onChange={(e) => setProfNameAr(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('institutionTypeLabel')}
                      </label>
                      <select
                        value={profType}
                        onChange={(e) => setProfType(e.target.value as InstitutionType)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="qawmi_kitab">Qawmi Kitab (Dars-e-Nizami)</option>
                        <option value="hifz_noorani">Hifz & Noorani</option>
                        <option value="mohila_madrasa">Mohila Madrasa</option>
                        <option value="darul_ifta">Darul Ifta</option>
                        <option value="maktab">Maktab</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('boardLabel')}
                      </label>
                      <input
                        type="text"
                        value={profBoard}
                        onChange={(e) => setProfBoard(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('establishedLabel')}
                      </label>
                      <input
                        type="number"
                        value={profYear}
                        onChange={(e) => setProfYear(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                      <input
                        type="text"
                        value={profPhone}
                        onChange={(e) => setProfPhone(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                      <input
                        type="email"
                        value={profEmail}
                        onChange={(e) => setProfEmail(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('districtLabel')}
                      </label>
                      <input
                        type="text"
                        value={profDistrict}
                        onChange={(e) => setProfDistrict(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('upazilaLabel')}
                      </label>
                      <input
                        type="text"
                        value={profUpazila}
                        onChange={(e) => setProfUpazila(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <ImageUploadField
                        label="প্রতিষ্ঠানের লোগো"
                        value={profLogoUrl}
                        onChange={setProfLogoUrl}
                        preset="logo"
                        tenantId={activeTenant.id}
                        helpText="JPG, PNG বা WebP সরাসরি আপলোড করুন অথবা https:// লিংক দিন।"
                        onNotify={onNotify}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('customDomainLabel')}
                      </label>
                      <input
                        type="text"
                        value={profCustomDomain}
                        onChange={(e) => setProfCustomDomain(e.target.value)}
                        placeholder="www.rahmaniamadrasa.com"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                      <input
                        type="text"
                        value={profAddress}
                        onChange={(e) => setProfAddress(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Motto</label>
                      <input
                        type="text"
                        value={profMotto}
                        onChange={(e) => setProfMotto(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={profPublic}
                      onChange={(e) => setProfPublic(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-900"
                    />
                    <span>Publish public website in MadrasaOS directory</span>
                  </label>

                  {can('settings', 'edit') && (
                    <button
                      type="submit"
                      className="rounded-lg bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                    >
                      {t('save')}
                    </button>
                  )}
                </form>
              )}

              {/* 3. USERS, CUSTOM ROLES & GRANULAR RBAC */}
              {activeTab === 'users' && (
                <div className="space-y-6">
                  {(can('users', 'create') || can('users', 'manage')) && (
                    <form
                      onSubmit={handleAddMember}
                      className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                    >
                      <h2 className="text-base font-semibold text-slate-900">
                        Add & Assign User to {getLocalizedTenantName(activeTenant, locale)}
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        <input
                          type="text"
                          required
                          placeholder="Firebase User UID"
                          value={memUid}
                          onChange={(e) => setMemUid(e.target.value)}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                        />
                        <input
                          type="email"
                          required
                          placeholder="User Email"
                          value={memEmail}
                          onChange={(e) => setMemEmail(e.target.value)}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          placeholder="Full Name"
                          value={memName}
                          onChange={(e) => setMemName(e.target.value)}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <select
                          value={memRole}
                          onChange={(e) => setMemRole(e.target.value as RoleKey)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          {(Object.keys(ROLE_CATEGORY_LABELS) as RoleKey[]).map((rk) => (
                            <option key={rk} value={rk}>
                              {ROLE_CATEGORY_LABELS[rk][locale]}
                            </option>
                          ))}
                        </select>
                        <select
                          value={memCustomRoleId}
                          onChange={(e) => setMemCustomRoleId(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          <option value="">Default Category Permissions</option>
                          {customRoles.map((cr) => (
                            <option key={cr.id} value={cr.id}>
                              Custom: {cr.nameEn}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Add Member</span>
                      </button>
                    </form>
                  )}

                  {/* Search & Role Filter */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative w-full sm:w-72">
                      <Search className="h-4 w-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Search by name, email, or UID..."
                        className="w-full rounded-lg border border-slate-300 bg-white ps-9 pe-3 py-2 text-sm"
                      />
                    </div>
                    <select
                      value={userRoleFilter}
                      onChange={(e) => setUserRoleFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="all">All Roles ({members.length})</option>
                      {(Object.keys(ROLE_CATEGORY_LABELS) as RoleKey[]).map((rk) => (
                        <option key={rk} value={rk}>
                          {ROLE_CATEGORY_LABELS[rk][locale]}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Members Table */}
                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="px-4 py-3 text-start font-medium">User</th>
                          <th className="px-4 py-3 text-start font-medium">Role Category</th>
                          <th className="px-4 py-3 text-start font-medium">Status</th>
                          <th className="px-4 py-3 text-end font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredMembers.map((m) => (
                          <tr key={m.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">
                                {m.displayName || m.userEmail}
                              </p>
                              <p className="text-xs text-slate-500">{m.userEmail}</p>
                              {m.customRoleName && (
                                <p className="text-[11px] font-medium text-emerald-800">
                                  Custom Role: {m.customRoleName}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <select
                                disabled={!can('users', 'edit') && !can('users', 'manage')}
                                value={m.roleKey}
                                onChange={(e) =>
                                  void updateTenantMemberRole(
                                    activeTenant.id,
                                    m.userId,
                                    {roleKey: e.target.value as RoleKey, status: m.status},
                                    fbUser,
                                  ).then(() => loadTenantWorkspace())
                                }
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs disabled:opacity-60"
                              >
                                {(Object.keys(ROLE_CATEGORY_LABELS) as RoleKey[]).map((rk) => (
                                  <option key={rk} value={rk}>
                                    {ROLE_CATEGORY_LABELS[rk][locale]}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`text-xs font-semibold capitalize ${
                                  m.status === 'active' ? 'text-emerald-800' : 'text-red-700'
                                }`}
                              >
                                {m.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-end">
                              <div className="inline-flex flex-wrap items-center justify-end gap-2">
                                {(can('users', 'edit') || can('users', 'manage')) && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMemberPerms(m);
                                        setMemberPermDraft(
                                          m.permissions?.length
                                            ? m.permissions
                                            : RBAC_DEFAULT_PERMISSIONS[m.roleKey] || [],
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                                      title="Granular permissions"
                                    >
                                      <Sliders className="h-3 w-3" />
                                      <span>Perms</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void updateTenantMemberRole(
                                          activeTenant.id,
                                          m.userId,
                                          {
                                            roleKey: m.roleKey,
                                            status: m.status === 'active' ? 'suspended' : 'active',
                                          },
                                          fbUser,
                                        ).then(() => loadTenantWorkspace())
                                      }
                                      className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                                    >
                                      {m.status === 'active' ? 'Deactivate' : 'Activate'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleTriggerMemberPasswordReset(m.userEmail)}
                                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                                      title="Send password reset email"
                                    >
                                      <KeyRound className="h-3 w-3" />
                                      <span>Reset PW</span>
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setActivityMember(m)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                                >
                                  <Activity className="h-3 w-3" />
                                  <span>Activity</span>
                                </button>
                                {can('users', 'delete') && m.userId !== fbUser.uid && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmState({
                                        open: true,
                                        title: `Remove ${m.displayName || m.userEmail}?`,
                                        onConfirm: async () => {
                                          await removeTenantMember(activeTenant.id, m.userId, fbUser);
                                          onNotify('success', 'Member removed.');
                                          await loadTenantWorkspace();
                                        },
                                      })
                                    }
                                    className="text-slate-400 hover:text-red-600"
                                    aria-label="Remove member"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Granular Member Permission Editor */}
                  {editingMemberPerms && (
                    <div className="rounded-xl border border-emerald-200 bg-white p-6 space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900">
                            Granular Permissions: {editingMemberPerms.displayName || editingMemberPerms.userEmail}
                          </h3>
                          <p className="text-xs text-slate-500">
                            Override module actions for this user inside {activeTenant.nameEn}.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingMemberPerms(null)}
                          className="text-xs font-medium text-slate-500 hover:text-slate-900"
                        >
                          Close
                        </button>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500">
                              <th className="py-2 pe-4 text-start font-medium">Module</th>
                              {RBAC_ACTIONS.map((act) => (
                                <th key={act} className="px-2 py-2 text-center font-medium capitalize">
                                  {act}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {RBAC_MODULES.map((mod) => (
                              <tr key={mod}>
                                <td className="py-2 pe-4 font-medium capitalize text-slate-800">{mod}</td>
                                {RBAC_ACTIONS.map((act) => {
                                  const key = `${mod}.${act}`;
                                  const checked =
                                    memberPermDraft.includes('*') || memberPermDraft.includes(key);
                                  return (
                                    <td key={act} className="px-2 py-2 text-center">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={(e) => {
                                          const base = memberPermDraft.filter((p) => p !== '*');
                                          const next = e.target.checked
                                            ? Array.from(new Set([...base, key]))
                                            : base.filter((p) => p !== key);
                                          setMemberPermDraft(next);
                                        }}
                                        className="rounded border-slate-300 text-emerald-900"
                                      />
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => setEditingMemberPerms(null)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                        >
                          {t('cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void updateTenantMemberRole(
                              activeTenant.id,
                              editingMemberPerms.userId,
                              {
                                roleKey: editingMemberPerms.roleKey,
                                status: editingMemberPerms.status,
                                permissions: memberPermDraft,
                              },
                              fbUser,
                            ).then(() => {
                              setEditingMemberPerms(null);
                              onNotify('success', 'Granular member permissions updated.');
                              return loadTenantWorkspace();
                            });
                          }}
                          className="rounded-lg bg-emerald-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          {t('save')}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* User Activity Panel */}
                  {activityMember && (
                    <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <h3 className="text-base font-semibold text-slate-900">
                          Activity Log: {activityMember.displayName || activityMember.userEmail}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActivityMember(null)}
                          className="text-xs text-slate-500 hover:text-slate-900"
                        >
                          Close
                        </button>
                      </div>
                      {auditLogs.filter(
                        (l) =>
                          l.actorUid === activityMember.userId ||
                          l.actorEmail === activityMember.userEmail,
                      ).length === 0 ? (
                        <p className="text-xs text-slate-500">No recorded tenant audit events for this user yet.</p>
                      ) : (
                        <ul className="divide-y divide-slate-100 text-xs">
                          {auditLogs
                            .filter(
                              (l) =>
                                l.actorUid === activityMember.userId ||
                                l.actorEmail === activityMember.userEmail,
                            )
                            .map((log) => (
                              <li key={log.id} className="py-2 flex items-center justify-between gap-4">
                                <span className="font-mono text-emerald-900">{log.action}</span>
                                <span className="text-slate-700 flex-1">{log.summary}</span>
                              </li>
                            ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Custom Roles & Granular Permission Builder */}
                  <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900">{t('customRolesTitle')}</h3>
                        <p className="text-xs text-slate-500">
                          Define madrasa-specific roles (Principal, Vice Principal, Head Teacher, Office Assistant, Class Teacher, Examination Controller).
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {PRESET_CUSTOM_ROLES.map((preset) => (
                          <button
                            key={preset.key}
                            type="button"
                            onClick={() => {
                              setRoleKey(preset.key);
                              setRoleBaseCat(preset.baseCategory);
                              setRoleNameEn(preset.nameEn);
                              setRoleNameBn(preset.nameBn);
                              setRoleNameAr(preset.nameAr);
                              setRoleDesc(preset.description);
                              setRolePerms([...preset.permissions]);
                            }}
                            className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            + {preset.nameEn}
                          </button>
                        ))}
                      </div>
                    </div>

                    {(can('roles', 'create') || can('roles', 'manage')) && (
                      <form onSubmit={handleCreateCustomRole} className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                          <input
                            type="text"
                            required
                            placeholder="Role Key (e.g. exam_controller)"
                            value={roleKey}
                            onChange={(e) => setRoleKey(e.target.value.toLowerCase())}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                          />
                          <select
                            value={roleBaseCat}
                            onChange={(e) => setRoleBaseCat(e.target.value as RoleKey)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                          >
                            {(Object.keys(ROLE_CATEGORY_LABELS) as RoleKey[]).map((rk) => (
                              <option key={rk} value={rk}>
                                Base: {ROLE_CATEGORY_LABELS[rk].en}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            required
                            placeholder="Role Title (English)"
                            value={roleNameEn}
                            onChange={(e) => setRoleNameEn(e.target.value)}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                          />
                          <input
                            type="text"
                            placeholder="পদবি (বাংলা)"
                            value={roleNameBn}
                            onChange={(e) => setRoleNameBn(e.target.value)}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                          />
                          <input
                            type="text"
                            dir="rtl"
                            placeholder="المسمى (عربي)"
                            value={roleNameAr}
                            onChange={(e) => setRoleNameAr(e.target.value)}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                          />
                        </div>

                        <div className="overflow-x-auto rounded-lg border border-slate-200 p-3">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 text-slate-500">
                                <th className="py-1.5 pe-4 text-start font-medium">Module</th>
                                {RBAC_ACTIONS.map((act) => (
                                  <th key={act} className="px-2 py-1.5 text-center font-medium capitalize">
                                    {act}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {RBAC_MODULES.map((mod) => (
                                <tr key={mod}>
                                  <td className="py-1.5 pe-4 font-medium capitalize text-slate-800">{mod}</td>
                                  {RBAC_ACTIONS.map((act) => {
                                    const key = `${mod}.${act}`;
                                    const checked = rolePerms.includes('*') || rolePerms.includes(key);
                                    return (
                                      <td key={act} className="px-2 py-1.5 text-center">
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={(e) => {
                                            const base = rolePerms.filter((p) => p !== '*');
                                            setRolePerms(
                                              e.target.checked
                                                ? Array.from(new Set([...base, key]))
                                                : base.filter((p) => p !== key),
                                            );
                                          }}
                                          className="rounded border-slate-300 text-emerald-900"
                                        />
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <button
                          type="submit"
                          className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Save Custom Role</span>
                        </button>
                      </form>
                    )}

                    {customRoles.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                        {customRoles.map((cr) => (
                          <div key={cr.id} className="rounded-lg border border-slate-200 p-4 flex justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-slate-900">
                                {locale === 'bn' ? cr.nameBn : locale === 'ar' ? cr.nameAr : cr.nameEn}
                              </p>
                              <p className="text-xs text-slate-500">
                                Key: <span className="font-mono">{cr.key}</span> · Base: {cr.baseCategory}
                              </p>
                              <p className="mt-2 text-[11px] font-mono text-emerald-900">
                                {(cr.permissions || []).slice(0, 8).join(' · ')}
                                {(cr.permissions || []).length > 8 ? ' ...' : ''}
                              </p>
                            </div>
                            {can('roles', 'delete') && !cr.isSystem && (
                              <button
                                type="button"
                                onClick={() =>
                                  void deleteCustomRole(activeTenant.id, cr.id, fbUser).then(() =>
                                    loadTenantWorkspace(),
                                  )
                                }
                                className="text-slate-400 hover:text-red-600 self-start"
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

              {/* 4. FLEXIBLE ACADEMICS STUDIO */}
              {activeTab === 'academics' && (
                <AcademicsStudio
                  tenantId={activeTenant.id}
                  fbUser={fbUser}
                  canEdit={can('academics', 'create') || can('academics', 'edit')}
                  academicYears={academicYears}
                  academicTerms={academicTerms}
                  departments={departments}
                  classes={classes}
                  sections={sections}
                  subjects={subjects}
                  classSubjects={classSubjects}
                  syllabuses={syllabuses}
                  teachers={teachers}
                  onRefresh={loadTenantWorkspace}
                  onNotify={onNotify}
                />
              )}

              {/* 4B. ADMISSION APPLICATIONS */}
              {activeTab === 'admissions' && (
                <AdmissionsManager
                  tenantId={activeTenant.id}
                  fbUser={fbUser}
                  canApprove={can('students', 'approve') || can('students', 'manage')}
                  canCreate={can('students', 'create')}
                  admissions={admissions}
                  students={students}
                  academicYears={academicYears}
                  departments={departments}
                  classes={classes}
                  sections={sections}
                  onRefresh={loadTenantWorkspace}
                  onNotify={onNotify}
                />
              )}

              {/* 5. STUDENTS MANAGEMENT & 8-TAB DOSSIER */}
              {activeTab === 'students' && (
                <StudentsManager
                  tenantId={activeTenant.id}
                  madrasaName={getLocalizedTenantName(activeTenant, locale)}
                  fbUser={fbUser}
                  canCreate={can('students', 'create')}
                  canEdit={can('students', 'edit')}
                  canDelete={can('students', 'delete')}
                  canExport={can('students', 'export')}
                  canViewFinance={can('finance', 'view')}
                  students={students}
                  academicYears={academicYears}
                  departments={departments}
                  classes={classes}
                  sections={sections}
                  studentAttendance={studentAttendance}
                  examMarks={examMarks}
                  examinations={examinations}
                  finance={finance}
                  onRefresh={loadTenantWorkspace}
                  onNotify={onNotify}
                />
              )}

              {/* 6. TEACHERS & STAFF */}
              {activeTab === 'teachers' && (
                <TeachersManager
                  tenantId={activeTenant.id}
                  fbUser={fbUser}
                  canManage={can('teachers', 'create') || can('teachers', 'edit')}
                  canViewSalary={can('finance', 'view') || can('teachers', 'manage')}
                  canExport={can('teachers', 'export') || can('reports', 'export')}
                  teachers={teachers}
                  departments={departments}
                  classes={classes}
                  subjects={subjects}
                  onRefresh={loadTenantWorkspace}
                  onNotify={onNotify}
                />
              )}

              {/* 7. ATTENDANCE MANAGEMENT */}
              {activeTab === 'attendance' && (
                <AttendanceManager
                  tenantId={activeTenant.id}
                  tenantSlug={activeTenant.slug}
                  fbUser={fbUser}
                  canCreate={can('attendance', 'create')}
                  canEdit={can('attendance', 'edit')}
                  canExport={can('attendance', 'export') || can('reports', 'export')}
                  academicYears={academicYears}
                  classes={classes}
                  sections={sections}
                  students={students}
                  teachers={teachers}
                  studentAttendance={studentAttendance}
                  staffAttendance={staffAttendance}
                  onRefresh={loadTenantWorkspace}
                  onNotify={onNotify}
                />
              )}

              {/* 8. EXAMINATIONS & RESULTS */}
              {activeTab === 'exams' && (
                <ExamsResultsManager
                  tenantId={activeTenant.id}
                  tenantSlug={activeTenant.slug}
                  madrasaName={getLocalizedTenantName(activeTenant, locale)}
                  fbUser={fbUser}
                  membership={activeMembership}
                  canCreate={can('exams', 'create')}
                  canEdit={can('exams', 'edit')}
                  canDelete={can('exams', 'delete')}
                  canExport={can('exams', 'export') || can('reports', 'export')}
                  academicYears={academicYears}
                  academicTerms={academicTerms}
                  classes={classes}
                  subjects={subjects}
                  classSubjects={classSubjects}
                  students={students}
                  gradingScales={gradingScales}
                  examinations={examinations}
                  examMarks={examMarks}
                  onRefresh={loadTenantWorkspace}
                  onNotify={onNotify}
                />
              )}

              {/* 8B. CLASS TIMETABLE & ROUTINE */}
              {activeTab === 'timetable' && (
                <TimetableCalendarPanel
                  mode="timetable"
                  tenantId={activeTenant.id}
                  madrasaName={getLocalizedTenantName(activeTenant, locale)}
                  fbUser={fbUser}
                  membership={activeMembership}
                  canEdit={can('academics', 'create') || can('academics', 'edit')}
                  academicYears={academicYears}
                  classes={classes}
                  sections={sections}
                  subjects={subjects}
                  teachers={teachers}
                  routines={routines}
                  calendarEvents={calendarEvents}
                  onRefresh={loadTenantWorkspace}
                  onNotify={onNotify}
                />
              )}

              {/* 8C. ACADEMIC CALENDAR */}
              {activeTab === 'calendar' && (
                <TimetableCalendarPanel
                  mode="calendar"
                  tenantId={activeTenant.id}
                  madrasaName={getLocalizedTenantName(activeTenant, locale)}
                  fbUser={fbUser}
                  membership={activeMembership}
                  canEdit={can('academics', 'create') || can('academics', 'edit')}
                  academicYears={academicYears}
                  classes={classes}
                  sections={sections}
                  subjects={subjects}
                  teachers={teachers}
                  routines={routines}
                  calendarEvents={calendarEvents}
                  onRefresh={loadTenantWorkspace}
                  onNotify={onNotify}
                />
              )}

              {/* 9. COMPLETE FINANCIAL MANAGEMENT SUITE */}
              {activeTab === 'finance' && (
                <FinanceSuiteManager
                  tenantId={activeTenant.id}
                  tenantSlug={activeTenant.slug}
                  madrasaName={getLocalizedTenantName(activeTenant, locale)}
                  fbUser={fbUser}
                  membership={activeMembership}
                  canCreate={can('finance', 'create')}
                  canApprove={can('finance', 'approve') || activeMembership?.roleKey === 'muhtamim' || activeMembership?.roleKey === 'madrasa_admin'}
                  canExport={can('finance', 'export') || can('reports', 'export')}
                  canManagePayroll={
                    can('finance', 'view') &&
                    (activeMembership?.roleKey === 'muhtamim' ||
                      activeMembership?.roleKey === 'madrasa_admin' ||
                      activeMembership?.roleKey === 'muhasib')
                  }
                  students={students}
                  teachers={teachers}
                  classes={classes}
                  categories={financeCategories}
                  accounts={financeAccounts}
                  transfers={financeTransfers}
                  finance={finance}
                  feeStructures={feeStructures}
                  studentFees={studentFees}
                  feePayments={feePayments}
                  donations={donations}
                  salaryStructures={salaryStructures}
                  payrollRecords={payrollRecords}
                  onRefresh={loadTenantWorkspace}
                  onNotify={onNotify}
                />
              )}

              {/* STAGE 6: HIFZ & NAZERA TRACKER */}
              {activeTab === 'hifz' && (
                <HifzTrackerManager
                  tenant={activeTenant}
                  user={fbUser}
                  students={students}
                  logs={hifzLogs}
                  evaluations={hifzEvaluations}
                  canManage={can('academics', 'edit') || can('students', 'edit')}
                  isAdmin={can('settings', 'edit')}
                  onRefresh={loadTenantWorkspace}
                  notify={(msg, tone) => onNotify(tone === 'err' ? 'error' : 'success', msg)}
                />
              )}

              {/* STAGE 6: BOARDING, MESS & DARUL IQAMA */}
              {activeTab === 'hostel' && (
                <HostelMessManager
                  tenant={activeTenant}
                  user={fbUser}
                  students={students}
                  financeAccounts={financeAccounts}
                  rooms={hostelRooms}
                  allocations={hostelAllocations}
                  meals={messMeals}
                  expenses={messExpenses}
                  isAdmin={can('settings', 'edit')}
                  canManage={can('students', 'edit') || can('finance', 'create')}
                  onRefresh={loadTenantWorkspace}
                  notify={(msg, tone) => onNotify(tone === 'err' ? 'error' : 'success', msg)}
                />
              )}

              {/* STAGE 6: ONLINE PAYMENT GATEWAYS */}
              {activeTab === 'online_payments' && (
                <OnlinePaymentsManager
                  tenant={activeTenant}
                  user={fbUser}
                  membership={activeMembership ?? undefined}
                  config={paymentGatewayConfig}
                  payments={onlinePayments}
                  financeAccounts={financeAccounts}
                  canManage={can('finance', 'approve') || can('finance', 'edit')}
                  onRefresh={loadTenantWorkspace}
                  notify={(msg, tone) => onNotify(tone === 'err' ? 'error' : 'success', msg)}
                />
              )}

              {/* STAGE 6: SMS, WHATSAPP & EMAIL AUTOMATION */}
              {activeTab === 'automation' && automationSettings && (
                <AutomationManager
                  tenant={activeTenant}
                  user={fbUser}
                  membership={activeMembership ?? undefined}
                  settings={automationSettings}
                  logs={commLogs}
                  students={students}
                  attendance={studentAttendance}
                  invoices={studentFees}
                  examinations={examinations}
                  examMarks={examMarks}
                  donations={donations}
                  isAdmin={can('settings', 'edit')}
                  onRefresh={loadTenantWorkspace}
                  notify={(msg, tone) => onNotify(tone === 'err' ? 'error' : 'success', msg)}
                />
              )}

              {/* STAGE 6: DEDICATED GUARDIAN & STUDENT PORTAL */}
              {activeTab === 'portal' && (
                <GuardianStudentPortal
                  tenant={activeTenant}
                  user={fbUser}
                  membership={activeMembership ?? undefined}
                  gatewayConfig={paymentGatewayConfig}
                  allStudentsForAdmin={students}
                  notices={websiteNotices}
                  membersForAdmin={members}
                  isAdminOrStaff={
                    activeMembership?.roleKey !== 'guardian' &&
                    activeMembership?.roleKey !== 'student' &&
                    (can('students', 'view') || can('settings', 'edit'))
                  }
                  notify={(msg, tone) => onNotify(tone === 'err' ? 'error' : 'success', msg)}
                />
              )}

              {/* STAGE 7: ID CARDS, ADMIT CARDS & CERTIFICATES WITH QR */}
              {activeTab === 'documents' && (
                <DocumentGeneratorManager
                  tenant={activeTenant}
                  user={fbUser}
                  students={students}
                  teachers={teachers}
                  documents={issuedDocuments}
                  canManage={can('students', 'edit') || can('teachers', 'edit') || can('exams', 'edit')}
                  isAdmin={can('settings', 'edit')}
                  onRefresh={loadTenantWorkspace}
                  notify={(msg, tone) => onNotify(tone === 'err' ? 'error' : 'success', msg)}
                />
              )}

              {/* STAGE 7: KUTUBKHANA (LIBRARY) */}
              {activeTab === 'library' && (
                <LibraryManager
                  tenant={activeTenant}
                  user={fbUser}
                  students={students}
                  teachers={teachers}
                  books={libraryBooks}
                  issues={libraryIssues}
                  canManage={can('academics', 'edit') || can('students', 'edit')}
                  isAdmin={can('settings', 'edit')}
                  onRefresh={loadTenantWorkspace}
                  notify={(msg, tone) => onNotify(tone === 'err' ? 'error' : 'success', msg)}
                />
              )}

              {/* STAGE 7: DARUL IFTA / ONLINE FATWA */}
              {activeTab === 'darul_ifta' && (
                <DarulIftaManager
                  tenant={activeTenant}
                  user={fbUser}
                  fatwas={fatwaQuestions}
                  members={members}
                  canManage={can('cms', 'edit') || can('academics', 'edit')}
                  isAdmin={can('settings', 'edit') || can('cms', 'approve')}
                  onRefresh={loadTenantWorkspace}
                  notify={(msg, tone) => onNotify(tone === 'err' ? 'error' : 'success', msg)}
                />
              )}

              {/* STAGE 7: FAREGEEN (ALUMNI) & MULTI-BRANCH */}
              {activeTab === 'alumni_branches' && (
                <AlumniBranchesManager
                  tenant={activeTenant}
                  students={students}
                  alumni={alumniRecords}
                  events={alumniEvents}
                  branches={madrasaBranches}
                  canManage={can('students', 'edit') || can('settings', 'edit')}
                  isAdmin={can('settings', 'edit')}
                  onRefresh={loadTenantWorkspace}
                  notify={(msg, tone) => onNotify(tone === 'err' ? 'error' : 'success', msg)}
                />
              )}

              {/* 10. CMS & WEBSITE BUILDER STUDIO */}
              {activeTab === 'cms' && (
                <CmsBuilderStudio
                  tenant={activeTenant}
                  fbUser={fbUser}
                  membership={activeMembership}
                  departments={departments}
                  classes={classes}
                  teachers={teachers}
                  tenantSettings={settings}
                  legacyPosts={cmsPosts}
                  inquiries={inquiries}
                  can={can}
                  onRefreshWorkspace={loadTenantWorkspace}
                  onNotify={(msg, type) => onNotify(type, msg)}
                />
              )}

              {/* 11. CENTRALIZED 12-REPORT CENTER */}
              {activeTab === 'reports' && (
                <ErpReportsCenter
                  tenantSlug={activeTenant.slug}
                  madrasaName={getLocalizedTenantName(activeTenant, locale)}
                  canExport={can('reports', 'export')}
                  canViewFinance={can('finance', 'view')}
                  canViewSalary={
                    can('finance', 'view') &&
                    (activeMembership?.roleKey === 'muhtamim' ||
                      activeMembership?.roleKey === 'madrasa_admin' ||
                      activeMembership?.roleKey === 'muhasib')
                  }
                  students={students}
                  teachers={teachers}
                  departments={departments}
                  classes={classes}
                  academicYears={academicYears}
                  studentAttendance={studentAttendance}
                  examinations={examinations}
                  examMarks={examMarks}
                  gradingScales={gradingScales}
                  admissions={admissions}
                  finance={finance}
                  studentFees={studentFees}
                  feePayments={feePayments}
                  donations={donations}
                  payrollRecords={payrollRecords}
                  onNotify={onNotify}
                />
              )}

              {/* 12. SETTINGS & AUDIT LOGS */}
              {activeTab === 'settings' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleSaveSettings}
                    className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 max-w-2xl"
                  >
                    <h3 className="text-base font-semibold text-slate-900">{t('erSettings')}</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Academic Year
                        </label>
                        <input
                          type="text"
                          value={setAcYear}
                          onChange={(e) => setSetAcYear(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Timezone
                        </label>
                        <input
                          type="text"
                          value={setTimezone}
                          onChange={(e) => setSetTimezone(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Default Public Website Language
                      </label>
                      <select
                        value={setPubLocale}
                        onChange={(e) => setSetPubLocale(e.target.value as Locale)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="bn">Bangla (বাংলা)</option>
                        <option value="ar">Arabic (العربية)</option>
                        <option value="en">English</option>
                      </select>
                    </div>
                    <label className="flex items-center gap-2.5 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={setAdmissionsOpen}
                        onChange={(e) => setSetAdmissionsOpen(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-900"
                      />
                      <span>Admissions currently open on public website</span>
                    </label>
                    {can('settings', 'edit') && (
                      <button
                        type="submit"
                        className="rounded-lg bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                      >
                        {t('save')}
                      </button>
                    )}
                  </form>

                  <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <h3 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
                      Tenant Audit Logs
                    </h3>
                    {auditLogs.length === 0 ? (
                      <p className="mt-4 text-sm text-slate-500">{t('noRecords')}</p>
                    ) : (
                      <div className="overflow-x-auto mt-2">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-xs text-slate-500">
                              <th className="py-2.5 pe-4 text-start font-medium">Action</th>
                              <th className="py-2.5 pe-4 text-start font-medium">Actor</th>
                              <th className="py-2.5 text-start font-medium">Summary</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {auditLogs.map((log) => (
                              <tr key={log.id}>
                                <td className="py-2.5 pe-4 font-mono text-xs text-emerald-900">
                                  {log.action}
                                </td>
                                <td className="py-2.5 pe-4 text-slate-600">{log.actorEmail}</td>
                                <td className="py-2.5 text-slate-700">{log.summary}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </Suspense>
          )}
        </main>
      </div>

      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        description={t('confirmDeleteDesc')}
        onCancel={() => setConfirmState((prev) => ({...prev, open: false}))}
        onConfirm={() => {
          const fn = confirmState.onConfirm;
          setConfirmState((prev) => ({...prev, open: false}));
          void fn();
        }}
      />
    </div>
  );
};
