import React, {useMemo} from 'react';
import {
  Activity,
  Banknote,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  Clock,
  Coins,
  FileText,
  GraduationCap,
  Megaphone,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {computeFinancialSummary} from '../../lib/erpMath.ts';
import type {
  AcademicYear,
  AdmissionApplication,
  AuditLog,
  ClassRoutineSlot,
  CmsPost,
  Department,
  DonationRecord,
  Examination,
  FinanceAccount,
  FinanceTransaction,
  JamatClass,
  PayrollRecord,
  RoleKey,
  Student,
  StudentAttendance,
  StudentFeeInvoice,
  Subject,
  Teacher,
  Tenant,
  TenantMembership,
} from '../../types/madrasa.ts';

interface RoleDashboardsProps {
  tenant: Tenant;
  membership: TenantMembership | null;
  userEmail: string;
  canViewFinance: boolean;
  canViewSalary: boolean;
  departments: Department[];
  classes: JamatClass[];
  academicYears: AcademicYear[];
  subjects: Subject[];
  students: Student[];
  teachers: Teacher[];
  studentAttendance: StudentAttendance[];
  examinations: Examination[];
  routines: ClassRoutineSlot[];
  admissions: AdmissionApplication[];
  cmsPosts: CmsPost[];
  auditLogs: AuditLog[];
  finance: FinanceTransaction[];
  accounts: FinanceAccount[];
  studentFees: StudentFeeInvoice[];
  donations: DonationRecord[];
  payrollRecords: PayrollRecord[];
  onNavigateTab: (tab: string) => void;
}

const WEEKDAY_MAP = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  null, // Friday (Jumu'ah holiday)
  'saturday',
] as const;

