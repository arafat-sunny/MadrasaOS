import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {User as FirebaseUser} from 'firebase/auth';
import {db, handleFirestoreError, OperationType} from '../lib/firebase.ts';
import {
  calculateExamResults,
  DEFAULT_QAWMI_GRADING_BANDS,
  detectRoutineConflict,
  type ExamCalculationOutput,
  resolveGradeBand,
  sanitizeIdToken,
} from '../lib/erpMath.ts';
import {parseJsonOrUnavailable} from '../lib/apiClient.ts';
import {sanitizeSafeImageUrl} from '../lib/rbac.ts';
import {logTenantAudit} from './firestoreService.ts';
import type {
  AcademicCalendarEvent,
  AcademicSection,
  AcademicTerm,
  AcademicYear,
  AdmissionApplication,
  AttendanceStatus,
  ClassRoutineSlot,
  ClassSubject,
  Department,
  ExamMarkEntry,
  Examination,
  GradingScale,
  JamatClass,
  StaffAttendance,
  Student,
  StudentAcademicHistoryEntry,
  StudentAttendance,
  Subject,
  Syllabus,
  Teacher,
} from '../types/madrasa.ts';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

// ============================================================================
// Academic Years & Terms
// ============================================================================
export async function fetchAcademicYears(tenantId: string): Promise<AcademicYear[]> {
  const path = `tenants/${tenantId}/academic_years`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'academic_years'), orderBy('sortOrder', 'asc'), limit(50)),
    );
    return snap.docs.map((d) => d.data() as AcademicYear);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAcademicYear(
  tenantId: string,
  input: Omit<AcademicYear, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
  actorUser?: FirebaseUser,
): Promise<AcademicYear> {
  const id = makeId('yr');
  const payload = stripUndefined({
    id,
    tenantId,
    name: input.name.trim(),
    hijriRange: input.hijriRange?.trim() || undefined,
    startDate: input.startDate,
    endDate: input.endDate,
    isCurrent: input.isCurrent,
    isActive: input.isActive,
    sortOrder: input.sortOrder,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    if (input.isCurrent) {
      const existing = await fetchAcademicYears(tenantId);
      const batch = writeBatch(db);
      for (const yr of existing) {
        if (yr.isCurrent) {
          batch.update(doc(db, 'tenants', tenantId, 'academic_years', yr.id), {
            isCurrent: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
      batch.set(doc(db, 'tenants', tenantId, 'academic_years', id), payload);
      await batch.commit();
    } else {
      await setDoc(doc(db, 'tenants', tenantId, 'academic_years', id), payload);
    }
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'ACADEMIC_YEAR_CREATED',
        'academic_year',
        id,
        `Created academic year ${payload.name}`,
      );
    }
    return payload as AcademicYear;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/academic_years/${id}`);
  }
}

export async function updateAcademicYear(
  tenantId: string,
  yearId: string,
  updates: Partial<
    Pick<AcademicYear, 'name' | 'hijriRange' | 'startDate' | 'endDate' | 'isCurrent' | 'isActive' | 'sortOrder'>
  >,
): Promise<void> {
  try {
    if (updates.isCurrent) {
      const existing = await fetchAcademicYears(tenantId);
      const batch = writeBatch(db);
      for (const yr of existing) {
        if (yr.id !== yearId && yr.isCurrent) {
          batch.update(doc(db, 'tenants', tenantId, 'academic_years', yr.id), {
            isCurrent: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
      batch.update(
        doc(db, 'tenants', tenantId, 'academic_years', yearId),
        stripUndefined({...updates, updatedAt: serverTimestamp()}),
      );
      await batch.commit();
      return;
    }
    await updateDoc(
      doc(db, 'tenants', tenantId, 'academic_years', yearId),
      stripUndefined({...updates, updatedAt: serverTimestamp()}),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/academic_years/${yearId}`);
  }
}

export async function deleteAcademicYear(tenantId: string, yearId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'academic_years', yearId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/academic_years/${yearId}`);
  }
}

export async function fetchAcademicTerms(tenantId: string): Promise<AcademicTerm[]> {
  const path = `tenants/${tenantId}/academic_terms`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'academic_terms'), orderBy('sortOrder', 'asc'), limit(80)),
    );
    return snap.docs.map((d) => d.data() as AcademicTerm);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAcademicTerm(
  tenantId: string,
  input: Omit<AcademicTerm, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<AcademicTerm> {
  const id = makeId('trm');
  const payload = stripUndefined({
    id,
    tenantId,
    ...input,
    nameEn: input.nameEn.trim(),
    nameBn: input.nameBn.trim(),
    nameAr: input.nameAr.trim(),
    startDate: input.startDate || undefined,
    endDate: input.endDate || undefined,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'academic_terms', id), payload);
    return payload as AcademicTerm;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/academic_terms/${id}`);
  }
}

export async function updateAcademicTerm(
  tenantId: string,
  termId: string,
  updates: Partial<
    Pick<
      AcademicTerm,
      'academicYearId' | 'nameEn' | 'nameBn' | 'nameAr' | 'startDate' | 'endDate' | 'isActive' | 'sortOrder'
    >
  >,
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'tenants', tenantId, 'academic_terms', termId),
      stripUndefined({...updates, updatedAt: serverTimestamp()}),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/academic_terms/${termId}`);
  }
}

export async function deleteAcademicTerm(tenantId: string, termId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'academic_terms', termId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/academic_terms/${termId}`);
  }
}

// ============================================================================
// Departments, Classes, Sections, Subjects, ClassSubjects, Syllabuses
// ============================================================================
export async function updateDepartment(
  tenantId: string,
  deptId: string,
  updates: Partial<
    Pick<Department, 'nameEn' | 'nameBn' | 'nameAr' | 'description' | 'headTeacher' | 'isActive' | 'sortOrder'>
  >,
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'tenants', tenantId, 'departments', deptId),
      stripUndefined({...updates, updatedAt: serverTimestamp()}),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/departments/${deptId}`);
  }
}

export async function deleteDepartment(tenantId: string, deptId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'departments', deptId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/departments/${deptId}`);
  }
}

export async function updateJamatClass(
  tenantId: string,
  classId: string,
  updates: Partial<
    Pick<
      JamatClass,
      | 'departmentId'
      | 'nameEn'
      | 'nameBn'
      | 'nameAr'
      | 'capacity'
      | 'isActive'
      | 'sortOrder'
      | 'classTeacherId'
      | 'classTeacherName'
    >
  >,
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'tenants', tenantId, 'classes', classId),
      stripUndefined({...updates, updatedAt: serverTimestamp()}),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/classes/${classId}`);
  }
}

export async function deleteJamatClass(tenantId: string, classId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'classes', classId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/classes/${classId}`);
  }
}

