import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import type {User as FirebaseUser} from 'firebase/auth';
import {db, handleFirestoreError, OperationType} from '../lib/firebase.ts';
import {sanitizeSafeUrl} from '../lib/rbac.ts';
import {validateFinanceOperation} from '../lib/erpMath.ts';
import type {
  DonationCategory,
  DonationRecord,
  FeePayment,
  FeeStructure,
  FeeType,
  FinanceAccount,
  FinanceCategory,
  FinanceTransaction,
  FinanceTransfer,
  NotificationCategory,
  PaymentMethod,
  PayrollRecord,
  PlanTier,
  RoleKey,
  SalaryStructure,
  Student,
  StudentFeeInvoice,
  Teacher,
  TenantNotification,
  TenantSubscription,
} from '../types/madrasa.ts';
import {logTenantAudit} from './firestoreService.ts';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function makeReceiptNo(prefix: string): string {
  const now = new Date();
  const yymm = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const tail = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefix}-${yymm}-${tail}`;
}

export const DEFAULT_INCOME_CATEGORIES: Array<{id: string; nameEn: string; nameBn: string}> = [
  {id: 'inc_admission_fees', nameEn: 'Admission fees', nameBn: 'ভর্তি ফি'},
  {id: 'inc_monthly_tuition', nameEn: 'Monthly tuition fees', nameBn: 'মাসিক বেতন / টিউশন ফি'},
  {id: 'inc_donations', nameEn: 'Donations', nameBn: 'দান ও অনুদান (লিল্লাহ/যাকাত/সদকা)'},
  {id: 'inc_general_contrib', nameEn: 'General contributions', nameBn: 'সাধারণ তহবিল ও চাঁদা'},
  {id: 'inc_hostel_fees', nameEn: 'Hostel fees', nameBn: 'আবাসিক / বোর্ডিং ফি'},
  {id: 'inc_exam_fees', nameEn: 'Examination fees', nameBn: 'পরীক্ষা ফি'},
  {id: 'inc_other_income', nameEn: 'Other income', nameBn: 'অন্যান্য আয়'},
];

export const DEFAULT_EXPENSE_CATEGORIES: Array<{id: string; nameEn: string; nameBn: string}> = [
  {id: 'exp_teacher_salaries', nameEn: 'Teacher salaries', nameBn: 'উস্তাদদের হাদিয়া ও বেতন'},
  {id: 'exp_staff_salaries', nameEn: 'Staff salaries', nameBn: 'কর্মচারী বেতন'},
  {id: 'exp_food', nameEn: 'Food expenses', nameBn: 'বোর্ডিং / খাবার খরচ'},
  {id: 'exp_electricity', nameEn: 'Electricity bills', nameBn: 'বিদ্যুৎ বিল'},
  {id: 'exp_rent', nameEn: 'Rent', nameBn: 'ভাড়া'},
  {id: 'exp_maintenance', nameEn: 'Maintenance', nameBn: 'রক্ষণাবেক্ষণ ও মেরামত'},
  {id: 'exp_materials', nameEn: 'Educational materials', nameBn: 'শিক্ষা উপকরণ ও কিতাব'},
  {id: 'exp_other', nameEn: 'Other expenses', nameBn: 'অন্যান্য ব্যয়'},
];

export async function ensureDefaultFinanceSetup(
  tenantId: string,
): Promise<{seeded: boolean}> {
  try {
    const [catSnap, accSnap] = await Promise.all([
      getDocs(query(collection(db, 'tenants', tenantId, 'finance_categories'), limit(5))),
      getDocs(query(collection(db, 'tenants', tenantId, 'finance_accounts'), limit(5))),
    ]);

    if (!catSnap.empty && !accSnap.empty) {
      return {seeded: false};
    }

    const batch = writeBatch(db);
    if (catSnap.empty) {
      for (const item of DEFAULT_INCOME_CATEGORIES) {
        batch.set(doc(db, 'tenants', tenantId, 'finance_categories', item.id), {
          id: item.id,
          tenantId,
          txType: 'income',
          nameEn: item.nameEn,
          nameBn: item.nameBn,
          isDefault: true,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        } satisfies FinanceCategory);
      }
      for (const item of DEFAULT_EXPENSE_CATEGORIES) {
        batch.set(doc(db, 'tenants', tenantId, 'finance_categories', item.id), {
          id: item.id,
          tenantId,
          txType: 'expense',
          nameEn: item.nameEn,
          nameBn: item.nameBn,
          isDefault: true,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        } satisfies FinanceCategory);
      }
    }

    if (accSnap.empty) {
      batch.set(doc(db, 'tenants', tenantId, 'finance_accounts', 'acc_main_cash'), {
        id: 'acc_main_cash',
        tenantId,
        name: 'Main Cashbox (হাতে নগদ)',
        accountType: 'cash',
        openingBalanceBdt: 0,
        currentBalanceBdt: 0,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } satisfies FinanceAccount);
    }

    await batch.commit();
    return {seeded: true};
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/finance_categories`);
  }
}

export async function fetchFinanceCategories(tenantId: string): Promise<FinanceCategory[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'finance_categories'), limit(100)),
    );
    return snap.docs.map((d) => d.data() as FinanceCategory);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${tenantId}/finance_categories`);
  }
}

export async function createFinanceCategory(
  tenantId: string,
  input: {txType: 'income' | 'expense'; nameEn: string; nameBn?: string},
): Promise<FinanceCategory> {
  const id = makeId('fcat');
  const payload: FinanceCategory = {
    id,
    tenantId,
    txType: input.txType,
    nameEn: input.nameEn.trim(),
    ...(input.nameBn?.trim() ? {nameBn: input.nameBn.trim()} : {}),
    isDefault: false,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'finance_categories', id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/finance_categories/${id}`);
  }
}

