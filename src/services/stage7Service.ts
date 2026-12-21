import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {User as FirebaseUser} from 'firebase/auth';
import {db, handleFirestoreError, OperationType} from '../lib/firebase.ts';
import {parseJsonOrUnavailable} from '../lib/apiClient.ts';
import type {
  AlumniEvent,
  AlumniRecord,
  FatwaQuestion,
  FatwaStatus,
  IssuedDocType,
  IssuedDocument,
  LibraryBook,
  LibraryIssue,
  MadrasaBranch,
} from '../types/madrasa.ts';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function makeCode(prefix: string): string {
  const now = new Date();
  const yymm = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${yymm}-${rand}`;
}

// ============================================================================
// 6. ID Cards, Admit Cards & Certificates with QR Verification
// ============================================================================

export async function listIssuedDocuments(tenantId: string): Promise<IssuedDocument[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'issued_documents'), orderBy('issueDate', 'desc'), limit(250)),
    );
    return snap.docs.map((d) => d.data() as IssuedDocument);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/issued_documents`);
  }
}

export async function issueDocumentWithQr(
  tenantId: string,
  user: FirebaseUser,
  data: Omit<IssuedDocument, 'id' | 'tenantId' | 'verificationCode' | 'isRevoked' | 'issuedBy' | 'createdAt' | 'updatedAt'>,
): Promise<IssuedDocument> {
  const prefixMap: Record<IssuedDocType, string> = {
    student_id: 'SID',
    teacher_id: 'TID',
    admit_card: 'ADM',
    testimonial: 'TST',
    tc: 'TCR',
    faregeen_certificate: 'FRG',
  };

  let verificationCode = makeCode(prefixMap[data.docType] || 'DOC');
  try {
    const token = await user.getIdToken();
    const res = await fetch(`/api/tenants/${encodeURIComponent(tenantId)}/documents/generate-code`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
      body: JSON.stringify({docType: data.docType}),
    });
    if (res.ok) {
      const parsed = await parseJsonOrUnavailable<{verificationCode?: string}>(res);
      if (parsed.available && parsed.data?.verificationCode) {
        verificationCode = parsed.data.verificationCode;
      }
    }
  } catch {
    // Fallback to client random ref when offline
  }

  const docId = makeId('doc');
  const payload = {
    id: docId,
    tenantId,
    verificationCode,
    docType: data.docType,
    subjectType: data.subjectType,
    subjectId: data.subjectId,
    subjectName: data.subjectName.trim().slice(0, 120),
    subjectCode: data.subjectCode.trim().slice(0, 60),
    ...(data.fatherName?.trim() ? {fatherName: data.fatherName.trim().slice(0, 120)} : {}),
    jamatOrDesignation: data.jamatOrDesignation.trim().slice(0, 120),
    ...(data.sessionLabel?.trim() ? {sessionLabel: data.sessionLabel.trim().slice(0, 60)} : {}),
    ...(data.examName?.trim() ? {examName: data.examName.trim().slice(0, 120)} : {}),
    ...(data.examDate?.trim() ? {examDate: data.examDate.trim().slice(0, 30)} : {}),
    ...(data.resultSummary?.trim() ? {resultSummary: data.resultSummary.trim().slice(0, 200)} : {}),
    ...(data.remarks?.trim() ? {remarks: data.remarks.trim().slice(0, 300)} : {}),
    ...(data.photoUrl?.trim() ? {photoUrl: data.photoUrl.trim().slice(0, 60_000)} : {}),
    issueDate: data.issueDate,
    isRevoked: false,
    issuedBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'tenants', tenantId, 'issued_documents', docId), payload);
    return {...payload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()};
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${tenantId}/issued_documents/${docId}`);
  }
}

export async function revokeIssuedDocument(
  tenantId: string,
  docId: string,
  reason: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'issued_documents', docId), {
      isRevoked: true,
      revokedReason: reason.trim().slice(0, 200) || 'Revoked by administrator',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}/issued_documents/${docId}`);
  }
}

export async function verifyPublicDocumentByCode(
  tenantId: string,
  code: string,
): Promise<IssuedDocument | null> {
  const clean = code.trim().toUpperCase();
  if (!clean) return null;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'tenants', tenantId, 'issued_documents'),
        where('verificationCode', '==', clean),
        where('isRevoked', '==', false),
        limit(1),
      ),
    );
    return snap.empty ? null : (snap.docs[0].data() as IssuedDocument);
  } catch {
    return null;
  }
}

// ============================================================================
// 7. Kutubkhana (Library Management)
// ============================================================================

