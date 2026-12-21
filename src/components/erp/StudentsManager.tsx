import React, {useMemo, useState} from 'react';
import {
  Archive,
  ArrowRightLeft,
  Download,
  Edit3,
  Eye,
  GraduationCap,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  createFullStudent,
  generateNextStudentCode,
  promoteOrTransferStudents,
  updateStudentProfile,
} from '../../services/erpService.ts';
import {deleteStudent} from '../../services/firestoreService.ts';
import {downloadCsv} from '../UIPrimitives.tsx';
import {ImageUploadField} from '../ImageUploadField.tsx';
import type {
  AcademicSection,
  AcademicYear,
  Department,
  ExamMarkEntry,
  Examination,
  FinanceTransaction,
  JamatClass,
  Student,
  StudentAttendance,
  StudentDocumentLink,
} from '../../types/madrasa.ts';

type ProfileTab =
  | 'personal'
  | 'guardian'
  | 'history'
  | 'attendance'
  | 'exams'
  | 'fees'
  | 'documents'
  | 'remarks';

interface StudentsManagerProps {
  tenantId: string;
  madrasaName: string;
  fbUser: FirebaseUser;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  canViewFinance: boolean;
  students: Student[];
  academicYears: AcademicYear[];
  departments: Department[];
  classes: JamatClass[];
  sections: AcademicSection[];
  studentAttendance: StudentAttendance[];
  examMarks: ExamMarkEntry[];
  examinations: Examination[];
  finance: FinanceTransaction[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const StudentsManager: React.FC<StudentsManagerProps> = ({
  tenantId,
  madrasaName,
  fbUser,
  canCreate,
  canEdit,
  canDelete,
  canExport,
  canViewFinance,
  students,
  academicYears,
  departments,
  classes,
  sections,
  studentAttendance,
  examMarks,
  examinations,
  finance,
  onRefresh,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterYearId, setFilterYearId] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterJamat, setFilterJamat] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | Student['status']>('active');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Form Modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [fullName, setFullName] = useState('');
  const [nameBn, setNameBn] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [admissionNo, setAdmissionNo] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianRelation, setGuardianRelation] = useState('Father');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [presentAddress, setPresentAddress] = useState('');
  const [permanentAddress, setPermanentAddress] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [previousInstitution, setPreviousInstitution] = useState('');
  const [admissionDate, setAdmissionDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [academicYearId, setAcademicYearId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [residentialType, setResidentialType] = useState<Student['residentialType']>('residential');
  const [photoUrl, setPhotoUrl] = useState('');
  const [docTitle, setDocTitle] = useState('');
  const [docUrl, setDocUrl] = useState('');
  const [documents, setDocuments] = useState<StudentDocumentLink[]>([]);
  const [remarks, setRemarks] = useState('');
  const [status, setStatus] = useState<Student['status']>('active');

  // Promote / Transfer Modal
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferAction, setTransferAction] = useState<'promoted' | 'transferred' | 'graduated' | 'archived'>('promoted');
  const [targetYearId, setTargetYearId] = useState('');
  const [targetDeptId, setTargetDeptId] = useState('');
  const [targetClassId, setTargetClassId] = useState('');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [transferNotes, setTransferNotes] = useState('');

  // 8-Tab Student Profile Modal
  const [profileStudent, setProfileStudent] = useState<Student | null>(null);
  const [profileTab, setProfileTab] = useState<ProfileTab>('personal');

  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];

  const openNewForm = () => {
    const nextCode = generateNextStudentCode(students);
    setEditingStudent(null);
    setFullName('');
    setNameBn('');
    setNameAr('');
    setAdmissionNo(nextCode);
    setFatherName('');
    setMotherName('');
    setGuardianName('');
    setGuardianRelation('Father');
    setGuardianPhone('');
    setDateOfBirth('');
    setGender('male');
    setPresentAddress('');
    setPermanentAddress('');
    setContactNumber('');
    setEmergencyContact('');
    setPreviousInstitution('');
    setAdmissionDate(new Date().toISOString().split('T')[0]);
    setAcademicYearId(currentYear?.id || '');
    setDepartmentId(departments[0]?.id || '');
    const firstCls = classes.find((c) => c.departmentId === departments[0]?.id) || classes[0];
    setClassId(firstCls?.id || '');
    setSectionId('');
    setResidentialType('residential');
    setPhotoUrl('');
    setDocuments([]);
    setRemarks('');
    setStatus('active');
    setShowFormModal(true);
  };