export async function fetchFinanceAccounts(tenantId: string): Promise<FinanceAccount[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'finance_accounts'), limit(50)),
    );
    return snap.docs.map((d) => d.data() as FinanceAccount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${tenantId}/finance_accounts`);
  }
}

export async function createFinanceAccount(
  tenantId: string,
  input: {
    name: string;
    accountType: 'cash' | 'bank' | 'mfs';
    providerName?: string;
    accountNumber?: string;
    openingBalanceBdt: number;
  },
  actorUser: FirebaseUser,
): Promise<FinanceAccount> {
  const id = makeId('facc');
  const opening = Math.max(0, Number(input.openingBalanceBdt) || 0);
  const payload: FinanceAccount = {
    id,
    tenantId,
    name: input.name.trim(),
    accountType: input.accountType,
    ...(input.providerName?.trim() ? {providerName: input.providerName.trim()} : {}),
    ...(input.accountNumber?.trim() ? {accountNumber: input.accountNumber.trim()} : {}),
    openingBalanceBdt: opening,
    currentBalanceBdt: opening,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'finance_accounts', id), payload);
    await logTenantAudit(
      tenantId,
      actorUser,
      'FINANCE_ACCOUNT_CREATED',
      'finance_account',
      id,
      `Created ${input.accountType} account "${payload.name}" with opening balance ৳${opening}`,
    );
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/finance_accounts/${id}`);
  }
}

export async function fetchFinanceTransfers(tenantId: string): Promise<FinanceTransfer[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'finance_transfers'), orderBy('createdAt', 'desc'), limit(100)),
    );
    return snap.docs.map((d) => d.data() as FinanceTransfer);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${tenantId}/finance_transfers`);
  }
}

export async function postFinanceVoucherAtomic(
  tenantId: string,
  input: {
    voucherNo?: string;
    txType: 'income' | 'expense';
    category: string;
    description?: string;
    amountBdt: number;
    approvalStatus: 'pending' | 'approved';
    paymentMethod: PaymentMethod;
    accountId: string;
    attachmentUrl?: string;
    attachmentName?: string;
    txDate: string;
    studentId?: string;
    studentName?: string;
  },
  actorUser: FirebaseUser,
): Promise<FinanceTransaction> {
  const check = validateFinanceOperation({
    operation: input.txType === 'income' ? 'income' : 'expense',
    amountBdt: input.amountBdt,
    category: input.category,
  });
  if (!check.valid) {
    throw new Error(check.error || 'Invalid finance voucher input.');
  }

  const txId = makeId('fin');
  const voucherNo = (input.voucherNo || makeReceiptNo(input.txType === 'income' ? 'INC' : 'EXP')).trim();
  const safeAttachment = sanitizeSafeUrl(input.attachmentUrl);

  try {
    const result = await runTransaction(db, async (tx) => {
      const accRef = doc(db, 'tenants', tenantId, 'finance_accounts', input.accountId);
      const accSnap = await tx.get(accRef);
      if (!accSnap.exists()) {
        throw new Error('Selected Cash/Bank/MFS account does not exist.');
      }
      const acc = accSnap.data() as FinanceAccount;
      if (input.approvalStatus === 'approved') {
        const delta = input.txType === 'income' ? input.amountBdt : -input.amountBdt;
        const nextBalance = Number((Number(acc.currentBalanceBdt || 0) + delta).toFixed(2));
        if (input.txType === 'expense' && nextBalance < 0) {
          throw new Error(
            `Insufficient balance in ${acc.name} (Available: ৳${acc.currentBalanceBdt}).`,
          );
        }
        tx.update(accRef, {
          currentBalanceBdt: nextBalance,
          updatedAt: serverTimestamp(),
        });
      }

      const txPayload: FinanceTransaction = {
        id: txId,
        tenantId,
        voucherNo,
        txType: input.txType,
        category: input.category.trim(),
        ...(input.description?.trim() ? {description: input.description.trim()} : {}),
        amountBdt: Number(input.amountBdt.toFixed(2)),
        approvalStatus: input.approvalStatus,
        ...(input.approvalStatus === 'approved' ? {approvedBy: actorUser.uid} : {}),
        paymentMethod: input.paymentMethod,
        accountId: acc.id,
        accountName: acc.name,
        ...(safeAttachment ? {attachmentUrl: safeAttachment} : {}),
        ...(input.attachmentName?.trim() ? {attachmentName: input.attachmentName.trim()} : {}),
        ...(input.studentId ? {studentId: input.studentId} : {}),
        ...(input.studentName ? {studentName: input.studentName} : {}),
        isReversed: false,
        txDate: input.txDate,
        recordedBy: actorUser.email || actorUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(doc(db, 'tenants', tenantId, 'finance', txId), txPayload);
      return txPayload;
    });

    await logTenantAudit(
      tenantId,
      actorUser,
      'FINANCE_VOUCHER_CREATED',
      'finance',
      txId,
      `Posted ${input.txType} voucher ${voucherNo} (${input.category}) for ৳${input.amountBdt} [${input.approvalStatus}]`,
    );

    if (input.approvalStatus === 'pending') {
      await createTenantNotification(
        tenantId,
        {
          category: 'financial_approval_request',
          title: `Expense Approval Required (${voucherNo})`,
          message: `${input.category} voucher for ৳${input.amountBdt} submitted by ${actorUser.email || 'staff'} awaits Muhtamim/Admin approval.`,
          targetRoles: ['muhtamim', 'madrasa_admin'],
          linkTab: 'finance',
        },
        actorUser,
      );
    }

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/finance/${txId}`);
  }
}

