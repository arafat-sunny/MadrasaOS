import React, {useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  ArrowLeftRight,
  Banknote,
  Building2,
  CheckCircle2,
  Coins,
  Download,
  ExternalLink,
  FileText,
  HandHeart,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  UserCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {authFetch} from '../../lib/firebase.ts';
import {parseJsonOrUnavailable} from '../../lib/apiClient.ts';
import {validateFinanceOperation} from '../../lib/erpMath.ts';
import {computeFinancialSummary} from '../../lib/erpMath.ts';
import {
  createFeeStructure,
  createFinanceAccount,
  createFinanceCategory,
  decideExpenseApprovalAtomic,
  executeAccountTransferAtomic,
  generateMonthlyPayroll,
  generateStudentFeeInvoices,
  payPayrollRecordAtomic,
  postFinanceVoucherAtomic,
  recordDonationAtomic,
  recordFeePaymentAtomic,
  reverseFinanceVoucherAtomic,
  upsertSalaryStructure,
  waiveStudentFee,
} from '../../services/financeService.ts';
import {downloadCsv} from '../UIPrimitives.tsx';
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
  JamatClass,
  PaymentMethod,
  PayrollRecord,
  SalaryStructure,
  Student,
  StudentFeeInvoice,
  Teacher,
  TenantMembership,
} from '../../types/madrasa.ts';

type FinanceSubTab = 'dashboard' | 'ledger' | 'fees' | 'donations' | 'cashbook' | 'payroll';

interface PrintableReceiptData {
  title: string;
  receiptNo: string;
  date: string;
  partyLabel: string;
  partyValue: string;
  categoryLabel: string;
  categoryValue: string;
  method: string;
  accountName: string;
  amountBdt: number;
  notes?: string;
  statusText: string;
  extraLines?: Array<{label: string; value: string}>;
}