export async function fetchAcademicSections(tenantId: string): Promise<AcademicSection[]> {
  const path = `tenants/${tenantId}/sections`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'sections'), orderBy('sortOrder', 'asc'), limit(150)),
    );
    return snap.docs.map((d) => d.data() as AcademicSection);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAcademicSection(
  tenantId: string,
  input: Omit<AcademicSection, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<AcademicSection> {
  const id = makeId('sec');
  const payload = stripUndefined({
    id,
    tenantId,
    classId: input.classId,
    name: input.name.trim(),
    roomNo: input.roomNo?.trim() || undefined,
    capacity: input.capacity,
    isActive: input.isActive,
    sortOrder: input.sortOrder,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'sections', id), payload);
    return payload as AcademicSection;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/sections/${id}`);
  }
}

export async function updateAcademicSection(
  tenantId: string,
  sectionId: string,
  updates: Partial<Pick<AcademicSection, 'classId' | 'name' | 'roomNo' | 'capacity' | 'isActive' | 'sortOrder'>>,
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'tenants', tenantId, 'sections', sectionId),
      stripUndefined({...updates, updatedAt: serverTimestamp()}),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/sections/${sectionId}`);
  }
}

export async function deleteAcademicSection(tenantId: string, sectionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'sections', sectionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/sections/${sectionId}`);
  }
}

export async function fetchSubjects(tenantId: string): Promise<Subject[]> {
  const path = `tenants/${tenantId}/subjects`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'subjects'), orderBy('sortOrder', 'asc'), limit(150)),
    );
    return snap.docs.map((d) => d.data() as Subject);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSubject(
  tenantId: string,
  input: Omit<Subject, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<Subject> {
  const id = makeId('sub');
  const payload = {
    id,
    tenantId,
    code: input.code.trim().toUpperCase(),
    nameEn: input.nameEn.trim(),
    nameBn: input.nameBn.trim(),
    nameAr: input.nameAr.trim(),
    subjectType: input.subjectType,
    isActive: input.isActive,
    sortOrder: input.sortOrder,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'subjects', id), payload);
    return payload as Subject;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/subjects/${id}`);
  }
}

export async function updateSubject(
  tenantId: string,
  subjectId: string,
  updates: Partial<Pick<Subject, 'code' | 'nameEn' | 'nameBn' | 'nameAr' | 'subjectType' | 'isActive' | 'sortOrder'>>,
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'tenants', tenantId, 'subjects', subjectId),
      stripUndefined({...updates, updatedAt: serverTimestamp()}),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/subjects/${subjectId}`);
  }
}

export async function deleteSubject(tenantId: string, subjectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'subjects', subjectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/subjects/${subjectId}`);
  }
}

export async function fetchClassSubjects(tenantId: string): Promise<ClassSubject[]> {
  const path = `tenants/${tenantId}/class_subjects`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'class_subjects'), orderBy('sortOrder', 'asc'), limit(250)),
    );
    return snap.docs.map((d) => d.data() as ClassSubject);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function assignSubjectToClass(
  tenantId: string,
  input: Omit<ClassSubject, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<ClassSubject> {
  const id = `${sanitizeIdToken(input.academicYearId)}_${sanitizeIdToken(input.classId)}_${sanitizeIdToken(input.subjectId)}`;
  const ref = doc(db, 'tenants', tenantId, 'class_subjects', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new Error('This subject is already assigned to this Jamaat/Class for the selected Academic Year.');
    }
    const payload = stripUndefined({
      id,
      tenantId,
      academicYearId: input.academicYearId,
      classId: input.classId,
      subjectId: input.subjectId,
      teacherId: input.teacherId || undefined,
      fullMarks: input.fullMarks,
      passMarks: input.passMarks,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(ref, payload);
    return payload as ClassSubject;
  } catch (error) {
    if (error instanceof Error && error.message.includes('already assigned')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/class_subjects/${id}`);
  }
}

export async function updateClassSubject(
  tenantId: string,
  assignmentId: string,
  updates: Partial<Pick<ClassSubject, 'teacherId' | 'fullMarks' | 'passMarks' | 'sortOrder' | 'isActive'>>,
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'tenants', tenantId, 'class_subjects', assignmentId),
      stripUndefined({...updates, updatedAt: serverTimestamp()}),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/class_subjects/${assignmentId}`);
  }
}

export async function deleteClassSubject(tenantId: string, assignmentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'class_subjects', assignmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/class_subjects/${assignmentId}`);
  }
}

export async function fetchSyllabuses(tenantId: string): Promise<Syllabus[]> {
  const path = `tenants/${tenantId}/syllabuses`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'syllabuses'), orderBy('updatedAt', 'desc'), limit(150)),
    );
    return snap.docs.map((d) => d.data() as Syllabus);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSyllabus(
  tenantId: string,
  input: Omit<Syllabus, 'id' | 'tenantId' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
  fbUser: FirebaseUser,
): Promise<Syllabus> {
  const id = makeId('syl');
  const payload = stripUndefined({
    id,
    tenantId,
    academicYearId: input.academicYearId,
    classId: input.classId,
    subjectId: input.subjectId,
    termId: input.termId || undefined,
    kitabName: input.kitabName.trim(),
    chaptersSummary: input.chaptersSummary.trim(),
    notes: input.notes?.trim() || undefined,
    updatedBy: fbUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'syllabuses', id), payload);
    return payload as Syllabus;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/syllabuses/${id}`);
  }
}

export async function updateSyllabus(
  tenantId: string,
  syllabusId: string,
  updates: Partial<Pick<Syllabus, 'termId' | 'kitabName' | 'chaptersSummary' | 'notes'>>,
  fbUser: FirebaseUser,
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'tenants', tenantId, 'syllabuses', syllabusId),
      stripUndefined({...updates, updatedBy: fbUser.uid, updatedAt: serverTimestamp()}),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/syllabuses/${syllabusId}`);
  }
}

export async function deleteSyllabus(tenantId: string, syllabusId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'syllabuses', syllabusId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/syllabuses/${syllabusId}`);
  }
}