export async function decideExpenseApprovalAtomic(
  tenantId: string,
  txId: string,
  decision: 'approved' | 'rejected',
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const finRef = doc(db, 'tenants', tenantId, 'finance', txId);
      const finSnap = await tx.get(finRef);
      if (!finSnap.exists()) {
        throw new Error('Transaction voucher not found.');
      }
      const fin = finSnap.data() as FinanceTransaction;
      if (fin.isReversed) {
        throw new Error('Cannot change approval status of a reversed transaction.');
      }
      if (fin.approvalStatus && fin.approvalStatus !== 'pending') {
        throw new Error(`Voucher is already ${fin.approvalStatus}.`);
      }

      if (decision === 'approved' && fin.accountId) {
        const accRef = doc(db, 'tenants', tenantId, 'finance_accounts', fin.accountId);
        const accSnap = await tx.get(accRef);
        if (accSnap.exists()) {
          const acc = accSnap.data() as FinanceAccount;
          const delta = fin.txType === 'income' ? fin.amountBdt : -fin.amountBdt;
          const nextBalance = Number((Number(acc.currentBalanceBdt || 0) + delta).toFixed(2));
          if (fin.txType === 'expense' && nextBalance < 0) {
            throw new Error(
              `Insufficient balance in ${acc.name} (Available: ৳${acc.currentBalanceBdt}) to approve this expense.`,
            );
          }
          tx.update(accRef, {
            currentBalanceBdt: nextBalance,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(finRef, {
        approvalStatus: decision,
        approvedBy: actorUser.uid,
        updatedAt: serverTimestamp(),
      });
    });

    await logTenantAudit(
      tenantId,
      actorUser,
      decision === 'approved' ? 'FINANCE_VOUCHER_APPROVED' : 'FINANCE_VOUCHER_REJECTED',
      'finance',
      txId,
      `${decision === 'approved' ? 'Approved' : 'Rejected'} voucher ${txId}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/finance/${txId}`);
  }
}

export async function reverseFinanceVoucherAtomic(
  tenantId: string,
  txId: string,
  reason: string,
  actorUser: FirebaseUser,
): Promise<FinanceTransaction> {
  const cleanReason = reason.trim();
  const reversalId = makeId('rev');
  const today = new Date().toISOString().split('T')[0];

  try {
    const reversalVoucher = await runTransaction(db, async (tx) => {
      const finRef = doc(db, 'tenants', tenantId, 'finance', txId);
      const finSnap = await tx.get(finRef);
      if (!finSnap.exists()) {
        throw new Error('Original voucher not found.');
      }
      const orig = finSnap.data() as FinanceTransaction;
      const check = validateFinanceOperation({
        operation: 'reversal',
        amountBdt: orig.amountBdt,
        targetTransaction: orig,
        reversalReason: cleanReason,
      });
      if (!check.valid) {
        throw new Error(check.error || 'Reversal validation failed.');
      }

      if (orig.accountId && orig.approvalStatus !== 'pending' && orig.approvalStatus !== 'rejected') {
        const accRef = doc(db, 'tenants', tenantId, 'finance_accounts', orig.accountId);
        const accSnap = await tx.get(accRef);
        if (accSnap.exists()) {
          const acc = accSnap.data() as FinanceAccount;
          const reverseDelta = orig.txType === 'income' ? -orig.amountBdt : orig.amountBdt;
          const nextBalance = Number((Number(acc.currentBalanceBdt || 0) + reverseDelta).toFixed(2));
          tx.update(accRef, {
            currentBalanceBdt: nextBalance,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(finRef, {
        isReversed: true,
        reversedByTxId: reversalId,
        reversalReason: cleanReason,
        updatedAt: serverTimestamp(),
      });

      const compPayload: FinanceTransaction = {
        id: reversalId,
        tenantId,
        voucherNo: `REV-${orig.voucherNo}`,
        txType: orig.txType === 'income' ? 'expense' : 'income',
        category: `Reversal: ${orig.category}`,
        description: `Compensating reversal for ${orig.voucherNo}: ${cleanReason}`,
        amountBdt: orig.amountBdt,
        approvalStatus: 'approved',
        approvedBy: actorUser.uid,
        paymentMethod: orig.paymentMethod || 'cash',
        ...(orig.accountId ? {accountId: orig.accountId} : {}),
        ...(orig.accountName ? {accountName: orig.accountName} : {}),
        isReversed: false,
        reversalOfTxId: orig.id,
        reversalReason: cleanReason,
        txDate: today,
        recordedBy: actorUser.email || actorUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(doc(db, 'tenants', tenantId, 'finance', reversalId), compPayload);
      return compPayload;
    });

    await logTenantAudit(
      tenantId,
      actorUser,
      'FINANCE_VOUCHER_REVERSED',
      'finance',
      txId,
      `Reversed voucher ${txId} via compensating entry ${reversalVoucher.voucherNo}. Reason: ${cleanReason}`,
    );

    return reversalVoucher;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/finance/${txId}`);
  }
}

export async function executeAccountTransferAtomic(
  tenantId: string,
  input: {
    fromAccountId: string;
    toAccountId: string;
    amountBdt: number;
    transferDate: string;
    notes?: string;
  },
  actorUser: FirebaseUser,
): Promise<FinanceTransfer> {
  const transferId = makeId('trf');
  const transferNo = makeReceiptNo('TRF');

  try {
    const transfer = await runTransaction(db, async (tx) => {
      const fromRef = doc(db, 'tenants', tenantId, 'finance_accounts', input.fromAccountId);
      const toRef = doc(db, 'tenants', tenantId, 'finance_accounts', input.toAccountId);
      const [fromSnap, toSnap] = await Promise.all([tx.get(fromRef), tx.get(toRef)]);
      if (!fromSnap.exists() || !toSnap.exists()) {
        throw new Error('Source or destination account not found.');
      }
      const fromAcc = fromSnap.data() as FinanceAccount;
      const toAcc = toSnap.data() as FinanceAccount;

      const check = validateFinanceOperation({
        operation: 'transfer',
        amountBdt: input.amountBdt,
        fromAccountId: fromAcc.id,
        toAccountId: toAcc.id,
        fromAccountBalance: fromAcc.currentBalanceBdt,
      });
      if (!check.valid) {
        throw new Error(check.error || 'Invalid transfer operation.');
      }

      const nextFrom = Number((fromAcc.currentBalanceBdt - input.amountBdt).toFixed(2));
      const nextTo = Number((toAcc.currentBalanceBdt + input.amountBdt).toFixed(2));

      tx.update(fromRef, {currentBalanceBdt: nextFrom, updatedAt: serverTimestamp()});
      tx.update(toRef, {currentBalanceBdt: nextTo, updatedAt: serverTimestamp()});

      const payload: FinanceTransfer = {
        id: transferId,
        tenantId,
        transferNo,
        fromAccountId: fromAcc.id,
        fromAccountName: fromAcc.name,
        toAccountId: toAcc.id,
        toAccountName: toAcc.name,
        amountBdt: Number(input.amountBdt.toFixed(2)),
        transferDate: input.transferDate,
        ...(input.notes?.trim() ? {notes: input.notes.trim()} : {}),
        recordedBy: actorUser.email || actorUser.uid,
        isReversed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(doc(db, 'tenants', tenantId, 'finance_transfers', transferId), payload);
      return payload;
    });

    await logTenantAudit(
      tenantId,
      actorUser,
      'FINANCE_ACCOUNT_TRANSFER',
      'finance_transfer',
      transferId,
      `Transferred ৳${input.amountBdt} from ${transfer.fromAccountName} to ${transfer.toAccountName} (${transferNo})`,
    );

    return transfer;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/finance_transfers/${transferId}`);
  }
}

// ============================================================================
// Student Fee Structures, Invoices & Atomic Collection
// ============================================================================
export async function fetchFeeStructures(tenantId: string): Promise<FeeStructure[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'fee_structures'), limit(100)));
    return snap.docs.map((d) => d.data() as FeeStructure);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${tenantId}/fee_structures`);
  }
}

export async function createFeeStructure(
  tenantId: string,
  input: Omit<FeeStructure, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
  actorUser: FirebaseUser,
): Promise<FeeStructure> {
  const id = makeId('fstr');
  const payload: FeeStructure = {
    id,
    tenantId,
    ...input,
    amountBdt: Math.max(0, Number(input.amountBdt)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'fee_structures', id), payload);
    await logTenantAudit(
      tenantId,
      actorUser,
      'FEE_STRUCTURE_CREATED',
      'fee_structure',
      id,
      `Created fee structure "${input.name}" (৳${payload.amountBdt}, ${input.feeType})`,
    );
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/fee_structures/${id}`);
  }
}

