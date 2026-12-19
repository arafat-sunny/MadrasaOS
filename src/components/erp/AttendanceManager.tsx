import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Download,
  Lock,
  Save,
  Users,
} from 'lucide-react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  saveStaffAttendanceBatch,
  saveStudentAttendanceBatch,
} from '../../services/erpService.ts';
import {sanitizeIdToken} from '../../lib/erpMath.ts';
import {downloadCsv} from '../UIPrimitives.tsx';
import type {
  AcademicSection,
  AcademicYear,
  AttendanceStatus,
  JamatClass,
  StaffAttendance,
  Student,
  StudentAttendance,
  Teacher,
} from '../../types/madrasa.ts';

type AttSubTab = 'student' | 'staff' | 'monthly';

interface AttendanceManagerProps {
  tenantId: string;
  tenantSlug: string;
  fbUser: FirebaseUser;
  canCreate: boolean;
  canEdit: boolean;
  canExport: boolean;
  academicYears: AcademicYear[];
  classes: JamatClass[];
  sections: AcademicSection[];
  students: Student[];
  teachers: Teacher[];
  studentAttendance: StudentAttendance[];
  staffAttendance: StaffAttendance[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const AttendanceManager: React.FC<AttendanceManagerProps> = ({
  tenantId,
  tenantSlug,
  fbUser,
  canCreate,
  canEdit,
  canExport,
  academicYears,
  classes,
  sections,
  students,
  teachers,
  studentAttendance,
  staffAttendance,
  onRefresh,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<AttSubTab>('student');
  const [busy, setBusy] = useState(false);

  // Student Daily Roll Call state
  const [rollDate, setRollDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [selectedClassId, setSelectedClassId] = useState(() => classes[0]?.id || '');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [correctionMode, setCorrectionMode] = useState(false);
  const [studentDrafts, setStudentDrafts] = useState<
    Record<string, {status: AttendanceStatus; remarks: string}>
  >({});

  // Staff Attendance state
  const [staffDate, setStaffDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [staffDrafts, setStaffDrafts] = useState<
    Record<string, {status: AttendanceStatus; checkInTime: string; remarks: string}>
  >({});

  // Monthly Report state
  const [reportMonth, setReportMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [reportClassId, setReportClassId] = useState('');

  useEffect(() => {
    if (!selectedClassId && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const activeYear = useMemo(
    () => academicYears.find((y) => y.isCurrent) || academicYears[0],
    [academicYears],
  );

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId],
  );

  const availableSections = useMemo(
    () => sections.filter((s) => s.classId === selectedClassId && s.isActive),
    [sections, selectedClassId],
  );

  const selectedSection = useMemo(
    () => availableSections.find((s) => s.id === selectedSectionId) || null,
    [availableSections, selectedSectionId],
  );

  const classStudents = useMemo(() => {
    return students
      .filter((s) => {
        if (s.status !== 'active') return false;
        if (selectedClass) {
          const matchesId = s.classId === selectedClass.id;
          const matchesName =
            s.jamatName.toLowerCase() === selectedClass.nameEn.toLowerCase();
          if (!matchesId && !matchesName) return false;
        }
        if (selectedSectionId) {
          return s.sectionId === selectedSectionId;
        }
        return true;
      })
      .sort((a, b) => a.admissionNo.localeCompare(b.admissionNo));
  }, [students, selectedClass, selectedSectionId]);

  const existingStudentRecordsMap = useMemo(() => {
    const map = new Map<string, StudentAttendance>();
    const dateTok = sanitizeIdToken(rollDate);
    const clsTok = sanitizeIdToken(selectedClassId || 'all');
    const secTok = sanitizeIdToken(selectedSectionId || 'all');
    for (const rec of studentAttendance) {
      if (rec.date !== rollDate) continue;
      const expectedId = `${dateTok}_${clsTok}_${secTok}_${sanitizeIdToken(rec.studentId)}`;
      if (rec.id === expectedId || (rec.classId === selectedClassId && (!selectedSectionId || rec.sectionId === selectedSectionId))) {
        map.set(rec.studentId, rec);
      }
    }
    return map;
  }, [studentAttendance, rollDate, selectedClassId, selectedSectionId]);

  const alreadyRecordedForDay = existingStudentRecordsMap.size > 0;

  useEffect(() => {
    const next: Record<string, {status: AttendanceStatus; remarks: string}> = {};
    for (const stu of classStudents) {
      const existing = existingStudentRecordsMap.get(stu.id);
      next[stu.id] = {
        status: existing?.status || 'present',
        remarks: existing?.remarks || '',
      };
    }
    setStudentDrafts(next);
    setCorrectionMode(false);
  }, [classStudents, existingStudentRecordsMap, rollDate, selectedClassId, selectedSectionId]);

  const activeTeachers = useMemo(
    () => teachers.filter((t) => t.status === 'active').sort((a, b) => a.employeeCode.localeCompare(b.employeeCode)),
    [teachers],
  );

  const existingStaffMap = useMemo(() => {
    const map = new Map<string, StaffAttendance>();
    for (const rec of staffAttendance) {
      if (rec.date === staffDate) {
        map.set(rec.teacherId, rec);
      }
    }
    return map;
  }, [staffAttendance, staffDate]);

  useEffect(() => {
    const next: Record<string, {status: AttendanceStatus; checkInTime: string; remarks: string}> = {};
    for (const tch of activeTeachers) {
      const existing = existingStaffMap.get(tch.id);
      next[tch.id] = {
        status: existing?.status || 'present',
        checkInTime: existing?.checkInTime || '08:00',
        remarks: existing?.remarks || '',
      };
    }
    setStaffDrafts(next);
  }, [activeTeachers, existingStaffMap, staffDate]);

  const rollSummary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let leave = 0;
    for (const stu of classStudents) {
      const st = studentDrafts[stu.id]?.status || 'present';
      if (st === 'present') present += 1;
      else if (st === 'absent') absent += 1;
      else if (st === 'late') late += 1;
      else leave += 1;
    }
    return {total: classStudents.length, present, absent, late, leave};
  }, [classStudents, studentDrafts]);

  const handleMarkAllStudents = (status: AttendanceStatus) => {
    setStudentDrafts((prev) => {
      const next = {...prev};
      for (const stu of classStudents) {
        next[stu.id] = {status, remarks: prev[stu.id]?.remarks || ''};
      }
      return next;
    });
  };

  const handleSaveStudentRollCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClass) {
      onNotify('error', 'Select a Jamaat / Class first.');
      return;
    }
    if (classStudents.length === 0) {
      onNotify('error', 'No active students found in this Jamaat/Section.');
      return;
    }
    if (alreadyRecordedForDay && !canEdit) {
      onNotify('error', 'Permission denied: Attendance correction requires edit authorization.');
      return;
    }
    if (alreadyRecordedForDay && !correctionMode) {
      onNotify('error', 'Enable Correction Mode to modify already-recorded attendance.');
      return;
    }

    setBusy(true);
    try {
      await saveStudentAttendanceBatch({
        tenantId,
        date: rollDate,
        academicYearId: activeYear?.id,
        classId: selectedClass.id,
        jamatName: selectedClass.nameEn,
        sectionId: selectedSection?.id,
        sectionName: selectedSection?.name,
        entries: classStudents.map((stu) => ({
          studentId: stu.id,
          studentName: stu.fullName,
          admissionNo: stu.admissionNo,
          status: studentDrafts[stu.id]?.status || 'present',
          remarks: studentDrafts[stu.id]?.remarks || undefined,
        })),
        existingRecords: studentAttendance,
        isCorrection: alreadyRecordedForDay && correctionMode,
        fbUser,
      });
      await onRefresh();
      setCorrectionMode(false);
      onNotify(
        'success',
        alreadyRecordedForDay
          ? `Attendance corrected & audit-logged for ${selectedClass.nameEn} (${rollDate}).`
          : `Saved daily attendance for ${classStudents.length} student(s).`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save attendance.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStaffAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTeachers.length === 0) {
      onNotify('error', 'No active teachers or staff available.');
      return;
    }
    setBusy(true);
    try {
      await saveStaffAttendanceBatch({
        tenantId,
        date: staffDate,
        entries: activeTeachers.map((t) => ({
          teacherId: t.id,
          employeeCode: t.employeeCode,
          staffName: t.fullName,
          designation: t.designation,
          status: staffDrafts[t.id]?.status || 'present',
          checkInTime: staffDrafts[t.id]?.checkInTime || undefined,
          remarks: staffDrafts[t.id]?.remarks || undefined,
        })),
        existingRecords: staffAttendance,
        fbUser,
      });
      await onRefresh();
      onNotify('success', `Saved staff attendance for ${activeTeachers.length} member(s) on ${staffDate}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save staff attendance.');
    } finally {
      setBusy(false);
    }
  };

  const monthlySummaryRows = useMemo(() => {
    const monthPrefix = reportMonth.trim();
    const targetStudents = students.filter((s) => {
      if (s.status !== 'active') return false;
      if (reportClassId) {
        const cls = classes.find((c) => c.id === reportClassId);
        return s.classId === reportClassId || (cls && s.jamatName === cls.nameEn);
      }
      return true;
    });

    const map = new Map<
      string,
      {
        studentId: string;
        admissionNo: string;
        studentName: string;
        jamatName: string;
        present: number;
        absent: number;
        late: number;
        leave: number;
      }
    >();

    for (const stu of targetStudents) {
      map.set(stu.id, {
        studentId: stu.id,
        admissionNo: stu.admissionNo,
        studentName: stu.fullName,
        jamatName: stu.jamatName,
        present: 0,
        absent: 0,
        late: 0,
        leave: 0,
      });
    }

    for (const rec of studentAttendance) {
      if (!rec.date.startsWith(monthPrefix)) continue;
      if (reportClassId && rec.classId !== reportClassId) continue;
      let row = map.get(rec.studentId);
      if (!row) {
        row = {
          studentId: rec.studentId,
          admissionNo: rec.admissionNo,
          studentName: rec.studentName,
          jamatName: rec.jamatName,
          present: 0,
          absent: 0,
          late: 0,
          leave: 0,
        };
        map.set(rec.studentId, row);
      }
      if (rec.status === 'present') row.present += 1;
      else if (rec.status === 'absent') row.absent += 1;
      else if (rec.status === 'late') row.late += 1;
      else row.leave += 1;
    }

    return Array.from(map.values())
      .map((r) => {
        const totalDays = r.present + r.absent + r.late + r.leave;
        const rate = totalDays > 0 ? Math.round(((r.present + r.late) / totalDays) * 100) : 0;
        return {...r, totalDays, rate};
      })
      .sort((a, b) => a.admissionNo.localeCompare(b.admissionNo));
  }, [students, studentAttendance, reportMonth, reportClassId, classes]);

  const inputLocked = alreadyRecordedForDay && !correctionMode;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Attendance Management</h2>
          <p className="text-xs text-slate-500">
            Individual student roll call, ustad/staff attendance, permission-gated corrections, and monthly summaries.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {id: 'student', label: 'Student Daily Roll Call', icon: CalendarCheck},
              {id: 'staff', label: 'Teacher & Staff Attendance', icon: Users},
              {id: 'monthly', label: 'Monthly Report', icon: Download},
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  subTab === tab.id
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
      </div>

      {/* 1. STUDENT DAILY ROLL CALL */}
      {subTab === 'student' && (
        <form onSubmit={handleSaveStudentRollCall} className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={rollDate}
                  onChange={(e) => setRollDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jamaat / Class</label>
                <select
                  value={selectedClassId}
                  onChange={(e) => {
                    setSelectedClassId(e.target.value);
                    setSelectedSectionId('');
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {classes.length === 0 ? (
                    <option value="">No classes defined</option>
                  ) : (
                    classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameEn}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
                <select
                  value={selectedSectionId}
                  onChange={(e) => setSelectedSectionId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">All Sections</option>
                  {availableSections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end gap-2">
                {canCreate && !inputLocked && (
                  <button
                    type="button"
                    onClick={() => handleMarkAllStudents('present')}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                  >
                    Mark All Present
                  </button>
                )}
              </div>
            </div>

            {alreadyRecordedForDay && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                <div className="flex items-center gap-2">
                  {correctionMode ? (
                    <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                  ) : (
                    <Lock className="h-4 w-4 text-amber-700 shrink-0" />
                  )}
                  <span>
                    {correctionMode
                      ? 'Correction Mode Active: Edits will overwrite saved entries and record an ATTENDANCE_CORRECTED audit event.'
                      : 'Attendance already submitted for this Jamaat and Date.'}
                  </span>
                </div>
                {canEdit && !correctionMode && (
                  <button
                    type="button"
                    onClick={() => setCorrectionMode(true)}
                    className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0"
                  >
                    Enable Correction Mode
                  </button>
                )}
              </div>
            )}

            {/* Live Roll Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-[11px] text-slate-500">Total</p>
                <p className="text-base font-bold font-mono-tabular text-slate-900">{rollSummary.total}</p>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-[11px] text-slate-500">Present</p>
                <p className="text-base font-bold font-mono-tabular text-emerald-800">{rollSummary.present}</p>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-[11px] text-slate-500">Absent</p>
                <p className="text-base font-bold font-mono-tabular text-red-700">{rollSummary.absent}</p>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-[11px] text-slate-500">Late</p>
                <p className="text-base font-bold font-mono-tabular text-amber-700">{rollSummary.late}</p>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-[11px] text-slate-500">On Leave</p>
                <p className="text-base font-bold font-mono-tabular text-slate-700">{rollSummary.leave}</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            {classStudents.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">
                No active students enrolled in this Jamaat/Section.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="px-4 py-3 text-start font-medium">Student Code</th>
                    <th className="px-4 py-3 text-start font-medium">Student Name</th>
                    <th className="px-4 py-3 text-start font-medium">Status</th>
                    <th className="px-4 py-3 text-start font-medium">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classStudents.map((stu) => {
                    const draft = studentDrafts[stu.id] || {status: 'present' as AttendanceStatus, remarks: ''};
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-xs text-slate-700">
                          {stu.studentCode || stu.admissionNo}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{stu.fullName}</p>
                          <p className="text-xs text-slate-500">{stu.guardianName}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 gap-0.5">
                            {(['present', 'absent', 'late', 'leave'] as AttendanceStatus[]).map((st) => {
                              const active = draft.status === st;
                              const activeStyle =
                                st === 'present'
                                  ? 'bg-emerald-900 text-white'
                                  : st === 'absent'
                                    ? 'bg-red-700 text-white'
                                    : st === 'late'
                                      ? 'bg-amber-600 text-white'
                                      : 'bg-slate-700 text-white';
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={inputLocked || (!canCreate && !canEdit)}
                                  onClick={() =>
                                    setStudentDrafts((prev) => ({
                                      ...prev,
                                      [stu.id]: {...draft, status: st},
                                    }))
                                  }
                                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize whitespace-nowrap disabled:opacity-60 ${
                                    active ? activeStyle : 'text-slate-600 hover:bg-white'
                                  }`}
                                >
                                  {st}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="text"
                            disabled={inputLocked || (!canCreate && !canEdit)}
                            placeholder="Optional note"
                            value={draft.remarks}
                            onChange={(e) =>
                              setStudentDrafts((prev) => ({
                                ...prev,
                                [stu.id]: {...draft, remarks: e.target.value},
                              }))
                            }
                            className="w-full min-w-[160px] rounded-lg border border-slate-300 px-2.5 py-1 text-xs disabled:bg-slate-50"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {classStudents.length > 0 && (canCreate || canEdit) && !inputLocked && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>
                  {busy
                    ? 'Saving...'
                    : alreadyRecordedForDay
                      ? 'Save Attendance Correction'
                      : 'Submit Daily Attendance'}
                </span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* 2. STAFF DAILY ATTENDANCE */}
      {subTab === 'staff' && (
        <form onSubmit={handleSaveStaffAttendance} className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Attendance Date</label>
              <input
                type="date"
                required
                value={staffDate}
                onChange={(e) => setStaffDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div className="text-xs text-slate-600">
              {existingStaffMap.size > 0 ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  Recorded ({existingStaffMap.size} / {activeTeachers.length})
                </span>
              ) : (
                <span>Not yet recorded for {staffDate}</span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            {activeTeachers.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">No active faculty or staff found.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="px-4 py-3 text-start font-medium">Code</th>
                    <th className="px-4 py-3 text-start font-medium">Ustad / Staff</th>
                    <th className="px-4 py-3 text-start font-medium">Status</th>
                    <th className="px-4 py-3 text-start font-medium">Check-in</th>
                    <th className="px-4 py-3 text-start font-medium">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeTeachers.map((tch) => {
                    const draft = staffDrafts[tch.id] || {
                      status: 'present' as AttendanceStatus,
                      checkInTime: '08:00',
                      remarks: '',
                    };
                    return (
                      <tr key={tch.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-xs text-slate-700">{tch.employeeCode}</td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{tch.fullName}</p>
                          <p className="text-xs text-slate-500">{tch.designation}</p>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            disabled={!canCreate && !canEdit}
                            value={draft.status}
                            onChange={(e) =>
                              setStaffDrafts((prev) => ({
                                ...prev,
                                [tch.id]: {...draft, status: e.target.value as AttendanceStatus},
                              }))
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium capitalize"
                          >
                            <option value="present">Present</option>
                            <option value="absent">Absent</option>
                            <option value="late">Late</option>
                            <option value="leave">Leave</option>
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="time"
                            disabled={!canCreate && !canEdit}
                            value={draft.checkInTime}
                            onChange={(e) =>
                              setStaffDrafts((prev) => ({
                                ...prev,
                                [tch.id]: {...draft, checkInTime: e.target.value},
                              }))
                            }
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs tabular-nums"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="text"
                            disabled={!canCreate && !canEdit}
                            placeholder="Optional remarks"
                            value={draft.remarks}
                            onChange={(e) =>
                              setStaffDrafts((prev) => ({
                                ...prev,
                                [tch.id]: {...draft, remarks: e.target.value},
                              }))
                            }
                            className="w-full min-w-[160px] rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {activeTeachers.length > 0 && (canCreate || canEdit) && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{busy ? 'Saving...' : 'Save Staff Attendance'}</span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* 3. MONTHLY SUMMARY & EXPORT */}
      {subTab === 'monthly' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Month</label>
                <input
                  type="month"
                  value={reportMonth}
                  onChange={(e) => setReportMonth(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Filter Jamaat</label>
                <select
                  value={reportClassId}
                  onChange={(e) => setReportClassId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">All Jamaats</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {canExport && (
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `${tenantSlug}-attendance-${reportMonth}.csv`,
                    ['AdmissionNo', 'StudentName', 'Jamat', 'Present', 'Absent', 'Late', 'Leave', 'TotalDays', 'AttendancePct'],
                    monthlySummaryRows.map((r) => [
                      r.admissionNo,
                      r.studentName,
                      r.jamatName,
                      r.present,
                      r.absent,
                      r.late,
                      r.leave,
                      r.totalDays,
                      `${r.rate}%`,
                    ]),
                  )
                }
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Monthly CSV</span>
              </button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            {monthlySummaryRows.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">No student attendance records for {reportMonth}.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="px-4 py-3 text-start font-medium">Adm. No</th>
                    <th className="px-4 py-3 text-start font-medium">Student</th>
                    <th className="px-4 py-3 text-start font-medium">Jamaat</th>
                    <th className="px-4 py-3 text-end font-medium">Present</th>
                    <th className="px-4 py-3 text-end font-medium">Absent</th>
                    <th className="px-4 py-3 text-end font-medium">Late</th>
                    <th className="px-4 py-3 text-end font-medium">Leave</th>
                    <th className="px-4 py-3 text-end font-medium">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlySummaryRows.map((r) => (
                    <tr key={r.studentId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{r.admissionNo}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.studentName}</td>
                      <td className="px-4 py-3 text-slate-600">{r.jamatName}</td>
                      <td className="px-4 py-3 text-end font-mono-tabular text-emerald-800">{r.present}</td>
                      <td className="px-4 py-3 text-end font-mono-tabular text-red-700">{r.absent}</td>
                      <td className="px-4 py-3 text-end font-mono-tabular text-amber-700">{r.late}</td>
                      <td className="px-4 py-3 text-end font-mono-tabular text-slate-600">{r.leave}</td>
                      <td className="px-4 py-3 text-end font-mono-tabular font-semibold text-slate-900">
                        {r.rate}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
