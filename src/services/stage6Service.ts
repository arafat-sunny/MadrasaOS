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
} from 'firebase/firestore';
import type {User as FirebaseUser} from 'firebase/auth';
import {db, handleFirestoreError, OperationType} from '../lib/firebase.ts';
import {parseJsonOrUnavailable} from '../lib/apiClient.ts';
import type {
  AutomationSettings,
  AutomationTemplate,
  ClassRoutineSlot,
  CommChannel,
  CommEventType,
  CommunicationLog,
  DonationCategory,
  ExamMarkEntry,
  Examination,
  FeePayment,
  HifzDailyLog,
  HifzEvaluation,
  HostelAllocation,
  HostelRoom,
  MessExpense,
  MessMealLog,
  OnlinePaymentRecord,
  PaymentGatewayConfig,
  PaymentGatewayId,
  PaymentMethod,
  PortalStudentLink,
  Student,
  StudentAttendance,
  StudentFeeInvoice,
  TenantMembership,
  WebsiteNotice,
} from '../types/madrasa.ts';
import {logTenantAudit} from './firestoreService.ts';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function makeRef(prefix: string): string {
  const now = new Date();
  const yymm = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const tail = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefix}-${yymm}-${tail}`;
}

function gatewayToPaymentMethod(gateway: PaymentGatewayId): PaymentMethod {
  if (gateway === 'bkash' || gateway === 'nagad' || gateway === 'rocket') return 'mfs';
  return 'bank';
}

async function getBearerHeaders(user?: FirebaseUser | null): Promise<Record<string, string>> {
  const headers: Record<string, string> = {'Content-Type': 'application/json'};
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

// ============================================================================
// Server API Clients (Integration Status, Automation Dispatch, Online Checkout)
// ============================================================================

export interface IntegrationStatus {
  tenantId: string;
  smsConfigured: boolean;
  whatsappConfigured: boolean;
  emailConfigured: boolean;
  bkashConfigured: boolean;
  nagadConfigured: boolean;
  rocketConfigured: boolean;
  sslcommerzConfigured: boolean;
}

export async function fetchIntegrationStatus(
  user: FirebaseUser,
  tenantId: string,
): Promise<IntegrationStatus> {
  try {
    const res = await fetch(`/api/tenants/${encodeURIComponent(tenantId)}/integrations/status`, {
      headers: await getBearerHeaders(user),
    });
    const parsed = await parseJsonOrUnavailable<IntegrationStatus>(res);
    if (parsed.available && res.ok) return parsed.data;
  } catch {
    // Fallback below on static hosting
  }
  return {
    tenantId,
    smsConfigured: false,
    whatsappConfigured: false,
    emailConfigured: false,
    bkashConfigured: false,
    nagadConfigured: false,
    rocketConfigured: false,
    sslcommerzConfigured: false,
  };
}

export async function dispatchAutomationMessage(params: {
  user: FirebaseUser;
  tenantId: string;
  membership?: TenantMembership;
  channel: CommChannel;
  eventType: CommEventType;
  recipientName: string;
  recipientAddress: string;
  message: string;
  relatedEntityId?: string;
}): Promise<CommunicationLog> {
  let payload: {
    status?: string;
    error?: string;
    providerMessageId?: string;
    messagePreview?: string;
    providerNote?: string;
  } = {
    status: 'simulated',
    messagePreview: params.message.slice(0, 500),
    providerNote: 'Logged locally (static host)',
  };
  try {
    const res = await fetch(`/api/tenants/${encodeURIComponent(params.tenantId)}/automation/dispatch`, {
      method: 'POST',
      headers: await getBearerHeaders(params.user),
      body: JSON.stringify({
        membership: params.membership,
        channel: params.channel,
        recipientName: params.recipientName,
        recipientAddress: params.recipientAddress,
        message: params.message,
      }),
    });
    const parsed = await parseJsonOrUnavailable<typeof payload>(res);
    if (parsed.available) {
      payload = parsed.data;
      if (!res.ok && payload.status !== 'failed') {
        throw new Error(payload.error || 'Dispatch failed');
      }
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }

  const logId = makeId('comm');
  const record: Omit<CommunicationLog, 'createdAt'> & {createdAt: unknown} = {
    id: logId,
    tenantId: params.tenantId,
    channel: params.channel,
    eventType: params.eventType,
    recipientName: params.recipientName.trim().slice(0, 120) || 'Recipient',
    recipientAddress: params.recipientAddress.trim().slice(0, 160),
    messagePreview: String(payload.messagePreview || params.message).slice(0, 280),
    status: (payload.status === 'sent' || payload.status === 'failed' || payload.status === 'queued'
      ? payload.status
      : 'simulated') as CommunicationLog['status'],
    providerNote: String(payload.providerNote || '').slice(0, 200),
    ...(params.relatedEntityId ? {relatedEntityId: params.relatedEntityId} : {}),
    sentBy: params.user.uid,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'tenants', params.tenantId, 'communication_logs', logId), record);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${params.tenantId}/communication_logs/${logId}`);
  }

  return {...record, createdAt: new Date().toISOString()};
}

// ============================================================================
// 1. Hifz & Nazera Daily Tracker
// ============================================================================