export async function fetchStudentFees(tenantId: string): Promise<StudentFeeInvoice[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'student_fees'), orderBy('createdAt', 'desc'), limit(250)),
    );
    return snap.docs.map((d) => d.data() as StudentFeeInvoice);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${tenantId}/student_fees`);
  }
}

export async function fetchFeePayments(tenantId: string): Promise<FeePayment[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'fee_payments'), orderBy('createdAt', 'desc'), limit(250)),
    );
    return snap.docs.map((d) => d.data() as FeePayment);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${tenantId}/fee_payments`);
  }
}

export async function generateStudentFeeInvoices(
  tenantId: string,
  params: {
    students: Student[];
    feeStructureId?: string;
    feeName: string;
    feeType: FeeType;
    amountDueBdt: number;
    billingMonth?: string;
    dueDate: string;
    notes?: string;
  },
  actorUser: FirebaseUser,
): Promise<number> {
  const activeTargets = params.students.filter((s) => s.status === 'active');
  if (activeTargets.length === 0) return 0;

  const amount = Math.max(1, Number(params.amountDueBdt));
  try {
    let createdCount = 0;
    for (let i = 0; i < activeTargets.length; i += 400) {
      const slice = activeTargets.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const stu of slice) {
        const id = makeId('inv');
        const payload: StudentFeeInvoice = {
          id,
          tenantId,
          invoiceNo: makeReceiptNo('INV'),
          studentId: stu.id,
          studentName: stu.fullName,
          admissionNo: stu.admissionNo,
          ...(stu.classId ? {classId: stu.classId} : {}),
          jamatName: stu.jamatName,
          ...(params.feeStructureId ? {feeStructureId: params.feeStructureId} : {}),
          feeName: params.feeName.trim(),
          feeType: params.feeType,
          ...(params.billingMonth?.trim() ? {billingMonth: params.billingMonth.trim()} : {}),
          dueDate: params.dueDate,
          amountDueBdt: amount,
          paidAmountBdt: 0,
          balanceDueBdt: amount,
          status: 'unpaid',
          ...(params.notes?.trim() ? {notes: params.notes.trim()} : {}),
          createdBy: actorUser.email || actorUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, 'tenants', tenantId, 'student_fees', id), payload);
        createdCount += 1;
      }
      await batch.commit();
    }

    await logTenantAudit(
      tenantId,
      actorUser,
      'STUDENT_FEES_GENERATED',
      'student_fees',
      params.feeStructureId || 'manual',
      `Generated ${createdCount} fee invoice(s) for "${params.feeName}" (৳${amount} each)`,
    );
    return createdCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/student_fees`);
  }
}

export async function recordFeePaymentAtomic(
  tenantId: string,
  input: {
    invoiceId: string;
    amountBdt: number;
    paymentMethod: PaymentMethod;
    accountId: string;
    paymentDate: string;
    notes?: string;
  },
  actorUser: FirebaseUser,
): Promise<{payment: FeePayment; updatedInvoice: StudentFeeInvoice}> {
  const paymentId = makeId('fpay');
  const finId = makeId('fin');
  const receiptNo = makeReceiptNo('FEE');
  const voucherNo = makeReceiptNo('INC');

  try {
    const res = await runTransaction(db, async (tx) => {
      const invRef = doc(db, 'tenants', tenantId, 'student_fees', input.invoiceId);
      const accRef = doc(db, 'tenants', tenantId, 'finance_accounts', input.accountId);
      const [invSnap, accSnap] = await Promise.all([tx.get(invRef), tx.get(accRef)]);

      if (!invSnap.exists()) throw new Error('Student fee invoice not found.');
      if (!accSnap.exists()) throw new Error('Destination Cash/Bank/MFS account not found.');

      const inv = invSnap.data() as StudentFeeInvoice;
      const acc = accSnap.data() as FinanceAccount;

      const check = validateFinanceOperation({
        operation: 'fee_payment',
        amountBdt: input.amountBdt,
        targetInvoice: inv,
      });
      if (!check.valid) {
        throw new Error(check.error || 'Invalid fee payment.');
      }

      const nextPaid = Number((inv.paidAmountBdt + input.amountBdt).toFixed(2));
      const nextBalance = Math.max(0, Number((inv.amountDueBdt - nextPaid).toFixed(2)));
      const nextStatus: StudentFeeInvoice['status'] = nextBalance <= 0 ? 'paid' : 'partial';

      tx.update(invRef, {
        paidAmountBdt: nextPaid,
        balanceDueBdt: nextBalance,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      const nextAccBalance = Number((Number(acc.currentBalanceBdt || 0) + input.amountBdt).toFixed(2));
      tx.update(accRef, {
        currentBalanceBdt: nextAccBalance,
        updatedAt: serverTimestamp(),
      });

      const categoryLabel =
        inv.feeType === 'admission'
          ? 'Admission fees'
          : inv.feeType === 'monthly'
            ? 'Monthly tuition fees'
            : inv.feeType === 'exam'
              ? 'Examination fees'
              : inv.feeType === 'hostel'
                ? 'Hostel fees'
                : 'Other income';

      const finPayload: FinanceTransaction = {
        id: finId,
        tenantId,
        voucherNo,
        txType: 'income',
        category: categoryLabel,
        description: `Student fee payment (${receiptNo}) - ${inv.feeName} (${inv.studentName})`,
        amountBdt: Number(input.amountBdt.toFixed(2)),
        approvalStatus: 'approved',
        approvedBy: actorUser.uid,
        paymentMethod: input.paymentMethod,
        accountId: acc.id,
        accountName: acc.name,
        studentId: inv.studentId,
        studentName: inv.studentName,
        isReversed: false,
        txDate: input.paymentDate,
        recordedBy: actorUser.email || actorUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(doc(db, 'tenants', tenantId, 'finance', finId), finPayload);

      const payPayload: FeePayment = {
        id: paymentId,
        tenantId,
        receiptNo,
        invoiceId: inv.id,
        studentId: inv.studentId,
        studentName: inv.studentName,
        admissionNo: inv.admissionNo,
        jamatName: inv.jamatName,
        feeName: inv.feeName,
        amountBdt: Number(input.amountBdt.toFixed(2)),
        paymentMethod: input.paymentMethod,
        accountId: acc.id,
        accountName: acc.name,
        paymentDate: input.paymentDate,
        financeTxId: finId,
        ...(input.notes?.trim() ? {notes: input.notes.trim()} : {}),
        recordedBy: actorUser.email || actorUser.uid,
        isReversed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(doc(db, 'tenants', tenantId, 'fee_payments', paymentId), payPayload);

      return {
        payment: payPayload,
        updatedInvoice: {
          ...inv,
          paidAmountBdt: nextPaid,
          balanceDueBdt: nextBalance,
          status: nextStatus,
        },
      };
    });

    await logTenantAudit(
      tenantId,
      actorUser,
      'FEE_PAYMENT_RECORDED',
      'fee_payment',
      paymentId,
      `Collected ৳${input.amountBdt} (${receiptNo}) from ${res.payment.studentName} for ${res.payment.feeName}`,
    );

    return res;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/fee_payments/${paymentId}`);
  }
}

