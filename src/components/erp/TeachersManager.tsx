import React, {useMemo, useState} from 'react';
import {Archive, Download, Edit3, Eye, Plus, Search, Trash2, Users, X} from 'lucide-react';
import type {User as FirebaseUser} from 'firebase/auth';
import {createFullTeacher, updateTeacherProfile} from '../../services/erpService.ts';
import {deleteTeacher} from '../../services/firestoreService.ts';
import {downloadCsv} from '../UIPrimitives.tsx';
import {ImageUploadField} from '../ImageUploadField.tsx';
import type {Department, JamatClass, Subject, Teacher} from '../../types/madrasa.ts';

interface TeachersManagerProps {
  tenantId: string;
  fbUser: FirebaseUser;
  canManage: boolean;
  canViewSalary: boolean;
  canExport: boolean;
  teachers: Teacher[];
  departments: Department[];
  classes: JamatClass[];
  subjects: Subject[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const TeachersManager: React.FC<TeachersManagerProps> = ({
  tenantId,
  fbUser,
  canManage,
  canViewSalary,
  canExport,
  teachers,
  departments,
  classes,
  subjects,
  onRefresh,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'teacher' | 'staff'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | Teacher['status']>('active');
  const [busy, setBusy] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [profileTeacher, setProfileTeacher] = useState<Teacher | null>(null);

  const [employeeCode, setEmployeeCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [staffType, setStaffType] = useState<'teacher' | 'staff'>('teacher');
  const [designation, setDesignation] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [qualification, setQualification] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [joiningDate, setJoiningDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [photoUrl, setPhotoUrl] = useState('');
  const [monthlySalaryBdt, setMonthlySalaryBdt] = useState('15000');
  const [status, setStatus] = useState<Teacher['status']>('active');
  const [assignedClassIds, setAssignedClassIds] = useState<string[]>([]);
  const [assignedSubjectIds, setAssignedSubjectIds] = useState<string[]>([]);

  const openNewForm = () => {
    setEditingTeacher(null);
    setEmployeeCode(`UST-${String(teachers.length + 1).padStart(3, '0')}`);
    setFullName('');
    setStaffType('teacher');
    setDesignation('Muhaddis / Ustad');
    setDepartmentName(departments[0]?.nameEn || 'Kitab Division');
    setQualification('Dawra-e-Hadith (Takmil)');
    setPhone('');
    setEmail('');
    setAddress('');
    setJoiningDate(new Date().toISOString().split('T')[0]);
    setPhotoUrl('');
    setMonthlySalaryBdt('15000');
    setStatus('active');
    setAssignedClassIds([]);
    setAssignedSubjectIds([]);
    setShowModal(true);
  };

  const openEditForm = (tch: Teacher) => {
    setEditingTeacher(tch);
    setEmployeeCode(tch.employeeCode);
    setFullName(tch.fullName);
    setStaffType(tch.staffType || 'teacher');
    setDesignation(tch.designation);
    setDepartmentName(tch.departmentName);
    setQualification(tch.qualification || '');
    setPhone(tch.phone || '');
    setEmail(tch.email || '');
    setAddress(tch.address || '');
    setJoiningDate(tch.joiningDate || '');
    setPhotoUrl(tch.photoUrl || '');
    setMonthlySalaryBdt(String(tch.monthlySalaryBdt));
    setStatus(tch.status);
    setAssignedClassIds(tch.assignedClassIds || []);
    setAssignedSubjectIds(tch.assignedSubjectIds || []);
    setShowModal(true);
  };

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teachers.filter((t) => {
      if (filterStatus !== 'all' && t.status !== filterStatus) return false;
      if (filterType !== 'all' && (t.staffType || 'teacher') !== filterType) return false;
      if (!q) return true;
      return (
        t.fullName.toLowerCase().includes(q) ||
        t.employeeCode.toLowerCase().includes(q) ||
        t.designation.toLowerCase().includes(q) ||
        t.departmentName.toLowerCase().includes(q)
      );
    });
  }, [teachers, searchQuery, filterType, filterStatus]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const salaryVal = canViewSalary
        ? Math.max(0, Number(monthlySalaryBdt) || 0)
        : editingTeacher?.monthlySalaryBdt ?? 0;

      const payload = {
        employeeCode: employeeCode.trim(),
        fullName: fullName.trim(),
        staffType,
        photoUrl: photoUrl.trim() || undefined,
        designation: designation.trim(),
        departmentName: departmentName.trim(),
        qualification: qualification.trim() || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        address: address.trim() || undefined,
        joiningDate: joiningDate || undefined,
        assignedClassIds,
        assignedSubjectIds,
        monthlySalaryBdt: salaryVal,
        status,
      };

      if (editingTeacher) {
        await updateTeacherProfile(tenantId, editingTeacher.id, payload, fbUser);
        onNotify('success', `Updated record for ${fullName}.`);
      } else {
        await createFullTeacher(tenantId, payload, fbUser);
        onNotify('success', `Added ${fullName} (${employeeCode}).`);
      }
      await onRefresh();
      setShowModal(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save record.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (!canExport) return;
    const headers = [
      'Employee Code',
      'Full Name',
      'Type',
      'Designation',
      'Department',
      'Qualification',
      'Phone',
      'Joining Date',
      'Status',
      ...(canViewSalary ? ['Monthly Salary (BDT)'] : []),
    ];
    const rows = filteredTeachers.map((t) => [
      t.employeeCode,
      t.fullName,
      t.staffType || 'teacher',
      t.designation,
      t.departmentName,
      t.qualification || '',
      t.phone || '',
      t.joiningDate || '',
      t.status,
      ...(canViewSalary ? [t.monthlySalaryBdt] : []),
    ]);
    downloadCsv(`madrasa-faculty-staff-${new Date().toISOString().split('T')[0]}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Asatiza (Teachers) & Staff Directory</h2>
          <p className="text-sm text-slate-600">
            Manage faculty profiles, class/subject assignments, administrative staff, and RBAC-protected honorarium details.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canExport && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={openNewForm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
            >
              <Plus className="h-3.5 w-3.5" /> Add Teacher / Staff
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white p-4 rounded-xl border border-slate-200">
        <div className="relative sm:col-span-2">
          <Search className="h-4 w-4 text-slate-400 absolute start-3 top-2.5" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search employee code, name, designation..."
            className="w-full rounded-lg border border-slate-200 ps-9 pe-3 py-2 text-sm"
          />
        </div>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value as 'all' | 'teacher' | 'staff')}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          <option value="all">Teachers & Staff</option>
          <option value="teacher">Teachers (Asatiza)</option>
          <option value="staff">Administrative Staff</option>
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as 'all' | Teacher['status'])}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="on_leave">On Leave</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {/* Directory Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name & Designation</th>
              <th className="px-4 py-3">Division & Contact</th>
              <th className="px-4 py-3">Assigned Load</th>
              {canViewSalary && <th className="px-4 py-3">Honorarium</th>}
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredTeachers.length === 0 ? (
              <tr>
                <td colSpan={canViewSalary ? 7 : 6} className="px-4 py-8 text-center text-slate-500">
                  No teachers or staff found.
                </td>
              </tr>
            ) : (
              filteredTeachers.map((tch) => (
                <tr key={tch.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-800">
                    {tch.employeeCode}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{tch.fullName}</div>
                    <div className="text-xs text-slate-500">
                      {tch.designation} • {(tch.staffType || 'teacher') === 'staff' ? 'Staff' : 'Ustad'}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <div>{tch.departmentName}</div>
                    <div className="tabular-nums text-slate-500">{tch.phone || tch.email || '—'}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700 tabular-nums">
                    {(tch.assignedClassIds || []).length} Jamaats • {(tch.assignedSubjectIds || []).length} Subjects
                  </td>
                  {canViewSalary && (
                    <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-900">
                      ৳{tch.monthlySalaryBdt.toLocaleString()}
                    </td>
                  )}
                  <td className="px-4 py-3 text-xs capitalize">
                    <span
                      className={`font-semibold ${
                        tch.status === 'active'
                          ? 'text-emerald-800'
                          : tch.status === 'archived'
                            ? 'text-slate-500'
                            : 'text-amber-700'
                      }`}
                    >
                      {tch.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5 justify-end">
                      <button
                        type="button"
                        onClick={() => setProfileTeacher(tch)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(tch)}
                            className="p-1.5 text-slate-600 hover:text-emerald-900"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {tch.status !== 'archived' && (
                            <button
                              type="button"
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await updateTeacherProfile(tenantId, tch.id, {status: 'archived'}, fbUser);
                                  await onRefresh();
                                  onNotify('success', `${tch.fullName} archived.`);
                                } catch (err) {
                                  onNotify('error', err instanceof Error ? err.message : 'Archive failed.');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="p-1.5 text-slate-500 hover:text-amber-700"
                              title="Archive former staff"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await deleteTeacher(tenantId, tch.id);
                                await onRefresh();
                                onNotify('success', 'Record removed.');
                              } catch (err) {
                                onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* ADD / EDIT MODAL */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-xl border border-slate-200 bg-white p-6 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Users className="h-4 w-4 text-emerald-800" />
                {editingTeacher ? `Edit Profile — ${editingTeacher.fullName}` : 'Add Teacher / Staff'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Employee Code *</label>
                  <input
                    required
                    value={employeeCode}
                    onChange={(e) => setEmployeeCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Full Name *</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Role Category</label>
                  <select
                    value={staffType}
                    onChange={(e) => setStaffType(e.target.value as 'teacher' | 'staff')}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="teacher">Teacher (Ustad)</option>
                    <option value="staff">Administrative / Support Staff</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Designation *</label>
                  <input
                    required
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Department *</label>
                  <input
                    required
                    value={departmentName}
                    onChange={(e) => setDepartmentName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Qualification</label>
                  <input
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Joining Date</label>
                  <input
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Address</label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as Teacher['status'])}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="on_leave">On Leave</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                {canViewSalary && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Monthly Salary (BDT)</label>
                    <input
                      type="number"
                      min={0}
                      value={monthlySalaryBdt}
                      onChange={(e) => setMonthlySalaryBdt(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <ImageUploadField
                    label="শিক্ষক / স্টাফের ছবি"
                    value={photoUrl}
                    onChange={setPhotoUrl}
                    preset="avatar"
                    tenantId={tenantId}
                    helpText="JPG, PNG বা WebP সরাসরি আপলোড করুন অথবা https:// লিংক দিন।"
                    onNotify={onNotify}
                  />
                </div>
              </div>

              {/* Class & Subject Assignments */}
              {staffType === 'teacher' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <div>
                    <p className="text-xs font-semibold text-slate-700 mb-2">Assigned Jamaats / Classes</p>
                    <div className="max-h-36 overflow-y-auto space-y-1.5">
                      {classes.map((c) => (
                        <label key={c.id} className="flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={assignedClassIds.includes(c.id)}
                            onChange={(e) =>
                              setAssignedClassIds((prev) =>
                                e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
                              )
                            }
                          />
                          {c.nameEn}
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-700 mb-2">Assigned Subjects / Kitabs</p>
                    <div className="max-h-36 overflow-y-auto space-y-1.5">
                      {subjects.map((s) => (
                        <label key={s.id} className="flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={assignedSubjectIds.includes(s.id)}
                            onChange={(e) =>
                              setAssignedSubjectIds((prev) =>
                                e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                              )
                            }
                          />
                          {s.code} — {s.nameEn}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-900 px-5 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  Save Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TEACHER PROFILE VIEW MODAL */}
      {profileTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                {profileTeacher.photoUrl ? (
                  <img
                    src={profileTeacher.photoUrl}
                    alt={profileTeacher.fullName}
                    className="h-14 w-14 rounded-xl object-cover border border-slate-200"
                  />
                ) : (
                  <div className="h-14 w-14 rounded-xl bg-emerald-900 text-white flex items-center justify-center text-lg font-bold">
                    {profileTeacher.fullName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <h3 className="text-lg font-bold text-slate-900">{profileTeacher.fullName}</h3>
                  <p className="text-xs text-slate-600">
                    {profileTeacher.employeeCode} • {profileTeacher.designation}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setProfileTeacher(null)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm border-t border-slate-200 pt-3">
              <div><span className="text-slate-500">Division:</span> <strong>{profileTeacher.departmentName}</strong></div>
              <div><span className="text-slate-500">Qualification:</span> <strong>{profileTeacher.qualification || '—'}</strong></div>
              <div><span className="text-slate-500">Phone:</span> <strong className="tabular-nums">{profileTeacher.phone || '—'}</strong></div>
              <div><span className="text-slate-500">Email:</span> <strong>{profileTeacher.email || '—'}</strong></div>
              <div><span className="text-slate-500">Joining Date:</span> <strong className="tabular-nums">{profileTeacher.joiningDate || '—'}</strong></div>
              {canViewSalary && (
                <div><span className="text-slate-500">Monthly Honorarium:</span> <strong className="font-mono-tabular">৳{profileTeacher.monthlySalaryBdt.toLocaleString()}</strong></div>
              )}
              <div className="col-span-2"><span className="text-slate-500">Address:</span> <strong>{profileTeacher.address || '—'}</strong></div>
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-2 text-xs">
              <div>
                <span className="font-semibold text-slate-700">Assigned Jamaats:</span>{' '}
                {(profileTeacher.assignedClassIds || [])
                  .map((id) => classes.find((c) => c.id === id)?.nameEn || id)
                  .join(', ') || 'None assigned'}
              </div>
              <div>
                <span className="font-semibold text-slate-700">Assigned Subjects:</span>{' '}
                {(profileTeacher.assignedSubjectIds || [])
                  .map((id) => subjects.find((s) => s.id === id)?.nameEn || id)
                  .join(', ') || 'None assigned'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