export async function listLibraryBooks(tenantId: string): Promise<LibraryBook[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'library_books'), limit(300)));
    return snap.docs.map((d) => d.data() as LibraryBook).sort((a, b) => a.title.localeCompare(b.title));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/library_books`);
  }
}

export async function saveLibraryBook(
  tenantId: string,
  data: Omit<LibraryBook, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const bookId = existingId || makeId('book');
  const ref = doc(db, 'tenants', tenantId, 'library_books', bookId);
  const totalCopies = Math.max(0, Math.round(Number(data.totalCopies) || 0));
  const availableCopies = Math.max(0, Math.min(totalCopies, Math.round(Number(data.availableCopies) || 0)));

  const payload = {
    bookCode: data.bookCode.trim().slice(0, 40),
    title: data.title.trim().slice(0, 160),
    ...(data.titleAr?.trim() ? {titleAr: data.titleAr.trim().slice(0, 160)} : {}),
    author: data.author.trim().slice(0, 120),
    category: data.category,
    ...(data.shelfNo?.trim() ? {shelfNo: data.shelfNo.trim().slice(0, 40)} : {}),
    totalCopies,
    availableCopies,
    ...(data.publisher?.trim() ? {publisher: data.publisher.trim().slice(0, 120)} : {}),
    ...(data.notes?.trim() ? {notes: data.notes.trim().slice(0, 300)} : {}),
  };

  try {
    if (existingId) {
      await updateDoc(ref, {...payload, updatedAt: serverTimestamp()});
    } else {
      await setDoc(ref, {id: bookId, tenantId, ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp()});
    }
    return bookId;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `tenants/${tenantId}/library_books/${bookId}`);
  }
}

export async function deleteLibraryBook(tenantId: string, bookId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'library_books', bookId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tenants/${tenantId}/library_books/${bookId}`);
  }
}

export async function listLibraryIssues(tenantId: string): Promise<LibraryIssue[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'library_issues'), orderBy('issueDate', 'desc'), limit(300)),
    );
    return snap.docs.map((d) => d.data() as LibraryIssue);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/library_issues`);
  }
}

export async function issueLibraryBookAtomic(
  tenantId: string,
  user: FirebaseUser,
  data: {
    bookId: string;
    borrowerType: 'student' | 'teacher';
    borrowerId: string;
    borrowerName: string;
    quantity: number;
    issueDate: string;
    dueDate: string;
    notes?: string;
  },
): Promise<string> {
  const issueId = makeId('iss');
  const qty = Math.max(1, Math.round(Number(data.quantity) || 1));

  try {
    await runTransaction(db, async (tx) => {
      const bookRef = doc(db, 'tenants', tenantId, 'library_books', data.bookId);
      const bookSnap = await tx.get(bookRef);
      if (!bookSnap.exists()) throw new Error('কিতাবটি পাওয়া যায়নি।');
      const book = bookSnap.data() as LibraryBook;
      if (book.availableCopies < qty) {
        throw new Error(`পর্যাপ্ত কপি নেই। বর্তমানে মজুদ আছে: ${book.availableCopies} টি।`);
      }

      tx.update(bookRef, {
        availableCopies: book.availableCopies - qty,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'tenants', tenantId, 'library_issues', issueId), {
        id: issueId,
        tenantId,
        bookId: book.id,
        bookCode: book.bookCode,
        bookTitle: book.title,
        borrowerType: data.borrowerType,
        borrowerId: data.borrowerId,
        borrowerName: data.borrowerName.trim().slice(0, 120),
        quantity: qty,
        issueDate: data.issueDate,
        dueDate: data.dueDate,
        status: 'issued',
        ...(data.notes?.trim() ? {notes: data.notes.trim().slice(0, 300)} : {}),
        issuedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    return issueId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${tenantId}/library_issues/${issueId}`);
  }
}

export async function returnLibraryBookAtomic(
  tenantId: string,
  issue: LibraryIssue,
  returnDate: string,
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const issueRef = doc(db, 'tenants', tenantId, 'library_issues', issue.id);
      const issueSnap = await tx.get(issueRef);
      if (!issueSnap.exists()) throw new Error('ইস্যু রেকর্ড পাওয়া যায়নি।');
      if (issueSnap.data().status !== 'issued') throw new Error('কিতাবটি আগেই জমা দেওয়া হয়েছে।');

      const bookRef = doc(db, 'tenants', tenantId, 'library_books', issue.bookId);
      const bookSnap = await tx.get(bookRef);
      if (bookSnap.exists()) {
        const book = bookSnap.data() as LibraryBook;
        tx.update(bookRef, {
          availableCopies: Math.min(book.totalCopies, book.availableCopies + issue.quantity),
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(issueRef, {
        status: 'returned',
        returnDate,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}/library_issues/${issue.id}`);
  }
}

// ============================================================================
// 8. Darul Ifta / Online Fatwa Module
// ============================================================================

export async function listFatwaQuestions(tenantId: string): Promise<FatwaQuestion[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'fatwa_questions'), orderBy('createdAt', 'desc'), limit(250)),
    );
    return snap.docs.map((d) => d.data() as FatwaQuestion);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/fatwa_questions`);
  }
}

export async function listPublishedFatwas(tenantId: string): Promise<FatwaQuestion[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'tenants', tenantId, 'fatwa_questions'),
        where('status', '==', 'published'),
        limit(120),
      ),
    );
    return snap.docs
      .map((d) => d.data() as FatwaQuestion)
      .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  } catch {
    return [];
  }
}