export async function waiveStudentFee(
  tenantId: string,
  invoiceId: string,
  reason: string,
  actorUser: FirebaseUser,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'student_fees', invoiceId), {
      balanceDueBdt: 0,
      status: 'waived',
      notes: `Waived: ${reason.trim()}`,
      updatedAt: serverTimestamp(),
    });
    await logTenantAudit(
      tenantId,
      actorUser,
      'FEE_INVOICE_WAIVED',
      'student_fees',
      invoiceId,
      `Waived remaining fee balance on invoice ${invoiceId}: ${reason.trim()}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/student_fees/${invoiceId}`);
  }
}

// ============================================================================
// Donation Management
// ============================================================================
export async function fetchDonations(tenantId: string): Promise<DonationRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'donations'), orderBy('createdAt', 'desc'), limit(200)),
    );
    return snap.docs.map((d) => d.data() as DonationRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${tenantId}/donations`);
  }
}

export async function recordDonationAtomic(
  tenantId: string,
  input: {
    donorName: string;
    donorPhone?: string;
    donorAddress?: string;
    isAnonymous: boolean;
    category: DonationCategory;
    amountBdt: number;
    paymentMethod: PaymentMethod;
    accountId: string;
    donationDate: string;
    notes?: string;
  },
  actorUser: FirebaseUser,
): Promise<DonationRecord> {
  const check = validateFinanceOperation({
    operation: 'donation',
    amountBdt: input.amountBdt,
  });
  if (!check.valid) throw new Error(check.error || 'Invalid donation input.');

  const donationId = makeId('don');
  const finId = makeId('fin');
  const receiptNo = makeReceiptNo('DON');
  const voucherNo = makeReceiptNo('INC');

  try {
    const saved = await runTransaction(db, async (tx) => {
      const accRef = doc(db, 'tenants', tenantId, 'finance_accounts', input.accountId);
      const accSnap = await tx.get(accRef);
      if (!accSnap.exists()) throw new Error('Receiving account not found.');
      const acc = accSnap.data() as FinanceAccount;

      const nextBalance = Number((Number(acc.currentBalanceBdt || 0) + input.amountBdt).toFixed(2));
      tx.update(accRef, {currentBalanceBdt: nextBalance, updatedAt: serverTimestamp()});

      const donorDisplay = input.isAnonymous
        ? 'Anonymous Donor (গোপন দাতা)'
        : input.donorName.trim() || 'Well-wisher';

      const finPayload: FinanceTransaction = {
        id: finId,
        tenantId,
        voucherNo,
        txType: 'income',
        category: 'Donations',
        description: `${input.category.toUpperCase()} donation (${receiptNo}) from ${donorDisplay}`,
        amountBdt: Number(input.amountBdt.toFixed(2)),
        approvalStatus: 'approved',
        approvedBy: actorUser.uid,
        paymentMethod: input.paymentMethod,
        accountId: acc.id,
        accountName: acc.name,
        isReversed: false,
        txDate: input.donationDate,
        recordedBy: actorUser.email || actorUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(doc(db, 'tenants', tenantId, 'finance', finId), finPayload);

      const donPayload: DonationRecord = {
        id: donationId,
        tenantId,
        receiptNo,
        donorName: donorDisplay,
        ...(input.donorPhone?.trim() && !input.isAnonymous ? {donorPhone: input.donorPhone.trim()} : {}),
        ...(input.donorAddress?.trim() && !input.isAnonymous ? {donorAddress: input.donorAddress.trim()} : {}),
        isAnonymous: input.isAnonymous,
        category: input.category,
        amountBdt: Number(input.amountBdt.toFixed(2)),
        paymentMethod: input.paymentMethod,
        accountId: acc.id,
        accountName: acc.name,
        donationDate: input.donationDate,
        ...(input.notes?.trim() ? {notes: input.notes.trim()} : {}),
        financeTxId: finId,
        recordedBy: actorUser.email || actorUser.uid,
        isReversed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(doc(db, 'tenants', tenantId, 'donations', donationId), donPayload);
      return donPayload;
    });

    await logTenantAudit(
      tenantId,
      actorUser,
      'DONATION_RECORDED',
      'donation',
      donationId,
      `Recorded ${input.category} donation ${receiptNo} for ৳${input.amountBdt}`,
    );

    return saved;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/donations/${donationId}`);
  }
}