export async function listHifzLogs(tenantId: string): Promise<HifzDailyLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'hifz_logs'), orderBy('logDate', 'desc'), limit(300)),
    );
    return snap.docs.map((d) => d.data() as HifzDailyLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/hifz_logs`);
  }
}

export async function saveHifzLog(
  tenantId: string,
  user: FirebaseUser,
  data: Omit<HifzDailyLog, 'id' | 'tenantId' | 'recordedBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const logId = existingId || makeId('hfz');
  const ref = doc(db, 'tenants', tenantId, 'hifz_logs', logId);
  const payload = {
    id: logId,
    tenantId,
    studentId: data.studentId,
    studentName: data.studentName.trim().slice(0, 120),
    admissionNo: data.admissionNo.trim().slice(0, 60),
    logDate: data.logDate,
    trackType: data.trackType,
    paraNo: Math.max(1, Math.min(30, Math.round(Number(data.paraNo) || 1))),
    sabaqDetail: data.sabaqDetail.trim().slice(0, 200),
    sabaqLines: Math.max(0, Math.min(500, Math.round(Number(data.sabaqLines) || 0))),
    sabqiDetail: data.sabqiDetail.trim().slice(0, 200),
    amukhtaDetail: data.amukhtaDetail.trim().slice(0, 200),
    lokmaCount: Math.max(0, Math.min(500, Math.round(Number(data.lokmaCount) || 0))),
    qualityGrade: data.qualityGrade,
    ...(data.ustadRemarks?.trim() ? {ustadRemarks: data.ustadRemarks.trim().slice(0, 300)} : {}),
  };

  try {
    if (existingId) {
      await updateDoc(ref, {
        logDate: payload.logDate,
        trackType: payload.trackType,
        paraNo: payload.paraNo,
        sabaqDetail: payload.sabaqDetail,
        sabaqLines: payload.sabaqLines,
        sabqiDetail: payload.sabqiDetail,
        amukhtaDetail: payload.amukhtaDetail,
        lokmaCount: payload.lokmaCount,
        qualityGrade: payload.qualityGrade,
        ...(payload.ustadRemarks ? {ustadRemarks: payload.ustadRemarks} : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        recordedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return logId;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `tenants/${tenantId}/hifz_logs/${logId}`);
  }
}

export async function deleteHifzLog(tenantId: string, logId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'hifz_logs', logId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tenants/${tenantId}/hifz_logs/${logId}`);
  }
}

export async function listHifzEvaluations(tenantId: string): Promise<HifzEvaluation[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'hifz_evaluations'), orderBy('evaluationMonth', 'desc'), limit(200)),
    );
    return snap.docs.map((d) => d.data() as HifzEvaluation);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/hifz_evaluations`);
  }
}

export async function saveHifzEvaluation(
  tenantId: string,
  user: FirebaseUser,
  data: Omit<HifzEvaluation, 'id' | 'tenantId' | 'evaluatedBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const evalId = existingId || makeId('heval');
  const ref = doc(db, 'tenants', tenantId, 'hifz_evaluations', evalId);
  const payload = {
    completedParas: Math.max(0, Math.min(30, Math.round(Number(data.completedParas) || 0))),
    totalLogsCount: Math.max(0, Math.min(1000, Math.round(Number(data.totalLogsCount) || 0))),
    totalLokmaCount: Math.max(0, Math.min(5000, Math.round(Number(data.totalLokmaCount) || 0))),
    averageLinesPerDay: Math.max(0, Math.min(500, Number(data.averageLinesPerDay) || 0)),
    overallGrade: data.overallGrade,
    ...(data.ustadComment?.trim() ? {ustadComment: data.ustadComment.trim().slice(0, 400)} : {}),
  };

  try {
    if (existingId) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: evalId,
        tenantId,
        studentId: data.studentId,
        studentName: data.studentName.trim().slice(0, 120),
        admissionNo: data.admissionNo.trim().slice(0, 60),
        evaluationMonth: data.evaluationMonth,
        trackType: data.trackType,
        ...payload,
        evaluatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return evalId;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `tenants/${tenantId}/hifz_evaluations/${evalId}`);
  }
}

// ============================================================================
// 2. Boarding, Mess & Darul Iqama (Hostel)
// ============================================================================

export async function listHostelRooms(tenantId: string): Promise<HostelRoom[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'hostel_rooms'), limit(200)),
    );
    return snap.docs.map((d) => d.data() as HostelRoom).sort((a, b) => a.roomNo.localeCompare(b.roomNo));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/hostel_rooms`);
  }
}

export async function saveHostelRoom(
  tenantId: string,
  data: Omit<HostelRoom, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const roomId = existingId || makeId('room');
  const ref = doc(db, 'tenants', tenantId, 'hostel_rooms', roomId);
  const payload = {
    roomNo: data.roomNo.trim().slice(0, 40),
    buildingName: data.buildingName.trim().slice(0, 100),
    ...(data.floorLabel?.trim() ? {floorLabel: data.floorLabel.trim().slice(0, 40)} : {}),
    capacity: Math.max(1, Math.min(200, Math.round(Number(data.capacity) || 1))),
    roomType: data.roomType,
    monthlySeatRentBdt: Math.max(0, Math.min(500000, Number(data.monthlySeatRentBdt) || 0)),
    isActive: data.isActive,
    ...(data.notes?.trim() ? {notes: data.notes.trim().slice(0, 300)} : {}),
  };

  try {
    if (existingId) {
      await updateDoc(ref, {...payload, updatedAt: serverTimestamp()});
    } else {
      await setDoc(ref, {
        id: roomId,
        tenantId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return roomId;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `tenants/${tenantId}/hostel_rooms/${roomId}`);
  }
}

export async function deleteHostelRoom(tenantId: string, roomId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'hostel_rooms', roomId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tenants/${tenantId}/hostel_rooms/${roomId}`);
  }
}

export async function listHostelAllocations(tenantId: string): Promise<HostelAllocation[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'hostel_allocations'), limit(400)),
    );
    return snap.docs.map((d) => d.data() as HostelAllocation);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/hostel_allocations`);
  }
}