export async function submitPublicFatwaQuestion(params: {
  tenantId: string;
  askerName: string;
  askerPhone?: string;
  askerDistrict?: string;
  isAnonymous?: boolean;
  category: FatwaQuestion['category'];
  questionTitle: string;
  questionText: string;
  honeypot?: string;
}): Promise<string> {
  if (params.honeypot && params.honeypot.trim().length > 0) {
    throw new Error('Invalid submission.');
  }
  try {
    const res = await fetch(
      `/api/public/tenants/${encodeURIComponent(params.tenantId)}/fatwa/validate`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          category: params.category,
          questionTitle: params.questionTitle,
          questionText: params.questionText,
          website: params.honeypot || '',
        }),
      },
    );
    const parsed = await parseJsonOrUnavailable<{error?: string}>(res);
    if (parsed.available && !res.ok) {
      throw new Error(parsed.data.error || 'Could not submit question.');
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }
  if (params.questionTitle.trim().length < 3 || params.questionText.trim().length < 10) {
    throw new Error('Please enter a clear question title and detailed description.');
  }

  const fatwaId = makeId('ftw');
  try {
    await setDoc(doc(db, 'tenants', params.tenantId, 'fatwa_questions', fatwaId), {
      id: fatwaId,
      tenantId: params.tenantId,
      askerName: params.isAnonymous ? 'নাম প্রকাশে অনিচ্ছুক' : params.askerName.trim().slice(0, 120),
      ...(params.askerPhone?.trim() ? {askerPhone: params.askerPhone.trim().slice(0, 30)} : {}),
      ...(params.askerDistrict?.trim() ? {askerDistrict: params.askerDistrict.trim().slice(0, 80)} : {}),
      isAnonymous: Boolean(params.isAnonymous),
      category: params.category,
      questionTitle: params.questionTitle.trim().slice(0, 200),
      questionText: params.questionText.trim().slice(0, 4000),
      status: 'submitted',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return fatwaId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${params.tenantId}/fatwa_questions/${fatwaId}`);
  }
}

export async function updateFatwaWorkflow(
  tenantId: string,
  user: FirebaseUser,
  fatwaId: string,
  updates: {
    status: FatwaStatus;
    fatwaNo?: string;
    assignedMuftiUid?: string;
    assignedMuftiName?: string;
    answerText?: string;
    kitabReferences?: string;
  },
): Promise<void> {
  const payload: Record<string, unknown> = {
    status: updates.status,
    updatedAt: serverTimestamp(),
  };
  if (updates.fatwaNo?.trim()) payload.fatwaNo = updates.fatwaNo.trim().slice(0, 40);
  if (updates.assignedMuftiUid?.trim()) payload.assignedMuftiUid = updates.assignedMuftiUid.trim().slice(0, 128);
  if (updates.assignedMuftiName?.trim()) payload.assignedMuftiName = updates.assignedMuftiName.trim().slice(0, 120);
  if (updates.answerText !== undefined) payload.answerText = updates.answerText.trim().slice(0, 12000);
  if (updates.kitabReferences !== undefined) payload.kitabReferences = updates.kitabReferences.trim().slice(0, 1000);
  if (updates.status === 'approved' || updates.status === 'published' || updates.status === 'rejected') {
    payload.reviewedBy = user.uid;
  }
  if (updates.status === 'published') {
    payload.publishedAt = new Date().toISOString().split('T')[0];
    if (!payload.fatwaNo) payload.fatwaNo = makeCode('FTW');
  }

  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'fatwa_questions', fatwaId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}/fatwa_questions/${fatwaId}`);
  }
}

export async function deleteFatwaQuestion(tenantId: string, fatwaId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'fatwa_questions', fatwaId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tenants/${tenantId}/fatwa_questions/${fatwaId}`);
  }
}

// ============================================================================
// 9. Faregeen (Alumni) & Multi-Branch Management
// ============================================================================

export async function listAlumniRecords(tenantId: string): Promise<AlumniRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'alumni_records'), limit(400)));
    return snap.docs.map((d) => d.data() as AlumniRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/alumni_records`);
  }
}