interface FinanceSuiteManagerProps {
  tenantId: string;
  tenantSlug: string;
  madrasaName: string;
  fbUser: FirebaseUser;
  membership: TenantMembership | null;
  canCreate: boolean;
  canApprove: boolean;
  canExport: boolean;
  canManagePayroll: boolean;
  students: Student[];
  teachers: Teacher[];
  classes: JamatClass[];
  categories: FinanceCategory[];
  accounts: FinanceAccount[];
  transfers: FinanceTransfer[];
  finance: FinanceTransaction[];
  feeStructures: FeeStructure[];
  studentFees: StudentFeeInvoice[];
  feePayments: FeePayment[];
  donations: DonationRecord[];
  salaryStructures: SalaryStructure[];
  payrollRecords: PayrollRecord[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const FinanceSuiteManager: React.FC<FinanceSuiteManagerProps> = ({
  tenantId,
  tenantSlug,
  madrasaName,
  fbUser,
  membership,
  canCreate,
  canApprove,
  canExport,
  canManagePayroll,
  students,
  teachers,
  classes,
  categories,
  accounts,
  transfers,
  finance,
  feeStructures,
  studentFees,
  feePayments,
  donations,
  salaryStructures,
  payrollRecords,
  onRefresh,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<FinanceSubTab>('dashboard');
  const [busy, setBusy] = useState(false);

  // Dashboard date filter
  const [dashFromDate, setDashFromDate] = useState('');
  const [dashToDate, setDashToDate] = useState('');

  // Ledger state (Income & Expense)
  const [txType, setTxType] = useState<'income' | 'expense'>('income');
  const [txCategory, setTxCategory] = useState('Monthly tuition fees');
  const [txAmount, setTxAmount] = useState('');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [txMethod, setTxMethod] = useState<PaymentMethod>('cash');
  const [txAccountId, setTxAccountId] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txAttachUrl, setTxAttachUrl] = useState('');
  const [txAttachName, setTxAttachName] = useState('');
  const [txStudentId, setTxStudentId] = useState('');
  const [expenseApprovalMode, setExpenseApprovalMode] = useState<'approved' | 'pending'>('approved');

  const [newCatType, setNewCatType] = useState<'income' | 'expense'>('income');
  const [newCatName, setNewCatName] = useState('');
  const [newCatNameBn, setNewCatNameBn] = useState('');

  // Ledger filters
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [ledgerCatFilter, setLedgerCatFilter] = useState('all');
  const [ledgerFromDate, setLedgerFromDate] = useState('');
  const [ledgerToDate, setLedgerToDate] = useState('');

  // Reversal modal
  const [reverseTarget, setReverseTarget] = useState<FinanceTransaction | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  // Printable Receipt state
  const [receiptModal, setReceiptModal] = useState<PrintableReceiptData | null>(null);

  // Fee Structure & Invoice state
  const [fsName, setFsName] = useState('');
  const [fsType, setFsType] = useState<FeeType>('monthly');
  const [fsAmount, setFsAmount] = useState('');
  const [fsFrequency, setFsFrequency] = useState<'one_time' | 'monthly' | 'per_exam'>('monthly');
  const [fsClassId, setFsClassId] = useState('');

  const [genTargetMode, setGenTargetMode] = useState<'class' | 'single'>('class');
  const [genClassId, setGenClassId] = useState('');
  const [genStudentId, setGenStudentId] = useState('');
  const [genStructureId, setGenStructureId] = useState('');
  const [genFeeName, setGenFeeName] = useState('Monthly Tuition Fee');
  const [genFeeType, setGenFeeType] = useState<FeeType>('monthly');
  const [genAmount, setGenAmount] = useState('800');
  const [genMonth, setGenMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [genDueDate, setGenDueDate] = useState(() => new Date().toISOString().split('T')[0]);

  const [feeSearch, setFeeSearch] = useState('');
  const [feeStatusFilter, setFeeStatusFilter] = useState<'all' | 'unpaid' | 'partial' | 'paid' | 'waived'>('all');
  const [feeJamatFilter, setFeeJamatFilter] = useState('all');
  const [statementStudentId, setStatementStudentId] = useState('');

  // Collect fee modal
  const [collectInvoice, setCollectInvoice] = useState<StudentFeeInvoice | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState<PaymentMethod>('cash');
  const [collectAccountId, setCollectAccountId] = useState('');
  const [collectDate, setCollectDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [collectNotes, setCollectNotes] = useState('');

  // Waive fee modal
  const [waiveTarget, setWaiveTarget] = useState<StudentFeeInvoice | null>(null);
  const [waiveReason, setWaiveReason] = useState('');

  // Donations state
  const [donName, setDonName] = useState('');
  const [donPhone, setDonPhone] = useState('');
  const [donAddress, setDonAddress] = useState('');
  const [donAnon, setDonAnon] = useState(false);
  const [donCategory, setDonCategory] = useState<DonationCategory>('lillah');
  const [donAmount, setDonAmount] = useState('');
  const [donMethod, setDonMethod] = useState<PaymentMethod>('cash');
  const [donAccountId, setDonAccountId] = useState('');
  const [donDate, setDonDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [donNotes, setDonNotes] = useState('');
  const [donSearch, setDonSearch] = useState('');
  const [donCatFilter, setDonCatFilter] = useState<'all' | DonationCategory>('all');

  // Cashbook & Accounts state
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'cash' | 'bank' | 'mfs'>('bank');
  const [accProvider, setAccProvider] = useState('');
  const [accNumber, setAccNumber] = useState('');
  const [accOpening, setAccOpening] = useState('0');

  const [trfFromId, setTrfFromId] = useState('');
  const [trfToId, setTrfToId] = useState('');
  const [trfAmount, setTrfAmount] = useState('');
  const [trfDate, setTrfDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [trfNotes, setTrfNotes] = useState('');

  // Payroll state
  const [payrollMonth, setPayrollMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [salTeacherId, setSalTeacherId] = useState('');
  const [salBase, setSalBase] = useState('');
  const [salHousing, setSalHousing] = useState('0');
  const [salMedical, setSalMedical] = useState('0');
  const [salOther, setSalOther] = useState('0');
  const [salDeduction, setSalDeduction] = useState('0');
  const [paySlipTarget, setPaySlipTarget] = useState<PayrollRecord | null>(null);
  const [paySlipMethod, setPaySlipMethod] = useState<PaymentMethod>('cash');
  const [paySlipAccountId, setPaySlipAccountId] = useState('');
  const [paySlipDate, setPaySlipDate] = useState(() => new Date().toISOString().split('T')[0]);

  const effectiveAccountId = useMemo(() => {
    if (txAccountId && accounts.some((a) => a.id === txAccountId)) return txAccountId;
    return accounts[0]?.id ?? '';
  }, [txAccountId, accounts]);

  const defaultAccountId = accounts[0]?.id ?? '';

  const summary = useMemo(
    () =>
      computeFinancialSummary({
        transactions: finance,
        accounts,
        invoices: studentFees,
        donations,
        payrollRecords,
        fromDate: dashFromDate,
        toDate: dashToDate,
      }),
    [finance, accounts, studentFees, donations, payrollRecords, dashFromDate, dashToDate],
  );

  const categoriesForType = useMemo(
    () => categories.filter((c) => c.txType === txType && c.isActive !== false),
    [categories, txType],
  );

  const filteredFinance = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return finance.filter((tx) => {
      if (ledgerTypeFilter !== 'all' && tx.txType !== ledgerTypeFilter) return false;
      if (ledgerCatFilter !== 'all' && tx.category !== ledgerCatFilter) return false;
      if (ledgerFromDate && tx.txDate < ledgerFromDate) return false;
      if (ledgerToDate && tx.txDate > ledgerToDate) return false;
      if (!q) return true;
      return (
        tx.voucherNo.toLowerCase().includes(q) ||
        tx.category.toLowerCase().includes(q) ||
        (tx.description || '').toLowerCase().includes(q) ||
        (tx.studentName || '').toLowerCase().includes(q) ||
        (tx.accountName || '').toLowerCase().includes(q)
      );
    });
  }, [finance, ledgerSearch, ledgerTypeFilter, ledgerCatFilter, ledgerFromDate, ledgerToDate]);

  const filteredInvoices = useMemo(() => {
    const q = feeSearch.trim().toLowerCase();
    return studentFees.filter((inv) => {
      if (feeStatusFilter !== 'all' && inv.status !== feeStatusFilter) return false;
      if (feeJamatFilter !== 'all' && inv.jamatName !== feeJamatFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNo.toLowerCase().includes(q) ||
        inv.studentName.toLowerCase().includes(q) ||
        inv.admissionNo.toLowerCase().includes(q) ||
        inv.feeName.toLowerCase().includes(q)
      );
    });
  }, [studentFees, feeSearch, feeStatusFilter, feeJamatFilter]);

  const classFeeBreakdown = useMemo(() => {
    const map = new Map<string, {billed: number; collected: number; due: number; count: number}>();
    for (const inv of studentFees) {
      if (inv.status === 'waived') continue;
      const cur = map.get(inv.jamatName) ?? {billed: 0, collected: 0, due: 0, count: 0};
      cur.billed += inv.amountDueBdt;
      cur.collected += inv.paidAmountBdt;
      cur.due += inv.balanceDueBdt;
      cur.count += 1;
      map.set(inv.jamatName, cur);
    }
    return Array.from(map.entries()).map(([jamatName, stats]) => ({jamatName, ...stats}));
  }, [studentFees]);

  const studentStatementInvoices = useMemo(() => {
    if (!statementStudentId) return [];
    return studentFees.filter((inv) => inv.studentId === statementStudentId);
  }, [studentFees, statementStudentId]);

  const studentStatementPayments = useMemo(() => {
    if (!statementStudentId) return [];
    return feePayments.filter((p) => p.studentId === statementStudentId);
  }, [feePayments, statementStudentId]);

  const filteredDonations = useMemo(() => {
    const q = donSearch.trim().toLowerCase();
    return donations.filter((d) => {
      if (donCatFilter !== 'all' && d.category !== donCatFilter) return false;
      if (!q) return true;
      return (
        d.receiptNo.toLowerCase().includes(q) ||
        d.donorName.toLowerCase().includes(q) ||
        (d.donorPhone || '').toLowerCase().includes(q) ||
        (d.notes || '').toLowerCase().includes(q)
      );
    });
  }, [donations, donSearch, donCatFilter]);

  const donationStatsByCategory = useMemo(() => {
    const cats: DonationCategory[] = ['lillah', 'zakat', 'sadaqah', 'general', 'construction'];
    return cats.map((cat) => {
      const items = donations.filter((d) => d.category === cat && !d.isReversed);
      return {
        category: cat,
        totalBdt: items.reduce((a, b) => a + b.amountBdt, 0),
        count: items.length,
      };
    });
  }, [donations]);

  const monthlyPayrollRows = useMemo(
    () => payrollRecords.filter((p) => p.salaryMonth === payrollMonth),
    [payrollRecords, payrollMonth],
  );

  const callServerValidateFinance = async (payload: Record<string, unknown>) => {
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/finance/validate-transaction`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'x-tenant-id': tenantId},
        body: JSON.stringify({membership, ...payload}),
      });
      const parsed = await parseJsonOrUnavailable<{valid?: boolean; error?: string}>(res);
      if (parsed.available) {
        if (!res.ok || !parsed.data.valid) {
          throw new Error(parsed.data.error || 'Server finance validation rejected this request.');
        }
        return;
      }
    } catch (err) {
      if (err instanceof Error && !err.message.includes('Failed to fetch')) {
        throw err;
      }
    }
    const rawOp = String(payload.operation || 'income');
    const operation: 'income' | 'expense' | 'transfer' | 'fee_payment' | 'donation' | 'payroll_payment' | 'reversal' =
      rawOp === 'expense' ||
      rawOp === 'transfer' ||
      rawOp === 'fee_payment' ||
      rawOp === 'donation' ||
      rawOp === 'payroll_payment' ||
      rawOp === 'reversal'
        ? rawOp
        : rawOp === 'payroll'
          ? 'payroll_payment'
          : 'income';
    const localCheck = validateFinanceOperation({
      operation,
      amountBdt: Number(payload.amountBdt || 0),
      category: typeof payload.category === 'string' ? payload.category : undefined,
      fromAccountId: typeof payload.fromAccountId === 'string' ? payload.fromAccountId : undefined,
      toAccountId: typeof payload.toAccountId === 'string' ? payload.toAccountId : undefined,
      fromAccountBalance:
        typeof payload.fromAccountBalance === 'number' ? payload.fromAccountBalance : undefined,
      reversalReason:
        typeof payload.reversalReason === 'string' ? payload.reversalReason : undefined,
    });
    if (!localCheck.valid) {
      throw new Error(localCheck.error || 'Finance validation rejected this request.');
    }
  };

  // Handlers
  const handlePostVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveAccountId) {
      onNotify('error', 'Please create a Cash/Bank account first in Cashbook & Accounts.');
      return;
    }
    const amt = Number(txAmount);
    setBusy(true);
    try {
      await callServerValidateFinance({
        operation: txType,
        amountBdt: amt,
        category: txCategory,
      });
      const stu = students.find((s) => s.id === txStudentId);
      const approvalStatus = txType === 'expense' ? expenseApprovalMode : 'approved';
      await postFinanceVoucherAtomic(
        tenantId,
        {
          txType,
          category: txCategory,
          description: txDesc,
          amountBdt: amt,
          approvalStatus,
          paymentMethod: txMethod,
          accountId: effectiveAccountId,
          attachmentUrl: txAttachUrl,
          attachmentName: txAttachName,
          txDate,
          studentId: stu?.id,
          studentName: stu?.fullName,
        },
        fbUser,
      );
      setTxAmount('');
      setTxDesc('');
      setTxAttachUrl('');
      setTxAttachName('');
      onNotify(
        'success',
        approvalStatus === 'pending'
          ? 'Expense voucher submitted for Muhtamim/Admin approval.'
          : `${txType === 'income' ? 'Income' : 'Expense'} voucher posted and account balance updated.`,
      );
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to post voucher.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setBusy(true);
    try {
      await createFinanceCategory(tenantId, {
        txType: newCatType,
        nameEn: newCatName,
        nameBn: newCatNameBn,
      });
      setNewCatName('');
      setNewCatNameBn('');
      onNotify('success', 'Custom financial category added.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create category.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveDecision = async (txId: string, decision: 'approved' | 'rejected') => {
    setBusy(true);
    try {
      await decideExpenseApprovalAtomic(tenantId, txId, decision, fbUser);
      onNotify('success', decision === 'approved' ? 'Expense approved and posted.' : 'Expense rejected.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to process approval.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setBusy(true);
    try {
      await callServerValidateFinance({
        operation: 'reversal',
        amountBdt: reverseTarget.amountBdt,
        targetTransaction: reverseTarget,
        reversalReason: reverseReason,
      });
      const rev = await reverseFinanceVoucherAtomic(tenantId, reverseTarget.id, reverseReason, fbUser);
      setReverseTarget(null);
      setReverseReason('');
      onNotify('success', `Reversal ${rev.voucherNo} recorded; original voucher preserved in audit trail.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Reversal failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateFeeStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    const cls = classes.find((c) => c.id === fsClassId);
    setBusy(true);
    try {
      await createFeeStructure(
        tenantId,
        {
          name: fsName,
          feeType: fsType,
          classId: cls?.id,
          jamatName: cls?.nameEn,
          amountBdt: Number(fsAmount),
          frequency: fsFrequency,
          isActive: true,
        },
        fbUser,
      );
      setFsName('');
      setFsAmount('');
      onNotify('success', 'Fee structure saved.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save fee structure.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateInvoices = async (e: React.FormEvent) => {
    e.preventDefault();
    const targets =
      genTargetMode === 'single'
        ? students.filter((s) => s.id === genStudentId)
        : genClassId
          ? students.filter((s) => s.classId === genClassId || s.jamatName === classes.find((c) => c.id === genClassId)?.nameEn)
          : students;
    if (targets.filter((s) => s.status === 'active').length === 0) {
      onNotify('error', 'No active students matched the selected target.');
      return;
    }
    setBusy(true);
    try {
      const count = await generateStudentFeeInvoices(
        tenantId,
        {
          students: targets,
          feeStructureId: genStructureId || undefined,
          feeName: genFeeName,
          feeType: genFeeType,
          amountDueBdt: Number(genAmount),
          billingMonth: genMonth,
          dueDate: genDueDate,
        },
        fbUser,
      );
      onNotify('success', `Generated ${count} student fee invoice(s).`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to generate fee invoices.');
    } finally {
      setBusy(false);
    }
  };

  const handleCollectFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectInvoice) return;
    const accId = collectAccountId || defaultAccountId;
    if (!accId) {
      onNotify('error', 'Please select a receiving account.');
      return;
    }
    const amt = Number(collectAmount);
    setBusy(true);
    try {
      await callServerValidateFinance({
        operation: 'fee_payment',
        amountBdt: amt,
        targetInvoice: collectInvoice,
      });
      const res = await recordFeePaymentAtomic(
        tenantId,
        {
          invoiceId: collectInvoice.id,
          amountBdt: amt,
          paymentMethod: collectMethod,
          accountId: accId,
          paymentDate: collectDate,
          notes: collectNotes,
        },
        fbUser,
      );
      setCollectInvoice(null);
      setCollectAmount('');
      setCollectNotes('');
      onNotify('success', `Fee payment ${res.payment.receiptNo} recorded.`);
      setReceiptModal({
        title: 'Student Fee Payment Receipt',
        receiptNo: res.payment.receiptNo,
        date: res.payment.paymentDate,
        partyLabel: 'Student',
        partyValue: `${res.payment.studentName} (${res.payment.admissionNo})`,
        categoryLabel: 'Fee Particular',
        categoryValue: `${res.payment.feeName} · ${res.payment.jamatName}`,
        method: res.payment.paymentMethod.toUpperCase(),
        accountName: res.payment.accountName || '',
        amountBdt: res.payment.amountBdt,
        statusText:
          res.updatedInvoice.balanceDueBdt <= 0
            ? 'FULLY PAID'
            : `PARTIAL (Remaining Due: ৳${res.updatedInvoice.balanceDueBdt.toLocaleString()})`,
        notes: res.payment.notes,
      });
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Fee collection failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleWaiveFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waiveTarget) return;
    setBusy(true);
    try {
      await waiveStudentFee(tenantId, waiveTarget.id, waiveReason || 'Lillah/Scholarship waiver', fbUser);
      setWaiveTarget(null);
      setWaiveReason('');
      onNotify('success', 'Remaining fee balance waived.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to waive fee.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    const accId = donAccountId || defaultAccountId;
    if (!accId) {
      onNotify('error', 'Please configure a Cash/Bank/MFS account first.');
      return;
    }
    const amt = Number(donAmount);
    setBusy(true);
    try {
      await callServerValidateFinance({
        operation: 'donation',
        amountBdt: amt,
      });
      const don = await recordDonationAtomic(
        tenantId,
        {
          donorName: donName,
          donorPhone: donPhone,
          donorAddress: donAddress,
          isAnonymous: donAnon,
          category: donCategory,
          amountBdt: amt,
          paymentMethod: donMethod,
          accountId: accId,
          donationDate: donDate,
          notes: donNotes,
        },
        fbUser,
      );
      setDonName('');
      setDonPhone('');
      setDonAddress('');
      setDonAmount('');
      setDonNotes('');
      onNotify('success', `Donation receipt ${don.receiptNo} issued & recorded.`);
      setReceiptModal({
        title: 'Official Donation Receipt (দান রশিদ)',
        receiptNo: don.receiptNo,
        date: don.donationDate,
        partyLabel: 'Donor',
        partyValue: don.donorName,
        categoryLabel: 'Fund Type',
        categoryValue: don.category.toUpperCase(),
        method: don.paymentMethod.toUpperCase(),
        accountName: don.accountName || '',
        amountBdt: don.amountBdt,
        statusText: 'RECEIVED & VERIFIED',
        notes: don.notes,
      });
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record donation.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await createFinanceAccount(
        tenantId,
        {
          name: accName,
          accountType: accType,
          providerName: accProvider,
          accountNumber: accNumber,
          openingBalanceBdt: Number(accOpening) || 0,
        },
        fbUser,
      );
      setAccName('');
      setAccProvider('');
      setAccNumber('');
      setAccOpening('0');
      onNotify('success', 'Cash/Bank/MFS account created.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleAccountTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const fromAcc = accounts.find((a) => a.id === trfFromId);
    const amt = Number(trfAmount);
    setBusy(true);
    try {
      await callServerValidateFinance({
        operation: 'transfer',
        amountBdt: amt,
        fromAccountId: trfFromId,
        toAccountId: trfToId,
        fromAccountBalance: fromAcc?.currentBalanceBdt ?? 0,
      });
      const trf = await executeAccountTransferAtomic(
        tenantId,
        {
          fromAccountId: trfFromId,
          toAccountId: trfToId,
          amountBdt: amt,
          transferDate: trfDate,
          notes: trfNotes,
        },
        fbUser,
      );
      setTrfAmount('');
      setTrfNotes('');
      onNotify('success', `Transfer ${trf.transferNo} completed.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Account transfer failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSalaryStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    const teacher = teachers.find((t) => t.id === salTeacherId);
    if (!teacher) {
      onNotify('error', 'Select a staff member.');
      return;
    }
    setBusy(true);
    try {
      await upsertSalaryStructure(
        tenantId,
        {
          teacher,
          baseSalaryBdt: Number(salBase) || 0,
          housingAllowanceBdt: Number(salHousing) || 0,
          medicalAllowanceBdt: Number(salMedical) || 0,
          otherAllowanceBdt: Number(salOther) || 0,
          deductionBdt: Number(salDeduction) || 0,
          isActive: true,
        },
        fbUser,
      );
      onNotify('success', `Salary structure updated for ${teacher.fullName}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save salary structure.');
    } finally {
      setBusy(false);
    }
  };

  const handleGeneratePayroll = async () => {
    setBusy(true);
    try {
      const count = await generateMonthlyPayroll(
        tenantId,
        {
          salaryMonth: payrollMonth,
          teachers,
          salaryStructures,
          existingRecords: payrollRecords,
        },
        fbUser,
      );
      onNotify(
        count > 0 ? 'success' : 'error',
        count > 0
          ? `Generated ${count} salary slip(s) for ${payrollMonth}.`
          : `All active staff already have salary slips for ${payrollMonth}.`,
      );
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to generate monthly payroll.');
    } finally {
      setBusy(false);
    }
  };

  const handlePayPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySlipTarget) return;
    const accId = paySlipAccountId || defaultAccountId;
    const acc = accounts.find((a) => a.id === accId);
    if (!acc) {
      onNotify('error', 'Please select a payment account.');
      return;
    }
    const staff = teachers.find((t) => t.id === paySlipTarget.teacherId);
    setBusy(true);
    try {
      await callServerValidateFinance({
        operation: 'payroll_payment',
        amountBdt: paySlipTarget.netSalaryBdt,
        targetPayroll: paySlipTarget,
        fromAccountBalance: acc.currentBalanceBdt,
      });
      const paid = await payPayrollRecordAtomic(
        tenantId,
        {
          payrollId: paySlipTarget.id,
          paymentMethod: paySlipMethod,
          accountId: acc.id,
          paidDate: paySlipDate,
          staffType: staff?.staffType,
        },
        fbUser,
      );
      setPaySlipTarget(null);
      onNotify('success', `Salary paid to ${paid.staffName} (${paid.slipNo}).`);
      setReceiptModal({
        title: 'Official Salary Payment Slip (বেতন স্লিপ)',
        receiptNo: paid.slipNo,
        date: paid.paidDate || paySlipDate,
        partyLabel: 'Employee',
        partyValue: `${paid.staffName} (${paid.employeeCode})`,
        categoryLabel: 'Salary Month & Role',
        categoryValue: `${paid.salaryMonth} · ${paid.designation}`,
        method: (paid.paymentMethod || paySlipMethod).toUpperCase(),
        accountName: paid.accountName || acc.name,
        amountBdt: paid.netSalaryBdt,
        statusText: 'DISBURSED / PAID',
        extraLines: [
          {label: 'Base Salary', value: `৳${paid.baseSalaryBdt.toLocaleString()}`},
          {label: 'Allowances', value: `৳${paid.allowancesBdt.toLocaleString()}`},
          {label: 'Deductions', value: `৳${paid.deductionsBdt.toLocaleString()}`},
        ],
      });
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Payroll payment failed.');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{id: FinanceSubTab; label: string; icon: React.FC<{className?: string}>; hidden?: boolean}> = [
    {id: 'dashboard', label: 'Financial Overview', icon: Coins},
    {id: 'ledger', label: 'Income & Expenses', icon: Receipt},
    {id: 'fees', label: 'Student Fees', icon: Banknote},
    {id: 'donations', label: 'Donations (Lillah/Zakat)', icon: HandHeart},
    {id: 'cashbook', label: 'Cashbook & Accounts', icon: Wallet},
    {id: 'payroll', label: 'Payroll & Salaries', icon: UserCheck, hidden: !canManagePayroll},
  ];

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 no-print">
        {tabs
          .filter((t) => !t.hidden)
          .map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-emerald-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
      </div>

      {/* 1. FINANCIAL DASHBOARD */}
      {subTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Financial Dashboard</h2>
              <p className="text-xs text-slate-500">
                Real-time accounting summary for {madrasaName}. Reversed entries are excluded from gross figures.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="text-slate-600 font-medium">From</label>
              <input
                type="date"
                value={dashFromDate}
                onChange={(e) => setDashFromDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums"
              />
              <label className="text-slate-600 font-medium">To</label>
              <input
                type="date"
                value={dashToDate}
                onChange={(e) => setDashToDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums"
              />
              {(dashFromDate || dashToDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setDashFromDate('');
                    setDashToDate('');
                  }}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-700 hover:bg-slate-50"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Total Income</p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-800">
                ৳{summary.totalIncomeBdt.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {summary.activeIncomeCount} active receipt voucher(s)
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Approved Expenses</p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-red-700">
                ৳{summary.totalExpenseBdt.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Pending approval: ৳{summary.pendingExpenseBdt.toLocaleString()} ({summary.pendingApprovalCount})
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Cash & Bank Balances</p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
                ৳{summary.totalAccountBalanceBdt.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Across {accounts.filter((a) => a.isActive !== false).length} active account(s)
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Outstanding Student Dues</p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-amber-700">
                ৳{summary.outstandingDuesBdt.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Collected: ৳{summary.totalFeesCollectedBdt.toLocaleString()} / ৳
                {summary.totalFeesBilledBdt.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                Monthly Income vs Expense Breakdown
              </h3>
              {summary.monthlyBreakdown.length === 0 ? (
                <p className="py-6 text-sm text-slate-500">No vouchers in selected range.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 text-start font-medium">Month</th>
                        <th className="py-2 text-end font-medium">Income</th>
                        <th className="py-2 text-end font-medium">Expense</th>
                        <th className="py-2 text-end font-medium">Net Surplus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {summary.monthlyBreakdown.map((m) => (
                        <tr key={m.month}>
                          <td className="py-2 font-mono font-medium text-slate-800">{m.month}</td>
                          <td className="py-2 text-end text-emerald-800 font-semibold">
                            ৳{m.incomeBdt.toLocaleString()}
                          </td>
                          <td className="py-2 text-end text-red-700 font-semibold">
                            ৳{m.expenseBdt.toLocaleString()}
                          </td>
                          <td className="py-2 text-end font-bold text-slate-900">
                            ৳{m.netBdt.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                Fund Summary (Donations, Payroll & Reversals)
              </h3>
              <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Net Surplus / Deficit</dt>
                  <dd className="mt-0.5 font-mono-tabular font-bold text-slate-900">
                    ৳{summary.netSurplusBdt.toLocaleString()}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Total Donations</dt>
                  <dd className="mt-0.5 font-mono-tabular font-bold text-emerald-800">
                    ৳{summary.totalDonationsBdt.toLocaleString()}
                  </dd>
                </div>
                {canManagePayroll && (
                  <>
                    <div>
                      <dt className="text-xs text-slate-500">Payroll Disbursed</dt>
                      <dd className="mt-0.5 font-mono-tabular font-semibold text-slate-900">
                        ৳{summary.totalPayrollPaidBdt.toLocaleString()}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Payroll Unpaid Slips</dt>
                      <dd className="mt-0.5 font-mono-tabular font-semibold text-amber-700">
                        ৳{summary.totalPayrollUnpaidBdt.toLocaleString()}
                      </dd>
                    </div>
                  </>
                )}
              </dl>
              {summary.incomeByCategory.length > 0 && (
                <div className="mt-5 pt-4 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-700 mb-2">Top Income Categories</p>
                  <div className="space-y-2">
                    {summary.incomeByCategory.slice(0, 4).map((cat) => (
                      <div key={cat.category} className="flex items-center justify-between text-xs">
                        <span className="text-slate-700">{cat.category}</span>
                        <span className="font-mono-tabular font-semibold text-emerald-800">
                          ৳{cat.amountBdt.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Recent Ledger Vouchers
            </h3>
            {finance.length === 0 ? (
              <p className="py-6 text-sm text-slate-500">No financial transactions recorded yet.</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 text-start font-medium">Voucher</th>
                      <th className="py-2 text-start font-medium">Date</th>
                      <th className="py-2 text-start font-medium">Category</th>
                      <th className="py-2 text-start font-medium">Account</th>
                      <th className="py-2 text-start font-medium">Status</th>
                      <th className="py-2 text-end font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {finance.slice(0, 8).map((tx) => (
                      <tr key={tx.id} className={tx.isReversed ? 'opacity-60' : ''}>
                        <td className="py-2 font-mono">{tx.voucherNo}</td>
                        <td className="py-2 tabular-nums text-slate-600">{tx.txDate}</td>
                        <td className="py-2">
                          <span className={tx.txType === 'income' ? 'text-emerald-800 font-medium' : 'text-red-700 font-medium'}>
                            {tx.txType === 'income' ? 'Income' : 'Expense'}
                          </span>{' '}
                          · {tx.category}
                        </td>
                        <td className="py-2 text-slate-600">{tx.accountName || '—'}</td>
                        <td className="py-2">
                          {tx.isReversed ? (
                            <span className="text-slate-500 font-medium">Reversed</span>
                          ) : (
                            <span className="capitalize text-slate-700">{tx.approvalStatus || 'approved'}</span>
                          )}
                        </td>
                        <td className="py-2 text-end font-mono-tabular font-semibold">
                          ৳{tx.amountBdt.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. INCOME & EXPENSE MANAGEMENT */}
      {subTab === 'ledger' && (
        <div className="space-y-6">
          {canCreate && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <form
                onSubmit={handlePostVoucher}
                className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">Record Income or Expense Voucher</h3>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setTxType('income');
                        const first = categories.find((c) => c.txType === 'income');
                        if (first) setTxCategory(first.nameEn);
                      }}
                      className={`rounded-md px-3 py-1 font-semibold ${
                        txType === 'income' ? 'bg-emerald-900 text-white' : 'text-slate-700'
                      }`}
                    >
                      Income (+)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTxType('expense');
                        const first = categories.find((c) => c.txType === 'expense');
                        if (first) setTxCategory(first.nameEn);
                      }}
                      className={`rounded-md px-3 py-1 font-semibold ${
                        txType === 'expense' ? 'bg-red-700 text-white' : 'text-slate-700'
                      }`}
                    >
                      Expense (-)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                    <select
                      value={txCategory}
                      onChange={(e) => setTxCategory(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {categoriesForType.length === 0 ? (
                        <option value={txType === 'income' ? 'Other income' : 'Other expenses'}>
                          {txType === 'income' ? 'Other income' : 'Other expenses'}
                        </option>
                      ) : (
                        categoriesForType.map((cat) => (
                          <option key={cat.id} value={cat.nameEn}>
                            {cat.nameEn}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Amount (BDT ৳)</label>
                    <input
                      type="number"
                      required
                      min={1}
                      step="any"
                      value={txAmount}
                      onChange={(e) => setTxAmount(e.target.value)}
                      placeholder="1500"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Transaction Date</label>
                    <input
                      type="date"
                      required
                      value={txDate}
                      onChange={(e) => setTxDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
                    <select
                      value={txMethod}
                      onChange={(e) => setTxMethod(e.target.value as PaymentMethod)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="cash">Cash (নগদ)</option>
                      <option value="bank">Bank Transfer</option>
                      <option value="mfs">Mobile Banking (bKash / Nagad)</option>
                      <option value="cheque">Cheque</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Cash / Bank Account</label>
                    <select
                      value={effectiveAccountId}
                      onChange={(e) => setTxAccountId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} (৳{acc.currentBalanceBdt.toLocaleString()})
                        </option>
                      ))}
                    </select>
                  </div>
                  {txType === 'expense' ? (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Approval Workflow</label>
                      <select
                        value={canApprove ? expenseApprovalMode : 'pending'}
                        onChange={(e) => setExpenseApprovalMode(e.target.value as 'approved' | 'pending')}
                        disabled={!canApprove}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        {canApprove && <option value="approved">Post & Approve Immediately</option>}
                        <option value="pending">Submit for Muhtamim Approval</option>
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Student Link (Optional)</label>
                      <select
                        value={txStudentId}
                        onChange={(e) => setTxStudentId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">General Institutional Entry</option>
                        {students.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.admissionNo} — {s.fullName}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    placeholder="Particulars / Description"
                    value={txDesc}
                    onChange={(e) => setTxDesc(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="url"
                    placeholder="Supporting Doc URL (https://...)"
                    value={txAttachUrl}
                    onChange={(e) => setTxAttachUrl(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Document Label (e.g. Receipt #12)"
                    value={txAttachName}
                    onChange={(e) => setTxAttachName(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{busy ? 'Posting...' : `Post ${txType === 'income' ? 'Income' : 'Expense'} Voucher`}</span>
                  </button>
                </div>
              </form>

              <form onSubmit={handleAddCategory} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Add Custom Category</h3>
                <p className="text-xs text-slate-500">
                  Extend default Qawmi income/expense heads for {madrasaName}.
                </p>
                <select
                  value={newCatType}
                  onChange={(e) => setNewCatType(e.target.value as 'income' | 'expense')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="income">Income Category</option>
                  <option value="expense">Expense Category</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Category Name (English)"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Bangla Name (Optional)"
                  value={newCatNameBn}
                  onChange={(e) => setNewCatNameBn(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  Save Category
                </button>
              </form>
            </div>
          )}

          {/* Filter Bar */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  placeholder="Search voucher, particulars..."
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  className="rounded-lg border border-slate-300 ps-8 pe-3 py-1.5 text-xs"
                />
              </div>
              <select
                value={ledgerTypeFilter}
                onChange={(e) => setLedgerTypeFilter(e.target.value as 'all' | 'income' | 'expense')}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Types</option>
                <option value="income">Income Only</option>
                <option value="expense">Expense Only</option>
              </select>
              <select
                value={ledgerCatFilter}
                onChange={(e) => setLedgerCatFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Categories</option>
                {Array.from(new Set(categories.map((c) => c.nameEn))).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={ledgerFromDate}
                onChange={(e) => setLedgerFromDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums"
              />
              <input
                type="date"
                value={ledgerToDate}
                onChange={(e) => setLedgerToDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </div>
            {canExport && (
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `${tenantSlug}-finance-ledger.csv`,
                    ['Voucher', 'Date', 'Type', 'Category', 'AmountBDT', 'Method', 'Account', 'Status', 'Reversed', 'Description'],
                    filteredFinance.map((tx) => [
                      tx.voucherNo,
                      tx.txDate,
                      tx.txType,
                      tx.category,
                      tx.amountBdt,
                      tx.paymentMethod || 'cash',
                      tx.accountName || '',
                      tx.approvalStatus || 'approved',
                      tx.isReversed ? 'Yes' : 'No',
                      tx.description || '',
                    ]),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            {filteredFinance.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">No vouchers match your current filter.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="px-4 py-3 text-start font-medium">Voucher</th>
                    <th className="px-4 py-3 text-start font-medium">Date</th>
                    <th className="px-4 py-3 text-start font-medium">Type · Category</th>
                    <th className="px-4 py-3 text-start font-medium">Account / Method</th>
                    <th className="px-4 py-3 text-start font-medium">Status</th>
                    <th className="px-4 py-3 text-end font-medium">Amount</th>
                    <th className="px-4 py-3 text-end font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredFinance.map((tx) => (
                    <tr key={tx.id} className={tx.isReversed ? 'bg-slate-50/70 text-slate-500' : ''}>
                      <td className="px-4 py-3 font-mono text-xs">
                        {tx.voucherNo}
                        {tx.reversalOfTxId && (
                          <span className="ms-1.5 text-[10px] font-sans font-semibold text-amber-700">
                            [Adjustment]
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-xs">{tx.txDate}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold ${
                            tx.isReversed
                              ? 'line-through text-slate-400'
                              : tx.txType === 'income'
                                ? 'text-emerald-800'
                                : 'text-red-700'
                          }`}
                        >
                          {tx.txType === 'income' ? 'Income' : 'Expense'}
                        </span>{' '}
                        · {tx.category}
                        {tx.description && (
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{tx.description}</p>
                        )}
                        {tx.attachmentUrl && (
                          <a
                            href={tx.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-emerald-800 hover:underline mt-0.5"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>{tx.attachmentName || 'Supporting Document'}</span>
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <div>{tx.accountName || 'Main Cash'}</div>
                        <div className="uppercase text-[10px] text-slate-400">{tx.paymentMethod || 'cash'}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {tx.isReversed ? (
                          <span className="font-semibold text-slate-600">Reversed</span>
                        ) : tx.approvalStatus === 'rejected' ? (
                          <span className="font-semibold text-red-700">Rejected</span>
                        ) : tx.approvalStatus === 'pending' ? (
                          <span className="font-semibold text-amber-700">Pending Approval</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approved
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-tabular font-semibold">
                        <span className={tx.isReversed ? 'line-through' : ''}>
                          ৳{tx.amountBdt.toLocaleString()}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() =>
                            setReceiptModal({
                              title: tx.txType === 'income' ? 'Income Receipt Voucher' : 'Expense Payment Voucher',
                              receiptNo: tx.voucherNo,
                              date: tx.txDate,
                              partyLabel: tx.studentName ? 'Student' : 'Recorded By',
                              partyValue: tx.studentName || tx.recordedBy,
                              categoryLabel: 'Category',
                              categoryValue: tx.category,
                              method: (tx.paymentMethod || 'cash').toUpperCase(),
                              accountName: tx.accountName || 'Main Cash',
                              amountBdt: tx.amountBdt,
                              notes: tx.description || tx.reversalReason,
                              statusText: tx.isReversed
                                ? 'REVERSED ENTRY'
                                : (tx.approvalStatus || 'approved').toUpperCase(),
                            })
                          }
                          title="Print Voucher Receipt"
                          className="text-slate-500 hover:text-emerald-900"
                        >
                          <Printer className="h-4 w-4 inline" />
                        </button>
                        {tx.approvalStatus === 'pending' && canApprove && !tx.isReversed && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleApproveDecision(tx.id, 'approved')}
                              className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleApproveDecision(tx.id, 'rejected')}
                              className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {!tx.isReversed && !tx.reversalOfTxId && tx.approvalStatus !== 'rejected' && canApprove && (
                          <button
                            type="button"
                            onClick={() => {
                              setReverseTarget(tx);
                              setReverseReason('');
                            }}
                            title="Reverse Voucher (Immutable Audit Trail)"
                            className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Reverse</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 3. STUDENT FEE MANAGEMENT */}
      {subTab === 'fees' && (
        <div className="space-y-6">
          {canCreate && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <form onSubmit={handleCreateFeeStructure} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">1. Define Fee Structure</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Fee Name (e.g. Kitab Monthly Fee)"
                    value={fsName}
                    onChange={(e) => setFsName(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={fsType}
                    onChange={(e) => setFsType(e.target.value as FeeType)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="admission">Admission Fee</option>
                    <option value="monthly">Monthly Tuition Fee</option>
                    <option value="exam">Examination Fee</option>
                    <option value="hostel">Hostel / Boarding Fee</option>
                    <option value="other">Other Fee</option>
                  </select>
                  <input
                    type="number"
                    required
                    min={1}
                    placeholder="Amount (BDT)"
                    value={fsAmount}
                    onChange={(e) => setFsAmount(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                  <select
                    value={fsFrequency}
                    onChange={(e) => setFsFrequency(e.target.value as 'one_time' | 'monthly' | 'per_exam')}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="one_time">One-Time</option>
                    <option value="per_exam">Per Exam</option>
                  </select>
                  <select
                    value={fsClassId}
                    onChange={(e) => setFsClassId(e.target.value)}
                    className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">All Jamats / Institutional Default</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameEn} ({c.nameBn})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  Save Fee Structure
                </button>
              </form>

              <form onSubmit={handleGenerateInvoices} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">2. Generate Student Fee Invoices</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={genStructureId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setGenStructureId(id);
                      const found = feeStructures.find((f) => f.id === id);
                      if (found) {
                        setGenFeeName(found.name);
                        setGenFeeType(found.feeType);
                        setGenAmount(String(found.amountBdt));
                        if (found.classId) setGenClassId(found.classId);
                      }
                    }}
                    className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select Fee Structure Template (Optional)</option>
                    {feeStructures.map((fs) => (
                      <option key={fs.id} value={fs.id}>
                        {fs.name} — ৳{fs.amountBdt} ({fs.jamatName || 'All Jamats'})
                      </option>
                    ))}
                  </select>
                  <select
                    value={genTargetMode}
                    onChange={(e) => setGenTargetMode(e.target.value as 'class' | 'single')}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="class">Bulk by Jamat / Class</option>
                    <option value="single">Single Student</option>
                  </select>
                  {genTargetMode === 'class' ? (
                    <select
                      value={genClassId}
                      onChange={(e) => setGenClassId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">All Active Students ({students.filter((s) => s.status === 'active').length})</option>
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nameEn}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      required
                      value={genStudentId}
                      onChange={(e) => setGenStudentId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">Choose Student...</option>
                      {students
                        .filter((s) => s.status === 'active')
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.admissionNo} — {s.fullName}
                          </option>
                        ))}
                    </select>
                  )}
                  <input
                    type="text"
                    required
                    value={genFeeName}
                    onChange={(e) => setGenFeeName(e.target.value)}
                    placeholder="Invoice Fee Title"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="number"
                    required
                    min={1}
                    value={genAmount}
                    onChange={(e) => setGenAmount(e.target.value)}
                    placeholder="Amount (BDT)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                  <input
                    type="month"
                    value={genMonth}
                    onChange={(e) => setGenMonth(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                  <input
                    type="date"
                    required
                    value={genDueDate}
                    onChange={(e) => setGenDueDate(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  Generate Fee Invoices
                </button>
              </form>
            </div>
          )}

          {/* Class-wise Fee Collection & Student Statement */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                Class-wise Fee Collection & Outstanding Dues
              </h3>
              {classFeeBreakdown.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">No student fee invoices generated yet.</p>
              ) : (
                <table className="w-full text-xs mt-2">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 text-start font-medium">Jamat</th>
                      <th className="py-2 text-end font-medium">Billed</th>
                      <th className="py-2 text-end font-medium">Collected</th>
                      <th className="py-2 text-end font-medium">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {classFeeBreakdown.map((row) => (
                      <tr key={row.jamatName}>
                        <td className="py-2 font-medium text-slate-800">{row.jamatName}</td>
                        <td className="py-2 text-end">৳{row.billed.toLocaleString()}</td>
                        <td className="py-2 text-end text-emerald-800 font-semibold">
                          ৳{row.collected.toLocaleString()}
                        </td>
                        <td className="py-2 text-end text-amber-700 font-semibold">
                          ৳{row.due.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Student Fee Statement</h3>
              <select
                value={statementStudentId}
                onChange={(e) => setStatementStudentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select a student to inspect fee statement...</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.admissionNo} — {s.fullName} ({s.jamatName})
                  </option>
                ))}
              </select>
              {statementStudentId && (
                <div className="space-y-2 text-xs">
                  <div className="flex flex-wrap gap-4 py-2 border-y border-slate-100 tabular-nums">
                    <span>
                      Billed:{' '}
                      <strong>
                        ৳{studentStatementInvoices.reduce((a, b) => a + b.amountDueBdt, 0).toLocaleString()}
                      </strong>
                    </span>
                    <span className="text-emerald-800">
                      Paid:{' '}
                      <strong>
                        ৳{studentStatementInvoices.reduce((a, b) => a + b.paidAmountBdt, 0).toLocaleString()}
                      </strong>
                    </span>
                    <span className="text-amber-700">
                      Balance Due:{' '}
                      <strong>
                        ৳{studentStatementInvoices.reduce((a, b) => a + b.balanceDueBdt, 0).toLocaleString()}
                      </strong>
                    </span>
                  </div>
                  <p className="font-medium text-slate-700">
                    Payments Logged ({studentStatementPayments.length}):
                  </p>
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-100">
                    {studentStatementPayments.map((p) => (
                      <div key={p.id} className="py-1.5 flex items-center justify-between">
                        <span>
                          {p.receiptNo} · {p.feeName} ({p.paymentDate})
                        </span>
                        <span className="font-mono-tabular font-semibold text-emerald-800">
                          ৳{p.amountBdt.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Invoices / Due List */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  placeholder="Search invoice, student, Adm#..."
                  value={feeSearch}
                  onChange={(e) => setFeeSearch(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <select
                  value={feeStatusFilter}
                  onChange={(e) =>
                    setFeeStatusFilter(
                      e.target.value as 'all' | 'unpaid' | 'partial' | 'paid' | 'waived',
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="all">All Statuses</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="partial">Partial</option>
                  <option value="paid">Paid</option>
                  <option value="waived">Waived</option>
                </select>
                <select
                  value={feeJamatFilter}
                  onChange={(e) => setFeeJamatFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="all">All Jamats</option>
                  {Array.from(new Set(studentFees.map((f) => f.jamatName))).map((j) => (
                    <option key={j} value={j}>
                      {j}
                    </option>
                  ))}
                </select>
              </div>
              {canExport && (
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `${tenantSlug}-student-fees.csv`,
                      ['InvoiceNo', 'AdmNo', 'Student', 'Jamat', 'Fee', 'DueDate', 'AmountDue', 'Paid', 'BalanceDue', 'Status'],
                      filteredInvoices.map((i) => [
                        i.invoiceNo,
                        i.admissionNo,
                        i.studentName,
                        i.jamatName,
                        i.feeName,
                        i.dueDate,
                        i.amountDueBdt,
                        i.paidAmountBdt,
                        i.balanceDueBdt,
                        i.status,
                      ]),
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>

            {filteredInvoices.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">No fee invoices found.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="px-4 py-3 text-start font-medium">Invoice</th>
                    <th className="px-4 py-3 text-start font-medium">Student · Jamat</th>
                    <th className="px-4 py-3 text-start font-medium">Fee · Due Date</th>
                    <th className="px-4 py-3 text-end font-medium">Total</th>
                    <th className="px-4 py-3 text-end font-medium">Paid</th>
                    <th className="px-4 py-3 text-end font-medium">Balance</th>
                    <th className="px-4 py-3 text-start font-medium">Status</th>
                    <th className="px-4 py-3 text-end font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="px-4 py-3 font-mono text-xs">{inv.invoiceNo}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{inv.studentName}</div>
                        <div className="text-xs text-slate-500">
                          {inv.admissionNo} · {inv.jamatName}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-slate-800">{inv.feeName}</div>
                        <div className="text-slate-500 tabular-nums">Due: {inv.dueDate}</div>
                      </td>
                      <td className="px-4 py-3 text-end font-mono-tabular">
                        ৳{inv.amountDueBdt.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-tabular text-emerald-800">
                        ৳{inv.paidAmountBdt.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-tabular font-semibold text-amber-800">
                        ৳{inv.balanceDueBdt.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold capitalize">
                        {inv.status}
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap space-x-2">
                        {canCreate && (inv.status === 'unpaid' || inv.status === 'partial') && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setCollectInvoice(inv);
                                setCollectAmount(String(inv.balanceDueBdt));
                                setCollectAccountId(defaultAccountId);
                              }}
                              className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                            >
                              Collect
                            </button>
                            {canApprove && (
                              <button
                                type="button"
                                onClick={() => setWaiveTarget(inv)}
                                className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                              >
                                Waive
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 4. DONATION MANAGEMENT */}
      {subTab === 'donations' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {donationStatsByCategory.map((item) => (
              <div key={item.category} className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">{item.category}</p>
                <p className="mt-1 text-lg font-bold font-mono-tabular text-emerald-800">
                  ৳{item.totalBdt.toLocaleString()}
                </p>
                <p className="text-[11px] text-slate-500">{item.count} receipt(s)</p>
              </div>
            ))}
          </div>

          {canCreate && (
            <form onSubmit={handleRecordDonation} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Record Lillah, Zakat, Sadaqah or Construction Donation</h3>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={donAnon}
                    onChange={(e) => setDonAnon(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-900"
                  />
                  <span>Anonymous Donor (গোপন দাতা)</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {!donAnon && (
                  <>
                    <input
                      type="text"
                      required
                      placeholder="Donor Full Name"
                      value={donName}
                      onChange={(e) => setDonName(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="tel"
                      placeholder="Phone Number"
                      value={donPhone}
                      onChange={(e) => setDonPhone(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Address / Village / Area"
                      value={donAddress}
                      onChange={(e) => setDonAddress(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </>
                )}
                <select
                  value={donCategory}
                  onChange={(e) => setDonCategory(e.target.value as DonationCategory)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="lillah">Lillah Fund (লিল্লাহ)</option>
                  <option value="zakat">Zakat Fund (যাকাত)</option>
                  <option value="sadaqah">Sadaqah (সদকা)</option>
                  <option value="general">General Donation</option>
                  <option value="construction">Mosque / Building Construction</option>
                </select>
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="Amount (BDT)"
                  value={donAmount}
                  onChange={(e) => setDonAmount(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
                <select
                  value={donMethod}
                  onChange={(e) => setDonMethod(e.target.value as PaymentMethod)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="mfs">bKash / Nagad</option>
                  <option value="bank">Bank Deposit</option>
                  <option value="cheque">Cheque</option>
                </select>
                <select
                  value={donAccountId || defaultAccountId}
                  onChange={(e) => setDonAccountId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  required
                  value={donDate}
                  onChange={(e) => setDonDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  placeholder="Notes / Purpose"
                  value={donNotes}
                  onChange={(e) => setDonNotes(e.target.value)}
                  className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  Issue Donation Receipt
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  placeholder="Search donor or receipt..."
                  value={donSearch}
                  onChange={(e) => setDonSearch(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <select
                  value={donCatFilter}
                  onChange={(e) => setDonCatFilter(e.target.value as 'all' | DonationCategory)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="all">All Categories</option>
                  <option value="lillah">Lillah</option>
                  <option value="zakat">Zakat</option>
                  <option value="sadaqah">Sadaqah</option>
                  <option value="general">General</option>
                  <option value="construction">Construction</option>
                </select>
              </div>
              {canExport && (
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `${tenantSlug}-donations.csv`,
                      ['ReceiptNo', 'Date', 'DonorName', 'Phone', 'Anonymous', 'Category', 'AmountBDT', 'Method', 'Account'],
                      filteredDonations.map((d) => [
                        d.receiptNo,
                        d.donationDate,
                        d.donorName,
                        d.donorPhone || '',
                        d.isAnonymous ? 'Yes' : 'No',
                        d.category,
                        d.amountBdt,
                        d.paymentMethod,
                        d.accountName || '',
                      ]),
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Donations CSV</span>
                </button>
              )}
            </div>

            {filteredDonations.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">No donations logged yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="px-4 py-3 text-start font-medium">Receipt</th>
                    <th className="px-4 py-3 text-start font-medium">Date</th>
                    <th className="px-4 py-3 text-start font-medium">Donor</th>
                    <th className="px-4 py-3 text-start font-medium">Category</th>
                    <th className="px-4 py-3 text-start font-medium">Account</th>
                    <th className="px-4 py-3 text-end font-medium">Amount</th>
                    <th className="px-4 py-3 text-end font-medium">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDonations.map((d) => (
                    <tr key={d.id}>
                      <td className="px-4 py-3 font-mono text-xs">{d.receiptNo}</td>
                      <td className="px-4 py-3 tabular-nums text-xs text-slate-600">{d.donationDate}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{d.donorName}</div>
                        {d.donorPhone && <div className="text-xs text-slate-500">{d.donorPhone}</div>}
                      </td>
                      <td className="px-4 py-3 text-xs uppercase font-semibold text-emerald-800">
                        {d.category}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{d.accountName || 'Cash'}</td>
                      <td className="px-4 py-3 text-end font-mono-tabular font-semibold">
                        ৳{d.amountBdt.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <button
                          type="button"
                          onClick={() =>
                            setReceiptModal({
                              title: 'Official Donation Receipt (দান রশিদ)',
                              receiptNo: d.receiptNo,
                              date: d.donationDate,
                              partyLabel: 'Donor',
                              partyValue: d.donorName,
                              categoryLabel: 'Fund Type',
                              categoryValue: d.category.toUpperCase(),
                              method: d.paymentMethod.toUpperCase(),
                              accountName: d.accountName || '',
                              amountBdt: d.amountBdt,
                              notes: d.notes,
                              statusText: 'RECEIVED & VERIFIED',
                            })
                          }
                          className="text-slate-500 hover:text-emerald-900"
                        >
                          <Printer className="h-4 w-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 5. CASHBOOK & ACCOUNTS */}
      {subTab === 'cashbook' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {accounts.map((acc) => (
              <div key={acc.id} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase text-slate-500">{acc.accountType}</span>
                  <Building2 className="h-4 w-4 text-emerald-800" />
                </div>
                <p className="mt-1 text-base font-semibold text-slate-900">{acc.name}</p>
                {acc.providerName && (
                  <p className="text-xs text-slate-500">
                    {acc.providerName} {acc.accountNumber ? `· ${acc.accountNumber}` : ''}
                  </p>
                )}
                <p className="mt-3 text-xl font-bold font-mono-tabular text-emerald-900">
                  ৳{acc.currentBalanceBdt.toLocaleString()}
                </p>
                <p className="text-[11px] text-slate-400">
                  Opening: ৳{acc.openingBalanceBdt.toLocaleString()}
                </p>
              </div>
            ))}
          </div>

          {canCreate && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <form onSubmit={handleCreateAccount} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Add Cash, Bank, or MFS Account</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Account Title (e.g. Islami Bank Current)"
                    value={accName}
                    onChange={(e) => setAccName(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as 'cash' | 'bank' | 'mfs')}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="cash">Cash Box</option>
                    <option value="bank">Bank Account</option>
                    <option value="mfs">MFS (bKash / Nagad / Rocket)</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Bank / MFS Provider Name"
                    value={accProvider}
                    onChange={(e) => setAccProvider(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Account / Merchant Number"
                    value={accNumber}
                    onChange={(e) => setAccNumber(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Opening Balance (BDT)"
                    value={accOpening}
                    onChange={(e) => setAccOpening(e.target.value)}
                    className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  Create Account
                </button>
              </form>

              <form onSubmit={handleAccountTransfer} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <ArrowLeftRight className="h-4 w-4 text-emerald-800" />
                  <span>Inter-Account Transfer</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    required
                    value={trfFromId}
                    onChange={(e) => setTrfFromId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">From Account...</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} (৳{a.currentBalanceBdt.toLocaleString()})
                      </option>
                    ))}
                  </select>
                  <select
                    required
                    value={trfToId}
                    onChange={(e) => setTrfToId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">To Account...</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} (৳{a.currentBalanceBdt.toLocaleString()})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    required
                    min={1}
                    placeholder="Transfer Amount (BDT)"
                    value={trfAmount}
                    onChange={(e) => setTrfAmount(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                  <input
                    type="date"
                    required
                    value={trfDate}
                    onChange={(e) => setTrfDate(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                  <input
                    type="text"
                    placeholder="Transfer Remarks (e.g. Cash deposited to bank)"
                    value={trfNotes}
                    onChange={(e) => setTrfNotes(e.target.value)}
                    className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  Execute Transfer
                </button>
              </form>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Account Transfers History
            </h3>
            {transfers.length === 0 ? (
              <p className="py-5 text-sm text-slate-500">No inter-account transfers recorded yet.</p>
            ) : (
              <table className="w-full text-xs mt-2">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-start font-medium">Transfer #</th>
                    <th className="py-2 text-start font-medium">Date</th>
                    <th className="py-2 text-start font-medium">From</th>
                    <th className="py-2 text-start font-medium">To</th>
                    <th className="py-2 text-end font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transfers.map((tr) => (
                    <tr key={tr.id}>
                      <td className="py-2 font-mono">{tr.transferNo}</td>
                      <td className="py-2 tabular-nums">{tr.transferDate}</td>
                      <td className="py-2">{tr.fromAccountName}</td>
                      <td className="py-2">{tr.toAccountName}</td>
                      <td className="py-2 text-end font-mono-tabular font-semibold">
                        ৳{tr.amountBdt.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 6. PAYROLL MANAGEMENT */}
      {subTab === 'payroll' && canManagePayroll && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form onSubmit={handleSaveSalaryStructure} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">1. Configure Employee Salary Structure</h3>
              <select
                required
                value={salTeacherId}
                onChange={(e) => {
                  const tid = e.target.value;
                  setSalTeacherId(tid);
                  const existing = salaryStructures.find((s) => s.teacherId === tid);
                  const tch = teachers.find((t) => t.id === tid);
                  if (existing) {
                    setSalBase(String(existing.baseSalaryBdt));
                    setSalHousing(String(existing.housingAllowanceBdt));
                    setSalMedical(String(existing.medicalAllowanceBdt));
                    setSalOther(String(existing.otherAllowanceBdt));
                    setSalDeduction(String(existing.deductionBdt));
                  } else if (tch) {
                    setSalBase(String(tch.monthlySalaryBdt));
                    setSalHousing('0');
                    setSalMedical('0');
                    setSalOther('0');
                    setSalDeduction('0');
                  }
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select Ustad / Staff Member...</option>
                {teachers
                  .filter((t) => t.status === 'active')
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.employeeCode} — {t.fullName} ({t.designation})
                    </option>
                  ))}
              </select>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Base Salary</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={salBase}
                    onChange={(e) => setSalBase(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Housing</label>
                  <input
                    type="number"
                    min={0}
                    value={salHousing}
                    onChange={(e) => setSalHousing(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Medical</label>
                  <input
                    type="number"
                    min={0}
                    value={salMedical}
                    onChange={(e) => setSalMedical(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Other Allowance</label>
                  <input
                    type="number"
                    min={0}
                    value={salOther}
                    onChange={(e) => setSalOther(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Deductions</label>
                  <input
                    type="number"
                    min={0}
                    value={salDeduction}
                    onChange={(e) => setSalDeduction(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div className="flex items-end">
                  <div className="w-full rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs">
                    <span className="text-slate-500">Net:</span>{' '}
                    <strong className="font-mono-tabular text-slate-900">
                      ৳
                      {Math.max(
                        0,
                        (Number(salBase) || 0) +
                          (Number(salHousing) || 0) +
                          (Number(salMedical) || 0) +
                          (Number(salOther) || 0) -
                          (Number(salDeduction) || 0),
                      ).toLocaleString()}
                    </strong>
                  </div>
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Save Salary Structure
              </button>
            </form>

            <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">2. Generate Monthly Salary Sheet</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Creates monthly payroll slips for all active Ustads & non-teaching staff who do not yet have a slip for the chosen month.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <input
                    type="month"
                    value={payrollMonth}
                    onChange={(e) => setPayrollMonth(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGeneratePayroll()}
                    className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    Generate {payrollMonth} Payroll
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-slate-100 text-xs">
                <span className="text-slate-600">
                  Slips for {payrollMonth}: <strong>{monthlyPayrollRows.length}</strong>
                </span>
                {canExport && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        `${tenantSlug}-payroll-${payrollMonth}.csv`,
                        ['SlipNo', 'Month', 'Code', 'Name', 'Designation', 'Base', 'Allowances', 'Deductions', 'NetSalary', 'Status', 'PaidDate'],
                        monthlyPayrollRows.map((p) => [
                          p.slipNo,
                          p.salaryMonth,
                          p.employeeCode,
                          p.staffName,
                          p.designation,
                          p.baseSalaryBdt,
                          p.allowancesBdt,
                          p.deductionsBdt,
                          p.netSalaryBdt,
                          p.status,
                          p.paidDate || '',
                        ]),
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export Payroll CSV</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            {monthlyPayrollRows.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">
                No salary slips generated for {payrollMonth}. Click "Generate {payrollMonth} Payroll" above.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="px-4 py-3 text-start font-medium">Slip #</th>
                    <th className="px-4 py-3 text-start font-medium">Staff Member</th>
                    <th className="px-4 py-3 text-end font-medium">Base</th>
                    <th className="px-4 py-3 text-end font-medium">Allowances</th>
                    <th className="px-4 py-3 text-end font-medium">Deductions</th>
                    <th className="px-4 py-3 text-end font-medium">Net Salary</th>
                    <th className="px-4 py-3 text-start font-medium">Status</th>
                    <th className="px-4 py-3 text-end font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlyPayrollRows.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs">{p.slipNo}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{p.staffName}</div>
                        <div className="text-xs text-slate-500">
                          {p.employeeCode} · {p.designation}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-end font-mono-tabular">৳{p.baseSalaryBdt.toLocaleString()}</td>
                      <td className="px-4 py-3 text-end font-mono-tabular text-emerald-800">
                        ৳{p.allowancesBdt.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-tabular text-red-700">
                        ৳{p.deductionsBdt.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-tabular font-bold">
                        ৳{p.netSalaryBdt.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {p.status === 'paid' ? (
                          <span className="font-semibold text-emerald-800">
                            Paid ({p.paidDate})
                          </span>
                        ) : (
                          <span className="font-semibold text-amber-700">Unpaid</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap space-x-2">
                        {p.status === 'unpaid' && canApprove && (
                          <button
                            type="button"
                            onClick={() => {
                              setPaySlipTarget(p);
                              setPaySlipAccountId(defaultAccountId);
                            }}
                            className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                          >
                            Pay Salary
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setReceiptModal({
                              title: 'Official Salary Payment Slip (বেতন স্লিপ)',
                              receiptNo: p.slipNo,
                              date: p.paidDate || `${p.salaryMonth}`,
                              partyLabel: 'Employee',
                              partyValue: `${p.staffName} (${p.employeeCode})`,
                              categoryLabel: 'Salary Month & Role',
                              categoryValue: `${p.salaryMonth} · ${p.designation}`,
                              method: (p.paymentMethod || 'cash').toUpperCase(),
                              accountName: p.accountName || 'Pending Disbursement',
                              amountBdt: p.netSalaryBdt,
                              statusText: p.status === 'paid' ? 'DISBURSED / PAID' : 'UNPAID SLIP',
                              extraLines: [
                                {label: 'Base Salary', value: `৳${p.baseSalaryBdt.toLocaleString()}`},
                                {label: 'Allowances', value: `৳${p.allowancesBdt.toLocaleString()}`},
                                {label: 'Deductions', value: `৳${p.deductionsBdt.toLocaleString()}`},
                              ],
                            })
                          }
                          className="text-slate-500 hover:text-emerald-900"
                        >
                          <Printer className="h-4 w-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* REVERSAL MODAL (Immutable Ledger Guard) */}
      {reverseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <form
            onSubmit={handleConfirmReversal}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Reverse Voucher {reverseTarget.voucherNo}
              </h3>
              <button type="button" onClick={() => setReverseTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Completed financial entries are immutable and cannot be deleted. Reversing{' '}
              <strong>৳{reverseTarget.amountBdt.toLocaleString()}</strong> ({reverseTarget.category}) posts a compensating reversal voucher and restores account balances.
            </p>
            <textarea
              required
              minLength={3}
              rows={3}
              placeholder="Audit reason for reversal..."
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
              >
                Confirm Reversal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* COLLECT STUDENT FEE MODAL */}
      {collectInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <form
            onSubmit={handleCollectFee}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Collect Fee · {collectInvoice.invoiceNo}
              </h3>
              <button type="button" onClick={() => setCollectInvoice(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              {collectInvoice.studentName} ({collectInvoice.jamatName}) · Remaining Due:{' '}
              <strong className="font-mono-tabular">৳{collectInvoice.balanceDueBdt.toLocaleString()}</strong>
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Payment Amount (Full or Partial)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={collectInvoice.balanceDueBdt}
                  step="any"
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={collectMethod}
                  onChange={(e) => setCollectMethod(e.target.value as PaymentMethod)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="mfs">bKash / Nagad</option>
                  <option value="bank">Bank</option>
                  <option value="cheque">Cheque</option>
                </select>
                <input
                  type="date"
                  required
                  value={collectDate}
                  onChange={(e) => setCollectDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <select
                value={collectAccountId || defaultAccountId}
                onChange={(e) => setCollectAccountId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Notes (Optional)"
                value={collectNotes}
                onChange={(e) => setCollectNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCollectInvoice(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Confirm Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* WAIVE FEE MODAL */}
      {waiveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <form
            onSubmit={handleWaiveFee}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">
              Waive Fee Balance · {waiveTarget.invoiceNo}
            </h3>
            <p className="text-xs text-slate-600">
              Waiving ৳{waiveTarget.balanceDueBdt.toLocaleString()} for {waiveTarget.studentName}.
            </p>
            <input
              type="text"
              required
              placeholder="Reason (e.g. Lillah support / Orphan scholarship)"
              value={waiveReason}
              onChange={(e) => setWaiveReason(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWaiveTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              >
                Confirm Waiver
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PAY SALARY MODAL */}
      {paySlipTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print">
          <form
            onSubmit={handlePayPayroll}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">
              Pay Salary · {paySlipTarget.staffName}
            </h3>
            <p className="text-xs text-slate-600">
              Slip {paySlipTarget.slipNo} ({paySlipTarget.salaryMonth}) · Net Payable:{' '}
              <strong className="font-mono-tabular">৳{paySlipTarget.netSalaryBdt.toLocaleString()}</strong>
            </p>
            <div className="space-y-3">
              <select
                value={paySlipMethod}
                onChange={(e) => setPaySlipMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="cash">Cash</option>
                <option value="bank">Bank Transfer</option>
                <option value="mfs">bKash / Nagad</option>
                <option value="cheque">Cheque</option>
              </select>
              <select
                value={paySlipAccountId || defaultAccountId}
                onChange={(e) => setPaySlipAccountId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} (Available: ৳{a.currentBalanceBdt.toLocaleString()})
                  </option>
                ))}
              </select>
              <input
                type="date"
                required
                value={paySlipDate}
                onChange={(e) => setPaySlipDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPaySlipTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Disburse Salary
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PRINTABLE RECEIPT / VOUCHER / SALARY SLIP OVERLAY */}
      {receiptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-5 print-container">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                  {madrasaName}
                </p>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">{receiptModal.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="text-slate-400 hover:text-slate-700 no-print"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Receipt / Voucher No</dt>
                <dd className="font-mono font-semibold text-slate-900">{receiptModal.receiptNo}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Date</dt>
                <dd className="font-mono-tabular text-slate-900">{receiptModal.date}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{receiptModal.partyLabel}</dt>
                <dd className="font-medium text-slate-900">{receiptModal.partyValue}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{receiptModal.categoryLabel}</dt>
                <dd className="font-medium text-slate-900">{receiptModal.categoryValue}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Payment Method</dt>
                <dd className="text-slate-800">{receiptModal.method}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Account</dt>
                <dd className="text-slate-800">{receiptModal.accountName || 'Cashbox'}</dd>
              </div>
              {receiptModal.extraLines?.map((line) => (
                <div key={line.label}>
                  <dt className="text-xs text-slate-500">{line.label}</dt>
                  <dd className="font-mono-tabular text-slate-900">{line.value}</dd>
                </div>
              ))}
            </dl>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <p className="text-xs font-bold text-emerald-800">{receiptModal.statusText}</p>
              </div>
              <div className="text-end">
                <p className="text-xs text-slate-500">Total Amount (BDT)</p>
                <p className="text-2xl font-bold font-mono-tabular text-slate-900">
                  ৳{receiptModal.amountBdt.toLocaleString()}
                </p>
              </div>
            </div>

            {receiptModal.notes && (
              <p className="text-xs text-slate-600">
                <strong>Particulars:</strong> {receiptModal.notes}
              </p>
            )}

            <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span>Generated by MadrasaOS</span>
              <span>Authorized Signature: __________________</span>
            </div>

            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print / Save PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