export async function saveHostelAllocation(
  tenantId: string,
  data: Omit<HostelAllocation, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const allocationId = existingId || makeId('alloc');
  const ref = doc(db, 'tenants', tenantId, 'hostel_allocations', allocationId);
  try {
    if (existingId) {
      await updateDoc(ref, {
        roomId: data.roomId,
        roomNo: data.roomNo.trim().slice(0, 40),
        seatNo: data.seatNo.trim().slice(0, 40),
        boarderType: data.boarderType,
        monthlyFeeBdt: Math.max(0, Number(data.monthlyFeeBdt) || 0),
        ...(data.endDate ? {endDate: data.endDate} : {}),
        status: data.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: allocationId,
        tenantId,
        roomId: data.roomId,
        roomNo: data.roomNo.trim().slice(0, 40),
        seatNo: data.seatNo.trim().slice(0, 40),
        studentId: data.studentId,
        studentName: data.studentName.trim().slice(0, 120),
        admissionNo: data.admissionNo.trim().slice(0, 60),
        jamatName: data.jamatName.trim().slice(0, 80),
        boarderType: data.boarderType,
        monthlyFeeBdt: Math.max(0, Number(data.monthlyFeeBdt) || 0),
        startDate: data.startDate,
        ...(data.endDate ? {endDate: data.endDate} : {}),
        status: data.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return allocationId;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `tenants/${tenantId}/hostel_allocations/${allocationId}`);
  }
}

export async function listMessMealLogs(tenantId: string): Promise<MessMealLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'mess_meals'), orderBy('mealDate', 'desc'), limit(120)),
    );
    return snap.docs.map((d) => d.data() as MessMealLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/mess_meals`);
  }
}

export async function saveMessMealLog(
  tenantId: string,
  user: FirebaseUser,
  data: Omit<MessMealLog, 'id' | 'tenantId' | 'totalMeals' | 'recordedBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const mealId = existingId || makeId('meal');
  const ref = doc(db, 'tenants', tenantId, 'mess_meals', mealId);
  const breakfastCount = Math.max(0, Math.round(Number(data.breakfastCount) || 0));
  const lunchCount = Math.max(0, Math.round(Number(data.lunchCount) || 0));
  const dinnerCount = Math.max(0, Math.round(Number(data.dinnerCount) || 0));
  const totalMeals = breakfastCount + lunchCount + dinnerCount;

  const payload = {
    paidBoarderCount: Math.max(0, Math.round(Number(data.paidBoarderCount) || 0)),
    lillahBoarderCount: Math.max(0, Math.round(Number(data.lillahBoarderCount) || 0)),
    staffGuestCount: Math.max(0, Math.round(Number(data.staffGuestCount) || 0)),
    breakfastCount,
    lunchCount,
    dinnerCount,
    totalMeals,
    ...(data.notes?.trim() ? {notes: data.notes.trim().slice(0, 300)} : {}),
  };

  try {
    if (existingId) {
      await updateDoc(ref, {...payload, updatedAt: serverTimestamp()});
    } else {
      await setDoc(ref, {
        id: mealId,
        tenantId,
        mealDate: data.mealDate,
        ...payload,
        recordedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return mealId;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `tenants/${tenantId}/mess_meals/${mealId}`);
  }
}

export async function listMessExpenses(tenantId: string): Promise<MessExpense[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'mess_expenses'), orderBy('expenseDate', 'desc'), limit(200)),
    );
    return snap.docs.map((d) => d.data() as MessExpense);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/mess_expenses`);
  }
}

