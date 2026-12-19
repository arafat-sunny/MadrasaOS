import type {
  ClassRoutineSlot,
  DonationRecord,
  ExamMarkEntry,
  Examination,
  FinanceAccount,
  FinanceTransaction,
  GradingRuleBand,
  GradingScale,
  PayrollRecord,
  RoutineDay,
  StudentFeeInvoice,
} from '../types/madrasa.ts';

export const DEFAULT_QAWMI_GRADING_BANDS: GradingRuleBand[] = [
  {gradeLabel: 'Mumtaz (মুমতায)', minPercentage: 80, maxPercentage: 100, gpaPoint: 5.0, isPassing: true},
  {gradeLabel: 'Jayyid Jiddan (জায়্যিদ জিদ্দান)', minPercentage: 65, maxPercentage: 79.99, gpaPoint: 4.0, isPassing: true},
  {gradeLabel: 'Jayyid (জায়্যিদ)', minPercentage: 50, maxPercentage: 64.99, gpaPoint: 3.0, isPassing: true},
  {gradeLabel: 'Maqbul (মকবুল)', minPercentage: 33, maxPercentage: 49.99, gpaPoint: 2.0, isPassing: true},
  {gradeLabel: 'Rasib (রাসিব)', minPercentage: 0, maxPercentage: 32.99, gpaPoint: 0.0, isPassing: false},
];

export const DEFAULT_GPA_GRADING_BANDS: GradingRuleBand[] = [
  {gradeLabel: 'A+', minPercentage: 80, maxPercentage: 100, gpaPoint: 5.0, isPassing: true},
  {gradeLabel: 'A', minPercentage: 70, maxPercentage: 79.99, gpaPoint: 4.0, isPassing: true},
  {gradeLabel: 'A-', minPercentage: 60, maxPercentage: 69.99, gpaPoint: 3.5, isPassing: true},
  {gradeLabel: 'B', minPercentage: 50, maxPercentage: 59.99, gpaPoint: 3.0, isPassing: true},
  {gradeLabel: 'C', minPercentage: 40, maxPercentage: 49.99, gpaPoint: 2.0, isPassing: true},
  {gradeLabel: 'D', minPercentage: 33, maxPercentage: 39.99, gpaPoint: 1.0, isPassing: true},
  {gradeLabel: 'F', minPercentage: 0, maxPercentage: 32.99, gpaPoint: 0.0, isPassing: false},
];

export const DEFAULT_MARKS_ONLY_BANDS: GradingRuleBand[] = [
  {gradeLabel: 'Passed', minPercentage: 33, maxPercentage: 100, gpaPoint: 0, isPassing: true},
  {gradeLabel: 'Failed', minPercentage: 0, maxPercentage: 32.99, gpaPoint: 0, isPassing: false},
];

export function sanitizeIdToken(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'item';
}

export function resolveGradeBand(
  percentage: number,
  bands: GradingRuleBand[],
): GradingRuleBand {
  const ordered = [...(bands.length > 0 ? bands : DEFAULT_QAWMI_GRADING_BANDS)].sort(
    (a, b) => b.minPercentage - a.minPercentage,
  );
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percentage) ? percentage : 0));
  for (const band of ordered) {
    if (clamped >= band.minPercentage) {
      return band;
    }
  }
  return ordered[ordered.length - 1];
}

export interface ComputedSubjectResult {
  subjectId: string;
  subjectName: string;
  marksObtained: number;
  fullMarks: number;
  passMarks: number;
  percentage: number;
  gpaPoint: number;
  gradeLabel: string;
  passed: boolean;
  isAbsent: boolean;
}

export interface ComputedStudentResult {
  studentId: string;
  studentName: string;
  admissionNo: string;
  subjectResults: ComputedSubjectResult[];
  totalObtained: number;
  totalFullMarks: number;
  percentage: number;
  gpa: number;
  overallPassed: boolean;
  overallGradeLabel: string;
  meritPosition: number | null;
}

export interface SubjectExamStats {
  subjectId: string;
  subjectName: string;
  fullMarks: number;
  passMarks: number;
  appearedCount: number;
  passedCount: number;
  passRate: number;
  highestMarks: number;
  averageMarks: number;
}

export interface ExamCalculationSummary {
  totalStudents: number;
  passedCount: number;
  failedCount: number;
  passRate: number;
  highestTotal: number;
  averagePercentage: number;
}