export async function saveAlumniRecord(
  tenantId: string,
  data: Omit<AlumniRecord, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const alumniId = existingId || makeId('alm');
  const ref = doc(db, 'tenants', tenantId, 'alumni_records', alumniId);
  const payload = {
    ...(data.sourceStudentId ? {sourceStudentId: data.sourceStudentId} : {}),
    fullName: data.fullName.trim().slice(0, 120),
    ...(data.fatherName?.trim() ? {fatherName: data.fatherName.trim().slice(0, 120)} : {}),
    lastJamat: data.lastJamat.trim().slice(0, 100),
    passingYear: data.passingYear.trim().slice(0, 40),
    ...(data.currentOccupation?.trim() ? {currentOccupation: data.currentOccupation.trim().slice(0, 120)} : {}),
    ...(data.currentInstitution?.trim() ? {currentInstitution: data.currentInstitution.trim().slice(0, 140)} : {}),
    ...(data.phone?.trim() ? {phone: data.phone.trim().slice(0, 30)} : {}),
    ...(data.district?.trim() ? {district: data.district.trim().slice(0, 80)} : {}),
    ...(data.dastarbandiBatch?.trim() ? {dastarbandiBatch: data.dastarbandiBatch.trim().slice(0, 60)} : {}),
    ...(data.notes?.trim() ? {notes: data.notes.trim().slice(0, 300)} : {}),
  };

  try {
    if (existingId) {
      await updateDoc(ref, {...payload, updatedAt: serverTimestamp()});
    } else {
      await setDoc(ref, {id: alumniId, tenantId, ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp()});
    }
    return alumniId;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `tenants/${tenantId}/alumni_records/${alumniId}`);
  }
}

export async function deleteAlumniRecord(tenantId: string, alumniId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'alumni_records', alumniId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tenants/${tenantId}/alumni_records/${alumniId}`);
  }
}

export async function listAlumniEvents(tenantId: string): Promise<AlumniEvent[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'alumni_events'), limit(100)));
    return snap.docs.map((d) => d.data() as AlumniEvent).sort((a, b) => b.eventDate.localeCompare(a.eventDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/alumni_events`);
  }
}

export async function saveAlumniEvent(
  tenantId: string,
  data: Omit<AlumniEvent, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const eventId = makeId('aev');
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'alumni_events', eventId), {
      id: eventId,
      tenantId,
      title: data.title.trim().slice(0, 160),
      eventType: data.eventType,
      eventDate: data.eventDate,
      venue: data.venue.trim().slice(0, 160),
      ...(data.description?.trim() ? {description: data.description.trim().slice(0, 600)} : {}),
      expectedGuests: Math.max(0, Math.round(Number(data.expectedGuests) || 0)),
      isPublic: Boolean(data.isPublic),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return eventId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${tenantId}/alumni_events/${eventId}`);
  }
}

export async function deleteAlumniEvent(tenantId: string, eventId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'alumni_events', eventId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tenants/${tenantId}/alumni_events/${eventId}`);
  }
}

export async function listMadrasaBranches(tenantId: string): Promise<MadrasaBranch[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'madrasa_branches'), limit(100)));
    return snap.docs.map((d) => d.data() as MadrasaBranch);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/madrasa_branches`);
  }
}

export async function saveMadrasaBranch(
  tenantId: string,
  data: Omit<MadrasaBranch, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const branchId = existingId || makeId('brn');
  const ref = doc(db, 'tenants', tenantId, 'madrasa_branches', branchId);
  const payload = {
    branchCode: data.branchCode.trim().slice(0, 40),
    branchName: data.branchName.trim().slice(0, 140),
    ...(data.branchNameBn?.trim() ? {branchNameBn: data.branchNameBn.trim().slice(0, 140)} : {}),
    address: data.address.trim().slice(0, 240),
    district: data.district.trim().slice(0, 80),
    ...(data.phone?.trim() ? {phone: data.phone.trim().slice(0, 30)} : {}),
    headName: data.headName.trim().slice(0, 120),
    studentCount: Math.max(0, Math.round(Number(data.studentCount) || 0)),
    teacherCount: Math.max(0, Math.round(Number(data.teacherCount) || 0)),
    monthlyIncomeEstBdt: Math.max(0, Number(data.monthlyIncomeEstBdt) || 0),
    monthlyExpenseEstBdt: Math.max(0, Number(data.monthlyExpenseEstBdt) || 0),
    isActive: data.isActive,
    ...(data.notes?.trim() ? {notes: data.notes.trim().slice(0, 300)} : {}),
  };

  try {
    if (existingId) {
      await updateDoc(ref, {...payload, updatedAt: serverTimestamp()});
    } else {
      await setDoc(ref, {id: branchId, tenantId, ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp()});
    }
    return branchId;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `tenants/${tenantId}/madrasa_branches/${branchId}`);
  }
}

export async function deleteMadrasaBranch(tenantId: string, branchId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'madrasa_branches', branchId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tenants/${tenantId}/madrasa_branches/${branchId}`);
  }
}