export const RoleDashboards: React.FC<RoleDashboardsProps> = ({
  tenant,
  membership,
  userEmail,
  canViewFinance,
  canViewSalary,
  departments,
  classes,
  academicYears,
  subjects,
  students,
  teachers,
  studentAttendance,
  examinations,
  routines,
  admissions,
  cmsPosts,
  auditLogs,
  finance,
  accounts,
  studentFees,
  donations,
  payrollRecords,
  onNavigateTab,
}) => {
  const roleKey: RoleKey = membership?.roleKey ?? 'student';
  const todayStr = new Date().toISOString().split('T')[0];
  const currentMonth = todayStr.slice(0, 7);
  const todayRoutineDay = WEEKDAY_MAP[new Date().getDay()];

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'active'),
    [students],
  );
  const ustads = useMemo(
    () => teachers.filter((t) => t.status === 'active' && (t.staffType || 'teacher') === 'teacher'),
    [teachers],
  );
  const nonTeachingStaff = useMemo(
    () => teachers.filter((t) => t.status === 'active' && t.staffType === 'staff'),
    [teachers],
  );

  const currentAcademicYear = useMemo(
    () => academicYears.find((y) => y.isCurrent) ?? academicYears[0] ?? null,
    [academicYears],
  );

  const todayAttendanceStats = useMemo(() => {
    const todayEntries = studentAttendance.filter((a) => a.date === todayStr);
    const present = todayEntries.filter((a) => a.status === 'present').length;
    const absent = todayEntries.filter((a) => a.status === 'absent').length;
    const lateOrLeave = todayEntries.filter((a) => a.status === 'late' || a.status === 'leave').length;
    return {total: todayEntries.length, present, absent, lateOrLeave};
  }, [studentAttendance, todayStr]);

  const upcomingExams = useMemo(
    () =>
      examinations
        .filter((e) => e.status !== 'published' || e.examDate >= todayStr)
        .slice(0, 5),
    [examinations, todayStr],
  );

  const publishedNotices = useMemo(
    () => cmsPosts.filter((p) => p.isPublished).slice(0, 5),
    [cmsPosts],
  );

  const jamatBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of activeStudents) {
      map.set(s.jamatName, (map.get(s.jamatName) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([jamatName, count]) => ({jamatName, count}))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [activeStudents]);

  const financeSummary = useMemo(
    () =>
      canViewFinance
        ? computeFinancialSummary({
            transactions: finance,
            accounts,
            invoices: studentFees,
            donations,
            payrollRecords,
          })
        : null,
    [canViewFinance, finance, accounts, studentFees, donations, payrollRecords],
  );

  const monthlyFinanceSummary = useMemo(
    () =>
      canViewFinance
        ? computeFinancialSummary({
            transactions: finance,
            accounts,
            invoices: studentFees,
            donations,
            payrollRecords,
            fromDate: `${currentMonth}-01`,
            toDate: `${currentMonth}-31`,
          })
        : null,
    [canViewFinance, finance, accounts, studentFees, donations, payrollRecords, currentMonth],
  );

  // ============================================================================
  // 1. ACCOUNTANT (MUHASIB) DASHBOARD
  // ============================================================================
  if (roleKey === 'muhasib' && financeSummary && monthlyFinanceSummary) {
    const todayCollections = finance
      .filter(
        (t) =>
          t.txDate === todayStr &&
          t.txType === 'income' &&
          !t.isReversed &&
          !t.reversalOfTxId,
      )
      .reduce((a, b) => a + b.amountBdt, 0);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
              Muhasib / Accountant Workspace
            </p>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">
              Financial & Collection Summary · {tenant.nameEn}
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('finance')}
              className="rounded-lg bg-emerald-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Open Finance Suite
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Financial Reports
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <Coins className="h-5 w-5 text-emerald-800" />
            <p className="mt-3 text-xs font-medium text-slate-500">Today&apos;s Collections</p>
            <p className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-800">
              ৳{todayCollections.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <Banknote className="h-5 w-5 text-emerald-800" />
            <p className="mt-3 text-xs font-medium text-slate-500">Monthly Income vs Expense</p>
            <p className="mt-1 text-lg font-bold font-mono-tabular text-slate-900">
              +৳{monthlyFinanceSummary.totalIncomeBdt.toLocaleString()} / -৳
              {monthlyFinanceSummary.totalExpenseBdt.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <FileText className="h-5 w-5 text-amber-700" />
            <p className="mt-3 text-xs font-medium text-slate-500">Outstanding Student Dues</p>
            <p className="mt-1 text-2xl font-bold font-mono-tabular text-amber-700">
              ৳{financeSummary.outstandingDuesBdt.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <Wallet className="h-5 w-5 text-slate-800" />
            <p className="mt-3 text-xs font-medium text-slate-500">Cash, Bank & MFS Balances</p>
            <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
              ৳{financeSummary.totalAccountBalanceBdt.toLocaleString()}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Account Balances
            </h3>
            <div className="mt-3 space-y-2.5">
              {accounts.map((acc) => (
                <div key={acc.id} className="flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-800">{acc.name}</p>
                    <p className="text-[11px] uppercase text-slate-400">{acc.accountType}</p>
                  </div>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    ৳{acc.currentBalanceBdt.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Recent Financial Transactions
            </h3>
            {finance.length === 0 ? (
              <p className="py-6 text-sm text-slate-500">No vouchers posted yet.</p>
            ) : (
              <table className="w-full text-xs mt-2">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-start font-medium">Voucher</th>
                    <th className="py-2 text-start font-medium">Date</th>
                    <th className="py-2 text-start font-medium">Particulars</th>
                    <th className="py-2 text-end font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {finance.slice(0, 8).map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-2 font-mono">{tx.voucherNo}</td>
                      <td className="py-2 tabular-nums text-slate-600">{tx.txDate}</td>
                      <td className="py-2">
                        <span className={tx.txType === 'income' ? 'text-emerald-800 font-semibold' : 'text-red-700 font-semibold'}>
                          {tx.txType}
                        </span>{' '}
                        · {tx.category}
                      </td>
                      <td className="py-2 text-end font-mono-tabular font-semibold">
                        ৳{tx.amountBdt.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 2. TEACHER (USTAD) DASHBOARD
  // ============================================================================
  if (roleKey === 'ustad') {
    const matchedTeacher = teachers.find(
      (t) => t.email && t.email.toLowerCase() === userEmail.toLowerCase(),
    );
    const assignedClassIds = new Set(matchedTeacher?.assignedClassIds ?? []);
    const assignedSubjectIds = new Set(matchedTeacher?.assignedSubjectIds ?? []);

    const assignedClasses =
      assignedClassIds.size > 0
        ? classes.filter((c) => assignedClassIds.has(c.id))
        : classes.slice(0, 4);
    const assignedSubjects =
      assignedSubjectIds.size > 0
        ? subjects.filter((s) => assignedSubjectIds.has(s.id))
        : subjects.slice(0, 6);

    const todayRoutineSlots = routines.filter((r) => {
      if (!r.isActive || !todayRoutineDay || r.dayOfWeek !== todayRoutineDay) return false;
      if (matchedTeacher) return r.teacherId === matchedTeacher.id;
      return true;
    });

    const markedClassesToday = new Set(
      studentAttendance.filter((a) => a.date === todayStr).map((a) => a.classId),
    );
    const pendingAttendanceClasses = assignedClasses.filter((c) => !markedClassesToday.has(c.id));

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
              Ustad / Teacher Portal
            </p>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">
              Assalamu Alaikum, {matchedTeacher?.fullName || membership?.displayName || userEmail}
            </h2>
            <p className="text-xs text-slate-500">
              {currentAcademicYear ? `Session: ${currentAcademicYear.name}` : tenant.nameEn}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('attendance')}
              className="rounded-lg bg-emerald-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Mark Attendance
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('exams')}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Enter Exam Marks
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <BookOpen className="h-5 w-5 text-emerald-800" />
            <p className="mt-3 text-xs font-medium text-slate-500">Assigned Jamats</p>
            <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
              {assignedClasses.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <Clock className="h-5 w-5 text-emerald-800" />
            <p className="mt-3 text-xs font-medium text-slate-500">Today&apos;s Periods</p>
            <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
              {todayRoutineDay ? todayRoutineSlots.length : 0}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <CalendarCheck className="h-5 w-5 text-amber-700" />
            <p className="mt-3 text-xs font-medium text-slate-500">Pending Attendance Today</p>
            <p className="mt-1 text-2xl font-bold font-mono-tabular text-amber-700">
              {pendingAttendanceClasses.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <ClipboardCheck className="h-5 w-5 text-emerald-800" />
            <p className="mt-3 text-xs font-medium text-slate-500">Upcoming Exams</p>
            <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
              {upcomingExams.length}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Today&apos;s Class Routine ({todayRoutineDay ? todayRoutineDay.toUpperCase() : "Jumu'ah Holiday"})
            </h3>
            {!todayRoutineDay ? (
              <p className="py-5 text-sm text-slate-500">
                Friday (Jumu&apos;ah) weekly madrasa recess — no scheduled periods today.
              </p>
            ) : todayRoutineSlots.length === 0 ? (
              <p className="py-5 text-sm text-slate-500">No class periods scheduled for today.</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {todayRoutineSlots.map((slot) => (
                  <div key={slot.id} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {slot.subjectName} · {slot.jamatName}
                      </p>
                      <p className="text-slate-500">
                        {slot.sectionName ? `Section ${slot.sectionName} · ` : ''}
                        {slot.roomNo ? `Room ${slot.roomNo}` : 'Main Hall'}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-emerald-800">
                      {slot.startTime} - {slot.endTime}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {assignedSubjects.length > 0 && (
              <div className="mt-4 pt-3 border-t border-slate-100 text-xs">
                <span className="font-semibold text-slate-700">Kitabs / Subjects: </span>
                <span className="text-slate-600">
                  {assignedSubjects.map((s) => s.nameEn).join(', ')}
                </span>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
                Pending Attendance Tasks ({todayStr})
              </h3>
              {pendingAttendanceClasses.length === 0 ? (
                <p className="py-3 text-xs text-emerald-800 font-medium">
                  All assigned Jamat attendance registers are updated for today.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {pendingAttendanceClasses.map((c) => (
                    <li key={c.id} className="flex items-center justify-between">
                      <span className="text-slate-700">
                        {c.nameEn} ({c.nameBn})
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('attendance')}
                        className="text-emerald-800 font-semibold hover:underline"
                      >
                        Mark now
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
                Relevant Institutional Notices
              </h3>
              {publishedNotices.length === 0 ? (
                <p className="py-3 text-xs text-slate-500">No published notices yet.</p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {publishedNotices.map((n) => (
                    <li key={n.id}>
                      <p className="font-semibold text-slate-800">{n.title}</p>
                      <p className="text-slate-500 line-clamp-1">{n.summary}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 3. MADRASA ADMIN (MUHTAMIM / ADMIN / NAZIM) + GENERAL ROLE DASHBOARD
  // ============================================================================
  const pendingAdmissions = admissions.filter(
    (a) => a.status === 'pending' || a.status === 'under_review',
  ).length;

  return (
    <div className="space-y-6">
      {/* Top Academic Year & Role Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
            {currentAcademicYear ? `Academic Year: ${currentAcademicYear.name}` : 'Institutional Overview'}
          </p>
          <h2 className="text-lg font-bold text-slate-900 mt-0.5">{tenant.nameEn}</h2>
          <p className="text-xs text-slate-500">
            {departments.length} Department(s) · {classes.length} Jamat(s) · Role:{' '}
            <span className="font-semibold uppercase text-slate-700">{roleKey}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {pendingAdmissions > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('admissions')}
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              {pendingAdmissions} Pending Admission(s)
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateTab('reports')}
            className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            12 Reports Center
          </button>
        </div>
      </div>

      {/* Primary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <GraduationCap className="h-5 w-5 text-emerald-800" />
          <p className="mt-3 text-xs font-medium text-slate-500">Active Students</p>
          <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
            {activeStudents.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Total registered: {students.length}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <Users className="h-5 w-5 text-emerald-800" />
          <p className="mt-3 text-xs font-medium text-slate-500">Ustads vs Non-Teaching Staff</p>
          <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
            {ustads.length} <span className="text-sm font-normal text-slate-500">/ {nonTeachingStaff.length} staff</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {ustads.length} active Ustads · {nonTeachingStaff.length} support staff
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <CalendarCheck className="h-5 w-5 text-emerald-800" />
          <p className="mt-3 text-xs font-medium text-slate-500">Today&apos;s Attendance ({todayStr})</p>
          <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
            {todayAttendanceStats.present} <span className="text-sm font-normal text-slate-500">present</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Absent: {todayAttendanceStats.absent} · Late/Leave: {todayAttendanceStats.lateOrLeave}
          </p>
        </div>

        {canViewFinance && financeSummary ? (
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <Coins className="h-5 w-5 text-emerald-800" />
            <p className="mt-3 text-xs font-medium text-slate-500">Accounts & Net Surplus</p>
            <p className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-800">
              ৳{financeSummary.totalAccountBalanceBdt.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Dues: ৳{financeSummary.outstandingDuesBdt.toLocaleString()} · Net: ৳
              {financeSummary.netSurplusBdt.toLocaleString()}
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <Megaphone className="h-5 w-5 text-emerald-800" />
            <p className="mt-3 text-xs font-medium text-slate-500">Published Notices & Exams</p>
            <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
              {publishedNotices.length} <span className="text-sm font-normal text-slate-500">/ {upcomingExams.length} exams</span>
            </p>
          </div>
        )}
      </div>

      {/* Jamat Breakdown & Finance Permission Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Student Enrollment by Jamat / Class
          </h3>
          {jamatBreakdown.length === 0 ? (
            <p className="py-5 text-sm text-slate-500">No students enrolled yet.</p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {jamatBreakdown.map((row) => {
                const pct =
                  activeStudents.length > 0
                    ? Math.round((row.count / activeStudents.length) * 100)
                    : 0;
                return (
                  <div key={row.jamatName} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-800">{row.jamatName}</span>
                      <span className="font-mono-tabular text-slate-600">
                        {row.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-800"
                        style={{width: `${Math.max(4, pct)}%`}}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
              Upcoming Examinations
            </h3>
            {upcomingExams.length === 0 ? (
              <p className="py-3 text-xs text-slate-500">No upcoming examinations scheduled.</p>
            ) : (
              <ul className="mt-2 space-y-2 text-xs">
                {upcomingExams.map((ex) => (
                  <li key={ex.id} className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-slate-800">{ex.name}</p>
                      <p className="text-slate-500">{ex.jamatName}</p>
                    </div>
                    <span className="font-mono-tabular text-slate-600">{ex.examDate}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
              Recent Notices & Announcements
            </h3>
            {publishedNotices.length === 0 ? (
              <p className="py-3 text-xs text-slate-500">No notices published yet.</p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs">
                {publishedNotices.slice(0, 3).map((post) => (
                  <li key={post.id} className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800 truncate">{post.title}</span>
                    <span className="text-[11px] uppercase text-emerald-800 shrink-0">{post.postType}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Recent Audit Activity */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-800" />
            <span>Recent Tenant Activity & Audit Trail</span>
          </h3>
          {canViewSalary && (
            <span className="text-[11px] text-slate-500">
              Payroll & Salary Access Authorized
            </span>
          )}
        </div>
        {auditLogs.length === 0 ? (
          <p className="py-4 text-sm text-slate-500">No audit activity logged yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 mt-1">
            {auditLogs.slice(0, 6).map((log) => (
              <li key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-semibold text-emerald-900">{log.action}</span>{' '}
                  <span className="text-slate-700">{log.summary}</span>
                </div>
                <span className="text-slate-400">{log.actorEmail}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
