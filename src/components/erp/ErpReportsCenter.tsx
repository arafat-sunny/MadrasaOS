import React, {useMemo, useState} from 'react';
import {
  Banknote,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  Coins,
  Download,
  FileSpreadsheet,
  GraduationCap,
  HandHeart,
  Printer,
  Receipt,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {calculateExamResults} from '../../lib/erpMath.ts';
import {downloadCsv} from '../UIPrimitives.tsx';
import type {
  AcademicYear,
  AdmissionApplication,
  Department,
  DonationRecord,
  ExamMarkEntry,
  Examination,
  FeePayment,
  FinanceTransaction,
  GradingScale,
  JamatClass,
  PayrollRecord,
  Student,
  StudentAttendance,
  StudentFeeInvoice,
  Teacher,
} from '../../types/madrasa.ts';

type ReportId =
  | 'students'
  | 'teachers'
  | 'class_wise'
  | 'attendance'
  | 'exam_results'
  | 'admissions'
  | 'fee_collection'
  | 'outstanding_dues'
  | 'income'
  | 'expense'
  | 'donations'
  | 'payroll';

interface ErpReportsCenterProps {
  tenantSlug: string;
  madrasaName: string;
  canExport: boolean;
  canViewFinance: boolean;
  canViewSalary: boolean;
  students: Student[];
  teachers: Teacher[];
  departments: Department[];
  classes: JamatClass[];
  academicYears: AcademicYear[];
  studentAttendance: StudentAttendance[];
  examinations: Examination[];
  examMarks: ExamMarkEntry[];
  gradingScales: GradingScale[];
  admissions: AdmissionApplication[];
  finance: FinanceTransaction[];
  studentFees: StudentFeeInvoice[];
  feePayments: FeePayment[];
  donations: DonationRecord[];
  payrollRecords: PayrollRecord[];
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const ErpReportsCenter: React.FC<ErpReportsCenterProps> = ({
  tenantSlug,
  madrasaName,
  canExport,
  canViewFinance,
  canViewSalary,
  students,
  teachers,
  departments,
  classes,
  academicYears,
  studentAttendance,
  examinations,
  examMarks,
  gradingScales,
  admissions,
  finance,
  studentFees,
  feePayments,
  donations,
  payrollRecords,
  onNotify,
}) => {
  const [selectedReport, setSelectedReport] = useState<ReportId>('students');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [academicYearFilter, setAcademicYearFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const inDateRange = (dateStr?: string) => {
    const d = (dateStr || '').trim();
    if (!fromDate && !toDate) return true;
    if (!d) return false;
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  const reportDefinitions: Array<{
    id: ReportId;
    title: string;
    category: 'Academic' | 'Financial';
    icon: React.FC<{className?: string}>;
    visible: boolean;
  }> = [
    {id: 'students', title: '1. Student List Report', category: 'Academic', icon: GraduationCap, visible: true},
    {id: 'teachers', title: '2. Teacher & Staff List', category: 'Academic', icon: Users, visible: true},
    {id: 'class_wise', title: '3. Class-wise Student Report', category: 'Academic', icon: BookOpen, visible: true},
    {id: 'attendance', title: '4. Attendance Report', category: 'Academic', icon: CalendarCheck, visible: true},
    {id: 'exam_results', title: '5. Exam Result Report', category: 'Academic', icon: ClipboardCheck, visible: true},
    {id: 'admissions', title: '6. Admission Report', category: 'Academic', icon: UserPlus, visible: true},
    {id: 'fee_collection', title: '7. Fee Collection Report', category: 'Financial', icon: Banknote, visible: canViewFinance},
    {id: 'outstanding_dues', title: '8. Outstanding Dues Report', category: 'Financial', icon: FileSpreadsheet, visible: canViewFinance},
    {id: 'income', title: '9. Income Report', category: 'Financial', icon: Coins, visible: canViewFinance},
    {id: 'expense', title: '10. Expense Report', category: 'Financial', icon: Receipt, visible: canViewFinance},
    {id: 'donations', title: '11. Donation Report', category: 'Financial', icon: HandHeart, visible: canViewFinance},
    {id: 'payroll', title: '12. Payroll Report', category: 'Financial', icon: UserCheck, visible: canViewFinance && canViewSalary},
  ];

  const reportData = useMemo((): {
    title: string;
    filename: string;
    headers: string[];
    rows: (string | number)[][];
    summaryLine: string;
  } => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch = (...parts: Array<string | number | undefined>) =>
      !q || parts.some((p) => String(p ?? '').toLowerCase().includes(q));

    switch (selectedReport) {
      case 'students': {
        const filtered = students.filter(
          (s) =>
            (academicYearFilter === 'all' || s.academicYearId === academicYearFilter) &&
            (classFilter === 'all' || s.jamatName === classFilter) &&
            inDateRange(s.admissionDate) &&
            matchesSearch(s.admissionNo, s.fullName, s.guardianName, s.jamatName, s.presentAddress),
        );
        return {
          title: 'Student Directory Report',
          filename: `${tenantSlug}-report-students.csv`,
          headers: ['AdmNo', 'Name', 'FatherName', 'Guardian', 'Phone', 'Department', 'Jamat', 'Residency', 'Status'],
          rows: filtered.map((s) => [
            s.admissionNo,
            s.fullName,
            s.fatherName || '',
            s.guardianName,
            s.guardianPhone || '',
            s.departmentName,
            s.jamatName,
            s.residentialType,
            s.status,
          ]),
          summaryLine: `${filtered.length} student(s) matched across ${departments.length} department(s).`,
        };
      }

      case 'teachers': {
        const filtered = teachers.filter(
          (t) =>
            inDateRange(t.joiningDate) &&
            matchesSearch(t.employeeCode, t.fullName, t.designation, t.departmentName),
        );
        return {
          title: 'Teacher & Staff Directory Report',
          filename: `${tenantSlug}-report-teachers.csv`,
          headers: canViewSalary
            ? ['Code', 'Name', 'Type', 'Designation', 'Department', 'Phone', 'MonthlySalaryBDT', 'Status']
            : ['Code', 'Name', 'Type', 'Designation', 'Department', 'Phone', 'Status'],
          rows: filtered.map((t) =>
            canViewSalary
              ? [t.employeeCode, t.fullName, t.staffType || 'teacher', t.designation, t.departmentName, t.phone || '', t.monthlySalaryBdt, t.status]
              : [t.employeeCode, t.fullName, t.staffType || 'teacher', t.designation, t.departmentName, t.phone || '', t.status],
          ),
          summaryLine: `${filtered.length} staff member(s)${canViewSalary ? '' : ' (salary columns masked by RBAC)'}.`,
        };
      }

      case 'class_wise': {
        const grouped = new Map<string, {total: number; active: number; residential: number; lillah: number}>();
        for (const s of students) {
          if (academicYearFilter !== 'all' && s.academicYearId !== academicYearFilter) continue;
          if (classFilter !== 'all' && s.jamatName !== classFilter) continue;
          const cur = grouped.get(s.jamatName) ?? {total: 0, active: 0, residential: 0, lillah: 0};
          cur.total += 1;
          if (s.status === 'active') cur.active += 1;
          if (s.residentialType === 'residential') cur.residential += 1;
          if (s.residentialType === 'lillah') cur.lillah += 1;
          grouped.set(s.jamatName, cur);
        }
        const rows = Array.from(grouped.entries())
          .filter(([name]) => matchesSearch(name))
          .map(([name, c]) => [name, c.total, c.active, c.residential, c.lillah]);
        return {
          title: 'Class-wise / Jamat Enrollment Report',
          filename: `${tenantSlug}-report-class-wise.csv`,
          headers: ['Jamat / Class', 'TotalStudents', 'ActiveStudents', 'Residential', 'Lillah'],
          rows,
          summaryLine: `${rows.length} Jamat(s) summarized across ${classes.length} configured class(es).`,
        };
      }

      case 'attendance': {
        const filtered = studentAttendance.filter(
          (a) =>
            (academicYearFilter === 'all' || a.academicYearId === academicYearFilter) &&
            (classFilter === 'all' || a.jamatName === classFilter) &&
            inDateRange(a.date) &&
            matchesSearch(a.admissionNo, a.studentName, a.jamatName, a.status),
        );
        const present = filtered.filter((a) => a.status === 'present').length;
        return {
          title: 'Student Attendance Report',
          filename: `${tenantSlug}-report-attendance.csv`,
          headers: ['Date', 'AdmNo', 'StudentName', 'Jamat', 'Section', 'Status', 'Remarks'],
          rows: filtered.map((a) => [a.date, a.admissionNo, a.studentName, a.jamatName, a.sectionName || '', a.status, a.remarks || '']),
          summaryLine: `${filtered.length} attendance record(s) (${present} present).`,
        };
      }

      case 'exam_results': {
        const matchingExams = examinations.filter(
          (ex) =>
            (academicYearFilter === 'all' || ex.academicYearId === academicYearFilter) &&
            (classFilter === 'all' || ex.jamatName === classFilter) &&
            inDateRange(ex.examDate),
        );
        const rows: (string | number)[][] = [];
        for (const ex of matchingExams) {
          const scale = gradingScales.find((g) => g.id === ex.gradingScaleId);
          const marksForExam = examMarks.filter((m) => m.examId === ex.id);
          const out = calculateExamResults({examination: ex, gradingScale: scale, markEntries: marksForExam});
          for (const res of out.results) {
            if (!matchesSearch(ex.name, ex.jamatName, res.studentName, res.admissionNo, res.overallGradeLabel)) continue;
            rows.push([
              ex.name,
              ex.jamatName,
              res.admissionNo,
              res.studentName,
              res.totalObtained,
              res.totalFullMarks,
              `${res.percentage}%`,
              res.gpa,
              res.overallGradeLabel,
              res.meritPosition ?? '—',
            ]);
          }
        }
        return {
          title: 'Examination Result & Merit Report',
          filename: `${tenantSlug}-report-exam-results.csv`,
          headers: ['Exam', 'Jamat', 'AdmNo', 'Student', 'Obtained', 'FullMarks', 'Percentage', 'GPA', 'Taqdir/Grade', 'MeritRank'],
          rows,
          summaryLine: `${rows.length} student result(s) compiled across ${matchingExams.length} examination(s).`,
        };
      }

      case 'admissions': {
        const filtered = admissions.filter(
          (a) =>
            (classFilter === 'all' || a.desiredJamatName === classFilter) &&
            matchesSearch(a.applicationNo, a.applicantNameEn, a.fatherName, a.desiredJamatName, a.status),
        );
        return {
          title: 'Admission Applications Report',
          filename: `${tenantSlug}-report-admissions.csv`,
          headers: ['AppNo', 'Applicant', 'FatherName', 'GuardianPhone', 'DesiredDept', 'DesiredJamat', 'Residency', 'Status'],
          rows: filtered.map((a) => [
            a.applicationNo,
            a.applicantNameEn,
            a.fatherName,
            a.guardianPhone,
            a.desiredDepartmentName,
            a.desiredJamatName,
            a.residentialType,
            a.status,
          ]),
          summaryLine: `${filtered.length} admission application(s) (${filtered.filter((a) => a.status === 'approved').length} approved).`,
        };
      }

      case 'fee_collection': {
        const filtered = feePayments.filter(
          (p) =>
            !p.isReversed &&
            (classFilter === 'all' || p.jamatName === classFilter) &&
            inDateRange(p.paymentDate) &&
            matchesSearch(p.receiptNo, p.studentName, p.admissionNo, p.feeName, p.accountName),
        );
        const total = filtered.reduce((a, b) => a + b.amountBdt, 0);
        return {
          title: 'Fee Collection Report',
          filename: `${tenantSlug}-report-fee-collection.csv`,
          headers: ['ReceiptNo', 'Date', 'AdmNo', 'Student', 'Jamat', 'FeeTitle', 'Method', 'Account', 'AmountBDT'],
          rows: filtered.map((p) => [
            p.receiptNo,
            p.paymentDate,
            p.admissionNo,
            p.studentName,
            p.jamatName,
            p.feeName,
            p.paymentMethod,
            p.accountName || '',
            p.amountBdt,
          ]),
          summaryLine: `Total collected: ৳${total.toLocaleString()} across ${filtered.length} receipt(s).`,
        };
      }

      case 'outstanding_dues': {
        const filtered = studentFees.filter(
          (i) =>
            (i.status === 'unpaid' || i.status === 'partial') &&
            i.balanceDueBdt > 0 &&
            (classFilter === 'all' || i.jamatName === classFilter) &&
            inDateRange(i.dueDate) &&
            matchesSearch(i.invoiceNo, i.studentName, i.admissionNo, i.feeName),
        );
        const totalDue = filtered.reduce((a, b) => a + b.balanceDueBdt, 0);
        return {
          title: 'Outstanding Student Dues Report',
          filename: `${tenantSlug}-report-outstanding-dues.csv`,
          headers: ['InvoiceNo', 'DueDate', 'AdmNo', 'Student', 'Jamat', 'FeeTitle', 'BilledBDT', 'PaidBDT', 'BalanceDueBDT', 'Status'],
          rows: filtered.map((i) => [
            i.invoiceNo,
            i.dueDate,
            i.admissionNo,
            i.studentName,
            i.jamatName,
            i.feeName,
            i.amountDueBdt,
            i.paidAmountBdt,
            i.balanceDueBdt,
            i.status,
          ]),
          summaryLine: `Total outstanding due: ৳${totalDue.toLocaleString()} across ${filtered.length} invoice(s).`,
        };
      }

      case 'income': {
        const filtered = finance.filter(
          (tx) =>
            tx.txType === 'income' &&
            !tx.isReversed &&
            !tx.reversalOfTxId &&
            tx.approvalStatus !== 'rejected' &&
            inDateRange(tx.txDate) &&
            matchesSearch(tx.voucherNo, tx.category, tx.description, tx.accountName, tx.studentName),
        );
        const total = filtered.reduce((a, b) => a + b.amountBdt, 0);
        return {
          title: 'Institutional Income Report',
          filename: `${tenantSlug}-report-income.csv`,
          headers: ['VoucherNo', 'Date', 'Category', 'Method', 'Account', 'AmountBDT', 'Particulars'],
          rows: filtered.map((tx) => [
            tx.voucherNo,
            tx.txDate,
            tx.category,
            tx.paymentMethod || 'cash',
            tx.accountName || '',
            tx.amountBdt,
            tx.description || '',
          ]),
          summaryLine: `Gross active income: ৳${total.toLocaleString()} (${filtered.length} voucher(s)).`,
        };
      }

      case 'expense': {
        const filtered = finance.filter(
          (tx) =>
            tx.txType === 'expense' &&
            !tx.isReversed &&
            !tx.reversalOfTxId &&
            tx.approvalStatus === 'approved' &&
            inDateRange(tx.txDate) &&
            matchesSearch(tx.voucherNo, tx.category, tx.description, tx.accountName),
        );
        const total = filtered.reduce((a, b) => a + b.amountBdt, 0);
        return {
          title: 'Approved Expense Report',
          filename: `${tenantSlug}-report-expense.csv`,
          headers: ['VoucherNo', 'Date', 'Category', 'Method', 'Account', 'AmountBDT', 'Particulars'],
          rows: filtered.map((tx) => [
            tx.voucherNo,
            tx.txDate,
            tx.category,
            tx.paymentMethod || 'cash',
            tx.accountName || '',
            tx.amountBdt,
            tx.description || '',
          ]),
          summaryLine: `Total approved expenses: ৳${total.toLocaleString()} (${filtered.length} voucher(s)).`,
        };
      }

      case 'donations': {
        const filtered = donations.filter(
          (d) =>
            !d.isReversed &&
            inDateRange(d.donationDate) &&
            matchesSearch(d.receiptNo, d.donorName, d.category, d.accountName, d.notes),
        );
        const total = filtered.reduce((a, b) => a + b.amountBdt, 0);
        return {
          title: 'Donations & Lillah/Zakat Report',
          filename: `${tenantSlug}-report-donations.csv`,
          headers: ['ReceiptNo', 'Date', 'Donor', 'Category', 'Method', 'Account', 'AmountBDT', 'Notes'],
          rows: filtered.map((d) => [
            d.receiptNo,
            d.donationDate,
            d.donorName,
            d.category,
            d.paymentMethod,
            d.accountName || '',
            d.amountBdt,
            d.notes || '',
          ]),
          summaryLine: `Total verified donations: ৳${total.toLocaleString()} across ${filtered.length} receipt(s).`,
        };
      }

      case 'payroll': {
        const filtered = payrollRecords.filter(
          (p) =>
            inDateRange(p.paidDate || `${p.salaryMonth}-01`) &&
            matchesSearch(p.slipNo, p.staffName, p.employeeCode, p.salaryMonth, p.status),
        );
        const totalPaid = filtered.filter((p) => p.status === 'paid').reduce((a, b) => a + b.netSalaryBdt, 0);
        return {
          title: 'Staff Payroll & Disbursement Report',
          filename: `${tenantSlug}-report-payroll.csv`,
          headers: ['SlipNo', 'Month', 'Code', 'StaffName', 'Designation', 'BaseBDT', 'AllowancesBDT', 'DeductionsBDT', 'NetBDT', 'Status', 'PaidDate'],
          rows: filtered.map((p) => [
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
          summaryLine: `Disbursed payroll: ৳${totalPaid.toLocaleString()} (${filtered.length} slip(s)).`,
        };
      }
    }
  }, [
    selectedReport,
    students,
    teachers,
    departments.length,
    classes.length,
    studentAttendance,
    examinations,
    examMarks,
    gradingScales,
    admissions,
    finance,
    studentFees,
    feePayments,
    donations,
    payrollRecords,
    academicYearFilter,
    classFilter,
    fromDate,
    toDate,
    searchQuery,
    canViewSalary,
    tenantSlug,
  ]);

  const handleExport = () => {
    if (!canExport) {
      onNotify('error', 'Export permission (reports.export) is required.');
      return;
    }
    downloadCsv(reportData.filename, reportData.headers, reportData.rows);
    onNotify('success', `Exported ${reportData.filename}`);
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Centralized Reports & Export Center (12 Reports)
          </h2>
          <p className="text-xs text-slate-500">
            Filter by Date Range, Academic Year, or Jamat/Class, preview live data, export CSV, or Print / Save PDF.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {/* Report Selector Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 no-print">
        {reportDefinitions
          .filter((r) => r.visible)
          .map((rep) => {
            const Icon = rep.icon;
            const active = selectedReport === rep.id;
            return (
              <button
                key={rep.id}
                type="button"
                onClick={() => setSelectedReport(rep.id)}
                className={`rounded-xl border p-3.5 text-start transition-colors ${
                  active
                    ? 'border-emerald-800 bg-emerald-50/70 text-emerald-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Icon className={`h-4 w-4 ${active ? 'text-emerald-800' : 'text-slate-500'}`} />
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    {rep.category}
                  </span>
                </div>
                <p className="mt-2 text-xs font-semibold leading-snug">{rep.title}</p>
              </button>
            );
          })}
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 no-print">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            placeholder="Search rows..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-lg border border-slate-300 ps-8 pe-3 py-1.5 text-xs"
          />
        </div>
        <select
          value={academicYearFilter}
          onChange={(e) => setAcademicYearFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="all">All Academic Years</option>
          {academicYears.map((y) => (
            <option key={y.id} value={y.id}>
              {y.name}
            </option>
          ))}
        </select>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="all">All Jamats / Classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.nameEn}>
              {c.nameEn}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          aria-label="From date"
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums"
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          aria-label="To date"
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums"
        />
      </div>

      {/* Printable Preview Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden print-container">
        <div className="border-b border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
              {madrasaName}
            </p>
            <h3 className="text-base font-bold text-slate-900">{reportData.title}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{reportData.summaryLine}</p>
          </div>
          <span className="text-xs font-mono-tabular text-slate-500">
            Rows: {reportData.rows.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          {reportData.rows.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              No records found matching the selected report filters.
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  {reportData.headers.map((h) => (
                    <th key={h} className="px-4 py-2.5 text-start font-semibold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportData.rows.slice(0, 120).map((row, idx) => (
                  <tr key={idx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-4 py-2.5 whitespace-nowrap tabular-nums text-slate-700">
                        {typeof cell === 'number' ? cell.toLocaleString() : cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {reportData.rows.length > 120 && (
            <p className="px-5 py-3 text-xs text-slate-500 border-t border-slate-100">
              Showing first 120 rows in preview. Export CSV to download all {reportData.rows.length} rows.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