export async function addMessExpense(
  tenantId: string,
  user: FirebaseUser,
  data: Omit<MessExpense, 'id' | 'tenantId' | 'recordedBy' | 'financeTxId' | 'createdAt' | 'updatedAt'>,
  syncToFinanceAccount?: {accountId: string; accountName: string},
): Promise<string> {
  const expenseId = makeId('mexp');
  const amountBdt = Math.max(0.01, Number(data.amountBdt) || 0);

  try {
    if (syncToFinanceAccount) {
      const txId = makeId('tx');
      await runTransaction(db, async (tx) => {
        const accRef = doc(db, 'tenants', tenantId, 'finance_accounts', syncToFinanceAccount.accountId);
        const accSnap = await tx.get(accRef);
        const currentBal = accSnap.exists() ? Number(accSnap.data().currentBalanceBdt || 0) : 0;

        tx.set(doc(db, 'tenants', tenantId, 'finance', txId), {
          id: txId,
          tenantId,
          voucherNo: makeRef('VCH'),
          txType: 'expense',
          category: 'Food expenses',
          description: `[Mess] ${data.itemSummary.trim().slice(0, 140)}`,
          amountBdt: Math.round(amountBdt),
          paymentMethod: data.paymentMethod,
          txDate: data.expenseDate,
          accountId: syncToFinanceAccount.accountId,
          accountName: syncToFinanceAccount.accountName,
          approvalStatus: 'approved',
          approvedBy: user.uid,
          recordedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (accSnap.exists()) {
          tx.update(accRef, {
            currentBalanceBdt: Math.round((currentBal - amountBdt) * 100) / 100,
            updatedAt: serverTimestamp(),
          });
        }

        tx.set(doc(db, 'tenants', tenantId, 'mess_expenses', expenseId), {
          id: expenseId,
          tenantId,
          expenseDate: data.expenseDate,
          itemSummary: data.itemSummary.trim().slice(0, 180),
          category: data.category,
          ...(data.vendorName?.trim() ? {vendorName: data.vendorName.trim().slice(0, 100)} : {}),
          amountBdt,
          paymentMethod: data.paymentMethod,
          ...(data.notes?.trim() ? {notes: data.notes.trim().slice(0, 300)} : {}),
          financeTxId: txId,
          recordedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      await setDoc(doc(db, 'tenants', tenantId, 'mess_expenses', expenseId), {
        id: expenseId,
        tenantId,
        expenseDate: data.expenseDate,
        itemSummary: data.itemSummary.trim().slice(0, 180),
        category: data.category,
        ...(data.vendorName?.trim() ? {vendorName: data.vendorName.trim().slice(0, 100)} : {}),
        amountBdt,
        paymentMethod: data.paymentMethod,
        ...(data.notes?.trim() ? {notes: data.notes.trim().slice(0, 300)} : {}),
        recordedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return expenseId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${tenantId}/mess_expenses/${expenseId}`);
  }
}

// ============================================================================
// 3. SMS, WhatsApp & Email Automation
// ============================================================================

export const DEFAULT_AUTOMATION_TEMPLATES: AutomationTemplate[] = [
  {
    eventType: 'absence_alert',
    label: 'অনুপস্থিতি অ্যালার্ট / Absence Alert',
    enabled: true,
    channels: ['sms', 'whatsapp'],
    messageTemplate:
      'আসসালামু আলাইকুম। {{madrasa}} থেকে জানানো যাচ্ছে যে আপনার সন্তান {{name}} ({{jamat}}) আজ {{date}} তারিখে মাদ্রাসায় অনুপস্থিত। অনুগ্রহ করে যোগাযোগ করুন।',
  },
  {
    eventType: 'fee_reminder',
    label: 'বকেয়া ফি রিমাইন্ডার / Fee Reminder',
    enabled: true,
    channels: ['sms', 'whatsapp', 'email'],
    messageTemplate:
      'আসসালামু আলাইকুম। {{name}} এর {{month}} মাসের বকেয়া ফি {{amount}} টাকা। অনুগ্রহ করে মাদ্রাসা অফিসে অথবা অনলাইন পোর্টালে পরিশোধ করুন। - {{madrasa}}',
  },
  {
    eventType: 'exam_result',
    label: 'পরীক্ষার ফলাফল / Exam Result',
    enabled: true,
    channels: ['sms', 'whatsapp', 'email'],
    messageTemplate:
      'মোবারকবাদ! {{name}} এর {{exam}} পরীক্ষার ফলাফল প্রকাশিত হয়েছে। প্রাপ্ত নম্বর: {{marks}} ({{grade}})। বিস্তারিত অভিভাবক পোর্টালে দেখুন। - {{madrasa}}',
  },
  {
    eventType: 'donation_receipt',
    label: 'দাতার রসিদ ও ধন্যবাদ / Donation Receipt',
    enabled: true,
    channels: ['sms', 'email'],
    messageTemplate:
      'জাযাকাল্লাহু খাইরান! {{madrasa}}-এর তহবিলে আপনার {{amount}} টাকা ({{category}}) দান গৃহীত হয়েছে। রসিদ নং: {{receipt}}। আল্লাহ আপনার দান কবুল করুন।',
  },
  {
    eventType: 'general_notice',
    label: 'সাধারণ বিজ্ঞপ্তি / General Notice',
    enabled: true,
    channels: ['sms', 'whatsapp', 'email'],
    messageTemplate: 'প্রিয় অভিভাবক, {{madrasa}} এর জরুরি বিজ্ঞপ্তি: {{message}}।',
  },
];

export async function getAutomationSettings(
  tenantId: string,
  senderNameFallback: string,
): Promise<AutomationSettings> {
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'automation_settings', 'config'));
    if (snap.exists()) {
      return snap.data() as AutomationSettings;
    }
    return {
      id: 'config',
      tenantId,
      senderName: senderNameFallback.slice(0, 60) || 'MadrasaOS',
      smsEnabled: true,
      whatsappEnabled: true,
      emailEnabled: true,
      autoAbsenceAlert: true,
      autoFeeReminder: true,
      autoExamResultAlert: true,
      autoDonationReceipt: true,
      templates: DEFAULT_AUTOMATION_TEMPLATES,
      updatedBy: 'system',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `tenants/${tenantId}/automation_settings/config`);
  }
}

export async function saveAutomationSettings(
  tenantId: string,
  user: FirebaseUser,
  settings: Omit<AutomationSettings, 'id' | 'tenantId' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const ref = doc(db, 'tenants', tenantId, 'automation_settings', 'config');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...settings,
        senderName: settings.senderName.trim().slice(0, 60),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: 'config',
        tenantId,
        ...settings,
        senderName: settings.senderName.trim().slice(0, 60),
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tenants/${tenantId}/automation_settings/config`);
  }
}

export async function listCommunicationLogs(tenantId: string): Promise<CommunicationLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'communication_logs'), orderBy('createdAt', 'desc'), limit(200)),
    );
    return snap.docs.map((d) => d.data() as CommunicationLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/communication_logs`);
  }
}

// ============================================================================
// 4. Online Payment Gateways (bKash / Nagad / Rocket / SSLCommerz)
// ============================================================================

export function defaultPaymentGatewayConfig(tenantId: string): PaymentGatewayConfig {
  return {
    id: 'config',
    tenantId,
    mode: 'sandbox',
    bkashEnabled: true,
    bkashMerchantNo: '',
    nagadEnabled: true,
    nagadMerchantNo: '',
    rocketEnabled: true,
    rocketMerchantNo: '',
    sslcommerzEnabled: true,
    sslcommerzLabel: 'Cards / Internet Banking (SSLCommerz)',
    publicDonationEnabled: true,
    studentOnlineFeeEnabled: true,
    autoReceiptEnabled: true,
    instructionsBn:
      'অনলাইন পেমেন্টে (bKash/Nagad/Rocket) সেন্ড মানি বা পেমেন্ট সম্পন্ন করে ট্রানজেকশন আইডি (TrxID) লিখুন। স্যান্ডবক্স মোডে বাস্তব টাকা কাটা হবে না।',
    updatedBy: 'system',
  };
}

export async function getPaymentGatewayConfig(tenantId: string): Promise<PaymentGatewayConfig> {
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'payment_gateway_config', 'config'));
    if (snap.exists()) return snap.data() as PaymentGatewayConfig;
    return defaultPaymentGatewayConfig(tenantId);
  } catch {
    return defaultPaymentGatewayConfig(tenantId);
  }
}

export async function savePaymentGatewayConfig(
  tenantId: string,
  user: FirebaseUser,
  config: Omit<PaymentGatewayConfig, 'id' | 'tenantId' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const ref = doc(db, 'tenants', tenantId, 'payment_gateway_config', 'config');
  const payload = {
    mode: config.mode,
    bkashEnabled: config.bkashEnabled,
    ...(config.bkashMerchantNo?.trim() ? {bkashMerchantNo: config.bkashMerchantNo.trim().slice(0, 40)} : {}),
    nagadEnabled: config.nagadEnabled,
    ...(config.nagadMerchantNo?.trim() ? {nagadMerchantNo: config.nagadMerchantNo.trim().slice(0, 40)} : {}),
    rocketEnabled: config.rocketEnabled,
    ...(config.rocketMerchantNo?.trim() ? {rocketMerchantNo: config.rocketMerchantNo.trim().slice(0, 40)} : {}),
    sslcommerzEnabled: config.sslcommerzEnabled,
    ...(config.sslcommerzLabel?.trim() ? {sslcommerzLabel: config.sslcommerzLabel.trim().slice(0, 80)} : {}),
    publicDonationEnabled: config.publicDonationEnabled,
    studentOnlineFeeEnabled: config.studentOnlineFeeEnabled,
    autoReceiptEnabled: config.autoReceiptEnabled,
    ...(config.instructionsBn?.trim() ? {instructionsBn: config.instructionsBn.trim().slice(0, 400)} : {}),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...payload,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: 'config',
        tenantId,
        ...payload,
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tenants/${tenantId}/payment_gateway_config/config`);
  }
}

export async function listOnlinePayments(tenantId: string): Promise<OnlinePaymentRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'online_payments'), orderBy('createdAt', 'desc'), limit(250)),
    );
    return snap.docs.map((d) => d.data() as OnlinePaymentRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/online_payments`);
  }
}

export async function submitPublicOnlineDonation(params: {
  tenantId: string;
  gateway: PaymentGatewayId;
  donationCategory: DonationCategory;
  amountBdt: number;
  payerName: string;
  payerPhone: string;
  payerEmail?: string;
  isAnonymous?: boolean;
  gatewayTrxId?: string;
  mode: 'sandbox' | 'manual_verify' | 'live';
  notes?: string;
  honeypot?: string;
}): Promise<OnlinePaymentRecord> {
  if (params.honeypot && params.honeypot.trim().length > 0) {
    throw new Error('Invalid submission.');
  }
  const amt = Math.round(Number(params.amountBdt));
  if (!Number.isFinite(amt) || amt < 10 || amt > 5000000) {
    throw new Error('Donation amount must be between 10 and 5,000,000 BDT.');
  }
  const refSuffix = `${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  let checkout: {
    orderRef: string;
    receiptNo: string;
    amountBdt: number;
    status: 'pending_verification' | 'sandbox_completed';
    gatewayTrxId?: string;
    error?: string;
  } = {
    orderRef: `ORD-${refSuffix}`,
    receiptNo: `ONR-${refSuffix}`,
    amountBdt: amt,
    status: params.mode === 'sandbox' ? 'sandbox_completed' : 'pending_verification',
    gatewayTrxId: params.gatewayTrxId?.trim() || undefined,
  };
  try {
    const res = await fetch(
      `/api/public/tenants/${encodeURIComponent(params.tenantId)}/donations/checkout`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          gateway: params.gateway,
          donationCategory: params.donationCategory,
          amountBdt: params.amountBdt,
          payerName: params.payerName,
          payerPhone: params.payerPhone,
          mode: params.mode,
          gatewayTrxId: params.gatewayTrxId || '',
          website: params.honeypot || '',
        }),
      },
    );
    const parsed = await parseJsonOrUnavailable<typeof checkout>(res);
    if (parsed.available) {
      if (!res.ok) {
        throw new Error(parsed.data.error || 'Could not initiate online donation.');
      }
      checkout = parsed.data;
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }

  const paymentId = makeId('onp');
  const docData = {
    id: paymentId,
    tenantId: params.tenantId,
    orderRef: String(checkout.orderRef),
    gateway: params.gateway,
    ...(checkout.gatewayTrxId ? {gatewayTrxId: String(checkout.gatewayTrxId)} : {}),
    purpose: 'donation' as const,
    amountBdt: Number(checkout.amountBdt),
    payerName: params.isAnonymous ? 'Anonymous Donor' : params.payerName.trim().slice(0, 120),
    payerPhone: params.payerPhone.trim().slice(0, 30),
    ...(params.payerEmail?.trim() ? {payerEmail: params.payerEmail.trim().slice(0, 200)} : {}),
    isAnonymous: Boolean(params.isAnonymous),
    donationCategory: params.donationCategory,
    status: checkout.status as 'pending_verification' | 'sandbox_completed',
    receiptNo: String(checkout.receiptNo),
    ...(params.notes?.trim() ? {notes: params.notes.trim().slice(0, 300)} : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'tenants', params.tenantId, 'online_payments', paymentId), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${params.tenantId}/online_payments/${paymentId}`);
  }

  return {...docData, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()};
}

export async function submitStudentOnlineFeePayment(params: {
  user: FirebaseUser;
  tenantId: string;
  invoice: StudentFeeInvoice;
  gateway: PaymentGatewayId;
  amountBdt: number;
  payerName: string;
  payerPhone: string;
  gatewayTrxId?: string;
  mode: 'sandbox' | 'manual_verify' | 'live';
  notes?: string;
}): Promise<OnlinePaymentRecord> {
  const feeAmt = Math.round(Number(params.amountBdt));
  if (!Number.isFinite(feeAmt) || feeAmt <= 0 || feeAmt > params.invoice.balanceDueBdt) {
    throw new Error('Payment amount exceeds remaining invoice balance.');
  }
  const feeSuffix = `${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  let checkout: {
    orderRef: string;
    receiptNo: string;
    amountBdt: number;
    status: 'pending_verification' | 'sandbox_completed';
    gatewayTrxId?: string;
    error?: string;
  } = {
    orderRef: `FEE-${feeSuffix}`,
    receiptNo: `ONR-${feeSuffix}`,
    amountBdt: feeAmt,
    status: params.mode === 'sandbox' ? 'sandbox_completed' : 'pending_verification',
    gatewayTrxId: params.gatewayTrxId?.trim() || undefined,
  };
  try {
    const res = await fetch(`/api/tenants/${encodeURIComponent(params.tenantId)}/payments/checkout`, {
      method: 'POST',
      headers: await getBearerHeaders(params.user),
      body: JSON.stringify({
        gateway: params.gateway,
        amountBdt: params.amountBdt,
        remainingBalance: params.invoice.balanceDueBdt,
        invoiceId: params.invoice.id,
        studentId: params.invoice.studentId,
        mode: params.mode,
        gatewayTrxId: params.gatewayTrxId || '',
      }),
    });
    const parsed = await parseJsonOrUnavailable<typeof checkout>(res);
    if (parsed.available) {
      if (!res.ok) {
        throw new Error(parsed.data.error || 'Could not submit online fee payment.');
      }
      checkout = parsed.data;
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }

  const paymentId = makeId('onp');
  const docData = {
    id: paymentId,
    tenantId: params.tenantId,
    orderRef: String(checkout.orderRef),
    gateway: params.gateway,
    ...(checkout.gatewayTrxId ? {gatewayTrxId: String(checkout.gatewayTrxId)} : {}),
    purpose: 'student_fee' as const,
    amountBdt: Number(checkout.amountBdt),
    payerName: params.payerName.trim().slice(0, 120),
    payerPhone: params.payerPhone.trim().slice(0, 30),
    ...(params.user.email ? {payerEmail: params.user.email.slice(0, 200)} : {}),
    invoiceId: params.invoice.id,
    studentId: params.invoice.studentId,
    studentName: params.invoice.studentName.slice(0, 120),
    status: checkout.status as 'pending_verification' | 'sandbox_completed',
    receiptNo: String(checkout.receiptNo),
    ...(params.notes?.trim() ? {notes: params.notes.trim().slice(0, 300)} : {}),
    createdBy: params.user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'tenants', params.tenantId, 'online_payments', paymentId), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tenants/${params.tenantId}/online_payments/${paymentId}`);
  }

  return {...docData, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()};
}

export async function verifyOnlinePaymentAtomic(params: {
  user: FirebaseUser;
  tenantId: string;
  membership?: TenantMembership;
  payment: OnlinePaymentRecord;
  accountId: string;
  accountName: string;
  existingTrxIds: string[];
  gatewayTrxId?: string;
}): Promise<{financeTxId: string; linkedRecordId: string}> {
  const candidateTrx = (params.gatewayTrxId || params.payment.gatewayTrxId || '').trim();
  if (
    candidateTrx &&
    params.existingTrxIds.some((t) => t.trim().toLowerCase() === candidateTrx.toLowerCase())
  ) {
    throw new Error('This transaction ID has already been verified.');
  }
  let verifyPayload: {gatewayTrxId?: string; error?: string} = {gatewayTrxId: candidateTrx};
  try {
    const verifyRes = await fetch(`/api/tenants/${encodeURIComponent(params.tenantId)}/payments/verify`, {
      method: 'POST',
      headers: await getBearerHeaders(params.user),
      body: JSON.stringify({
        membership: params.membership,
        gatewayTrxId: candidateTrx,
        existingTrxIds: params.existingTrxIds,
      }),
    });
    const parsed = await parseJsonOrUnavailable<typeof verifyPayload>(verifyRes);
    if (parsed.available) {
      if (!verifyRes.ok) {
        throw new Error(parsed.data.error || 'Payment verification failed.');
      }
      verifyPayload = parsed.data;
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }

  const today = new Date().toISOString().split('T')[0];
  const txId = makeId('tx');
  const linkedRecordId = params.payment.purpose === 'donation' ? makeId('don') : makeId('fpay');
  const payMethod = gatewayToPaymentMethod(params.payment.gateway);
  const trxClean = verifyPayload.gatewayTrxId || params.payment.gatewayTrxId || '';

  try {
    await runTransaction(db, async (tx) => {
      const opRef = doc(db, 'tenants', params.tenantId, 'online_payments', params.payment.id);
      const opSnap = await tx.get(opRef);
      if (!opSnap.exists()) throw new Error('Online payment record not found.');
      const opData = opSnap.data() as OnlinePaymentRecord;
      if (opData.status === 'verified') throw new Error('Payment is already verified.');

      const accRef = doc(db, 'tenants', params.tenantId, 'finance_accounts', params.accountId);
      const accSnap = await tx.get(accRef);
      const currentBal = accSnap.exists() ? Number(accSnap.data().currentBalanceBdt || 0) : 0;

      if (opData.purpose === 'student_fee' && opData.invoiceId) {
        const invRef = doc(db, 'tenants', params.tenantId, 'student_fees', opData.invoiceId);
        const invSnap = await tx.get(invRef);
        if (invSnap.exists()) {
          const inv = invSnap.data() as StudentFeeInvoice;
          const newPaid = Math.round((Number(inv.paidAmountBdt || 0) + opData.amountBdt) * 100) / 100;
          const newBalance = Math.max(0, Math.round((Number(inv.amountDueBdt || 0) - newPaid) * 100) / 100);
          tx.update(invRef, {
            paidAmountBdt: newPaid,
            balanceDueBdt: newBalance,
            status: newBalance <= 0.01 ? 'paid' : 'partial',
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'tenants', params.tenantId, 'fee_payments', linkedRecordId), {
            id: linkedRecordId,
            tenantId: params.tenantId,
            receiptNo: opData.receiptNo,
            invoiceId: inv.id,
            studentId: inv.studentId,
            studentName: inv.studentName,
            admissionNo: inv.admissionNo,
            jamatName: inv.jamatName,
            feeName: inv.feeName,
            amountBdt: opData.amountBdt,
            paymentDate: today,
            paymentMethod: payMethod,
            accountId: params.accountId,
            accountName: params.accountName,
            financeTxId: txId,
            ...(trxClean ? {notes: `Online ${opData.gateway.toUpperCase()} TrxID: ${trxClean}`} : {}),
            recordedBy: params.user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        tx.set(doc(db, 'tenants', params.tenantId, 'donations', linkedRecordId), {
          id: linkedRecordId,
          tenantId: params.tenantId,
          receiptNo: opData.receiptNo,
          donorName: opData.payerName,
          donorPhone: opData.payerPhone,
          isAnonymous: Boolean(opData.isAnonymous),
          category: opData.donationCategory || 'general',
          amountBdt: opData.amountBdt,
          donationDate: today,
          paymentMethod: payMethod,
          accountId: params.accountId,
          accountName: params.accountName,
          financeTxId: txId,
          ...(trxClean ? {notes: `Online ${opData.gateway.toUpperCase()} TrxID: ${trxClean}`} : {}),
          recordedBy: params.user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'tenants', params.tenantId, 'finance', txId), {
        id: txId,
        tenantId: params.tenantId,
        voucherNo: opData.receiptNo,
        txType: 'income',
        category: opData.purpose === 'donation' ? 'Donations' : 'Monthly tuition fees',
        description:
          opData.purpose === 'donation'
            ? `Online Donation (${opData.donationCategory || 'general'}) — ${opData.payerName}`
            : `Online Fee Payment — ${opData.studentName || opData.payerName}`,
        amountBdt: Math.round(opData.amountBdt),
        paymentMethod: payMethod,
        txDate: today,
        accountId: params.accountId,
        accountName: params.accountName,
        approvalStatus: 'approved',
        approvedBy: params.user.uid,
        recordedBy: params.user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (accSnap.exists()) {
        tx.update(accRef, {
          currentBalanceBdt: Math.round((currentBal + opData.amountBdt) * 100) / 100,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(opRef, {
        status: 'verified',
        ...(trxClean ? {gatewayTrxId: trxClean} : {}),
        linkedFinanceTxId: txId,
        ...(opData.purpose === 'donation'
          ? {linkedDonationId: linkedRecordId}
          : {linkedFeePaymentId: linkedRecordId}),
        verifiedBy: params.user.uid,
        updatedAt: serverTimestamp(),
      });
    });

    await logTenantAudit(
      params.tenantId,
      params.user,
      'ONLINE_PAYMENT_VERIFIED',
      'online_payments',
      `Verified ${params.payment.gateway.toUpperCase()} payment ${params.payment.orderRef} (${params.payment.amountBdt} BDT)`,
      params.payment.id,
    );

    return {financeTxId: txId, linkedRecordId};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tenants/${params.tenantId}/online_payments/${params.payment.id}`);
  }
}