// ============================================================================
// Payroll & Salary Structures (Finance / Admin Restricted)
// ============================================================================
export async function fetchSalaryStructures(tenantId: string): Promise<SalaryStructure[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'salary_structures'), limit(150)));
    return snap.docs.map((d) => d.data() as SalaryStructure);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${tenantId}/salary_structures`);
  }
}

export async function upsertSalaryStructure(
  tenantId: string,
  input: {
    teacher: Teacher;
    baseSalaryBdt: number;
    housingAllowanceBdt: number;
    medicalAllowanceBdt: number;
    otherAllowanceBdt: number;
    deductionBdt: number;
    isActive: boolean;
  },
  actorUser: FirebaseUser,
): Promise<SalaryStructure> {
  const id = `sal_${input.teacher.id}`;
  const base = Math.max(0, Number(input.baseSalaryBdt) || 0);
  const housing = Math.max(0, Number(input.housingAllowanceBdt) || 0);
  const medical = Math.max(0, Number(input.medicalAllowanceBdt) || 0);
  const other = Math.max(0, Number(input.otherAllowanceBdt) || 0);
  const deduction = Math.max(0, Number(input.deductionBdt) || 0);
  const net = Math.max(0, Number((base + housing + medical + other - deduction).toFixed(2)));

  const payload: SalaryStructure = {
    id,
    tenantId,
    teacherId: input.teacher.id,
    employeeCode: input.teacher.employeeCode,
    staffName: input.teacher.fullName,
    designation: input.teacher.designation,
    baseSalaryBdt: base,
    housingAllowanceBdt: housing,
    medicalAllowanceBdt: medical,
    otherAllowanceBdt: other,
    deductionBdt: deduction,
    netSalaryBdt: net,
    isActive: input.isActive,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = doc(db, 'tenants', tenantId, 'salary_structures', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        designation: input.teacher.designation,
        baseSalaryBdt: base,
        housingAllowanceBdt: housing,
        medicalAllowanceBdt: medical,
        otherAllowanceBdt: other,
        deductionBdt: deduction,
        netSalaryBdt: net,
        isActive: input.isActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload);
    }
    await logTenantAudit(
      tenantId,
      actorUser,
      'SALARY_STRUCTURE_UPDATED',
      'salary_structure',
      id,
      `Updated salary structure for ${input.teacher.fullName} (Net: ৳${net})`,
    );
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/salary_structures/${id}`);
  }
}