export async function provisionQawmiAcademicPreset(
  tenantId: string,
  presetType: 'befaq_kitab' | 'noorani_hifz',
  fbUser: FirebaseUser,
): Promise<void> {
  const batch = writeBatch(db);
  const yearId = makeId('yr');

  batch.set(doc(db, 'tenants', tenantId, 'academic_years', yearId), {
    id: yearId,
    tenantId,
    name: '2026 Academic Session',
    hijriRange: '1447-1448 AH',
    startDate: '2026-01-15',
    endDate: '2026-12-20',
    isCurrent: true,
    isActive: true,
    sortOrder: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const terms = [
    {nameEn: 'First Term (Awal)', nameBn: 'প্রথম সাময়িক (আউয়াল)', nameAr: 'الفترة الأولى', order: 1},
    {nameEn: 'Half-Yearly (Sani)', nameBn: 'ষান্মাসিক (সানী)', nameAr: 'نصف السنة (الثاني)', order: 2},
    {nameEn: 'Annual Final (Salana)', nameBn: 'বার্ষিক পরীক্ষা (সালানা)', nameAr: 'الامتحان السنوي', order: 3},
  ];
  for (const term of terms) {
    const tId = makeId('trm');
    batch.set(doc(db, 'tenants', tenantId, 'academic_terms', tId), {
      id: tId,
      tenantId,
      academicYearId: yearId,
      nameEn: term.nameEn,
      nameBn: term.nameBn,
      nameAr: term.nameAr,
      isActive: true,
      sortOrder: term.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const presetDepts =
    presetType === 'befaq_kitab'
      ? [
          {
            nameEn: 'Kitab Division (Dars-e-Nizami)',
            nameBn: 'কিতাব বিভাগ (দারসে নিজামী)',
            nameAr: 'قسم الكتب (الدرس النظامي)',
            classes: [
              {nameEn: 'Mizan', nameBn: 'মীযান জামাত', nameAr: 'صف الميزان', capacity: 50},
              {nameEn: 'Nahwmir', nameBn: 'নাহবেমীর', nameAr: 'صف نحو مير', capacity: 50},
              {nameEn: 'Hidayatun Nahw', nameBn: 'হেদায়াতুন্নাহু', nameAr: 'صف هداية النحو', capacity: 45},
              {nameEn: 'Kafiyah', nameBn: 'কাফিয়া', nameAr: 'صف الكافية', capacity: 45},
              {nameEn: 'Sharhe Jami', nameBn: 'শরহে জামী', nameAr: 'صف شرح الجامي', capacity: 40},
              {nameEn: 'Dawra-e-Hadith (Takmil)', nameBn: 'দাওরায়ে হাদীস (তাকমীল)', nameAr: 'دورة الحديث الشريف', capacity: 60},
            ],
            subjects: [
              {code: 'NAHW-101', nameEn: 'Ilmun Nahw (Arabic Syntax)', nameBn: 'ইলমুন নাহু', nameAr: 'علم النحو', type: 'kitab' as const},
              {code: 'SARF-102', nameEn: 'Ilmus Sarf (Morphology)', nameBn: 'ইলমুস সরফ', nameAr: 'علم الصرف', type: 'kitab' as const},
              {code: 'FIQH-201', nameEn: 'Usul & Fiqh (Hanafi)', nameBn: 'ফিকহ ও উসুলে ফিকহ', nameAr: 'الفقه وأصوله', type: 'kitab' as const},
              {code: 'TAF-301', nameEn: 'Tafsirul Quran', nameBn: 'তাফসীরুল কুরআন', nameAr: 'تفسير القرآن', type: 'kitab' as const},
              {code: 'HAD-401', nameEn: 'Sahihul Bukhari & Hadith', nameBn: 'হাদীস শরীফ', nameAr: 'الحديث الشريف', type: 'kitab' as const},
            ],
          },
        ]
      : [
          {
            nameEn: 'Noorani & Nazera Division',
            nameBn: 'নূরানী ও নাযেরা বিভাগ',
            nameAr: 'قسم النورانية والناظرة',
            classes: [
              {nameEn: 'Noorani Qaida', nameBn: 'নূরানী কায়দা', nameAr: 'القاعدة النورانية', capacity: 40},
              {nameEn: 'Ampara & Tajweed', nameBn: 'আমপারা ও তাজবীদ', nameAr: 'عمّ يتساءل والتجويد', capacity: 40},
              {nameEn: 'Nazera Quran', nameBn: 'নাযেরা কুরআন', nameAr: 'القرآن الناظرة', capacity: 40},
            ],
            subjects: [
              {code: 'TAJ-101', nameEn: 'Tajweed & Makharij', nameBn: 'তাজবীদ ও মাখরাজ', nameAr: 'التجويد والمخارج', type: 'tajweed' as const},
              {code: 'NAZ-102', nameEn: 'Quran Nazera Recitation', nameBn: 'নাযেরা তিলাওয়াত', nameAr: 'تلاوة القرآن', type: 'hifz' as const},
              {code: 'DEEN-103', nameEn: 'Masnoon Duas & Aqeedah', nameBn: 'মাসয়ালা ও মাসনূন দুআ', nameAr: 'الأدعية والعقيدة', type: 'general' as const},
            ],
          },
          {
            nameEn: 'Hifzul Quran Division',
            nameBn: 'হিফজুল কুরআন বিভাগ',
            nameAr: 'قسم تحفيظ القرآن الكريم',
            classes: [
              {nameEn: 'Hifz Sabak', nameBn: 'হিফজ সবক', nameAr: 'حلقة السبك', capacity: 25},
              {nameEn: 'Hifz Dour / Sunani', nameBn: 'হিফজ দাওর / শুনানী', nameAr: 'حلقة الدور والختم', capacity: 25},
            ],
            subjects: [
              {code: 'HIFZ-201', nameEn: 'Sabak & Sabqi Evaluation', nameBn: 'সবক ও সাতসবক', nameAr: 'السبق والسبقي', type: 'hifz' as const},
              {code: 'HIFZ-202', nameEn: 'Amokhta / Dour Revision', nameBn: 'আমুখতা ও দাওর', nameAr: 'الآموخته والدور', type: 'hifz' as const},
            ],
          },
        ];

  let sortIdx = 1;
  const createdClassIds: string[] = [];
  const createdSubjectIds: string[] = [];

  for (const d of presetDepts) {
    const deptId = makeId('dept');
    batch.set(doc(db, 'tenants', tenantId, 'departments', deptId), {
      id: deptId,
      tenantId,
      nameEn: d.nameEn,
      nameBn: d.nameBn,
      nameAr: d.nameAr,
      isActive: true,
      sortOrder: sortIdx++,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    d.classes.forEach((cls, idx) => {
      const clsId = makeId('cls');
      createdClassIds.push(clsId);
      batch.set(doc(db, 'tenants', tenantId, 'classes', clsId), {
        id: clsId,
        tenantId,
        departmentId: deptId,
        nameEn: cls.nameEn,
        nameBn: cls.nameBn,
        nameAr: cls.nameAr,
        capacity: cls.capacity,
        isActive: true,
        sortOrder: idx + 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const secId = makeId('sec');
      batch.set(doc(db, 'tenants', tenantId, 'sections', secId), {
        id: secId,
        tenantId,
        classId: clsId,
        name: 'Section A (Alif)',
        capacity: cls.capacity,
        isActive: true,
        sortOrder: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    d.subjects.forEach((subj, idx) => {
      const subId = makeId('sub');
      createdSubjectIds.push(subId);
      batch.set(doc(db, 'tenants', tenantId, 'subjects', subId), {
        id: subId,
        tenantId,
        code: subj.code,
        nameEn: subj.nameEn,
        nameBn: subj.nameBn,
        nameAr: subj.nameAr,
        subjectType: subj.type,
        isActive: true,
        sortOrder: idx + 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  // Map first class to initial subjects cleanly
  if (createdClassIds[0]) {
    createdSubjectIds.slice(0, 5).forEach((sId, idx) => {
      const assignId = `${sanitizeIdToken(yearId)}_${sanitizeIdToken(createdClassIds[0])}_${sanitizeIdToken(sId)}`;
      batch.set(doc(db, 'tenants', tenantId, 'class_subjects', assignId), {
        id: assignId,
        tenantId,
        academicYearId: yearId,
        classId: createdClassIds[0],
        subjectId: sId,
        fullMarks: 100,
        passMarks: 33,
        sortOrder: idx + 1,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  const scaleId = makeId('scale');
  batch.set(doc(db, 'tenants', tenantId, 'grading_scales', scaleId), {
    id: scaleId,
    tenantId,
    name: 'Qawmi Standard Taqdir (Befaq)',
    systemType: 'qawmi_taqdir',
    bands: DEFAULT_QAWMI_GRADING_BANDS,
    isDefault: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await logTenantAudit(
      tenantId,
      fbUser,
      'QAWMI_PRESET_PROVISIONED',
      'academics',
      yearId,
      `Provisioned ${presetType} academic structure preset`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/academic_years`);
  }
}

// ============================================================================
// Enhanced Student & Teacher Management
// ============================================================================
export function generateNextStudentCode(existingStudents: Student[]): string {
  const year = new Date().getFullYear();
  let maxSeq = 0;
  for (const s of existingStudents) {
    const code = s.studentCode || s.admissionNo || '';
    const match = /(\d+)$/.exec(code);
    if (match) {
      const num = Number(match[1]);
      if (num > maxSeq && num < 999999) maxSeq = num;
    }
  }
  const next = String(Math.max(maxSeq + 1, existingStudents.length + 1)).padStart(4, '0');
  return `STU-${year}-${next}`;
}

function clampOptStr(value: string | undefined, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

export async function createFullStudent(
  tenantId: string,
  input: Omit<Student, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
  actorUser?: FirebaseUser,
): Promise<Student> {
  const admissionNo = input.admissionNo.trim().slice(0, 40);
  const nameBn = clampOptStr(input.nameBn, 120);
  const fullName = (input.fullName.trim() || nameBn || '').slice(0, 120);
  const guardianName = input.guardianName.trim().slice(0, 120);
  const departmentName = (input.departmentName.trim() || 'Kitab Division').slice(0, 120);
  const jamatName = (input.jamatName.trim() || 'Mizan').slice(0, 120);

  if (admissionNo.length < 1) {
    throw new Error('ভর্তি / ছাত্র কোড দেওয়া আবশ্যক।');
  }
  if (fullName.length < 2) {
    throw new Error('ছাত্রের নাম কমপক্ষে ২ অক্ষরের হতে হবে।');
  }
  if (guardianName.length < 2) {
    throw new Error('অভিভাবকের নাম কমপক্ষে ২ অক্ষরের হতে হবে।');
  }

  const safePhoto = sanitizeSafeImageUrl(input.photoUrl, 60_000);
  if (input.photoUrl?.trim() && !safePhoto) {
    throw new Error('ছবির লিংকটি সঠিক নয় বা আকার অনেক বড়। সরাসরি ছবি আপলোড করুন।');
  }

  const id = makeId('stu');
  const initialHistory: StudentAcademicHistoryEntry[] = input.academicHistory?.length
    ? input.academicHistory
    : [
        {
          academicYear: (input.academicYearName || String(new Date().getFullYear())).slice(0, 80),
          jamatName,
          ...(input.sectionName?.trim() ? {sectionName: input.sectionName.trim().slice(0, 80)} : {}),
          action: 'admitted',
          date: (input.admissionDate || new Date().toISOString().split('T')[0]).slice(0, 30),
          notes: 'Initial admission record',
        },
      ];

  const payload = stripUndefined({
    id,
    tenantId,
    studentCode: clampOptStr(input.studentCode, 40),
    admissionNo,
    fullName,
    nameBn: clampOptStr(input.nameBn, 120),
    nameAr: clampOptStr(input.nameAr, 120),
    fatherName: clampOptStr(input.fatherName, 120),
    motherName: clampOptStr(input.motherName, 120),
    guardianName,
    guardianRelation: clampOptStr(input.guardianRelation, 60),
    guardianPhone: clampOptStr(input.guardianPhone, 30),
    dateOfBirth: clampOptStr(input.dateOfBirth, 30),
    gender: input.gender || undefined,
    presentAddress: clampOptStr(input.presentAddress, 300),
    permanentAddress: clampOptStr(input.permanentAddress, 300),
    contactNumber: clampOptStr(input.contactNumber, 30),
    emergencyContact: clampOptStr(input.emergencyContact, 30),
    previousInstitution: clampOptStr(input.previousInstitution, 160),
    admissionDate: clampOptStr(input.admissionDate, 30),
    academicYearId: clampOptStr(input.academicYearId, 128),
    academicYearName: clampOptStr(input.academicYearName, 80),
    departmentId: clampOptStr(input.departmentId, 128),
    departmentName,
    classId: clampOptStr(input.classId, 128),
    jamatName,
    sectionId: clampOptStr(input.sectionId, 128),
    sectionName: clampOptStr(input.sectionName, 80),
    residentialType: input.residentialType,
    photoUrl: safePhoto || undefined,
    documents: input.documents?.length ? input.documents.slice(0, 20) : undefined,
    remarks: clampOptStr(input.remarks, 1000),
    academicHistory: initialHistory.slice(-25),
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'tenants', tenantId, 'students', id), payload);
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'STUDENT_ADMITTED',
        'student',
        id,
        `Admitted student ${payload.fullName} (${payload.admissionNo})`,
      );
    }
    return payload as Student;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/students/${id}`);
  }
}

export async function updateStudentProfile(
  tenantId: string,
  studentId: string,
  updates: Partial<Omit<Student, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>>,
  actorUser?: FirebaseUser,
): Promise<void> {
  const stringLimits: Record<string, number> = {
    studentCode: 40,
    admissionNo: 40,
    fullName: 120,
    nameBn: 120,
    nameAr: 120,
    fatherName: 120,
    motherName: 120,
    guardianName: 120,
    guardianRelation: 60,
    guardianPhone: 30,
    dateOfBirth: 30,
    presentAddress: 300,
    permanentAddress: 300,
    contactNumber: 30,
    emergencyContact: 30,
    previousInstitution: 160,
    admissionDate: 30,
    academicYearId: 128,
    academicYearName: 80,
    departmentId: 128,
    departmentName: 120,
    classId: 128,
    jamatName: 120,
    sectionId: 128,
    sectionName: 80,
    remarks: 1000,
  };
  const patch: Record<string, unknown> = {...updates, updatedAt: serverTimestamp()};
  for (const [key, maxLen] of Object.entries(stringLimits)) {
    if (key in patch) {
      const val = patch[key];
      if (typeof val === 'string') {
        const trimmed = val.trim().slice(0, maxLen);
        if (['admissionNo', 'fullName', 'guardianName', 'departmentName', 'jamatName'].includes(key)) {
          const minLen = key === 'admissionNo' || key === 'departmentName' || key === 'jamatName' ? 1 : 2;
          if (trimmed.length < minLen) {
            throw new Error(`Field "${key}" must be at least ${minLen} character(s).`);
          }
          patch[key] = trimmed;
        } else if (trimmed) {
          patch[key] = trimmed;
        } else {
          delete patch[key];
        }
      } else if (val === undefined) {
        delete patch[key];
      }
    }
  }
  if ('photoUrl' in patch) {
    const rawPhoto = patch.photoUrl as string | undefined;
    const safe = sanitizeSafeImageUrl(rawPhoto, 60_000);
    if (safe) {
      patch.photoUrl = safe;
    } else if (rawPhoto && rawPhoto.trim()) {
      throw new Error('ছবির লিংকটি সঠিক নয় বা আকার অনেক বড়। সরাসরি ছবি আপলোড করুন।');
    } else {
      patch.photoUrl = '';
    }
  }
  if (Array.isArray(patch.academicHistory)) {
    patch.academicHistory = patch.academicHistory.slice(-25);
  }
  if (Array.isArray(patch.documents)) {
    patch.documents = patch.documents.slice(0, 20);
  }
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'students', studentId), stripUndefined(patch));
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'STUDENT_UPDATED',
        'student',
        studentId,
        `Updated student profile ${studentId}`,
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/students/${studentId}`);
  }
}

export async function promoteOrTransferStudents(params: {
  tenantId: string;
  students: Student[];
  action: 'promoted' | 'transferred' | 'graduated' | 'archived';
  targetAcademicYearId?: string;
  targetAcademicYearName?: string;
  targetDepartmentId?: string;
  targetDepartmentName?: string;
  targetClassId?: string;
  targetJamatName?: string;
  targetSectionId?: string;
  targetSectionName?: string;
  notes?: string;
  actorUser: FirebaseUser;
}): Promise<void> {
  const {tenantId, students, action, actorUser} = params;
  if (students.length === 0) return;
  const today = new Date().toISOString().split('T')[0];

  const batch = writeBatch(db);
  for (const stu of students) {
    const nextHistory: StudentAcademicHistoryEntry[] = [
      ...(stu.academicHistory ?? []),
      stripUndefined({
        academicYear: params.targetAcademicYearName || stu.academicYearName || String(new Date().getFullYear()),
        jamatName: params.targetJamatName || stu.jamatName,
        sectionName: params.targetSectionName || stu.sectionName || undefined,
        action,
        date: today,
        notes: params.notes?.trim() || undefined,
      }),
    ].slice(-25);

    const nextStatus: Student['status'] =
      action === 'promoted'
        ? 'active'
        : action === 'transferred'
          ? 'transferred'
          : action === 'graduated'
            ? 'graduated'
            : 'archived';

    const patch: Record<string, unknown> = stripUndefined({
      academicYearId: params.targetAcademicYearId ?? stu.academicYearId,
      academicYearName: params.targetAcademicYearName ?? stu.academicYearName,
      departmentId: params.targetDepartmentId ?? stu.departmentId,
      departmentName: params.targetDepartmentName ?? stu.departmentName,
      classId: params.targetClassId ?? stu.classId,
      jamatName: params.targetJamatName ?? stu.jamatName,
      sectionId: params.targetSectionId ?? stu.sectionId,
      sectionName: params.targetSectionName ?? stu.sectionName,
      status: nextStatus,
      academicHistory: nextHistory,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'tenants', tenantId, 'students', stu.id), patch);
  }

  try {
    await batch.commit();
    await logTenantAudit(
      tenantId,
      actorUser,
      `STUDENT_${action.toUpperCase()}`,
      'student',
      students[0].id,
      `Processed ${action} for ${students.length} student(s) -> ${params.targetJamatName || students[0].jamatName}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/students`);
  }
}

export async function createFullTeacher(
  tenantId: string,
  input: Omit<Teacher, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
  actorUser?: FirebaseUser,
): Promise<Teacher> {
  const id = makeId('tch');
  const safePhoto = sanitizeSafeImageUrl(input.photoUrl, 60_000);
  const payload = stripUndefined({
    id,
    tenantId,
    employeeCode: input.employeeCode.trim(),
    fullName: input.fullName.trim(),
    staffType: input.staffType || 'teacher',
    photoUrl: safePhoto || undefined,
    designation: input.designation.trim(),
    departmentName: input.departmentName.trim(),
    qualification: input.qualification?.trim() || undefined,
    phone: input.phone?.trim() || undefined,
    email: input.email?.trim() || undefined,
    address: input.address?.trim() || undefined,
    joiningDate: input.joiningDate || undefined,
    assignedClassIds: input.assignedClassIds ?? [],
    assignedSubjectIds: input.assignedSubjectIds ?? [],
    monthlySalaryBdt: Math.max(0, Math.round(input.monthlySalaryBdt)),
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'teachers', id), payload);
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'TEACHER_CREATED',
        'teacher',
        id,
        `Added ${payload.staffType} ${payload.fullName} (${payload.employeeCode})`,
      );
    }
    return payload as Teacher;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/teachers/${id}`);
  }
}

export async function updateTeacherProfile(
  tenantId: string,
  teacherId: string,
  updates: Partial<Omit<Teacher, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>>,
  actorUser?: FirebaseUser,
): Promise<void> {
  const patch: Record<string, unknown> = {...updates, updatedAt: serverTimestamp()};
  if ('photoUrl' in patch) {
    const rawPhoto = patch.photoUrl as string | undefined;
    const safe = sanitizeSafeImageUrl(rawPhoto, 60_000);
    if (safe) patch.photoUrl = safe;
    else if (rawPhoto && rawPhoto.trim()) {
      throw new Error('ছবির লিংকটি সঠিক নয় বা আকার অনেক বড়।');
    } else {
      patch.photoUrl = '';
    }
  }
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'teachers', teacherId), stripUndefined(patch));
    if (actorUser) {
      await logTenantAudit(
        tenantId,
        actorUser,
        'TEACHER_UPDATED',
        'teacher',
        teacherId,
        `Updated faculty/staff record ${teacherId}`,
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/teachers/${teacherId}`);
  }
}

// ============================================================================
// Student & Staff Attendance
// ============================================================================
export async function fetchStudentAttendance(tenantId: string): Promise<StudentAttendance[]> {
  const path = `tenants/${tenantId}/student_attendance`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'student_attendance'), orderBy('date', 'desc'), limit(500)),
    );
    return snap.docs.map((d) => d.data() as StudentAttendance);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveStudentAttendanceBatch(params: {
  tenantId: string;
  date: string;
  academicYearId?: string;
  classId: string;
  jamatName: string;
  sectionId?: string;
  sectionName?: string;
  entries: Array<{
    studentId: string;
    studentName: string;
    admissionNo: string;
    status: AttendanceStatus;
    remarks?: string;
  }>;
  existingRecords: StudentAttendance[];
  isCorrection?: boolean;
  fbUser: FirebaseUser;
}): Promise<void> {
  const {tenantId, date, classId, jamatName, entries, existingRecords, fbUser} = params;
  if (entries.length === 0) return;

  const existingById = new Map(existingRecords.map((r) => [r.id, r]));
  const batch = writeBatch(db);
  const dateTok = sanitizeIdToken(date);
  const clsTok = sanitizeIdToken(classId);
  const secTok = sanitizeIdToken(params.sectionId || 'all');
  let updatedCount = 0;

  for (const item of entries) {
    const recId = `${dateTok}_${clsTok}_${secTok}_${sanitizeIdToken(item.studentId)}`;
    const ref = doc(db, 'tenants', tenantId, 'student_attendance', recId);
    const prev = existingById.get(recId);

    if (prev) {
      updatedCount += 1;
      batch.update(
        ref,
        stripUndefined({
          status: item.status,
          remarks: item.remarks?.trim() || undefined,
          correctedBy: fbUser.uid,
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      batch.set(
        ref,
        stripUndefined({
          id: recId,
          tenantId,
          date,
          academicYearId: params.academicYearId || undefined,
          classId,
          jamatName,
          sectionId: params.sectionId || undefined,
          sectionName: params.sectionName || undefined,
          studentId: item.studentId,
          studentName: item.studentName,
          admissionNo: item.admissionNo,
          status: item.status,
          remarks: item.remarks?.trim() || undefined,
          markedBy: fbUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }
  }

  try {
    await batch.commit();
    await logTenantAudit(
      tenantId,
      fbUser,
      params.isCorrection || updatedCount > 0 ? 'ATTENDANCE_CORRECTED' : 'ATTENDANCE_SAVED',
      'student_attendance',
      `${dateTok}_${clsTok}`,
      `Saved student attendance for ${jamatName} on ${date} (${entries.length} students, ${updatedCount} updated)`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/student_attendance`);
  }
}

export async function fetchStaffAttendance(tenantId: string): Promise<StaffAttendance[]> {
  const path = `tenants/${tenantId}/staff_attendance`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'staff_attendance'), orderBy('date', 'desc'), limit(400)),
    );
    return snap.docs.map((d) => d.data() as StaffAttendance);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveStaffAttendanceBatch(params: {
  tenantId: string;
  date: string;
  entries: Array<{
    teacherId: string;
    employeeCode: string;
    staffName: string;
    designation: string;
    status: AttendanceStatus;
    checkInTime?: string;
    remarks?: string;
  }>;
  existingRecords: StaffAttendance[];
  fbUser: FirebaseUser;
}): Promise<void> {
  const {tenantId, date, entries, existingRecords, fbUser} = params;
  if (entries.length === 0) return;

  const existingById = new Map(existingRecords.map((r) => [r.id, r]));
  const batch = writeBatch(db);
  const dateTok = sanitizeIdToken(date);

  for (const item of entries) {
    const recId = `${dateTok}_${sanitizeIdToken(item.teacherId)}`;
    const ref = doc(db, 'tenants', tenantId, 'staff_attendance', recId);
    if (existingById.has(recId)) {
      batch.update(
        ref,
        stripUndefined({
          status: item.status,
          checkInTime: item.checkInTime?.trim() || undefined,
          remarks: item.remarks?.trim() || undefined,
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      batch.set(
        ref,
        stripUndefined({
          id: recId,
          tenantId,
          date,
          teacherId: item.teacherId,
          employeeCode: item.employeeCode,
          staffName: item.staffName,
          designation: item.designation,
          status: item.status,
          checkInTime: item.checkInTime?.trim() || undefined,
          remarks: item.remarks?.trim() || undefined,
          markedBy: fbUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }
  }

  try {
    await batch.commit();
    await logTenantAudit(
      tenantId,
      fbUser,
      'STAFF_ATTENDANCE_SAVED',
      'staff_attendance',
      dateTok,
      `Saved staff attendance on ${date} (${entries.length} records)`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/staff_attendance`);
  }
}

// ============================================================================
// Grading Scales, Examinations, and Marks Entry
// ============================================================================
export async function fetchGradingScales(tenantId: string): Promise<GradingScale[]> {
  const path = `tenants/${tenantId}/grading_scales`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'grading_scales'), limit(30)),
    );
    return snap.docs.map((d) => d.data() as GradingScale);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createGradingScale(
  tenantId: string,
  input: Omit<GradingScale, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<GradingScale> {
  const id = makeId('scale');
  const payload = {
    id,
    tenantId,
    name: input.name.trim(),
    systemType: input.systemType,
    bands: input.bands,
    isDefault: input.isDefault,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'grading_scales', id), payload);
    return payload as GradingScale;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/grading_scales/${id}`);
  }
}

export async function deleteGradingScale(tenantId: string, scaleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'grading_scales', scaleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/grading_scales/${scaleId}`);
  }
}

export async function fetchExaminations(tenantId: string): Promise<Examination[]> {
  const path = `tenants/${tenantId}/examinations`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'examinations'), orderBy('examDate', 'desc'), limit(100)),
    );
    return snap.docs.map((d) => d.data() as Examination);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createExamination(
  tenantId: string,
  input: Omit<Examination, 'id' | 'tenantId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  fbUser: FirebaseUser,
): Promise<Examination> {
  const id = makeId('exm');
  const payload = stripUndefined({
    id,
    tenantId,
    name: input.name.trim(),
    academicYearId: input.academicYearId,
    academicYearName: input.academicYearName,
    termId: input.termId || undefined,
    termName: input.termName,
    classId: input.classId,
    jamatName: input.jamatName,
    examDate: input.examDate,
    gradingScaleId: input.gradingScaleId,
    subjects: input.subjects,
    status: input.status,
    createdBy: fbUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'examinations', id), payload);
    await logTenantAudit(
      tenantId,
      fbUser,
      'EXAM_CREATED',
      'examination',
      id,
      `Created examination ${payload.name} for ${payload.jamatName}`,
    );
    return payload as Examination;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/examinations/${id}`);
  }
}

export async function updateExaminationStatus(
  tenantId: string,
  examId: string,
  status: Examination['status'],
  fbUser: FirebaseUser,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'examinations', examId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logTenantAudit(
      tenantId,
      fbUser,
      status === 'published' ? 'EXAM_RESULTS_PUBLISHED' : 'EXAM_STATUS_UPDATED',
      'examination',
      examId,
      `Updated examination ${examId} status to ${status}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/examinations/${examId}`);
  }
}

export async function deleteExamination(tenantId: string, examId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'examinations', examId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/examinations/${examId}`);
  }
}

export async function fetchExamMarks(tenantId: string): Promise<ExamMarkEntry[]> {
  const path = `tenants/${tenantId}/exam_marks`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'exam_marks'), limit(600)),
    );
    return snap.docs.map((d) => d.data() as ExamMarkEntry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveExamMarksBatch(params: {
  tenantId: string;
  exam: Examination;
  gradingScale?: GradingScale;
  entries: Array<{
    studentId: string;
    studentName: string;
    admissionNo: string;
    subjectId: string;
    subjectName: string;
    fullMarks: number;
    passMarks: number;
    marksObtained: number;
    isAbsent: boolean;
    remarks?: string;
  }>;
  existingMarks: ExamMarkEntry[];
  fbUser: FirebaseUser;
}): Promise<void> {
  const {tenantId, exam, gradingScale, entries, existingMarks, fbUser} = params;
  if (entries.length === 0) return;

  const existingById = new Map(existingMarks.map((m) => [m.id, m]));
  const bands =
    gradingScale && gradingScale.bands.length > 0
      ? gradingScale.bands
      : DEFAULT_QAWMI_GRADING_BANDS;

  const batch = writeBatch(db);
  const examTok = sanitizeIdToken(exam.id);

  for (const item of entries) {
    const markId = `${examTok}_${sanitizeIdToken(item.studentId)}_${sanitizeIdToken(item.subjectId)}`;
    const ref = doc(db, 'tenants', tenantId, 'exam_marks', markId);
    const fullMarks = Math.max(1, Math.round(item.fullMarks));
    const passMarks = Math.max(0, Math.min(fullMarks, Math.round(item.passMarks)));
    const marksObtained = item.isAbsent
      ? 0
      : Math.max(0, Math.min(fullMarks, Number(item.marksObtained)));
    const pct = (marksObtained / fullMarks) * 100;
    const band = resolveGradeBand(pct, bands);
    const passed = !item.isAbsent && marksObtained >= passMarks && band.isPassing;
    const gradeLabel = item.isAbsent ? 'Absent' : band.gradeLabel;

    if (existingById.has(markId)) {
      batch.update(
        ref,
        stripUndefined({
          marksObtained,
          isAbsent: item.isAbsent,
          gradeLabel,
          passed,
          remarks: item.remarks?.trim() || undefined,
          updatedBy: fbUser.uid,
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      batch.set(
        ref,
        stripUndefined({
          id: markId,
          tenantId,
          examId: exam.id,
          studentId: item.studentId,
          studentName: item.studentName,
          admissionNo: item.admissionNo,
          classId: exam.classId,
          subjectId: item.subjectId,
          subjectName: item.subjectName,
          marksObtained,
          fullMarks,
          passMarks,
          isAbsent: item.isAbsent,
          gradeLabel,
          passed,
          remarks: item.remarks?.trim() || undefined,
          enteredBy: fbUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }
  }

  try {
    await batch.commit();
    await logTenantAudit(
      tenantId,
      fbUser,
      'EXAM_MARKS_SAVED',
      'exam_marks',
      exam.id,
      `Saved ${entries.length} mark entries for ${exam.name}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/exam_marks`);
  }
}

// ============================================================================
// Class Routine & Academic Calendar
// ============================================================================
export async function fetchClassRoutines(tenantId: string): Promise<ClassRoutineSlot[]> {
  const path = `tenants/${tenantId}/class_routines`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'class_routines'), limit(300)),
    );
    return snap.docs.map((d) => d.data() as ClassRoutineSlot);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createClassRoutineSlot(
  tenantId: string,
  input: Omit<ClassRoutineSlot, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<ClassRoutineSlot> {
  const id = makeId('rtn');
  const payload = stripUndefined({
    id,
    tenantId,
    academicYearId: input.academicYearId || undefined,
    classId: input.classId,
    jamatName: input.jamatName,
    sectionId: input.sectionId || undefined,
    sectionName: input.sectionName || undefined,
    subjectId: input.subjectId,
    subjectName: input.subjectName,
    teacherId: input.teacherId,
    teacherName: input.teacherName,
    dayOfWeek: input.dayOfWeek,
    startTime: input.startTime,
    endTime: input.endTime,
    roomNo: input.roomNo?.trim() || undefined,
    isActive: input.isActive,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'class_routines', id), payload);
    return payload as ClassRoutineSlot;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/class_routines/${id}`);
  }
}

export async function deleteClassRoutineSlot(tenantId: string, slotId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'class_routines', slotId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/class_routines/${slotId}`);
  }
}

export async function fetchAcademicCalendar(tenantId: string): Promise<AcademicCalendarEvent[]> {
  const path = `tenants/${tenantId}/academic_calendar`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'academic_calendar'), orderBy('startDate', 'asc'), limit(150)),
    );
    return snap.docs.map((d) => d.data() as AcademicCalendarEvent);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAcademicCalendarEvent(
  tenantId: string,
  input: Omit<AcademicCalendarEvent, 'id' | 'tenantId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  fbUser: FirebaseUser,
): Promise<AcademicCalendarEvent> {
  const id = makeId('cal');
  const payload = stripUndefined({
    id,
    tenantId,
    title: input.title.trim(),
    category: input.category,
    startDate: input.startDate,
    endDate: input.endDate || undefined,
    description: input.description?.trim() || undefined,
    isPublic: input.isPublic,
    createdBy: fbUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'academic_calendar', id), payload);
    return payload as AcademicCalendarEvent;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/academic_calendar/${id}`);
  }
}

export async function deleteAcademicCalendarEvent(tenantId: string, eventId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'academic_calendar', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/academic_calendar/${eventId}`);
  }
}

// ============================================================================
// Admission Management (with Atomic Transaction Conversion)
// ============================================================================
export async function fetchAdmissions(tenantId: string): Promise<AdmissionApplication[]> {
  const path = `tenants/${tenantId}/admissions`;
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'admissions'), orderBy('createdAt', 'desc'), limit(200)),
    );
    return snap.docs.map((d) => d.data() as AdmissionApplication);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitAdmissionApplication(
  tenantId: string,
  input: Omit<
    AdmissionApplication,
    'id' | 'tenantId' | 'applicationNo' | 'status' | 'reviewedBy' | 'reviewedAt' | 'convertedStudentId' | 'createdAt' | 'updatedAt'
  >,
): Promise<AdmissionApplication> {
  const id = makeId('adm');
  const appNo = `ADM-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
  const payload = stripUndefined({
    id,
    tenantId,
    applicationNo: appNo,
    applicantNameEn: input.applicantNameEn.trim(),
    applicantNameBn: input.applicantNameBn?.trim() || undefined,
    applicantNameAr: input.applicantNameAr?.trim() || undefined,
    fatherName: input.fatherName.trim(),
    motherName: input.motherName?.trim() || undefined,
    guardianName: input.guardianName.trim(),
    guardianPhone: input.guardianPhone.trim(),
    dateOfBirth: input.dateOfBirth || undefined,
    gender: input.gender,
    presentAddress: input.presentAddress?.trim() || undefined,
    permanentAddress: input.permanentAddress?.trim() || undefined,
    emergencyContact: input.emergencyContact?.trim() || undefined,
    previousInstitution: input.previousInstitution?.trim() || undefined,
    desiredAcademicYearId: input.desiredAcademicYearId || undefined,
    desiredDepartmentId: input.desiredDepartmentId || undefined,
    desiredDepartmentName: input.desiredDepartmentName.trim(),
    desiredClassId: input.desiredClassId || undefined,
    desiredJamatName: input.desiredJamatName.trim(),
    residentialType: input.residentialType,
    notes: input.notes?.trim() || undefined,
    status: 'pending' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'admissions', id), payload);
    return payload as AdmissionApplication;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/admissions/${id}`);
  }
}

export async function updateAdmissionApplicationStatus(
  tenantId: string,
  applicationId: string,
  status: 'under_review' | 'rejected',
  notes: string | undefined,
  fbUser: FirebaseUser,
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'tenants', tenantId, 'admissions', applicationId),
      stripUndefined({
        status,
        notes: notes?.trim() || undefined,
        reviewedBy: fbUser.uid,
        reviewedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      }),
    );
    await logTenantAudit(
      tenantId,
      fbUser,
      `ADMISSION_${status.toUpperCase()}`,
      'admission',
      applicationId,
      `Marked admission application ${applicationId} as ${status}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/admissions/${applicationId}`);
  }
}

export async function deleteAdmissionApplication(tenantId: string, applicationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'admissions', applicationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tenants/${tenantId}/admissions/${applicationId}`);
  }
}

export async function approveAdmissionApplicationAtomic(params: {
  tenantId: string;
  applicationId: string;
  existingStudents: Student[];
  academicYearName?: string;
  sectionId?: string;
  sectionName?: string;
  fbUser: FirebaseUser;
}): Promise<{studentId: string; studentCode: string}> {
  const {tenantId, applicationId, existingStudents, fbUser} = params;
  const appRef = doc(db, 'tenants', tenantId, 'admissions', applicationId);
  const studentId = makeId('stu');
  const studentRef = doc(db, 'tenants', tenantId, 'students', studentId);
  const studentCode = generateNextStudentCode(existingStudents);
  const today = new Date().toISOString().split('T')[0];

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(appRef);
      if (!snap.exists()) {
        throw new Error('Admission application not found.');
      }
      const appData = snap.data() as AdmissionApplication;
      if (appData.status === 'approved' || appData.convertedStudentId) {
        throw new Error('This application has already been approved and converted to a student record.');
      }
      if (appData.status === 'rejected') {
        throw new Error('Rejected applications cannot be directly approved without re-review.');
      }

      const studentPayload = stripUndefined({
        id: studentId,
        tenantId,
        studentCode,
        admissionNo: studentCode,
        fullName: appData.applicantNameEn,
        nameBn: appData.applicantNameBn || undefined,
        nameAr: appData.applicantNameAr || undefined,
        fatherName: appData.fatherName,
        motherName: appData.motherName || undefined,
        guardianName: appData.guardianName,
        guardianPhone: appData.guardianPhone,
        dateOfBirth: appData.dateOfBirth || undefined,
        gender: appData.gender,
        presentAddress: appData.presentAddress || undefined,
        permanentAddress: appData.permanentAddress || undefined,
        emergencyContact: appData.emergencyContact || undefined,
        previousInstitution: appData.previousInstitution || undefined,
        admissionDate: today,
        academicYearId: appData.desiredAcademicYearId || undefined,
        academicYearName: params.academicYearName || String(new Date().getFullYear()),
        departmentId: appData.desiredDepartmentId || undefined,
        departmentName: appData.desiredDepartmentName,
        classId: appData.desiredClassId || undefined,
        jamatName: appData.desiredJamatName,
        sectionId: params.sectionId || undefined,
        sectionName: params.sectionName || undefined,
        residentialType: appData.residentialType,
        academicHistory: [
          stripUndefined({
            academicYear: params.academicYearName || String(new Date().getFullYear()),
            jamatName: appData.desiredJamatName,
            sectionName: params.sectionName || undefined,
            action: 'admitted' as const,
            date: today,
            notes: `Approved from application ${appData.applicationNo}`,
          }),
        ],
        status: 'active' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(studentRef, studentPayload);
      tx.update(appRef, {
        status: 'approved',
        reviewedBy: fbUser.uid,
        reviewedAt: new Date().toISOString(),
        convertedStudentId: studentId,
        updatedAt: serverTimestamp(),
      });
    });

    await logTenantAudit(
      tenantId,
      fbUser,
      'ADMISSION_APPROVED_AND_ENROLLED',
      'admission',
      applicationId,
      `Approved application ${applicationId} and enrolled student ${studentCode}`,
    );

    return {studentId, studentCode};
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already been approved') ||
        error.message.includes('not found') ||
        error.message.includes('Rejected'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/admissions/${applicationId}`);
  }
}

export async function callCalculateExamResultsApi(params: {
  fbUser: FirebaseUser;
  tenantId: string;
  membership: unknown;
  examination: Examination;
  gradingScale?: GradingScale;
  markEntries: ExamMarkEntry[];
}): Promise<ExamCalculationOutput & {computedBy?: string; actorUid?: string; tenantId?: string}> {
  try {
    const token = await params.fbUser.getIdToken();
    const res = await fetch(`/api/tenants/${params.tenantId}/exams/calculate-results`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'x-tenant-id': params.tenantId,
      },
      body: JSON.stringify({
        membership: params.membership,
        examination: params.examination,
        gradingScale: params.gradingScale,
        markEntries: params.markEntries,
      }),
    });
    const parsed = await parseJsonOrUnavailable<
      ExamCalculationOutput & {computedBy?: string; actorUid?: string; tenantId?: string; error?: string}
    >(res);
    if (parsed.available) {
      if (!res.ok) {
        throw new Error(parsed.data?.error || 'Failed to calculate exam results.');
      }
      return parsed.data;
    }
  } catch (err) {
    if (err instanceof Error && !/fetch|network|json|unexpected token/i.test(err.message)) {
      throw err;
    }
  }

  // Static-host fallback using identical shared calculation logic
  if (!params.examination?.id || params.examination.tenantId !== params.tenantId) {
    throw new Error('Invalid examination payload for tenant.');
  }
  if (params.gradingScale && params.gradingScale.tenantId !== params.tenantId) {
    throw new Error('Forbidden: Cross-tenant grading scale mismatch.');
  }
  const safeMarks = params.markEntries.filter((m) => m && m.tenantId === params.tenantId);
  const calculated = calculateExamResults({
    examination: params.examination,
    gradingScale: params.gradingScale,
    markEntries: safeMarks,
  });
  return {
    computedBy: 'client',
    actorUid: params.fbUser.uid,
    tenantId: params.tenantId,
    ...calculated,
  };
}

export async function callValidateRoutineConflictApi(params: {
  fbUser: FirebaseUser;
  tenantId: string;
  membership: unknown;
  candidate: {
    id?: string;
    classId: string;
    sectionId?: string;
    teacherId: string;
    dayOfWeek: ClassRoutineSlot['dayOfWeek'];
    startTime: string;
    endTime: string;
    roomNo?: string;
  };
  existingSlots: ClassRoutineSlot[];
}): Promise<{hasConflict: boolean; conflicts: Array<{type: string; message: string}>}> {
  try {
    const token = await params.fbUser.getIdToken();
    const res = await fetch(`/api/tenants/${params.tenantId}/routines/validate-conflict`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'x-tenant-id': params.tenantId,
      },
      body: JSON.stringify({
        membership: params.membership,
        candidate: params.candidate,
        existingSlots: params.existingSlots,
      }),
    });
    const parsed = await parseJsonOrUnavailable<{
      hasConflict?: boolean;
      conflicts?: Array<{type: string; message: string}>;
      error?: string;
    }>(res);
    if (parsed.available) {
      if (res.status === 409) {
        return {
          hasConflict: true,
          conflicts: Array.isArray(parsed.data?.conflicts)
            ? parsed.data.conflicts
            : [{type: 'conflict', message: 'Schedule conflict detected.'}],
        };
      }
      if (!res.ok) {
        throw new Error(parsed.data?.error || 'Failed to validate routine slot.');
      }
      return {
        hasConflict: Boolean(parsed.data?.hasConflict),
        conflicts: Array.isArray(parsed.data?.conflicts) ? parsed.data.conflicts : [],
      };
    }
  } catch (err) {
    if (err instanceof Error && !/fetch|network|json|unexpected token/i.test(err.message)) {
      throw err;
    }
  }

  // Static-host fallback using identical shared conflict detector
  const safeSlots = params.existingSlots.filter((s) => s && s.tenantId === params.tenantId);
  return detectRoutineConflict({
    candidate: params.candidate,
    existingSlots: safeSlots,
  });
}

// Keep existing where import tree-clean
export {where};