export async function rejectOnlinePayment(
  tenantId: string,
  user: FirebaseUser,
  paymentId: string,
  reason: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'online_payments', paymentId), {
      status: 'rejected',
      verifiedBy: user.uid,
      notes: reason.trim().slice(0, 300) || 'Rejected during verification',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}/online_payments/${paymentId}`);
  }
}

// ============================================================================
// 5. Guardian & Student Portal Links & Scoped Readers
// ============================================================================

export async function getMyPortalLink(tenantId: string, uid: string): Promise<PortalStudentLink | null> {
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'portal_links', uid));
    return snap.exists() ? (snap.data() as PortalStudentLink) : null;
  } catch {
    return null;
  }
}

export async function listPortalLinks(tenantId: string): Promise<PortalStudentLink[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'portal_links'), limit(200)),
    );
    return snap.docs.map((d) => d.data() as PortalStudentLink);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/portal_links`);
  }
}

export async function upsertPortalLink(
  tenantId: string,
  actor: FirebaseUser,
  data: {
    userUid: string;
    userEmail: string;
    roleKey: 'guardian' | 'student';
    studentIds: string[];
    displayName?: string;
  },
): Promise<void> {
  const ref = doc(db, 'tenants', tenantId, 'portal_links', data.userUid);
  const cleanIds = Array.from(new Set(data.studentIds.filter(Boolean))).slice(0, 20);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        roleKey: data.roleKey,
        studentIds: cleanIds,
        ...(data.displayName?.trim() ? {displayName: data.displayName.trim().slice(0, 120)} : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: data.userUid,
        tenantId,
        userUid: data.userUid,
        userEmail: data.userEmail.trim().slice(0, 254),
        roleKey: data.roleKey,
        studentIds: cleanIds,
        ...(data.displayName?.trim() ? {displayName: data.displayName.trim().slice(0, 120)} : {}),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tenants/${tenantId}/portal_links/${data.userUid}`);
  }
}

export async function deletePortalLink(tenantId: string, userUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'portal_links', userUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tenants/${tenantId}/portal_links/${userUid}`);
  }
}