export interface ExamCalculationOutput {
  examId: string;
  examName: string;
  jamatName: string;
  gradingScaleName: string;
  systemType: GradingScale['systemType'];
  results: ComputedStudentResult[];
  subjectStats: SubjectExamStats[];
  summary: ExamCalculationSummary;
}

export function calculateExamResults(params: {
  examination: Examination;
  gradingScale?: GradingScale;
  markEntries: ExamMarkEntry[];
}): ExamCalculationOutput {
  const {examination, gradingScale, markEntries} = params;
  const bands =
    gradingScale && gradingScale.bands.length > 0
      ? gradingScale.bands
      : DEFAULT_QAWMI_GRADING_BANDS;
  const systemType = gradingScale?.systemType ?? 'qawmi_taqdir';

  const failBand =
    [...bands].sort((a, b) => a.minPercentage - b.minPercentage).find((b) => !b.isPassing) ||
    resolveGradeBand(0, bands);

  const byStudent = new Map<
    string,
    {
      studentId: string;
      studentName: string;
      admissionNo: string;
      marksBySubject: Map<string, ExamMarkEntry>;
    }
  >();

  for (const entry of markEntries) {
    if (entry.examId && entry.examId !== examination.id) continue;
    let bucket = byStudent.get(entry.studentId);
    if (!bucket) {
      bucket = {
        studentId: entry.studentId,
        studentName: entry.studentName,
        admissionNo: entry.admissionNo,
        marksBySubject: new Map<string, ExamMarkEntry>(),
      };
      byStudent.set(entry.studentId, bucket);
    }
    bucket.marksBySubject.set(entry.subjectId, entry);
  }

  const configuredSubjects =
    examination.subjects && examination.subjects.length > 0
      ? examination.subjects
      : Array.from(
          new Map(
            markEntries.map((m) => [
              m.subjectId,
              {
                subjectId: m.subjectId,
                subjectName: m.subjectName,
                fullMarks: m.fullMarks,
                passMarks: m.passMarks,
                assessmentType: 'written' as const,
              },
            ]),
          ).values(),
        );

  const rawResults: ComputedStudentResult[] = [];

  for (const student of byStudent.values()) {
    let totalObtained = 0;
    let totalFullMarks = 0;
    let gpaSum = 0;
    let allSubjectsPassed = true;
    const subjectResults: ComputedSubjectResult[] = [];

    for (const subj of configuredSubjects) {
      const entry = student.marksBySubject.get(subj.subjectId);
      const fullMarks = Math.max(1, subj.fullMarks);
      const passMarks = Math.max(0, Math.min(fullMarks, subj.passMarks));
      const isAbsent = entry ? Boolean(entry.isAbsent) : true;
      const marksObtained = isAbsent
        ? 0
        : Math.max(0, Math.min(fullMarks, Number(entry?.marksObtained ?? 0)));
      const percentage = Number(((marksObtained / fullMarks) * 100).toFixed(2));
      const band = resolveGradeBand(percentage, bands);
      const subjectPassed = !isAbsent && marksObtained >= passMarks && band.isPassing;

      if (!subjectPassed) {
        allSubjectsPassed = false;
      }

      totalObtained += marksObtained;
      totalFullMarks += fullMarks;
      gpaSum += subjectPassed ? band.gpaPoint : 0;

      subjectResults.push({
        subjectId: subj.subjectId,
        subjectName: subj.subjectName,
        marksObtained,
        fullMarks,
        passMarks,
        percentage,
        gpaPoint: subjectPassed ? band.gpaPoint : 0,
        gradeLabel: isAbsent
          ? `Absent (${failBand.gradeLabel})`
          : subjectPassed
            ? band.gradeLabel
            : failBand.gradeLabel,
        passed: subjectPassed,
        isAbsent,
      });
    }

    const overallPct =
      totalFullMarks > 0 ? Number(((totalObtained / totalFullMarks) * 100).toFixed(2)) : 0;
    const overallBand = resolveGradeBand(overallPct, bands);
    const overallPassed = allSubjectsPassed && subjectResults.length > 0 && overallBand.isPassing;
    const avgGpa =
      subjectResults.length > 0
        ? Number((overallPassed ? gpaSum / subjectResults.length : 0).toFixed(2))
        : 0;

    rawResults.push({
      studentId: student.studentId,
      studentName: student.studentName,
      admissionNo: student.admissionNo,
      subjectResults,
      totalObtained: Number(totalObtained.toFixed(2)),
      totalFullMarks,
      percentage: overallPct,
      gpa: systemType === 'marks_only' ? 0 : avgGpa,
      overallPassed,
      overallGradeLabel: overallPassed ? overallBand.gradeLabel : failBand.gradeLabel,
      meritPosition: null,
    });
  }

  rawResults.sort((a, b) => {
    if (a.overallPassed !== b.overallPassed) return a.overallPassed ? -1 : 1;
    if (b.totalObtained !== a.totalObtained) return b.totalObtained - a.totalObtained;
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    return a.admissionNo.localeCompare(b.admissionNo);
  });

  // Assign tie-safe merit positions to passing students
  let currentRank = 0;
  let lastTotal = -1;
  let passedIdx = 0;
  for (const row of rawResults) {
    if (!row.overallPassed) {
      row.meritPosition = null;
      continue;
    }
    passedIdx += 1;
    if (row.totalObtained !== lastTotal) {
      currentRank = passedIdx;
      lastTotal = row.totalObtained;
    }
    row.meritPosition = currentRank;
  }

  const subjectStats: SubjectExamStats[] = configuredSubjects.map((subj) => {
    const entriesForSubj = rawResults
      .map((r) => r.subjectResults.find((sr) => sr.subjectId === subj.subjectId))
      .filter((sr): sr is ComputedSubjectResult => Boolean(sr && !sr.isAbsent));

    const appearedCount = entriesForSubj.length;
    const passedCount = entriesForSubj.filter((e) => e.passed).length;
    const highestMarks =
      appearedCount > 0 ? Math.max(...entriesForSubj.map((e) => e.marksObtained)) : 0;
    const averageMarks =
      appearedCount > 0
        ? Number(
            (
              entriesForSubj.reduce((acc, e) => acc + e.marksObtained, 0) / appearedCount
            ).toFixed(2),
          )
        : 0;
    const passRate =
      appearedCount > 0 ? Number(((passedCount / appearedCount) * 100).toFixed(1)) : 0;

    return {
      subjectId: subj.subjectId,
      subjectName: subj.subjectName,
      fullMarks: subj.fullMarks,
      passMarks: subj.passMarks,
      appearedCount,
      passedCount,
      passRate,
      highestMarks,
      averageMarks,
    };
  });

  const totalStudents = rawResults.length;
  const passedCount = rawResults.filter((r) => r.overallPassed).length;
  const failedCount = totalStudents - passedCount;
  const highestTotal =
    totalStudents > 0 ? Math.max(...rawResults.map((r) => r.totalObtained)) : 0;
  const averagePercentage =
    totalStudents > 0
      ? Number(
          (
            rawResults.reduce((acc, r) => acc + r.percentage, 0) / totalStudents
          ).toFixed(2),
        )
      : 0;

  return {
    examId: examination.id,
    examName: examination.name,
    jamatName: examination.jamatName,
    gradingScaleName: gradingScale?.name ?? 'Qawmi Standard Taqdir',
    systemType,
    results: rawResults,
    subjectStats,
    summary: {
      totalStudents,
      passedCount,
      failedCount,
      passRate:
        totalStudents > 0 ? Number(((passedCount / totalStudents) * 100).toFixed(1)) : 0,
      highestTotal,
      averagePercentage,
    },
  };
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export interface RoutineConflictItem {
  type: 'teacher' | 'room' | 'class_section' | 'invalid_time';
  conflictingSlotId?: string;
  message: string;
}

export function detectRoutineConflict(params: {
  candidate: {
    id?: string;
    classId: string;
    sectionId?: string;
    teacherId: string;
    dayOfWeek: RoutineDay;
    startTime: string;
    endTime: string;
    roomNo?: string;
  };
  existingSlots: ClassRoutineSlot[];
}): {hasConflict: boolean; conflicts: RoutineConflictItem[]} {
  const {candidate, existingSlots} = params;
  const startA = parseTimeToMinutes(candidate.startTime);
  const endA = parseTimeToMinutes(candidate.endTime);

  if (startA === null || endA === null || endA <= startA) {
    return {
      hasConflict: true,
      conflicts: [
        {
          type: 'invalid_time',
          message: 'End time must be strictly after start time in HH:MM format.',
        },
      ],
    };
  }

  const conflicts: RoutineConflictItem[] = [];
  const candRoom = (candidate.roomNo || '').trim().toLowerCase();
  const candSection = (candidate.sectionId || '').trim();

  for (const slot of existingSlots) {
    if (!slot.isActive) continue;
    if (candidate.id && slot.id === candidate.id) continue;
    if (slot.dayOfWeek !== candidate.dayOfWeek) continue;

    const startB = parseTimeToMinutes(slot.startTime);
    const endB = parseTimeToMinutes(slot.endTime);
    if (startB === null || endB === null) continue;

    const overlaps = startA < endB && startB < endA;
    if (!overlaps) continue;

    if (slot.teacherId === candidate.teacherId) {
      conflicts.push({
        type: 'teacher',
        conflictingSlotId: slot.id,
        message: `Teacher ${slot.teacherName} is already scheduled in ${slot.jamatName} (${slot.startTime}-${slot.endTime}).`,
      });
    }

    const slotRoom = (slot.roomNo || '').trim().toLowerCase();
    if (candRoom && slotRoom && candRoom === slotRoom) {
      conflicts.push({
        type: 'room',
        conflictingSlotId: slot.id,
        message: `Room ${slot.roomNo} is occupied by ${slot.jamatName} (${slot.startTime}-${slot.endTime}).`,
      });
    }

    const slotSection = (slot.sectionId || '').trim();
    if (slot.classId === candidate.classId && (!candSection || !slotSection || candSection === slotSection)) {
      conflicts.push({
        type: 'class_section',
        conflictingSlotId: slot.id,
        message: `${slot.jamatName}${slot.sectionName ? ` (${slot.sectionName})` : ''} already has ${slot.subjectName} at ${slot.startTime}-${slot.endTime}.`,
      });
    }
  }

  return {
    hasConflict: conflicts.length > 0,
    conflicts,
  };
}

// ============================================================================
// Financial Management Summary & Validation (Stage 5)
// ============================================================================
export interface MonthlyCashflowPoint {
  month: string; // YYYY-MM
  incomeBdt: number;
  expenseBdt: number;
  netBdt: number;
}

export interface CategoryAmountPoint {
  category: string;
  amountBdt: number;
  count: number;
}

export interface FinancialSummaryOutput {
  totalIncomeBdt: number;
  totalExpenseBdt: number;
  pendingExpenseBdt: number;
  netSurplusBdt: number;
  totalAccountBalanceBdt: number;
  totalFeesBilledBdt: number;
  totalFeesCollectedBdt: number;
  outstandingDuesBdt: number;
  totalDonationsBdt: number;
  totalPayrollPaidBdt: number;
  totalPayrollUnpaidBdt: number;
  activeIncomeCount: number;
  activeExpenseCount: number;
  pendingApprovalCount: number;
  reversedCount: number;
  monthlyBreakdown: MonthlyCashflowPoint[];
  incomeByCategory: CategoryAmountPoint[];
  expenseByCategory: CategoryAmountPoint[];
}

export function computeFinancialSummary(params: {
  transactions: FinanceTransaction[];
  accounts?: FinanceAccount[];
  invoices?: StudentFeeInvoice[];
  donations?: DonationRecord[];
  payrollRecords?: PayrollRecord[];
  fromDate?: string;
  toDate?: string;
}): FinancialSummaryOutput {
  const fromDate = (params.fromDate || '').trim();
  const toDate = (params.toDate || '').trim();
  const inRange = (dateStr?: string) => {
    const d = (dateStr || '').trim();
    if (!d) return !fromDate && !toDate;
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  let totalIncomeBdt = 0;
  let totalExpenseBdt = 0;
  let pendingExpenseBdt = 0;
  let activeIncomeCount = 0;
  let activeExpenseCount = 0;
  let pendingApprovalCount = 0;
  let reversedCount = 0;

  const monthlyMap = new Map<string, {incomeBdt: number; expenseBdt: number}>();
  const incomeCatMap = new Map<string, {amountBdt: number; count: number}>();
  const expenseCatMap = new Map<string, {amountBdt: number; count: number}>();

  for (const tx of params.transactions) {
    if (!inRange(tx.txDate)) continue;
    if (tx.isReversed) {
      reversedCount += 1;
      continue;
    }
    if (tx.reversalOfTxId) {
      // Compensating adjustment entry pairs with its isReversed original so gross reports remain uninflated
      continue;
    }
    if (tx.approvalStatus === 'rejected') {
      continue;
    }
    const amt = Math.max(0, Number(tx.amountBdt) || 0);
    const monthKey = (tx.txDate || '').slice(0, 7) || 'Unknown';

    if (tx.txType === 'income') {
      totalIncomeBdt += amt;
      activeIncomeCount += 1;
      const m = monthlyMap.get(monthKey) ?? {incomeBdt: 0, expenseBdt: 0};
      m.incomeBdt += amt;
      monthlyMap.set(monthKey, m);
      const c = incomeCatMap.get(tx.category) ?? {amountBdt: 0, count: 0};
      c.amountBdt += amt;
      c.count += 1;
      incomeCatMap.set(tx.category, c);
    } else if (tx.txType === 'expense') {
      if (tx.approvalStatus === 'pending') {
        pendingExpenseBdt += amt;
        pendingApprovalCount += 1;
        continue;
      }
      totalExpenseBdt += amt;
      activeExpenseCount += 1;
      const m = monthlyMap.get(monthKey) ?? {incomeBdt: 0, expenseBdt: 0};
      m.expenseBdt += amt;
      monthlyMap.set(monthKey, m);
      const c = expenseCatMap.get(tx.category) ?? {amountBdt: 0, count: 0};
      c.amountBdt += amt;
      c.count += 1;
      expenseCatMap.set(tx.category, c);
    }
  }

  let totalAccountBalanceBdt = 0;
  for (const acc of params.accounts ?? []) {
    if (acc.isActive !== false) {
      totalAccountBalanceBdt += Number(acc.currentBalanceBdt) || 0;
    }
  }

  let totalFeesBilledBdt = 0;
  let totalFeesCollectedBdt = 0;
  let outstandingDuesBdt = 0;
  for (const inv of params.invoices ?? []) {
    if (!inRange(inv.dueDate)) continue;
    if (inv.status === 'waived') continue;
    totalFeesBilledBdt += Math.max(0, Number(inv.amountDueBdt) || 0);
    totalFeesCollectedBdt += Math.max(0, Number(inv.paidAmountBdt) || 0);
    outstandingDuesBdt += Math.max(0, Number(inv.balanceDueBdt) || 0);
  }

  let totalDonationsBdt = 0;
  for (const don of params.donations ?? []) {
    if (!inRange(don.donationDate) || don.isReversed) continue;
    totalDonationsBdt += Math.max(0, Number(don.amountBdt) || 0);
  }

  let totalPayrollPaidBdt = 0;
  let totalPayrollUnpaidBdt = 0;
  for (const pay of params.payrollRecords ?? []) {
    const payDate = pay.paidDate || `${pay.salaryMonth}-01`;
    if (!inRange(payDate)) continue;
    const net = Math.max(0, Number(pay.netSalaryBdt) || 0);
    if (pay.status === 'paid') {
      totalPayrollPaidBdt += net;
    } else {
      totalPayrollUnpaidBdt += net;
    }
  }

  const monthlyBreakdown: MonthlyCashflowPoint[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      incomeBdt: Number(v.incomeBdt.toFixed(2)),
      expenseBdt: Number(v.expenseBdt.toFixed(2)),
      netBdt: Number((v.incomeBdt - v.expenseBdt).toFixed(2)),
    }));

  const incomeByCategory: CategoryAmountPoint[] = Array.from(incomeCatMap.entries())
    .map(([category, v]) => ({category, amountBdt: Number(v.amountBdt.toFixed(2)), count: v.count}))
    .sort((a, b) => b.amountBdt - a.amountBdt);

  const expenseByCategory: CategoryAmountPoint[] = Array.from(expenseCatMap.entries())
    .map(([category, v]) => ({category, amountBdt: Number(v.amountBdt.toFixed(2)), count: v.count}))
    .sort((a, b) => b.amountBdt - a.amountBdt);

  return {
    totalIncomeBdt: Number(totalIncomeBdt.toFixed(2)),
    totalExpenseBdt: Number(totalExpenseBdt.toFixed(2)),
    pendingExpenseBdt: Number(pendingExpenseBdt.toFixed(2)),
    netSurplusBdt: Number((totalIncomeBdt - totalExpenseBdt).toFixed(2)),
    totalAccountBalanceBdt: Number(totalAccountBalanceBdt.toFixed(2)),
    totalFeesBilledBdt: Number(totalFeesBilledBdt.toFixed(2)),
    totalFeesCollectedBdt: Number(totalFeesCollectedBdt.toFixed(2)),
    outstandingDuesBdt: Number(outstandingDuesBdt.toFixed(2)),
    totalDonationsBdt: Number(totalDonationsBdt.toFixed(2)),
    totalPayrollPaidBdt: Number(totalPayrollPaidBdt.toFixed(2)),
    totalPayrollUnpaidBdt: Number(totalPayrollUnpaidBdt.toFixed(2)),
    activeIncomeCount,
    activeExpenseCount,
    pendingApprovalCount,
    reversedCount,
    monthlyBreakdown,
    incomeByCategory,
    expenseByCategory,
  };
}