export async function fetchPayrollRecords(tenantId: string): Promise<PayrollRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'payroll_records'), orderBy('createdAt', 'desc'), limit(250)),
    );
    return snap.docs.map((d) => d.data() as PayrollRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${tenantId}/payroll_records`);
  }
}

export async function generateMonthlyPayroll(
  tenantId: string,
  params: {
    salaryMonth: string; // YYYY-MM
    teachers: Teacher[];
    salaryStructures: SalaryStructure[];
    existingRecords: PayrollRecord[];
  },
  actorUser: FirebaseUser,
): Promise<number> {
  const existingKeys = new Set(
    params.existingRecords
      .filter((r) => r.salaryMonth === params.salaryMonth)
      .map((r) => r.teacherId),
  );
  const structureMap = new Map(params.salaryStructures.map((s) => [s.teacherId, s]));
  const activeStaff = params.teachers.filter((t) => t.status === 'active' && !existingKeys.has(t.id));

  if (activeStaff.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    let count = 0;
    for (const staff of activeStaff) {
      const struct = structureMap.get(staff.id);
      if (struct && !struct.isActive) continue;
      const base = struct ? struct.baseSalaryBdt : Math.max(0, Number(staff.monthlySalaryBdt) || 0);
      const allowances = struct
        ? struct.housingAllowanceBdt + struct.medicalAllowanceBdt + struct.otherAllowanceBdt
        : 0;
      const deductions = struct ? struct.deductionBdt : 0;
      const net = Math.max(0, Number((base + allowances - deductions).toFixed(2)));
      const id = `pay_${params.salaryMonth}_${staff.id}`.replace(/[^a-zA-Z0-9_-]/g, '_');

      const payload: PayrollRecord = {
        id,
        tenantId,
        slipNo: makeReceiptNo('SAL'),
        teacherId: staff.id,
        employeeCode: staff.employeeCode,
        staffName: staff.fullName,
        designation: staff.designation,
        salaryMonth: params.salaryMonth,
        baseSalaryBdt: base,
        allowancesBdt: allowances,
        deductionsBdt: deductions,
        netSalaryBdt: net,
        status: 'unpaid',
        recordedBy: actorUser.email || actorUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'tenants', tenantId, 'payroll_records', id), payload);
      count += 1;
    }

    if (count > 0) {
      await batch.commit();
      await logTenantAudit(
        tenantId,
        actorUser,
        'PAYROLL_MONTH_GENERATED',
        'payroll_records',
        params.salaryMonth,
        `Generated ${count} salary slip(s) for ${params.salaryMonth}`,
      );
    }
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/payroll_records`);
  }
}

export async function payPayrollRecordAtomic(
  tenantId: string,
  input: {
    payrollId: string;
    paymentMethod: PaymentMethod;
    accountId: string;
    paidDate: string;
    staffType?: 'teacher' | 'staff';
    notes?: string;
  },
  actorUser: FirebaseUser,
): Promise<PayrollRecord> {
  const finId = makeId('fin');
  const voucherNo = makeReceiptNo('SAL');

  try {
    const updated = await runTransaction(db, async (tx) => {
      const payRef = doc(db, 'tenants', tenantId, 'payroll_records', input.payrollId);
      const accRef = doc(db, 'tenants', tenantId, 'finance_accounts', input.accountId);
      const [paySnap, accSnap] = await Promise.all([tx.get(payRef), tx.get(accRef)]);

      if (!paySnap.exists()) throw new Error('Payroll slip not found.');
      if (!accSnap.exists()) throw new Error('Payment account not found.');

      const pay = paySnap.data() as PayrollRecord;
      const acc = accSnap.data() as FinanceAccount;

      const check = validateFinanceOperation({
        operation: 'payroll_payment',
        amountBdt: pay.netSalaryBdt,
        targetPayroll: pay,
        fromAccountBalance: acc.currentBalanceBdt,
      });
      if (!check.valid) {
        throw new Error(check.error || 'Payroll payment validation failed.');
      }

      const nextAccBalance = Number((Number(acc.currentBalanceBdt || 0) - pay.netSalaryBdt).toFixed(2));
      tx.update(accRef, {currentBalanceBdt: nextAccBalance, updatedAt: serverTimestamp()});

      const categoryName = input.staffType === 'staff' ? 'Staff salaries' : 'Teacher salaries';
      const finPayload: FinanceTransaction = {
        id: finId,
        tenantId,
        voucherNo,
        txType: 'expense',
        category: categoryName,
        description: `Salary slip ${pay.slipNo} (${pay.salaryMonth}) - ${pay.staffName}`,
        amountBdt: pay.netSalaryBdt,
        approvalStatus: 'approved',
        approvedBy: actorUser.uid,
        paymentMethod: input.paymentMethod,
        accountId: acc.id,
        accountName: acc.name,
        isReversed: false,
        txDate: input.paidDate,
        recordedBy: actorUser.email || actorUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(doc(db, 'tenants', tenantId, 'finance', finId), finPayload);

      tx.update(payRef, {
        status: 'paid',
        paidDate: input.paidDate,
        paymentMethod: input.paymentMethod,
        accountId: acc.id,
        accountName: acc.name,
        financeTxId: finId,
        ...(input.notes?.trim() ? {notes: input.notes.trim()} : {}),
        updatedAt: serverTimestamp(),
      });

      return {
        ...pay,
        status: 'paid' as const,
        paidDate: input.paidDate,
        paymentMethod: input.paymentMethod,
        accountId: acc.id,
        accountName: acc.name,
        financeTxId: finId,
      };
    });

    await logTenantAudit(
      tenantId,
      actorUser,
      'PAYROLL_PAID',
      'payroll_records',
      input.payrollId,
      `Paid salary ৳${updated.netSalaryBdt} to ${updated.staffName} (${updated.salaryMonth}, ${updated.slipNo})`,
    );

    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/payroll_records/${input.payrollId}`);
  }
}

// ============================================================================
// Internal Notification System
// ============================================================================
export async function fetchTenantNotifications(tenantId: string): Promise<TenantNotification[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'notifications'), orderBy('createdAt', 'desc'), limit(60)),
    );
    return snap.docs.map((d) => d.data() as TenantNotification);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${tenantId}/notifications`);
  }
}

