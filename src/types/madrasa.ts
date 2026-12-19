export type Locale = 'bn' | 'ar' | 'en';

export type PlanTier = 'free' | 'basic' | 'standard' | 'premium' | 'markaz';
export type TenantStatus = 'active' | 'pending' | 'suspended';
export type InstitutionType =
  | 'qawmi_kitab'
  | 'hifz_noorani'
  | 'mohila_madrasa'
  | 'darul_ifta'
  | 'maktab';

export type RoleKey =
  | 'muhtamim'
  | 'madrasa_admin'
  | 'nazim_e_talimat'
  | 'muhasib'
  | 'ustad'
  | 'katib'
  | 'student'
  | 'guardian';

export type RbacModule =
  | 'students'
  | 'teachers'
  | 'attendance'
  | 'exams'
  | 'finance'
  | 'cms'
  | 'academics'
  | 'users'
  | 'roles'
  | 'reports'
  | 'settings';

export type RbacAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'export'
  | 'manage';

export type PermissionKey = `${RbacModule}.${RbacAction}`;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  preferredLocale: Locale;
  activeTenantId?: string;
  isPlatformAdmin: boolean;
  status?: 'active' | 'disabled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Tenant {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  nameAr: string;
  institutionType?: InstitutionType;
  motto?: string;
  boardAffiliation?: string;
  establishedYear?: number;
  email?: string;
  phone?: string;
  address?: string;
  district?: string;
  upazila?: string;
  logoUrl?: string;
  subdomainHost?: string;
  customDomain?: string;
  adminContactName?: string;
  primaryColor?: string;
  planTier: PlanTier;
  status: TenantStatus;
  isPublic: boolean;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TenantMembership {
  id: string;
  tenantId: string;
  userId: string;
  userEmail: string;
  displayName?: string;
  roleKey: RoleKey;
  customRoleId?: string;
  customRoleName?: string;
  permissions?: string[];
  status: 'active' | 'invited' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomRole {
  id: string;
  tenantId: string;
  key: string;
  baseCategory?: RoleKey;
  nameEn: string;
  nameBn: string;
  nameAr: string;
  description?: string;
  permissions?: string[];
  isSystem: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TenantSettings {
  tenantId: string;
  academicYear: string;
  currency: 'BDT';
  timezone: string;
  defaultPublicLocale: Locale;
  admissionsOpen: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformSettings {
  id: string;
  platformName: string;
  allowSelfRegistration: boolean;
  defaultPlan: PlanTier;
  maintenanceMode: boolean;
  supportEmail?: string;
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  tenantId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: unknown;
}

export interface Department {
  id: string;
  tenantId: string;
  nameEn: string;
  nameBn: string;
  nameAr: string;
  description?: string;
  headTeacher?: string;
  isActive?: boolean;
  sortOrder?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JamatClass {
  id: string;
  tenantId: string;
  departmentId: string;
  nameEn: string;
  nameBn: string;
  nameAr: string;
  capacity: number;
  isActive?: boolean;
  sortOrder?: number;
  classTeacherId?: string;
  classTeacherName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentDocumentLink {
  name: string;
  docType: string;
  url: string;
}

export interface StudentAcademicHistoryEntry {
  academicYear: string;
  jamatName: string;
  sectionName?: string;
  action: 'admitted' | 'promoted' | 'transferred' | 'graduated' | 'archived';
  date: string;
  notes?: string;
}

export interface Student {
  id: string;
  tenantId: string;
  studentCode?: string;
  admissionNo: string;
  fullName: string;
  nameBn?: string;
  nameAr?: string;
  fatherName?: string;
  motherName?: string;
  guardianName: string;
  guardianRelation?: string;
  guardianPhone?: string;
  dateOfBirth?: string;
  gender?: 'male' | 'female';
  presentAddress?: string;
  permanentAddress?: string;
  contactNumber?: string;
  emergencyContact?: string;
  previousInstitution?: string;
  admissionDate?: string;
  academicYearId?: string;
  academicYearName?: string;
  departmentId?: string;
  departmentName: string;
  classId?: string;
  jamatName: string;
  sectionId?: string;
  sectionName?: string;
  residentialType: 'residential' | 'non_residential' | 'lillah';
  photoUrl?: string;
  documents?: StudentDocumentLink[];
  remarks?: string;
  academicHistory?: StudentAcademicHistoryEntry[];
  status: 'active' | 'leave' | 'transferred' | 'graduated' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Teacher {
  id: string;
  tenantId: string;
  employeeCode: string;
  fullName: string;
  staffType?: 'teacher' | 'staff';
  photoUrl?: string;
  designation: string;
  departmentName: string;
  qualification?: string;
  phone?: string;
  email?: string;
  address?: string;
  joiningDate?: string;
  assignedClassIds?: string[];
  assignedSubjectIds?: string[];
  monthlySalaryBdt: number;
  status: 'active' | 'on_leave' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  tenantId: string;
  date: string;
  jamatName: string;
  presentCount: number;
  absentCount: number;
  leaveCount: number;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamRecord {
  id: string;
  tenantId: string;
  termName: string;
  jamatName: string;
  subjectName: string;
  studentName: string;
  marksObtained: number;
  totalMarks: number;
  gradeLabel: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PaymentMethod = 'cash' | 'bank' | 'mfs' | 'cheque';

export interface FinanceTransaction {
  id: string;
  tenantId: string;
  voucherNo: string;
  txType: 'income' | 'expense';
  category: string;
  description?: string;
  amountBdt: number;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  paymentMethod?: PaymentMethod;
  accountId?: string;
  accountName?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  studentId?: string;
  studentName?: string;
  isReversed?: boolean;
  reversalOfTxId?: string;
  reversedByTxId?: string;
  reversalReason?: string;
  txDate: string;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ============================================================================
// Financial, Fees, Donations, Cashbook, Payroll, Notifications & Subscriptions (Stage 5)
// ============================================================================
export interface FinanceCategory {
  id: string;
  tenantId: string;
  txType: 'income' | 'expense';
  nameEn: string;
  nameBn?: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FinanceAccount {
  id: string;
  tenantId: string;
  name: string;
  accountType: 'cash' | 'bank' | 'mfs';
  providerName?: string;
  accountNumber?: string;
  openingBalanceBdt: number;
  currentBalanceBdt: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FinanceTransfer {
  id: string;
  tenantId: string;
  transferNo: string;
  fromAccountId: string;
  fromAccountName: string;
  toAccountId: string;
  toAccountName: string;
  amountBdt: number;
  transferDate: string;
  notes?: string;
  recordedBy: string;
  isReversed?: boolean;
  reversalReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type FeeType = 'admission' | 'monthly' | 'exam' | 'hostel' | 'other';

export interface FeeStructure {
  id: string;
  tenantId: string;
  name: string;
  feeType: FeeType;
  academicYearId?: string;
  classId?: string;
  jamatName?: string;
  residentialType?: 'all' | 'residential' | 'non_residential' | 'lillah';
  amountBdt: number;
  frequency: 'one_time' | 'monthly' | 'per_exam';
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentFeeInvoice {
  id: string;
  tenantId: string;
  invoiceNo: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  classId?: string;
  jamatName: string;
  feeStructureId?: string;
  feeName: string;
  feeType: FeeType;
  billingMonth?: string;
  dueDate: string;
  amountDueBdt: number;
  paidAmountBdt: number;
  balanceDueBdt: number;
  status: 'unpaid' | 'partial' | 'paid' | 'waived';
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FeePayment {
  id: string;
  tenantId: string;
  receiptNo: string;
  invoiceId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  jamatName: string;
  feeName: string;
  amountBdt: number;
  paymentMethod: PaymentMethod;
  accountId?: string;
  accountName?: string;
  paymentDate: string;
  financeTxId?: string;
  notes?: string;
  recordedBy: string;
  isReversed?: boolean;
  reversalReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DonationCategory = 'lillah' | 'zakat' | 'sadaqah' | 'general' | 'construction';

export interface DonationRecord {
  id: string;
  tenantId: string;
  receiptNo: string;
  donorName: string;
  donorPhone?: string;
  donorAddress?: string;
  isAnonymous: boolean;
  category: DonationCategory;
  amountBdt: number;
  paymentMethod: PaymentMethod;
  accountId?: string;
  accountName?: string;
  donationDate: string;
  notes?: string;
  financeTxId?: string;
  recordedBy: string;
  isReversed?: boolean;
  reversalReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SalaryStructure {
  id: string;
  tenantId: string;
  teacherId: string;
  employeeCode: string;
  staffName: string;
  designation: string;
  baseSalaryBdt: number;
  housingAllowanceBdt: number;
  medicalAllowanceBdt: number;
  otherAllowanceBdt: number;
  deductionBdt: number;
  netSalaryBdt: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PayrollRecord {
  id: string;
  tenantId: string;
  slipNo: string;
  teacherId: string;
  employeeCode: string;
  staffName: string;
  designation: string;
  salaryMonth: string;
  baseSalaryBdt: number;
  allowancesBdt: number;
  deductionsBdt: number;
  netSalaryBdt: number;
  status: 'unpaid' | 'paid';
  paidDate?: string;
  paymentMethod?: PaymentMethod;
  accountId?: string;
  accountName?: string;
  financeTxId?: string;
  notes?: string;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NotificationCategory =
  | 'new_admission'
  | 'important_notice'
  | 'attendance_reminder'
  | 'exam_announcement'
  | 'fee_due_reminder'
  | 'financial_approval_request'
  | 'admin_update';

export interface TenantNotification {
  id: string;
  tenantId: string;
  category: NotificationCategory;
  title: string;
  message: string;
  targetRoles?: RoleKey[];
  targetUid?: string;
  linkTab?: string;
  readByUids: string[];
  channelReadiness?: {
    inApp: boolean;
    emailReady: boolean;
    smsReady: boolean;
    pushReady: boolean;
  };
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TenantSubscription {
  id: string;
  tenantId: string;
  planId: PlanTier;
  status: 'trial' | 'active' | 'past_due' | 'cancelled';
  billingCycle: 'monthly' | 'yearly';
  trialEndsAt?: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  notes?: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ============================================================================
// Complete Madrasa ERP & Academic Management Types (Stage 4)
// ============================================================================
export interface AcademicYear {
  id: string;
  tenantId: string;
  name: string;
  hijriRange?: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AcademicTerm {
  id: string;
  tenantId: string;
  academicYearId: string;
  nameEn: string;
  nameBn: string;
  nameAr: string;
  startDate?: string;
  endDate?: string;
  isActive: boolean;
  sortOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AcademicSection {
  id: string;
  tenantId: string;
  classId: string;
  name: string;
  roomNo?: string;
  capacity: number;
  isActive: boolean;
  sortOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SubjectCategory = 'kitab' | 'hifz' | 'tajweed' | 'arabic' | 'general';

export interface Subject {
  id: string;
  tenantId: string;
  code: string;
  nameEn: string;
  nameBn: string;
  nameAr: string;
  subjectType: SubjectCategory;
  isActive: boolean;
  sortOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClassSubject {
  id: string;
  tenantId: string;
  academicYearId: string;
  classId: string;
  subjectId: string;
  teacherId?: string;
  fullMarks: number;
  passMarks: number;
  sortOrder: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Syllabus {
  id: string;
  tenantId: string;
  academicYearId: string;
  classId: string;
  subjectId: string;
  termId?: string;
  kitabName: string;
  chaptersSummary: string;
  notes?: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave';

export interface StudentAttendance {
  id: string;
  tenantId: string;
  date: string;
  academicYearId?: string;
  classId: string;
  jamatName: string;
  sectionId?: string;
  sectionName?: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  status: AttendanceStatus;
  remarks?: string;
  markedBy: string;
  correctedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffAttendance {
  id: string;
  tenantId: string;
  date: string;
  teacherId: string;
  employeeCode: string;
  staffName: string;
  designation: string;
  status: AttendanceStatus;
  checkInTime?: string;
  remarks?: string;
  markedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GradingRuleBand {
  gradeLabel: string;
  minPercentage: number;
  maxPercentage: number;
  gpaPoint: number;
  isPassing: boolean;
}

export interface GradingScale {
  id: string;
  tenantId: string;
  name: string;
  systemType: 'qawmi_taqdir' | 'gpa_standard' | 'marks_only';
  bands: GradingRuleBand[];
  isDefault: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExaminationSubjectConfig {
  subjectId: string;
  subjectName: string;
  fullMarks: number;
  passMarks: number;
  assessmentType: 'written' | 'oral' | 'hifz' | 'practical';
}

export interface Examination {
  id: string;
  tenantId: string;
  name: string;
  academicYearId: string;
  academicYearName: string;
  termId?: string;
  termName: string;
  classId: string;
  jamatName: string;
  examDate: string;
  gradingScaleId: string;
  subjects: ExaminationSubjectConfig[];
  status: 'scheduled' | 'marks_entry' | 'published';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamMarkEntry {
  id: string;
  tenantId: string;
  examId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  classId: string;
  subjectId: string;
  subjectName: string;
  marksObtained: number;
  fullMarks: number;
  passMarks: number;
  isAbsent: boolean;
  gradeLabel: string;
  passed: boolean;
  remarks?: string;
  enteredBy: string;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RoutineDay =
  | 'saturday'
  | 'sunday'
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday';

export interface ClassRoutineSlot {
  id: string;
  tenantId: string;
  academicYearId?: string;
  classId: string;
  jamatName: string;
  sectionId?: string;
  sectionName?: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  dayOfWeek: RoutineDay;
  startTime: string;
  endTime: string;
  roomNo?: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CalendarEventCategory =
  | 'academic'
  | 'exam'
  | 'holiday'
  | 'admission'
  | 'institutional';

export interface AcademicCalendarEvent {
  id: string;
  tenantId: string;
  title: string;
  category: CalendarEventCategory;
  startDate: string;
  endDate?: string;
  description?: string;
  isPublic: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdmissionApplication {
  id: string;
  tenantId: string;
  applicationNo: string;
  applicantNameEn: string;
  applicantNameBn?: string;
  applicantNameAr?: string;
  fatherName: string;
  motherName?: string;
  guardianName: string;
  guardianPhone: string;
  dateOfBirth?: string;
  gender: 'male' | 'female';
  presentAddress?: string;
  permanentAddress?: string;
  emergencyContact?: string;
  previousInstitution?: string;
  desiredAcademicYearId?: string;
  desiredDepartmentId?: string;
  desiredDepartmentName: string;
  desiredClassId?: string;
  desiredJamatName: string;
  residentialType: 'residential' | 'non_residential' | 'lillah';
  notes?: string;
  status: 'pending' | 'under_review' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  convertedStudentId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CmsPost {
  id: string;
  tenantId: string;
  postType: 'notice' | 'news' | 'event' | 'academic';
  title: string;
  summary: string;
  eventDate?: string;
  isPublished: boolean;
  authorUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicInquiry {
  id: string;
  tenantId: string;
  senderName: string;
  phone: string;
  subject: string;
  message: string;
  status: 'new' | 'reviewed';
  createdAt?: unknown;
}

// ============================================================================
// Independent Website & CMS Builder Types (Stage 3)
// ============================================================================
export type WebsiteTemplateId =
  | 'traditional_islamic'
  | 'modern_institutional'
  | 'minimal_clean';

export type WebsiteHeaderStyle = 'classic' | 'centered' | 'minimal';

export type WebsiteSectionType =
  | 'hero'
  | 'about'
  | 'principal_message'
  | 'departments'
  | 'programs'
  | 'teachers'
  | 'notices'
  | 'news_events'
  | 'gallery'
  | 'admissions'
  | 'contact';

export type CmsPublishStatus = 'draft' | 'published' | 'archived';

export interface WebsiteTemplate {
  id: WebsiteTemplateId;
  nameEn: string;
  nameBn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionBn: string;
  descriptionAr: string;
  defaultPrimaryColor: string;
  defaultSecondaryColor: string;
  defaultHeaderStyle: WebsiteHeaderStyle;
  previewImageUrl: string;
}

export interface PublicFacultyProfile {
  name: string;
  designation: string;
  department: string;
  qualification?: string;
  photoUrl?: string;
}

export interface WebsiteSettings {
  tenantId: string;
  templateId: WebsiteTemplateId;
  siteTitleEn: string;
  siteTitleBn: string;
  siteTitleAr: string;
  taglineEn: string;
  taglineBn: string;
  taglineAr: string;
  logoUrl?: string;
  faviconUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  headerStyle: WebsiteHeaderStyle;
  footerTextEn: string;
  footerTextBn: string;
  footerTextAr: string;
  contactPhone: string;
  contactEmail: string;
  contactAddress: string;
  socialFacebook?: string;
  socialYoutube?: string;
  socialWhatsapp?: string;
  socialWebsite?: string;
  enabledLanguages: Locale[];
  defaultLanguage: Locale;
  featuredHeroImage: string;
  featuredAboutImage: string;
  principalName: string;
  principalTitle: string;
  principalMessageEn: string;
  principalMessageBn: string;
  principalMessageAr: string;
  facultyProfiles?: PublicFacultyProfile[];
  publishingMode: 'draft' | 'published';
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WebsitePage {
  id: string;
  tenantId: string;
  slug: string;
  titleEn: string;
  titleBn: string;
  titleAr: string;
  contentEn: string;
  contentBn: string;
  contentAr: string;
  featuredImage?: string;
  seoTitle?: string;
  seoDescription?: string;
  status: CmsPublishStatus;
  authorUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WebsiteSection {
  id: string;
  tenantId: string;
  sectionType: WebsiteSectionType;
  titleEn: string;
  titleBn: string;
  titleAr: string;
  subtitleEn?: string;
  subtitleBn?: string;
  subtitleAr?: string;
  bodyEn?: string;
  bodyBn?: string;
  bodyAr?: string;
  imageUrl?: string;
  ctaLabelEn?: string;
  ctaLabelBn?: string;
  ctaLabelAr?: string;
  ctaHref?: string;
  sortOrder: number;
  enabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WebsiteNavItem {
  id: string;
  tenantId: string;
  labelEn: string;
  labelBn: string;
  labelAr: string;
  targetType: 'builtin' | 'page' | 'external';
  targetValue: string;
  sortOrder: number;
  visible: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WebsiteNotice {
  id: string;
  tenantId: string;
  titleEn: string;
  titleBn: string;
  titleAr: string;
  bodyEn: string;
  bodyBn: string;
  bodyAr: string;
  publishDate: string;
  expiryDate?: string;
  isPinned: boolean;
  attachmentUrl?: string;
  attachmentName?: string;
  status: 'draft' | 'published';
  authorUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WebsiteNewsItem {
  id: string;
  tenantId: string;
  titleEn: string;
  titleBn: string;
  titleAr: string;
  summaryEn: string;
  summaryBn: string;
  summaryAr: string;
  bodyEn: string;
  bodyBn: string;
  bodyAr: string;
  imageUrl?: string;
  publishDate: string;
  scheduledAt?: string;
  status: 'draft' | 'published';
  authorUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WebsiteEventItem {
  id: string;
  tenantId: string;
  titleEn: string;
  titleBn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionBn: string;
  descriptionAr: string;
  eventDate: string;
  venue: string;
  imageUrl?: string;
  status: 'draft' | 'published';
  authorUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WebsiteMediaItem {
  id: string;
  tenantId: string;
  fileName: string;
  fileType: 'image' | 'pdf';
  mimeType: string;
  sizeBytes: number;
  url: string;
  storagePath?: string;
  altText?: string;
  accessScope: 'public' | 'private';
  uploadedBy: string;
  createdAt?: unknown;
}

export interface WebsiteGalleryItem {
  id: string;
  tenantId: string;
  titleEn: string;
  titleBn: string;
  titleAr: string;
  captionEn?: string;
  captionBn?: string;
  captionAr?: string;
  category: string;
  imageUrl: string;
  status: 'draft' | 'published';
  sortOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WebsiteTranslationItem {
  id: string;
  tenantId: string;
  key: string;
  en: string;
  bn: string;
  ar: string;
  approvedBy: string;
  updatedAt?: unknown;
}

export interface WebsiteBundle {
  settings: WebsiteSettings;
  pages: WebsitePage[];
  sections: WebsiteSection[];
  navigation: WebsiteNavItem[];
  notices: WebsiteNotice[];
  news: WebsiteNewsItem[];
  events: WebsiteEventItem[];
  gallery: WebsiteGalleryItem[];
  translations: WebsiteTranslationItem[];
}

// ============================================================================
// Stage 6 Modules: Hifz/Nazera, Hostel/Mess, Automation, Payments & Portal
// ============================================================================

// 1. Hifz & Nazera Daily Tracker
export type HifzTrackType = 'hifz' | 'nazera' | 'qaida';
export type HifzQualityGrade = 'mumtaz' | 'jayyid_jiddan' | 'jayyid' | 'maqbul' | 'needs_repeat';

export interface HifzDailyLog {
  id: string;
  tenantId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  logDate: string; // YYYY-MM-DD
  trackType: HifzTrackType;
  paraNo: number; // 1-30
  sabaqDetail: string; // New lesson (e.g. "Page 4, Line 1-15")
  sabaqLines: number;
  sabqiDetail: string; // Saat Sabaq / Recent revision
  amukhtaDetail: string; // Manzil / Long-term revision
  lokmaCount: number; // Mistakes / prompts count
  qualityGrade: HifzQualityGrade;
  ustadRemarks?: string;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HifzEvaluation {
  id: string;
  tenantId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  evaluationMonth: string; // YYYY-MM
  trackType: HifzTrackType;
  completedParas: number; // 0-30
  totalLogsCount: number;
  totalLokmaCount: number;
  averageLinesPerDay: number;
  overallGrade: HifzQualityGrade;
  ustadComment?: string;
  evaluatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 2. Boarding, Mess & Darul Iqama (Hostel)
export interface HostelRoom {
  id: string;
  tenantId: string;
  roomNo: string;
  buildingName: string;
  floorLabel?: string;
  capacity: number;
  roomType: 'paid' | 'lillah' | 'mixed';
  monthlySeatRentBdt: number;
  isActive: boolean;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HostelAllocation {
  id: string;
  tenantId: string;
  roomId: string;
  roomNo: string;
  seatNo: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  jamatName: string;
  boarderType: 'paid' | 'lillah';
  monthlyFeeBdt: number;
  startDate: string;
  endDate?: string;
  status: 'active' | 'vacated';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MessMealLog {
  id: string;
  tenantId: string;
  mealDate: string; // YYYY-MM-DD
  paidBoarderCount: number;
  lillahBoarderCount: number;
  staffGuestCount: number;
  breakfastCount: number;
  lunchCount: number;
  dinnerCount: number;
  totalMeals: number;
  notes?: string;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MessExpense {
  id: string;
  tenantId: string;
  expenseDate: string; // YYYY-MM-DD
  itemSummary: string;
  category: 'bazar' | 'rice_grain' | 'gas_fuel' | 'spices' | 'cook_wages' | 'other';
  vendorName?: string;
  amountBdt: number;
  paymentMethod: PaymentMethod;
  notes?: string;
  financeTxId?: string;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 3. SMS, WhatsApp & Email Automation
export type CommChannel = 'sms' | 'whatsapp' | 'email';
export type CommEventType =
  | 'absence_alert'
  | 'fee_reminder'
  | 'exam_result'
  | 'donation_receipt'
  | 'admission_update'
  | 'general_notice';

export interface AutomationTemplate {
  eventType: CommEventType;
  label: string;
  enabled: boolean;
  channels: CommChannel[];
  messageTemplate: string;
}

export interface AutomationSettings {
  id: string; // 'config'
  tenantId: string;
  senderName: string;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
  emailEnabled: boolean;
  autoAbsenceAlert: boolean;
  autoFeeReminder: boolean;
  autoExamResultAlert: boolean;
  autoDonationReceipt: boolean;
  templates: AutomationTemplate[];
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommunicationLog {
  id: string;
  tenantId: string;
  channel: CommChannel;
  eventType: CommEventType;
  recipientName: string;
  recipientAddress: string; // phone or email
  messagePreview: string;
  status: 'queued' | 'sent' | 'simulated' | 'failed';
  providerNote?: string;
  relatedEntityId?: string;
  sentBy: string;
  createdAt?: unknown;
}

// 4. Online Payment Gateways (bKash / Nagad / Rocket / SSLCommerz)
export type PaymentGatewayId = 'bkash' | 'nagad' | 'rocket' | 'sslcommerz';

export interface PaymentGatewayConfig {
  id: string; // 'config'
  tenantId: string;
  mode: 'sandbox' | 'manual_verify' | 'live';
  bkashEnabled: boolean;
  bkashMerchantNo?: string;
  nagadEnabled: boolean;
  nagadMerchantNo?: string;
  rocketEnabled: boolean;
  rocketMerchantNo?: string;
  sslcommerzEnabled: boolean;
  sslcommerzLabel?: string;
  publicDonationEnabled: boolean;
  studentOnlineFeeEnabled: boolean;
  autoReceiptEnabled: boolean;
  instructionsBn?: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OnlinePaymentRecord {
  id: string;
  tenantId: string;
  orderRef: string;
  gateway: PaymentGatewayId;
  gatewayTrxId?: string;
  purpose: 'student_fee' | 'donation';
  amountBdt: number;
  payerName: string;
  payerPhone: string;
  payerEmail?: string;
  isAnonymous?: boolean;
  donationCategory?: DonationCategory;
  invoiceId?: string;
  studentId?: string;
  studentName?: string;
  status: 'pending_verification' | 'sandbox_completed' | 'verified' | 'rejected';
  receiptNo: string;
  linkedFinanceTxId?: string;
  linkedDonationId?: string;
  linkedFeePaymentId?: string;
  verifiedBy?: string;
  notes?: string;
  createdBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 5. Guardian & Student Portal Link
export interface PortalStudentLink {
  id: string; // userUid
  tenantId: string;
  userUid: string;
  userEmail: string;
  roleKey: 'guardian' | 'student';
  studentIds: string[];
  displayName?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ============================================================================
// Stage 7 Modules: QR Documents, Kutubkhana, Darul Ifta, Alumni & Multi-Branch
// ============================================================================

// 6. ID Cards, Admit Cards & Certificates with QR Verification
export type IssuedDocType =
  | 'student_id'
  | 'teacher_id'
  | 'admit_card'
  | 'testimonial'
  | 'tc'
  | 'faregeen_certificate';

export interface IssuedDocument {
  id: string;
  tenantId: string;
  verificationCode: string; // Public QR verification key (unique)
  docType: IssuedDocType;
  subjectType: 'student' | 'teacher';
  subjectId: string;
  subjectName: string;
  subjectCode: string; // Admission No or Employee Code
  fatherName?: string;
  jamatOrDesignation: string;
  sessionLabel?: string;
  examName?: string;
  examDate?: string;
  resultSummary?: string;
  remarks?: string;
  photoUrl?: string;
  issueDate: string; // YYYY-MM-DD
  isRevoked: boolean;
  revokedReason?: string;
  issuedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 7. Kutubkhana (Library Management)
export interface LibraryBook {
  id: string;
  tenantId: string;
  bookCode: string;
  title: string;
  titleAr?: string;
  author: string;
  category: 'tafsir' | 'hadith' | 'fiqh' | 'aqeedah' | 'arabic_grammar' | 'seerah' | 'history' | 'other';
  shelfNo?: string;
  totalCopies: number;
  availableCopies: number;
  publisher?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LibraryIssue {
  id: string;
  tenantId: string;
  bookId: string;
  bookCode: string;
  bookTitle: string;
  borrowerType: 'student' | 'teacher';
  borrowerId: string;
  borrowerName: string;
  quantity: number;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  returnDate?: string; // YYYY-MM-DD
  status: 'issued' | 'returned' | 'lost';
  notes?: string;
  issuedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 8. Darul Ifta / Online Fatwa Module
export type FatwaStatus =
  | 'submitted'
  | 'assigned'
  | 'draft_ready'
  | 'approved'
  | 'published'
  | 'rejected';

export interface FatwaQuestion {
  id: string;
  tenantId: string;
  fatwaNo?: string;
  askerName: string;
  askerPhone?: string;
  askerDistrict?: string;
  isAnonymous?: boolean;
  category: 'ibadat' | 'muamalat' | 'nikah_talaq' | 'inheritance' | 'aqeedah' | 'general';
  questionTitle: string;
  questionText: string;
  assignedMuftiUid?: string;
  assignedMuftiName?: string;
  answerText?: string;
  kitabReferences?: string;
  status: FatwaStatus;
  reviewedBy?: string;
  publishedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 9. Faregeen (Alumni) & Multi-Branch Management
export interface AlumniRecord {
  id: string;
  tenantId: string;
  sourceStudentId?: string;
  fullName: string;
  fatherName?: string;
  lastJamat: string;
  passingYear: string; // e.g. "2024 / 1445H"
  currentOccupation?: string;
  currentInstitution?: string;
  phone?: string;
  district?: string;
  dastarbandiBatch?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AlumniEvent {
  id: string;
  tenantId: string;
  title: string;
  eventType: 'dastarbandi' | 'reunion' | 'seminar' | 'mahfil';
  eventDate: string; // YYYY-MM-DD
  venue: string;
  description?: string;
  expectedGuests: number;
  isPublic: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MadrasaBranch {
  id: string;
  tenantId: string;
  branchCode: string;
  branchName: string;
  branchNameBn?: string;
  address: string;
  district: string;
  phone?: string;
  headName: string; // Nazim / Principal of branch
  studentCount: number;
  teacherCount: number;
  monthlyIncomeEstBdt: number;
  monthlyExpenseEstBdt: number;
  isActive: boolean;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}