export type FinanceOperationKind =
  | 'income'
  | 'expense'
  | 'transfer'
  | 'fee_payment'
  | 'donation'
  | 'payroll_payment'
  | 'reversal';

export function validateFinanceOperation(params: {
  operation: FinanceOperationKind;
  amountBdt: number;
  category?: string;
  fromAccountId?: string;
  toAccountId?: string;
  fromAccountBalance?: number;
  targetInvoice?: Pick<StudentFeeInvoice, 'status' | 'balanceDueBdt'>;
  targetTransaction?: Pick<FinanceTransaction, 'isReversed' | 'reversalOfTxId' | 'approvalStatus'>;
  targetPayroll?: Pick<PayrollRecord, 'status' | 'netSalaryBdt'>;
  reversalReason?: string;
}): {valid: boolean; error?: string} {
  const amt = Number(params.amountBdt);
  if (!Number.isFinite(amt) || amt <= 0) {
    return {valid: false, error: 'Transaction amount must be greater than zero (BDT).'};
  }

  if (
    (params.operation === 'income' || params.operation === 'expense') &&
    (!params.category || !params.category.trim())
  ) {
    return {valid: false, error: 'A valid category is required for income or expense entries.'};
  }

  if (params.operation === 'transfer') {
    if (!params.fromAccountId || !params.toAccountId) {
      return {valid: false, error: 'Both source and destination accounts are required.'};
    }
    if (params.fromAccountId === params.toAccountId) {
      return {valid: false, error: 'Source and destination accounts must be different.'};
    }
    if (
      typeof params.fromAccountBalance === 'number' &&
      amt > params.fromAccountBalance
    ) {
      return {
        valid: false,
        error: `Insufficient funds in source account (Available: ৳${params.fromAccountBalance}).`,
      };
    }
  }

  if (params.operation === 'fee_payment') {
    if (!params.targetInvoice) {
      return {valid: false, error: 'Target student fee invoice is required.'};
    }
    if (params.targetInvoice.status === 'paid' || params.targetInvoice.status === 'waived') {
      return {valid: false, error: `Cannot collect payment for a ${params.targetInvoice.status} invoice.`};
    }
    if (amt > Number(params.targetInvoice.balanceDueBdt) + 0.001) {
      return {
        valid: false,
        error: `Payment ৳${amt} exceeds remaining due balance ৳${params.targetInvoice.balanceDueBdt}.`,
      };
    }
  }

  if (params.operation === 'payroll_payment') {
    if (!params.targetPayroll) {
      return {valid: false, error: 'Target payroll slip is required.'};
    }
    if (params.targetPayroll.status === 'paid') {
      return {valid: false, error: 'This monthly salary slip has already been paid.'};
    }
    if (
      typeof params.fromAccountBalance === 'number' &&
      amt > params.fromAccountBalance
    ) {
      return {
        valid: false,
        error: `Insufficient funds in selected account (Available: ৳${params.fromAccountBalance}).`,
      };
    }
  }

  if (params.operation === 'reversal') {
    if (!params.targetTransaction) {
      return {valid: false, error: 'Original transaction is required for reversal.'};
    }
    if (params.targetTransaction.isReversed) {
      return {valid: false, error: 'This voucher has already been reversed.'};
    }
    if (params.targetTransaction.reversalOfTxId) {
      return {valid: false, error: 'A compensating reversal entry cannot be reversed again.'};
    }
    if (!params.reversalReason || params.reversalReason.trim().length < 3) {
      return {valid: false, error: 'Please enter a brief audit reason for reversing this voucher.'};
    }
  }

  return {valid: true};
}