  const openEditForm = (stu: Student) => {
    setEditingStudent(stu);
    setFullName(stu.fullName);
    setNameBn(stu.nameBn || '');
    setNameAr(stu.nameAr || '');
    setAdmissionNo(stu.admissionNo);
    setFatherName(stu.fatherName || '');
    setMotherName(stu.motherName || '');
    setGuardianName(stu.guardianName);
    setGuardianRelation(stu.guardianRelation || 'Father');
    setGuardianPhone(stu.guardianPhone || '');
    setDateOfBirth(stu.dateOfBirth || '');
    setGender(stu.gender || 'male');
    setPresentAddress(stu.presentAddress || '');
    setPermanentAddress(stu.permanentAddress || '');
    setContactNumber(stu.contactNumber || '');
    setEmergencyContact(stu.emergencyContact || '');
    setPreviousInstitution(stu.previousInstitution || '');
    setAdmissionDate(stu.admissionDate || '');
    setAcademicYearId(stu.academicYearId || '');
    setDepartmentId(stu.departmentId || departments.find((d) => d.nameEn === stu.departmentName)?.id || '');
    setClassId(stu.classId || classes.find((c) => c.nameEn === stu.jamatName)?.id || '');
    setSectionId(stu.sectionId || '');
    setResidentialType(stu.residentialType);
    setPhotoUrl(stu.photoUrl || '');
    setDocuments(stu.documents || []);
    setRemarks(stu.remarks || '');
    setStatus(stu.status);
    setShowFormModal(true);
  };

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (filterStatus !== 'all' && s.status !== filterStatus) return false;
      if (filterYearId && s.academicYearId !== filterYearId) return false;
      if (filterDept && s.departmentName !== filterDept && s.departmentId !== filterDept) return false;
      if (filterJamat && s.jamatName !== filterJamat && s.classId !== filterJamat) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        (s.nameBn || '').toLowerCase().includes(q) ||
        s.admissionNo.toLowerCase().includes(q) ||
        (s.studentCode || '').toLowerCase().includes(q) ||
        s.guardianName.toLowerCase().includes(q) ||
        (s.guardianPhone || '').toLowerCase().includes(q)
      );
    });
  }, [students, searchQuery, filterStatus, filterYearId, filterDept, filterJamat]);

  const formClasses = useMemo(() => {
    if (!departmentId) return classes;
    const matched = classes.filter((c) => c.departmentId === departmentId);
    return matched.length > 0 ? matched : classes;
  }, [classes, departmentId]);

  const formSections = useMemo(
    () => sections.filter((sec) => sec.classId === classId && sec.isActive),
    [sections, classId],
  );

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNameBn = nameBn.trim();
    const cleanNameEn = fullName.trim();
    const effectiveFullName = cleanNameEn || cleanNameBn;

    if (admissionNo.trim().length < 1) {
      onNotify('error', 'ভর্তি / ছাত্র কোড দেওয়া আবশ্যক।');
      return;
    }
    if (cleanNameBn.length < 2 && cleanNameEn.length < 2) {
      onNotify('error', 'ছাত্রের নাম (বাংলা) কমপক্ষে ২ অক্ষরের হতে হবে।');
      return;
    }
    if (guardianName.trim().length < 2) {
      onNotify('error', 'অভিভাবকের নাম কমপক্ষে ২ অক্ষরের হতে হবে।');
      return;
    }

    const deptObj = departments.find((d) => d.id === departmentId);
    const clsObj = classes.find((c) => c.id === classId);
    const secObj = sections.find((s) => s.id === sectionId);
    const yrObj = academicYears.find((y) => y.id === academicYearId);

    setBusy(true);
    try {
      const payload = {
        studentCode: editingStudent?.studentCode || admissionNo.trim(),
        admissionNo: admissionNo.trim(),
        fullName: effectiveFullName,
        nameBn: cleanNameBn || undefined,
        nameAr: nameAr.trim() || undefined,
        fatherName: fatherName.trim() || undefined,
        motherName: motherName.trim() || undefined,
        guardianName: guardianName.trim(),
        guardianRelation: guardianRelation.trim() || undefined,
        guardianPhone: guardianPhone.trim() || undefined,
        dateOfBirth: dateOfBirth || undefined,
        gender,
        presentAddress: presentAddress.trim() || undefined,
        permanentAddress: permanentAddress.trim() || undefined,
        contactNumber: contactNumber.trim() || undefined,
        emergencyContact: emergencyContact.trim() || undefined,
        previousInstitution: previousInstitution.trim() || undefined,
        admissionDate: admissionDate || undefined,
        academicYearId: yrObj?.id || undefined,
        academicYearName: yrObj?.name || undefined,
        departmentId: deptObj?.id || undefined,
        departmentName: deptObj?.nameEn || editingStudent?.departmentName || 'Kitab Division',
        classId: clsObj?.id || undefined,
        jamatName: clsObj?.nameEn || editingStudent?.jamatName || 'Mizan',
        sectionId: secObj?.id || undefined,
        sectionName: secObj?.name || undefined,
        residentialType,
        photoUrl: photoUrl.trim() || undefined,
        documents,
        remarks: remarks.trim() || undefined,
        status,
      };

      if (editingStudent) {
        await updateStudentProfile(tenantId, editingStudent.id, payload, fbUser);
        onNotify('success', `Updated student ${fullName}.`);
      } else {
        await createFullStudent(tenantId, payload, fbUser);
        onNotify('success', `Enrolled student ${fullName} (${admissionNo}).`);
      }
      await onRefresh();
      setShowFormModal(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save student.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkPromoteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const targets = students.filter((s) => selectedIds.includes(s.id));
    if (targets.length === 0) return;

    const yrObj = academicYears.find((y) => y.id === targetYearId);
    const deptObj = departments.find((d) => d.id === targetDeptId);
    const clsObj = classes.find((c) => c.id === targetClassId);
    const secObj = sections.find((s) => s.id === targetSectionId);

    setBusy(true);
    try {
      await promoteOrTransferStudents({
        tenantId,
        students: targets,
        action: transferAction,
        targetAcademicYearId: yrObj?.id,
        targetAcademicYearName: yrObj?.name,
        targetDepartmentId: deptObj?.id,
        targetDepartmentName: deptObj?.nameEn,
        targetClassId: clsObj?.id,
        targetJamatName: clsObj?.nameEn,
        targetSectionId: secObj?.id,
        targetSectionName: secObj?.name,
        notes: transferNotes,
        actorUser: fbUser,
      });
      await onRefresh();
      setSelectedIds([]);
      setTransferModalOpen(false);
      onNotify('success', `Updated ${targets.length} student record(s) (${transferAction}).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to process student update.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (!canExport) return;
    downloadCsv(
      `madrasa-students-${new Date().toISOString().split('T')[0]}.csv`,
      [
        'Student Code',
        'Admission No',
        'Full Name',
        'Bangla Name',
        'Father Name',
        'Guardian',
        'Guardian Phone',
        'Department',
        'Jamaat',
        'Section',
        'Residential',
        'Status',
      ],
      filteredStudents.map((s) => [
        s.studentCode || s.admissionNo,
        s.admissionNo,
        s.fullName,
        s.nameBn || '',
        s.fatherName || '',
        s.guardianName,
        s.guardianPhone || '',
        s.departmentName,
        s.jamatName,
        s.sectionName || '',
        s.residentialType,
        s.status,
      ]),
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredStudents.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredStudents.map((s) => s.id));
    }
  };

  // Live profile data lookups
  const profileAttendance = useMemo(
    () => (profileStudent ? studentAttendance.filter((a) => a.studentId === profileStudent.id) : []),
    [profileStudent, studentAttendance],
  );
  const profileMarks = useMemo(
    () => (profileStudent ? examMarks.filter((m) => m.studentId === profileStudent.id) : []),
    [profileStudent, examMarks],
  );
  const profileFees = useMemo(
    () =>
      profileStudent && canViewFinance
        ? finance.filter((f) => f.studentId === profileStudent.id)
        : [],
    [profileStudent, finance, canViewFinance],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Student Registry & Profiles</h2>
          <p className="text-sm text-slate-600">
            Manage complete Qawmi student records, promotions, transfers, archival, and 8-tab printable dossiers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEdit && selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTransferAction('promoted');
                setTargetYearId(currentYear?.id || '');
                setTargetDeptId('');
                setTargetClassId('');
                setTargetSectionId('');
                setTransferNotes('');
                setTransferModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" /> Promote / Transfer ({selectedIds.length})
            </button>
          )}
          {canExport && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={openNewForm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Admit Student
            </button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-white p-4 rounded-xl border border-slate-200">
        <div className="relative lg:col-span-2">
          <Search className="h-4 w-4 text-slate-400 absolute start-3 top-2.5" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, admission no, student code, phone..."
            className="w-full rounded-lg border border-slate-200 ps-9 pe-3 py-2 text-sm"
          />
        </div>
        <select
          value={filterYearId}
          onChange={(e) => setFilterYearId(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          <option value="">All Academic Years</option>
          {academicYears.map((y) => (
            <option key={y.id} value={y.id}>
              {y.name}
            </option>
          ))}
        </select>
        <select
          value={filterJamat}
          onChange={(e) => setFilterJamat(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          <option value="">All Jamaats / Classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nameEn}
            </option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as 'all' | Student['status'])}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="leave">On Leave</option>
          <option value="transferred">Transferred</option>
          <option value="graduated">Graduated</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {/* Department quick filter */}
      {departments.length > 0 && (
        <div className="flex flex-wrap gap-1.5 items-center">
          <button
            type="button"
            onClick={() => setFilterDept('')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              filterDept === '' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            All Divisions ({students.length})
          </button>
          {departments.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setFilterDept(d.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                filterDept === d.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {d.nameEn}
            </button>
          ))}
        </div>
      )}

      {/* Students Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              {canEdit && (
                <th className="px-4 py-3 w-8">
                  <input
                    type="checkbox"
                    checked={filteredStudents.length > 0 && selectedIds.length === filteredStudents.length}
                    onChange={toggleSelectAll}
                  />
                </th>
              )}
              <th className="px-4 py-3">ID / Admission #</th>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Guardian & Contact</th>
              <th className="px-4 py-3">Jamaat / Division</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredStudents.length === 0 ? (
              <tr>
                <td colSpan={canEdit ? 7 : 6} className="px-4 py-8 text-center text-slate-500">
                  No students match the selected filters.
                </td>
              </tr>
            ) : (
              filteredStudents.map((stu) => (
                <tr key={stu.id} className="hover:bg-slate-50/60">
                  {canEdit && (
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(stu.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, stu.id] : prev.filter((id) => id !== stu.id),
                          )
                        }
                      />
                    </td>
                  )}
                  <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-800">
                    <div>{stu.studentCode || stu.admissionNo}</div>
                    {stu.studentCode && stu.studentCode !== stu.admissionNo && (
                      <div className="text-[11px] text-slate-500">{stu.admissionNo}</div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      {stu.photoUrl ? (
                        <img
                          src={stu.photoUrl}
                          alt={stu.nameBn || stu.fullName}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 object-cover bg-white"
                        />
                      ) : (
                        <div className="h-9 w-9 shrink-0 rounded-lg bg-emerald-900/10 text-emerald-900 flex items-center justify-center text-xs font-bold">
                          {(stu.nameBn || stu.fullName).charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="font-semibold text-slate-900">{stu.nameBn || stu.fullName}</div>
                        {((stu.nameBn && stu.fullName && stu.fullName !== stu.nameBn) || stu.nameAr) && (
                          <div className="text-xs text-slate-500">
                            {stu.nameBn && stu.fullName !== stu.nameBn ? stu.fullName : ''}
                            {stu.nameBn && stu.fullName !== stu.nameBn && stu.nameAr ? ' • ' : ''}
                            {stu.nameAr || ''}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <div>{stu.guardianName}</div>
                    <div className="tabular-nums text-slate-500">{stu.guardianPhone || stu.contactNumber || '—'}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <div className="font-medium text-slate-900">
                      {stu.jamatName} {stu.sectionName ? `(${stu.sectionName})` : ''}
                    </div>
                    <div className="text-slate-500">
                      {stu.departmentName} • {stu.residentialType.replace('_', ' ')}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs capitalize">
                    <span
                      className={`font-semibold ${
                        stu.status === 'active'
                          ? 'text-emerald-800'
                          : stu.status === 'archived' || stu.status === 'transferred'
                            ? 'text-slate-500'
                            : 'text-amber-700'
                      }`}
                    >
                      {stu.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5 justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileStudent(stu);
                          setProfileTab('personal');
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Eye className="h-3.5 w-3.5" /> Profile
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(stu)}
                            className="p-1.5 text-slate-600 hover:text-emerald-900"
                            title="Edit student"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {stu.status !== 'archived' && (
                            <button
                              type="button"
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await promoteOrTransferStudents({
                                    tenantId,
                                    students: [stu],
                                    action: 'archived',
                                    notes: 'Archived from student directory',
                                    actorUser: fbUser,
                                  });
                                  await onRefresh();
                                  onNotify('success', `${stu.fullName} archived (records preserved).`);
                                } catch (err) {
                                  onNotify('error', err instanceof Error ? err.message : 'Archive failed.');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="p-1.5 text-slate-500 hover:text-amber-700"
                              title="Archive student"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await deleteStudent(tenantId, stu.id, fbUser);
                              await onRefresh();
                              onNotify('success', 'Student deleted.');
                            } catch (err) {
                              onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                          title="Delete student"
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

      {/* ADD / EDIT STUDENT MODAL */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-xl border border-slate-200 bg-white p-6 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-slate-900">
                {editingStudent ? `Edit Student — ${editingStudent.fullName}` : 'Student Admission & Registration'}
              </h3>
              <button type="button" onClick={() => setShowFormModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveStudent} className="mt-4 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">ভর্তি / ছাত্র কোড *</label>
                  <input
                    required
                    minLength={1}
                    maxLength={40}
                    value={admissionNo}
                    onChange={(e) => setAdmissionNo(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">ছাত্রের নাম (বাংলা) *</label>
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    value={nameBn}
                    onChange={(e) => setNameBn(e.target.value)}
                    placeholder="যেমন: মুহাম্মাদ আবদুল্লাহ"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">ছাত্রের নাম (ইংরেজি — ঐচ্ছিক)</label>
                  <input
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="যেমন: Muhammad Abdullah"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">ছাত্রের নাম (আরবি — ঐচ্ছিক)</label>
                  <input
                    maxLength={120}
                    value={nameAr}
                    onChange={(e) => setNameAr(e.target.value)}
                    dir="rtl"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Father's Name</label>
                  <input
                    maxLength={120}
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Mother's Name</label>
                  <input
                    maxLength={120}
                    value={motherName}
                    onChange={(e) => setMotherName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Guardian Name *</label>
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Guardian Phone</label>
                  <input
                    maxLength={30}
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Emergency Contact</label>
                  <input
                    maxLength={30}
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Gender</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'male' | 'female')}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Admission Date</label>
                  <input
                    type="date"
                    value={admissionDate}
                    onChange={(e) => setAdmissionDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Academic Year</label>
                  <select
                    value={academicYearId}
                    onChange={(e) => setAcademicYearId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">Select Year</option>
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
                  <select
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Jamaat / Class</label>
                  <select
                    value={classId}
                    onChange={(e) => {
                      setClassId(e.target.value);
                      setSectionId('');
                    }}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    {formClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Section</label>
                  <select
                    value={sectionId}
                    onChange={(e) => setSectionId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">No Specific Section</option>
                    {formSections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Residential Type</label>
                  <select
                    value={residentialType}
                    onChange={(e) => setResidentialType(e.target.value as Student['residentialType'])}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="residential">Residential</option>
                    <option value="non_residential">Non-Residential</option>
                    <option value="lillah">Lillah Boarding</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as Student['status'])}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="leave">Leave</option>
                    <option value="transferred">Transferred</option>
                    <option value="graduated">Graduated</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Present Address</label>
                  <input
                    maxLength={300}
                    value={presentAddress}
                    onChange={(e) => setPresentAddress(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Permanent Address</label>
                  <input
                    maxLength={300}
                    value={permanentAddress}
                    onChange={(e) => setPermanentAddress(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Previous Institution</label>
                  <input
                    maxLength={160}
                    value={previousInstitution}
                    onChange={(e) => setPreviousInstitution(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <ImageUploadField
                    label="ছাত্রের ছবি"
                    value={photoUrl}
                    onChange={setPhotoUrl}
                    preset="avatar"
                    tenantId={tenantId}
                    helpText="JPG, PNG বা WebP সরাসরি আপলোড করুন অথবা https:// লিংক দিন।"
                    onNotify={onNotify}
                  />
                </div>
              </div>

              {/* Documents attachment list */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                <p className="text-xs font-semibold text-slate-700">Student Documents (Birth Certificate, TC, NID)</p>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="Document Name"
                    className="flex-1 min-w-[140px] rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={docUrl}
                    onChange={(e) => setDocUrl(e.target.value)}
                    placeholder="https://document-url"
                    className="flex-1 min-w-[180px] rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!docTitle.trim() || !docUrl.trim()) return;
                      setDocuments((prev) => [...prev, {name: docTitle.trim(), docType: 'record', url: docUrl.trim()}]);
                      setDocTitle('');
                      setDocUrl('');
                    }}
                    className="rounded bg-slate-800 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Add Doc
                  </button>
                </div>
                {documents.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {documents.map((docItem, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                      >
                        {docItem.name}
                        <button
                          type="button"
                          onClick={() => setDocuments((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-600"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Remarks / Ustad Notes</label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-900 px-5 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {editingStudent ? 'Save Changes' : 'Register Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PROMOTE / TRANSFER / ARCHIVE MODAL */}
      {transferModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-emerald-800" />
                Promote / Transfer / Archive ({selectedIds.length} selected)
              </h3>
              <button type="button" onClick={() => setTransferModalOpen(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleBulkPromoteTransfer} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Action Type</label>
                <select
                  value={transferAction}
                  onChange={(e) =>
                    setTransferAction(e.target.value as 'promoted' | 'transferred' | 'graduated' | 'archived')
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="promoted">Promote to Next Jamaat & Year</option>
                  <option value="transferred">Transfer to Another Jamaat / Institution</option>
                  <option value="graduated">Mark as Graduated (Farigh)</option>
                  <option value="archived">Archive (Preserve History)</option>
                </select>
              </div>
              {transferAction !== 'archived' && (
                <>
                  <select
                    value={targetYearId}
                    onChange={(e) => setTargetYearId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">Target Academic Year</option>
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={targetDeptId}
                    onChange={(e) => setTargetDeptId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">Keep or Select Target Department</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nameEn}
                      </option>
                    ))}
                  </select>
                  <select
                    value={targetClassId}
                    onChange={(e) => setTargetClassId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">Target Jamaat / Class</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameEn}
                      </option>
                    ))}
                  </select>
                  <select
                    value={targetSectionId}
                    onChange={(e) => setTargetSectionId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">Target Section (Optional)</option>
                    {sections
                      .filter((s) => !targetClassId || s.classId === targetClassId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </>
              )}
              <textarea
                rows={2}
                value={transferNotes}
                onChange={(e) => setTransferNotes(e.target.value)}
                placeholder="Reason or remarks recorded in academic history..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  Confirm & Update History
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8-TAB PRINTABLE STUDENT PROFILE MODAL */}
      {profileStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <div className="print-container w-full max-w-4xl rounded-xl border border-slate-200 bg-white p-6 my-8 max-h-[92vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-4">
                {profileStudent.photoUrl ? (
                  <img
                    src={profileStudent.photoUrl}
                    alt={profileStudent.fullName}
                    className="h-16 w-16 rounded-xl object-cover border border-slate-200"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-xl bg-emerald-900 text-white flex items-center justify-center text-xl font-bold">
                    {profileStudent.fullName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">{madrasaName}</p>
                  <h3 className="text-xl font-bold text-slate-900">
                    {profileStudent.nameBn || profileStudent.fullName}
                  </h3>
                  <p className="text-xs text-slate-600 tabular-nums">
                    ID: {profileStudent.studentCode || profileStudent.admissionNo} • {profileStudent.jamatName}
                    {profileStudent.sectionName ? ` (${profileStudent.sectionName})` : ''} • Status:{' '}
                    <span className="capitalize font-semibold">{profileStudent.status}</span>
                  </p>
                </div>
              </div>
              <div className="no-print flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Dossier
                </button>
                <button
                  type="button"
                  onClick={() => setProfileStudent(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* 8 Profile Tabs */}
            <div className="no-print flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
              {(
                [
                  ['personal', '1. Personal'],
                  ['guardian', '2. Guardian'],
                  ['history', '3. Academic History'],
                  ['attendance', '4. Attendance'],
                  ['exams', '5. Exam Results'],
                  ['fees', '6. Fee & Payments'],
                  ['documents', '7. Documents'],
                  ['remarks', '8. Remarks'],
                ] as [ProfileTab, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setProfileTab(id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                    profileTab === id
                      ? 'bg-emerald-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {profileTab === 'personal' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div><span className="text-slate-500">Full Name:</span> <strong className="text-slate-900">{profileStudent.fullName}</strong></div>
                <div><span className="text-slate-500">Bangla Name:</span> <strong className="text-slate-900">{profileStudent.nameBn || '—'}</strong></div>
                <div><span className="text-slate-500">Arabic Name:</span> <strong className="text-slate-900">{profileStudent.nameAr || '—'}</strong></div>
                <div><span className="text-slate-500">Date of Birth:</span> <strong className="text-slate-900 tabular-nums">{profileStudent.dateOfBirth || '—'}</strong></div>
                <div><span className="text-slate-500">Gender:</span> <strong className="text-slate-900 capitalize">{profileStudent.gender || 'male'}</strong></div>
                <div><span className="text-slate-500">Admission Date:</span> <strong className="text-slate-900 tabular-nums">{profileStudent.admissionDate || '—'}</strong></div>
                <div><span className="text-slate-500">Division:</span> <strong className="text-slate-900">{profileStudent.departmentName}</strong></div>
                <div><span className="text-slate-500">Residential:</span> <strong className="text-slate-900 capitalize">{profileStudent.residentialType.replace('_', ' ')}</strong></div>
                <div><span className="text-slate-500">Present Address:</span> <strong className="text-slate-900">{profileStudent.presentAddress || '—'}</strong></div>
                <div><span className="text-slate-500">Permanent Address:</span> <strong className="text-slate-900">{profileStudent.permanentAddress || '—'}</strong></div>
                <div><span className="text-slate-500">Previous Institution:</span> <strong className="text-slate-900">{profileStudent.previousInstitution || '—'}</strong></div>
              </div>
            )}

            {profileTab === 'guardian' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div><span className="text-slate-500">Father's Name:</span> <strong className="text-slate-900">{profileStudent.fatherName || '—'}</strong></div>
                <div><span className="text-slate-500">Mother's Name:</span> <strong className="text-slate-900">{profileStudent.motherName || '—'}</strong></div>
                <div><span className="text-slate-500">Primary Guardian:</span> <strong className="text-slate-900">{profileStudent.guardianName}</strong></div>
                <div><span className="text-slate-500">Relation:</span> <strong className="text-slate-900">{profileStudent.guardianRelation || 'Guardian'}</strong></div>
                <div><span className="text-slate-500">Guardian Phone:</span> <strong className="text-slate-900 tabular-nums">{profileStudent.guardianPhone || '—'}</strong></div>
                <div><span className="text-slate-500">Emergency Contact:</span> <strong className="text-slate-900 tabular-nums">{profileStudent.emergencyContact || '—'}</strong></div>
              </div>
            )}

            {profileTab === 'history' && (
              <div className="space-y-2">
                {!profileStudent.academicHistory?.length ? (
                  <p className="text-sm text-slate-500">No historical transitions recorded yet.</p>
                ) : (
                  profileStudent.academicHistory.map((h, i) => (
                    <div key={i} className="rounded-lg border border-slate-200 p-3 flex items-center justify-between text-sm">
                      <div>
                        <span className="font-semibold capitalize text-slate-900">{h.action}</span> → {h.jamatName}
                        {h.sectionName ? ` (${h.sectionName})` : ''} ({h.academicYear})
                        {h.notes && <p className="text-xs text-slate-500 mt-0.5">{h.notes}</p>}
                      </div>
                      <span className="text-xs text-slate-500 tabular-nums">{h.date}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {profileTab === 'attendance' && (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-3 text-center">
                  <div className="rounded-lg border border-slate-200 p-2.5">
                    <div className="text-xs text-slate-500">Present</div>
                    <div className="text-lg font-bold text-emerald-800 tabular-nums">
                      {profileAttendance.filter((a) => a.status === 'present').length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2.5">
                    <div className="text-xs text-slate-500">Absent</div>
                    <div className="text-lg font-bold text-red-700 tabular-nums">
                      {profileAttendance.filter((a) => a.status === 'absent').length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2.5">
                    <div className="text-xs text-slate-500">Late</div>
                    <div className="text-lg font-bold text-amber-700 tabular-nums">
                      {profileAttendance.filter((a) => a.status === 'late').length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2.5">
                    <div className="text-xs text-slate-500">Leave</div>
                    <div className="text-lg font-bold text-slate-700 tabular-nums">
                      {profileAttendance.filter((a) => a.status === 'leave').length}
                    </div>
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {profileAttendance.length === 0 ? (
                    <p className="p-4 text-sm text-slate-500">No daily attendance entries recorded.</p>
                  ) : (
                    profileAttendance.map((att) => (
                      <div key={att.id} className="px-3 py-2 flex items-center justify-between text-xs">
                        <span className="tabular-nums font-medium">{att.date}</span>
                        <span>{att.jamatName}</span>
                        <span className="capitalize font-semibold">{att.status}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {profileTab === 'exams' && (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                    <tr>
                      <th className="px-3 py-2">Examination</th>
                      <th className="px-3 py-2">Subject</th>
                      <th className="px-3 py-2">Marks</th>
                      <th className="px-3 py-2">Taqdir / Grade</th>
                      <th className="px-3 py-2">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profileMarks.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                          No examination marks entered for this student yet.
                        </td>
                      </tr>
                    ) : (
                      profileMarks.map((m) => {
                        const examObj = examinations.find((ex) => ex.id === m.examId);
                        return (
                          <tr key={m.id}>
                            <td className="px-3 py-2 font-medium text-slate-900">{examObj?.name || m.examId}</td>
                            <td className="px-3 py-2">{m.subjectName}</td>
                            <td className="px-3 py-2 tabular-nums">
                              {m.marksObtained} / {m.fullMarks}
                            </td>
                            <td className="px-3 py-2 font-medium">{m.gradeLabel}</td>
                            <td className="px-3 py-2 font-semibold">{m.passed ? 'Pass' : 'Fail'}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {profileTab === 'fees' && (
              <div>
                {!canViewFinance ? (
                  <p className="text-sm text-slate-500">Financial voucher history is restricted to authorized finance roles.</p>
                ) : profileFees.length === 0 ? (
                  <p className="text-sm text-slate-500">No linked fee/payment vouchers found for this student.</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                        <tr>
                          <th className="px-3 py-2">Voucher #</th>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Category</th>
                          <th className="px-3 py-2">Amount (BDT)</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {profileFees.map((tx) => (
                          <tr key={tx.id}>
                            <td className="px-3 py-2 font-mono-tabular">{tx.voucherNo}</td>
                            <td className="px-3 py-2 tabular-nums">{tx.txDate}</td>
                            <td className="px-3 py-2">{tx.category}</td>
                            <td className="px-3 py-2 tabular-nums font-semibold">৳{tx.amountBdt.toLocaleString()}</td>
                            <td className="px-3 py-2 capitalize">{tx.approvalStatus || 'approved'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {profileTab === 'documents' && (
              <div className="space-y-2">
                {!profileStudent.documents?.length ? (
                  <p className="text-sm text-slate-500">No documents attached.</p>
                ) : (
                  profileStudent.documents.map((docItem, idx) => (
                    <div key={idx} className="rounded-lg border border-slate-200 p-3 flex items-center justify-between text-sm">
                      <span className="font-medium text-slate-900">{docItem.name}</span>
                      <a
                        href={docItem.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-emerald-800 underline"
                      >
                        Open Document
                      </a>
                    </div>
                  ))
                )}
              </div>
            )}

            {profileTab === 'remarks' && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 whitespace-pre-line">
                {profileStudent.remarks || 'No disciplinary or academic remarks recorded.'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
