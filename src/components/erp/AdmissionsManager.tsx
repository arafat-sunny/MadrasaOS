import React, {useMemo, useState} from 'react';
import {CheckCircle2, Clock, Plus, Search, Trash2, UserCheck, XCircle} from 'lucide-react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  approveAdmissionApplicationAtomic,
  deleteAdmissionApplication,
  submitAdmissionApplication,
  updateAdmissionApplicationStatus,
} from '../../services/erpService.ts';
import type {
  AcademicSection,
  AcademicYear,
  AdmissionApplication,
  Department,
  JamatClass,
  Student,
} from '../../types/madrasa.ts';

interface AdmissionsManagerProps {
  tenantId: string;
  fbUser: FirebaseUser;
  canApprove: boolean;
  canCreate: boolean;
  admissions: AdmissionApplication[];
  students: Student[];
  academicYears: AcademicYear[];
  departments: Department[];
  classes: JamatClass[];
  sections: AcademicSection[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const AdmissionsManager: React.FC<AdmissionsManagerProps> = ({
  tenantId,
  fbUser,
  canApprove,
  canCreate,
  admissions,
  students,
  academicYears,
  departments,
  classes,
  sections,
  onRefresh,
  onNotify,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | AdmissionApplication['status']>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [applicantNameEn, setApplicantNameEn] = useState('');
  const [applicantNameBn, setApplicantNameBn] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [presentAddress, setPresentAddress] = useState('');
  const [previousInstitution, setPreviousInstitution] = useState('');
  const [desiredYearId, setDesiredYearId] = useState('');
  const [desiredDeptId, setDesiredDeptId] = useState('');
  const [desiredClassId, setDesiredClassId] = useState('');
  const [residentialType, setResidentialType] = useState<'residential' | 'non_residential' | 'lillah'>('residential');
  const [notes, setNotes] = useState('');

  const activeYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
  const filteredClasses = useMemo(() => {
    const dId = desiredDeptId || departments[0]?.id;
    return dId ? classes.filter((c) => c.departmentId === dId) : classes;
  }, [classes, departments, desiredDeptId]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return admissions.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.applicantNameEn.toLowerCase().includes(q) ||
        a.applicationNo.toLowerCase().includes(q) ||
        a.guardianName.toLowerCase().includes(q) ||
        a.guardianPhone.toLowerCase().includes(q)
      );
    });
  }, [admissions, searchQuery, statusFilter]);

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    const dept = departments.find((d) => d.id === (desiredDeptId || departments[0]?.id));
    const cls = classes.find((c) => c.id === (desiredClassId || filteredClasses[0]?.id));
    setBusyId('new');
    try {
      await submitAdmissionApplication(tenantId, {
        applicantNameEn,
        applicantNameBn: applicantNameBn || undefined,
        fatherName,
        motherName: motherName || undefined,
        guardianName,
        guardianPhone,
        dateOfBirth: dateOfBirth || undefined,
        gender,
        presentAddress: presentAddress || undefined,
        previousInstitution: previousInstitution || undefined,
        desiredAcademicYearId: desiredYearId || activeYear?.id,
        desiredDepartmentId: dept?.id,
        desiredDepartmentName: dept?.nameEn || 'General Kitab',
        desiredClassId: cls?.id,
        desiredJamatName: cls?.nameEn || 'Mizan',
        residentialType,
        notes: notes || undefined,
      });
      await onRefresh();
      onNotify('success', 'Admission application submitted.');
      setShowForm(false);
      setApplicantNameEn('');
      setApplicantNameBn('');
      setFatherName('');
      setMotherName('');
      setGuardianName('');
      setGuardianPhone('');
      setNotes('');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to submit application.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAtomicApprove = async (app: AdmissionApplication) => {
    setBusyId(app.id);
    try {
      const targetYear = academicYears.find((y) => y.id === app.desiredAcademicYearId) || activeYear;
      const defaultSection = sections.find((s) => s.classId === app.desiredClassId && s.isActive);
      const res = await approveAdmissionApplicationAtomic({
        tenantId,
        applicationId: app.id,
        existingStudents: students,
        academicYearName: targetYear?.name,
        sectionId: defaultSection?.id,
        sectionName: defaultSection?.name,
        fbUser,
      });
      await onRefresh();
      onNotify('success', `Approved ${app.applicationNo} -> Student ${res.studentCode} created.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to approve application.');
    } finally {
      setBusyId(null);
    }
  };

  const counts = useMemo(() => {
    return {
      pending: admissions.filter((a) => a.status === 'pending').length,
      under_review: admissions.filter((a) => a.status === 'under_review').length,
      approved: admissions.filter((a) => a.status === 'approved').length,
      rejected: admissions.filter((a) => a.status === 'rejected').length,
    };
  }, [admissions]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Admission Applications & Enrollment</h2>
          <p className="text-sm text-slate-600">
            Review intake applications and atomically enroll approved candidates directly into the Student Registry without duplicates.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" /> New Admission Application
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Pending Review</p>
          <p className="text-2xl font-bold text-amber-700 tabular-nums mt-1">{counts.pending}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Under Review</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{counts.under_review}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Approved & Enrolled</p>
          <p className="text-2xl font-bold text-emerald-800 tabular-nums mt-1">{counts.approved}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Rejected</p>
          <p className="text-2xl font-bold text-slate-500 tabular-nums mt-1">{counts.rejected}</p>
        </div>
      </div>

      {/* New Application Intake Form */}
      {showForm && canCreate && (
        <form
          onSubmit={handleSubmitApplication}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <h3 className="text-base font-semibold text-slate-900">Student Admission Application Form</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={applicantNameEn}
              onChange={(e) => setApplicantNameEn(e.target.value)}
              placeholder="Applicant Full Name (English) *"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={applicantNameBn}
              onChange={(e) => setApplicantNameBn(e.target.value)}
              placeholder="Applicant Name (Bangla)"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              required
              value={fatherName}
              onChange={(e) => setFatherName(e.target.value)}
              placeholder="Father's Name *"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={motherName}
              onChange={(e) => setMotherName(e.target.value)}
              placeholder="Mother's Name"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              required
              value={guardianName}
              onChange={(e) => setGuardianName(e.target.value)}
              placeholder="Guardian Name *"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              required
              value={guardianPhone}
              onChange={(e) => setGuardianPhone(e.target.value)}
              placeholder="Guardian Phone (+880...) *"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value as 'male' | 'female')}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="male">Male (Talib-ul-Ilm)</option>
              <option value="female">Female (Taliba)</option>
            </select>
            <select
              value={residentialType}
              onChange={(e) =>
                setResidentialType(e.target.value as 'residential' | 'non_residential' | 'lillah')
              }
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="residential">Residential (Abashik)</option>
              <option value="non_residential">Non-Residential (Onabashik)</option>
              <option value="lillah">Lillah Boarding</option>
            </select>
            <select
              value={desiredYearId || activeYear?.id || ''}
              onChange={(e) => setDesiredYearId(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Target Academic Year</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
            <select
              value={desiredDeptId || departments[0]?.id || ''}
              onChange={(e) => setDesiredDeptId(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Desired Department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nameEn}
                </option>
              ))}
            </select>
            <select
              value={desiredClassId || filteredClasses[0]?.id || ''}
              onChange={(e) => setDesiredClassId(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Desired Jamaat / Class</option>
              {filteredClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameEn}
                </option>
              ))}
            </select>
            <input
              value={presentAddress}
              onChange={(e) => setPresentAddress(e.target.value)}
              placeholder="Present Address"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={previousInstitution}
              onChange={(e) => setPreviousInstitution(e.target.value)}
              placeholder="Previous Madrasa / School"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Admission Interview Notes"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyId === 'new'}
              className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Submit Application
            </button>
          </div>
        </form>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute start-3 top-2.5" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search application #, name, guardian, phone..."
            className="w-full rounded-lg border border-slate-200 bg-white ps-9 pe-3 py-2 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'under_review', 'approved', 'rejected'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Applications Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Application #</th>
              <th className="px-4 py-3">Applicant</th>
              <th className="px-4 py-3">Father / Guardian</th>
              <th className="px-4 py-3">Desired Jamaat</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredList.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No admission applications matching current filters.
                </td>
              </tr>
            ) : (
              filteredList.map((app) => (
                <tr key={app.id}>
                  <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-800">
                    {app.applicationNo}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{app.applicantNameEn}</div>
                    {app.applicantNameBn && (
                      <div className="text-xs text-slate-500">{app.applicantNameBn}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <div>Father: {app.fatherName}</div>
                    <div>
                      Guardian: {app.guardianName} ({app.guardianPhone})
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <div className="font-medium text-slate-900">{app.desiredJamatName}</div>
                    <div>
                      {app.desiredDepartmentName} • {app.residentialType.replace('_', ' ')}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {app.status === 'approved' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approved
                      </span>
                    ) : app.status === 'rejected' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                        <XCircle className="h-3.5 w-3.5" /> Rejected
                      </span>
                    ) : app.status === 'under_review' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                        <Clock className="h-3.5 w-3.5" /> Under Review
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <Clock className="h-3.5 w-3.5" /> Pending
                      </span>
                    )}
                    {app.convertedStudentId && (
                      <div className="text-[11px] text-slate-500 mt-0.5">Enrolled ID: {app.convertedStudentId}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5 justify-end">
                      {canApprove && app.status !== 'approved' && app.status !== 'rejected' && (
                        <>
                          {app.status === 'pending' && (
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={async () => {
                                setBusyId(app.id);
                                try {
                                  await updateAdmissionApplicationStatus(
                                    tenantId,
                                    app.id,
                                    'under_review',
                                    app.notes,
                                    fbUser,
                                  );
                                  await onRefresh();
                                  onNotify('success', `${app.applicationNo} moved to under review.`);
                                } catch (err) {
                                  onNotify('error', err instanceof Error ? err.message : 'Update failed.');
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              Review
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyId === app.id}
                            onClick={() => handleAtomicApprove(app)}
                            className="inline-flex items-center gap-1 rounded bg-emerald-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap disabled:opacity-50"
                          >
                            <UserCheck className="h-3.5 w-3.5" /> Approve & Enroll
                          </button>
                          <button
                            type="button"
                            disabled={busyId === app.id}
                            onClick={async () => {
                              setBusyId(app.id);
                              try {
                                await updateAdmissionApplicationStatus(
                                  tenantId,
                                  app.id,
                                  'rejected',
                                  app.notes,
                                  fbUser,
                                );
                                await onRefresh();
                                onNotify('success', `${app.applicationNo} rejected.`);
                              } catch (err) {
                                onNotify('error', err instanceof Error ? err.message : 'Reject failed.');
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="rounded border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {canApprove && (
                        <button
                          type="button"
                          disabled={busyId === app.id}
                          onClick={async () => {
                            setBusyId(app.id);
                            try {
                              await deleteAdmissionApplication(tenantId, app.id);
                              await onRefresh();
                              onNotify('success', 'Application removed.');
                            } catch (err) {
                              onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                          title="Delete application"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