export async function createTenantNotification(
  tenantId: string,
  input: {
    category: NotificationCategory;
    title: string;
    message: string;
    targetRoles?: RoleKey[];
    targetUid?: string;
    linkTab?: string;
  },
  actorUser: FirebaseUser,
): Promise<TenantNotification> {
  const id = makeId('ntf');
  const payload: TenantNotification = {
    id,
    tenantId,
    category: input.category,
    title: input.title.trim().slice(0, 140),
    message: input.message.trim().slice(0, 500),
    ...(input.targetRoles && input.targetRoles.length > 0 ? {targetRoles: input.targetRoles} : {}),
    ...(input.targetUid ? {targetUid: input.targetUid} : {}),
    ...(input.linkTab ? {linkTab: input.linkTab} : {}),
    readByUids: [],
    channelReadiness: {
      inApp: true,
      emailReady: false,
      smsReady: false,
      pushReady: false,
    },
    createdBy: actorUser.email || actorUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'notifications', id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${tenantId}/notifications/${id}`);
  }
}

export async function markNotificationRead(
  tenantId: string,
  notification: TenantNotification,
  uid: string,
): Promise<void> {
  if (notification.readByUids.includes(uid)) return;
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'notifications', notification.id), {
      readByUids: [...notification.readByUids, uid],
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `tenants/${tenantId}/notifications/${notification.id}`,
    );
  }
}

export async function markAllNotificationsRead(
  tenantId: string,
  notifications: TenantNotification[],
  uid: string,
): Promise<void> {
  const unread = notifications.filter((n) => !n.readByUids.includes(uid));
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const item of unread) {
      batch.update(doc(db, 'tenants', tenantId, 'notifications', item.id), {
        readByUids: [...item.readByUids, uid],
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/notifications`);
  }
}

// ============================================================================
// Non-Billing Subscription Architecture
// ============================================================================
export async function fetchTenantSubscription(
  tenantId: string,
): Promise<TenantSubscription | null> {
  try {
    const snap = await getDoc(doc(db, 'tenant_subscriptions', tenantId));
    return snap.exists() ? (snap.data() as TenantSubscription) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `tenant_subscriptions/${tenantId}`);
  }
}

export async function fetchAllTenantSubscriptions(): Promise<TenantSubscription[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tenant_subscriptions'), limit(100)));
    return snap.docs.map((d) => d.data() as TenantSubscription);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tenant_subscriptions');
  }
}

export async function upsertTenantSubscription(
  tenantId: string,
  input: {
    planId: PlanTier;
    status: TenantSubscription['status'];
    billingCycle: TenantSubscription['billingCycle'];
    trialEndsAt?: string;
    currentPeriodStart?: string;
    currentPeriodEnd?: string;
    notes?: string;
  },
  actorUser: FirebaseUser,
): Promise<TenantSubscription> {
  const payload: TenantSubscription = {
    id: tenantId,
    tenantId,
    planId: input.planId,
    status: input.status,
    billingCycle: input.billingCycle,
    ...(input.trialEndsAt ? {trialEndsAt: input.trialEndsAt} : {}),
    ...(input.currentPeriodStart ? {currentPeriodStart: input.currentPeriodStart} : {}),
    ...(input.currentPeriodEnd ? {currentPeriodEnd: input.currentPeriodEnd} : {}),
    ...(input.notes?.trim() ? {notes: input.notes.trim()} : {}),
    updatedBy: actorUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const subRef = doc(db, 'tenant_subscriptions', tenantId);
    const subSnap = await getDoc(subRef);
    const batch = writeBatch(db);
    if (subSnap.exists()) {
      batch.update(subRef, {
        planId: input.planId,
        status: input.status,
        billingCycle: input.billingCycle,
        ...(input.trialEndsAt ? {trialEndsAt: input.trialEndsAt} : {}),
        ...(input.currentPeriodStart ? {currentPeriodStart: input.currentPeriodStart} : {}),
        ...(input.currentPeriodEnd ? {currentPeriodEnd: input.currentPeriodEnd} : {}),
        ...(input.notes?.trim() ? {notes: input.notes.trim()} : {}),
        updatedBy: actorUser.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(subRef, payload);
    }
    batch.update(doc(db, 'tenants', tenantId), {
      planTier: input.planId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await logTenantAudit(
      tenantId,
      actorUser,
      'SUBSCRIPTION_PLAN_UPDATED',
      'tenant_subscription',
      tenantId,
      `Updated subscription to plan=${input.planId}, status=${input.status}, cycle=${input.billingCycle}`,
    );
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenant_subscriptions/${tenantId}`);
  }
}

// ============================================================================
// Cursor-Based Pagination Helpers (Scalable 500–2,000+ Records)
// ============================================================================
export async function fetchStudentsPaginated(params: {
  tenantId: string;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot | null;
}): Promise<{items: Student[]; nextCursor: QueryDocumentSnapshot | null; hasMore: boolean}> {
  const pageSize = Math.min(100, Math.max(10, params.pageSize ?? 25));
  try {
    const base = collection(db, 'tenants', params.tenantId, 'students');
    const q = params.cursor
      ? query(base, orderBy('createdAt', 'desc'), startAfter(params.cursor), limit(pageSize + 1))
      : query(base, orderBy('createdAt', 'desc'), limit(pageSize + 1));
    const snap = await getDocs(q);
    const hasMore = snap.docs.length > pageSize;
    const sliced = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: sliced.map((d) => d.data() as Student),
      nextCursor: sliced.length > 0 ? sliced[sliced.length - 1] : null,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${params.tenantId}/students`);
  }
}

export async function fetchFinancePaginated(params: {
  tenantId: string;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot | null;
}): Promise<{items: FinanceTransaction[]; nextCursor: QueryDocumentSnapshot | null; hasMore: boolean}> {
  const pageSize = Math.min(100, Math.max(10, params.pageSize ?? 25));
  try {
    const base = collection(db, 'tenants', params.tenantId, 'finance');
    const q = params.cursor
      ? query(base, orderBy('createdAt', 'desc'), startAfter(params.cursor), limit(pageSize + 1))
      : query(base, orderBy('createdAt', 'desc'), limit(pageSize + 1));
    const snap = await getDocs(q);
    const hasMore = snap.docs.length > pageSize;
    const sliced = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: sliced.map((d) => d.data() as FinanceTransaction),
      nextCursor: sliced.length > 0 ? sliced[sliced.length - 1] : null,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `tenants/${params.tenantId}/finance`);
  }
}