export interface PortalWardBundle {
  students: Student[];
  attendance: StudentAttendance[];
  examinations: Examination[];
  marks: ExamMarkEntry[];
  routines: ClassRoutineSlot[];
  invoices: StudentFeeInvoice[];
  feePayments: FeePayment[];
  onlinePayments: OnlinePaymentRecord[];
  hifzLogs: HifzDailyLog[];
}

export async function loadPortalWardBundle(
  tenantId: string,
  studentIds: string[],
  isAdminPreview: boolean,
): Promise<PortalWardBundle> {
  const cleanIds = studentIds.slice(0, 10);
  if (cleanIds.length === 0) {
    return {
      students: [],
      attendance: [],
      examinations: [],
      marks: [],
      routines: [],
      invoices: [],
      feePayments: [],
      onlinePayments: [],
      hifzLogs: [],
    };
  }

  try {
    const [
      stuSnap,
      attSnap,
      examSnap,
      markSnap,
      routSnap,
      invSnap,
      paySnap,
      onpSnap,
      hfzSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, 'tenants', tenantId, 'students'), where('id', 'in', cleanIds))),
      getDocs(query(collection(db, 'tenants', tenantId, 'student_attendance'), where('studentId', 'in', cleanIds), limit(250))),
      getDocs(query(collection(db, 'tenants', tenantId, 'examinations'), limit(100))),
      getDocs(query(collection(db, 'tenants', tenantId, 'exam_marks'), where('studentId', 'in', cleanIds), limit(300))),
      getDocs(query(collection(db, 'tenants', tenantId, 'class_routines'), limit(200))),
      getDocs(query(collection(db, 'tenants', tenantId, 'student_fees'), where('studentId', 'in', cleanIds), limit(150))),
      getDocs(query(collection(db, 'tenants', tenantId, 'fee_payments'), where('studentId', 'in', cleanIds), limit(150))),
      getDocs(
        isAdminPreview
          ? query(collection(db, 'tenants', tenantId, 'online_payments'), limit(150))
          : query(collection(db, 'tenants', tenantId, 'online_payments'), where('studentId', 'in', cleanIds), limit(150)),
      ),
      getDocs(query(collection(db, 'tenants', tenantId, 'hifz_logs'), where('studentId', 'in', cleanIds), limit(150))),
    ]);

    return {
      students: stuSnap.docs.map((d) => d.data() as Student),
      attendance: attSnap.docs
        .map((d) => d.data() as StudentAttendance)
        .sort((a, b) => b.date.localeCompare(a.date)),
      examinations: examSnap.docs
        .map((d) => d.data() as Examination)
        .filter((e) => e.status === 'published' || isAdminPreview),
      marks: markSnap.docs.map((d) => d.data() as ExamMarkEntry),
      routines: routSnap.docs.map((d) => d.data() as ClassRoutineSlot).filter((r) => r.isActive),
      invoices: invSnap.docs
        .map((d) => d.data() as StudentFeeInvoice)
        .sort((a, b) => b.dueDate.localeCompare(a.dueDate)),
      feePayments: paySnap.docs
        .map((d) => d.data() as FeePayment)
        .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)),
      onlinePayments: onpSnap.docs
        .map((d) => d.data() as OnlinePaymentRecord)
        .filter((p) => !p.studentId || cleanIds.includes(p.studentId)),
      hifzLogs: hfzSnap.docs
        .map((d) => d.data() as HifzDailyLog)
        .sort((a, b) => b.logDate.localeCompare(a.logDate)),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/portal_bundle`);
  }
}

export async function listWebsiteNotices(tenantId: string): Promise<WebsiteNotice[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'website_notices'), limit(100)),
    );
    return snap.docs.map((d) => d.data() as WebsiteNotice);
  } catch {
    return [];
  }
}
