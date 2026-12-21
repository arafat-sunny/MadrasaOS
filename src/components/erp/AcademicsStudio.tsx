import React, {useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarRange,
  CheckCircle2,
  Edit3,
  Layers,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  assignSubjectToClass,
  createAcademicSection,
  createAcademicTerm,
  createAcademicYear,
  createSubject,
  createSyllabus,
  deleteAcademicSection,
  deleteAcademicTerm,
  deleteAcademicYear,
  deleteClassSubject,
  deleteDepartment,
  deleteJamatClass,
  deleteSubject,
  deleteSyllabus,
  provisionQawmiAcademicPreset,
  updateAcademicSection,
  updateAcademicTerm,
  updateAcademicYear,
  updateClassSubject,
  updateDepartment,
  updateJamatClass,
  updateSubject,
  updateSyllabus,
} from '../../services/erpService.ts';
import {createDepartment, createJamatClass} from '../../services/firestoreService.ts';
import type {
  AcademicSection,
  AcademicTerm,
  AcademicYear,
  ClassSubject,
  Department,
  JamatClass,
  Subject,
  SubjectCategory,
  Syllabus,
  Teacher,
} from '../../types/madrasa.ts';

type SubTab = 'years' | 'depts' | 'sections' | 'subjects' | 'mapping' | 'syllabus';

interface AcademicsStudioProps {
  tenantId: string;
  fbUser: FirebaseUser;
  canEdit: boolean;
  academicYears: AcademicYear[];
  academicTerms: AcademicTerm[];
  departments: Department[];
  classes: JamatClass[];
  sections: AcademicSection[];
  subjects: Subject[];
  classSubjects: ClassSubject[];
  syllabuses: Syllabus[];
  teachers: Teacher[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const AcademicsStudio: React.FC<AcademicsStudioProps> = ({
  tenantId,
  fbUser,
  canEdit,
  academicYears,
  academicTerms,
  departments,
  classes,
  sections,
  subjects,
  classSubjects,
  syllabuses,
  teachers,
  onRefresh,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('years');
  const [busy, setBusy] = useState(false);

  // Academic Year form
  const [yearName, setYearName] = useState('');
  const [yearHijri, setYearHijri] = useState('');
  const [yearStart, setYearStart] = useState('2026-01-15');
  const [yearEnd, setYearEnd] = useState('2026-12-20');
  const [yearCurrent, setYearCurrent] = useState(false);

  // Term form
  const [termYearId, setTermYearId] = useState('');
  const [termNameEn, setTermNameEn] = useState('');
  const [termNameBn, setTermNameBn] = useState('');
  const [termNameAr, setTermNameAr] = useState('');

  // Department form
  const [deptEditingId, setDeptEditingId] = useState<string | null>(null);
  const [deptNameEn, setDeptNameEn] = useState('');
  const [deptNameBn, setDeptNameBn] = useState('');
  const [deptNameAr, setDeptNameAr] = useState('');
  const [deptHead, setDeptHead] = useState('');
  const [deptDesc, setDeptDesc] = useState('');

  // Class / Jamat form
  const [clsEditingId, setClsEditingId] = useState<string | null>(null);
  const [clsDeptId, setClsDeptId] = useState('');
  const [clsNameEn, setClsNameEn] = useState('');
  const [clsNameBn, setClsNameBn] = useState('');
  const [clsNameAr, setClsNameAr] = useState('');
  const [clsCapacity, setClsCapacity] = useState('45');
  const [clsTeacherId, setClsTeacherId] = useState('');

  // Section form
  const [secClassId, setSecClassId] = useState('');
  const [secName, setSecName] = useState('');
  const [secRoom, setSecRoom] = useState('');
  const [secCap, setSecCap] = useState('40');

  // Subject form
  const [subCode, setSubCode] = useState('');
  const [subNameEn, setSubNameEn] = useState('');
  const [subNameBn, setSubNameBn] = useState('');
  const [subNameAr, setSubNameAr] = useState('');
  const [subCategory, setSubCategory] = useState<SubjectCategory>('kitab');

  // Class-Subject Assignment form
  const [mapYearId, setMapYearId] = useState('');
  const [mapClassId, setMapClassId] = useState('');
  const [mapSubjectId, setMapSubjectId] = useState('');
  const [mapTeacherId, setMapTeacherId] = useState('');
  const [mapFullMarks, setMapFullMarks] = useState('100');
  const [mapPassMarks, setMapPassMarks] = useState('33');

  // Syllabus form
  const [sylEditingId, setSylEditingId] = useState<string | null>(null);
  const [sylYearId, setSylYearId] = useState('');
  const [sylClassId, setSylClassId] = useState('');
  const [sylSubjectId, setSylSubjectId] = useState('');
  const [sylTermId, setSylTermId] = useState('');
  const [sylKitab, setSylKitab] = useState('');
  const [sylChapters, setSylChapters] = useState('');
  const [sylNotes, setSylNotes] = useState('');

  const activeYearDefault = academicYears.find((y) => y.isCurrent)?.id || academicYears[0]?.id || '';

  const runAction = async (fn: () => Promise<void>, successMessage: string) => {
    setBusy(true);
    try {
      await fn();
      await onRefresh();
      onNotify('success', successMessage);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleProvisionPreset = (preset: 'befaq_kitab' | 'noorani_hifz') =>
    runAction(
      () => provisionQawmiAcademicPreset(tenantId, preset, fbUser),
      `Provisioned ${preset === 'befaq_kitab' ? 'Dars-e-Nizami (Kitab)' : 'Noorani & Hifz'} academic structure.`,
    );

  const tabs: {id: SubTab; label: string}[] = [
    {id: 'years', label: 'Years & Terms'},
    {id: 'depts', label: 'Departments & Jamaats'},
    {id: 'sections', label: 'Sections'},
    {id: 'subjects', label: 'Subjects / Kitabs'},
    {id: 'mapping', label: 'Class-Subject Mapping'},
    {id: 'syllabus', label: 'Syllabuses'},
  ];

  const sortedYears = [...academicYears].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const sortedDepts = [...departments].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const sortedClasses = [...classes].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const sortedSubjects = [...subjects].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Flexible Academic Architecture</h2>
          <p className="text-sm text-slate-600">
            Configure academic years, terms, departments, Jamaats/classes, sections, subjects, and syllabuses independently for this madrasa.
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleProvisionPreset('befaq_kitab')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 hover:bg-emerald-100 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" /> Load Befaq Kitab Preset
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleProvisionPreset('noorani_hifz')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" /> Load Noorani & Hifz Preset
            </button>
          </div>
        )}
      </div>

      {/* Sub-navigation bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              subTab === t.id
                ? 'bg-emerald-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: ACADEMIC YEARS & TERMS */}
      {subTab === 'years' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center gap-2">
              <CalendarRange className="h-4 w-4 text-emerald-800" />
              <h3 className="text-base font-semibold text-slate-900">Academic Years</h3>
            </div>
            {canEdit && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!yearName.trim()) return;
                  runAction(async () => {
                    await createAcademicYear(
                      tenantId,
                      {
                        name: yearName,
                        hijriRange: yearHijri,
                        startDate: yearStart,
                        endDate: yearEnd,
                        isCurrent: yearCurrent,
                        isActive: true,
                        sortOrder: sortedYears.length + 1,
                      },
                      fbUser,
                    );
                    setYearName('');
                    setYearHijri('');
                    setYearCurrent(false);
                  }, 'Academic year created.');
                }}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200"
              >
                <input
                  required
                  value={yearName}
                  onChange={(e) => setYearName(e.target.value)}
                  placeholder="Session Name (e.g. 2026-2027)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  value={yearHijri}
                  onChange={(e) => setYearHijri(e.target.value)}
                  placeholder="Hijri Range (e.g. 1447-1448 AH)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  type="date"
                  required
                  value={yearStart}
                  onChange={(e) => setYearStart(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  type="date"
                  required
                  value={yearEnd}
                  onChange={(e) => setYearEnd(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={yearCurrent}
                    onChange={(e) => setYearCurrent(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Set as Active Session
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Year
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-100">
              {sortedYears.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">No academic years configured yet.</p>
              ) : (
                sortedYears.map((yr) => (
                  <div key={yr.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900">{yr.name}</span>
                        {yr.isCurrent && (
                          <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                            Current
                          </span>
                        )}
                        {!yr.isActive && (
                          <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded">Inactive</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {yr.hijriRange ? `${yr.hijriRange} • ` : ''}
                        {yr.startDate} → {yr.endDate}
                      </p>
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!yr.isCurrent && (
                          <button
                            type="button"
                            onClick={() =>
                              runAction(
                                () => updateAcademicYear(tenantId, yr.id, {isCurrent: true, isActive: true}),
                                `${yr.name} marked as current session.`,
                              )
                            }
                            className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            Set Current
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () => updateAcademicYear(tenantId, yr.id, {isActive: !yr.isActive}),
                              'Academic year status updated.',
                            )
                          }
                          className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          {yr.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => runAction(() => deleteAcademicYear(tenantId, yr.id), 'Academic year deleted.')}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                          aria-label="Delete academic year"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Academic Terms / Semesters</h3>
            {canEdit && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const yId = termYearId || activeYearDefault;
                  if (!yId || !termNameEn.trim()) return;
                  runAction(async () => {
                    await createAcademicTerm(tenantId, {
                      academicYearId: yId,
                      nameEn: termNameEn,
                      nameBn: termNameBn || termNameEn,
                      nameAr: termNameAr || termNameEn,
                      isActive: true,
                      sortOrder: academicTerms.length + 1,
                    });
                    setTermNameEn('');
                    setTermNameBn('');
                    setTermNameAr('');
                  }, 'Academic term added.');
                }}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200"
              >
                <select
                  value={termYearId || activeYearDefault}
                  onChange={(e) => setTermYearId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select Academic Year</option>
                  {sortedYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={termNameEn}
                  onChange={(e) => setTermNameEn(e.target.value)}
                  placeholder="Term Name (English)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  value={termNameBn}
                  onChange={(e) => setTermNameBn(e.target.value)}
                  placeholder="Term Name (Bangla)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  value={termNameAr}
                  onChange={(e) => setTermNameAr(e.target.value)}
                  placeholder="Term Name (Arabic)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || sortedYears.length === 0}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Term
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-100">
              {academicTerms.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">No terms defined yet.</p>
              ) : (
                academicTerms.map((term) => {
                  const yr = academicYears.find((y) => y.id === term.academicYearId);
                  return (
                    <div key={term.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-slate-900">
                          {term.nameEn} <span className="text-slate-500">({term.nameBn})</span>
                        </p>
                        <p className="text-xs text-slate-500">{yr?.name || term.academicYearId}</p>
                      </div>
                      {canEdit && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              runAction(
                                () => updateAcademicTerm(tenantId, term.id, {isActive: !term.isActive}),
                                'Term updated.',
                              )
                            }
                            className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                          >
                            {term.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => runAction(() => deleteAcademicTerm(tenantId, term.id), 'Term deleted.')}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DEPARTMENTS & JAMAATS */}
      {subTab === 'depts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-emerald-800" />
              <h3 className="text-base font-semibold text-slate-900">Departments / Divisions</h3>
            </div>
            {canEdit && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!deptNameEn.trim()) return;
                  runAction(async () => {
                    if (deptEditingId) {
                      await updateDepartment(tenantId, deptEditingId, {
                        nameEn: deptNameEn,
                        nameBn: deptNameBn || deptNameEn,
                        nameAr: deptNameAr || deptNameEn,
                        headTeacher: deptHead,
                        description: deptDesc,
                      });
                    } else {
                      await createDepartment(tenantId, {
                        nameEn: deptNameEn,
                        nameBn: deptNameBn || deptNameEn,
                        nameAr: deptNameAr || deptNameEn,
                        headTeacher: deptHead,
                        description: deptDesc,
                        isActive: true,
                        sortOrder: sortedDepts.length + 1,
                      });
                    }
                    setDeptEditingId(null);
                    setDeptNameEn('');
                    setDeptNameBn('');
                    setDeptNameAr('');
                    setDeptHead('');
                    setDeptDesc('');
                  }, deptEditingId ? 'Department updated.' : 'Department created.');
                }}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200"
              >
                <input
                  required
                  value={deptNameEn}
                  onChange={(e) => setDeptNameEn(e.target.value)}
                  placeholder="Department Name (English)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  value={deptNameBn}
                  onChange={(e) => setDeptNameBn(e.target.value)}
                  placeholder="Department Name (Bangla)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  value={deptNameAr}
                  onChange={(e) => setDeptNameAr(e.target.value)}
                  placeholder="Department Name (Arabic)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  value={deptHead}
                  onChange={(e) => setDeptHead(e.target.value)}
                  placeholder="Division Head (Ustad)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  value={deptDesc}
                  onChange={(e) => setDeptDesc(e.target.value)}
                  placeholder="Description (optional)"
                  className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <div className="sm:col-span-2 flex gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                  >
                    <Plus className="h-3.5 w-3.5" /> {deptEditingId ? 'Save Department' : 'Add Department'}
                  </button>
                  {deptEditingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeptEditingId(null);
                        setDeptNameEn('');
                        setDeptNameBn('');
                        setDeptNameAr('');
                        setDeptHead('');
                        setDeptDesc('');
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            )}

            <div className="divide-y divide-slate-100">
              {sortedDepts.map((dept, index) => (
                <div key={dept.id} className="py-3 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {dept.nameEn}
                      {dept.isActive === false && (
                        <span className="ms-2 text-xs font-normal text-slate-500">(Inactive)</span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      {dept.nameBn} • {dept.nameAr}
                    </p>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1 shrink-0">
                      {index > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            runAction(async () => {
                              const prev = sortedDepts[index - 1];
                              await updateDepartment(tenantId, dept.id, {sortOrder: index});
                              await updateDepartment(tenantId, prev.id, {sortOrder: index + 1});
                            }, 'Department reordered.')
                          }
                          className="p-1 text-slate-500 hover:text-slate-900"
                          title="Move Up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {index < sortedDepts.length - 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            runAction(async () => {
                              const next = sortedDepts[index + 1];
                              await updateDepartment(tenantId, dept.id, {sortOrder: index + 2});
                              await updateDepartment(tenantId, next.id, {sortOrder: index + 1});
                            }, 'Department reordered.')
                          }
                          className="p-1 text-slate-500 hover:text-slate-900"
                          title="Move Down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setDeptEditingId(dept.id);
                          setDeptNameEn(dept.nameEn);
                          setDeptNameBn(dept.nameBn);
                          setDeptNameAr(dept.nameAr);
                          setDeptHead(dept.headTeacher || '');
                          setDeptDesc(dept.description || '');
                        }}
                        className="p-1 text-slate-600 hover:text-emerald-900"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(
                            () => updateDepartment(tenantId, dept.id, {isActive: dept.isActive === false}),
                            'Department status updated.',
                          )
                        }
                        className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-700"
                      >
                        {dept.isActive === false ? 'Activate' : 'Deactivate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => runAction(() => deleteDepartment(tenantId, dept.id), 'Department deleted.')}
                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Jamaats / Classes</h3>
            {canEdit && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const dId = clsDeptId || sortedDepts[0]?.id;
                  if (!dId || !clsNameEn.trim()) return;
                  const tObj = teachers.find((tc) => tc.id === clsTeacherId);
                  runAction(async () => {
                    const teacherFields = tObj
                      ? {classTeacherId: tObj.id, classTeacherName: tObj.fullName}
                      : {};
                    if (clsEditingId) {
                      await updateJamatClass(tenantId, clsEditingId, {
                        departmentId: dId,
                        nameEn: clsNameEn.trim(),
                        nameBn: (clsNameBn || clsNameEn).trim(),
                        nameAr: (clsNameAr || clsNameEn).trim(),
                        capacity: Number(clsCapacity) || 45,
                        ...teacherFields,
                      });
                    } else {
                      await createJamatClass(tenantId, {
                        departmentId: dId,
                        nameEn: clsNameEn.trim(),
                        nameBn: (clsNameBn || clsNameEn).trim(),
                        nameAr: (clsNameAr || clsNameEn).trim(),
                        capacity: Number(clsCapacity) || 45,
                        isActive: true,
                        sortOrder: sortedClasses.length + 1,
                        ...teacherFields,
                      });
                    }
                    setClsEditingId(null);
                    setClsNameEn('');
                    setClsNameBn('');
                    setClsNameAr('');
                    setClsCapacity('45');
                    setClsTeacherId('');
                  }, clsEditingId ? 'Jamaat/Class updated.' : 'Jamaat/Class created.');
                }}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200"
              >
                <select
                  value={clsDeptId || sortedDepts[0]?.id || ''}
                  onChange={(e) => setClsDeptId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select Department</option>
                  {sortedDepts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nameEn}
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={clsNameEn}
                  onChange={(e) => setClsNameEn(e.target.value)}
                  placeholder="Jamaat Name (English)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  value={clsNameBn}
                  onChange={(e) => setClsNameBn(e.target.value)}
                  placeholder="Jamaat Name (Bangla)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  value={clsNameAr}
                  onChange={(e) => setClsNameAr(e.target.value)}
                  placeholder="Jamaat Name (Arabic)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={clsCapacity}
                  onChange={(e) => setClsCapacity(e.target.value)}
                  placeholder="Seat Capacity"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
                />
                <select
                  value={clsTeacherId}
                  onChange={(e) => setClsTeacherId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Class Teacher (Nigran)</option>
                  {teachers
                    .filter((t) => t.status !== 'archived')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.fullName}
                      </option>
                    ))}
                </select>
                <div className="sm:col-span-2 flex gap-2">
                  <button
                    type="submit"
                    disabled={busy || sortedDepts.length === 0}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> {clsEditingId ? 'Save Jamaat' : 'Add Jamaat / Class'}
                  </button>
                  {clsEditingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setClsEditingId(null);
                        setClsNameEn('');
                        setClsNameBn('');
                        setClsNameAr('');
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            )}

            <div className="divide-y divide-slate-100">
              {sortedClasses.map((cls, index) => {
                const dept = departments.find((d) => d.id === cls.departmentId);
                return (
                  <div key={cls.id} className="py-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {cls.nameEn} <span className="text-slate-500 font-normal">({cls.nameBn})</span>
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {dept?.nameEn || 'Department'} • Capacity {cls.capacity}
                        {cls.classTeacherName ? ` • Nigran: ${cls.classTeacherName}` : ''}
                      </p>
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1 shrink-0">
                        {index > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              runAction(async () => {
                                const prev = sortedClasses[index - 1];
                                await updateJamatClass(tenantId, cls.id, {sortOrder: index});
                                await updateJamatClass(tenantId, prev.id, {sortOrder: index + 1});
                              }, 'Jamaat order updated.')
                            }
                            className="p-1 text-slate-500 hover:text-slate-900"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {index < sortedClasses.length - 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              runAction(async () => {
                                const next = sortedClasses[index + 1];
                                await updateJamatClass(tenantId, cls.id, {sortOrder: index + 2});
                                await updateJamatClass(tenantId, next.id, {sortOrder: index + 1});
                              }, 'Jamaat order updated.')
                            }
                            className="p-1 text-slate-500 hover:text-slate-900"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setClsEditingId(cls.id);
                            setClsDeptId(cls.departmentId);
                            setClsNameEn(cls.nameEn);
                            setClsNameBn(cls.nameBn);
                            setClsNameAr(cls.nameAr);
                            setClsCapacity(String(cls.capacity));
                            setClsTeacherId(cls.classTeacherId || '');
                          }}
                          className="p-1 text-slate-600 hover:text-emerald-900"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () => updateJamatClass(tenantId, cls.id, {isActive: cls.isActive === false}),
                              'Jamaat status updated.',
                            )
                          }
                          className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-700"
                        >
                          {cls.isActive === false ? 'Activate' : 'Deactivate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => runAction(() => deleteJamatClass(tenantId, cls.id), 'Jamaat deleted.')}
                          className="p-1 text-red-600 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SECTIONS */}
      {subTab === 'sections' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Sections / Halqas</h3>
          {canEdit && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cId = secClassId || sortedClasses[0]?.id;
                if (!cId || !secName.trim()) return;
                runAction(async () => {
                  await createAcademicSection(tenantId, {
                    classId: cId,
                    name: secName,
                    roomNo: secRoom,
                    capacity: Number(secCap) || 40,
                    isActive: true,
                    sortOrder: sections.length + 1,
                  });
                  setSecName('');
                  setSecRoom('');
                }, 'Section created.');
              }}
              className="grid grid-cols-1 sm:grid-cols-5 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200"
            >
              <select
                value={secClassId || sortedClasses[0]?.id || ''}
                onChange={(e) => setSecClassId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select Jamaat/Class</option>
                {sortedClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn}
                  </option>
                ))}
              </select>
              <input
                required
                value={secName}
                onChange={(e) => setSecName(e.target.value)}
                placeholder="Section Name (e.g. Alif / Morning)"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                value={secRoom}
                onChange={(e) => setSecRoom(e.target.value)}
                placeholder="Room No (e.g. R-104)"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                type="number"
                min={1}
                value={secCap}
                onChange={(e) => setSecCap(e.target.value)}
                placeholder="Capacity"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
              />
              <button
                type="submit"
                disabled={busy || sortedClasses.length === 0}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Section
              </button>
            </form>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Jamaat / Class</th>
                  <th className="py-2.5 pr-4">Section</th>
                  <th className="py-2.5 pr-4">Room</th>
                  <th className="py-2.5 pr-4">Capacity</th>
                  <th className="py-2.5 pr-4">Status</th>
                  {canEdit && <th className="py-2.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sections.map((sec) => {
                  const cls = classes.find((c) => c.id === sec.classId);
                  return (
                    <tr key={sec.id}>
                      <td className="py-3 pr-4 font-medium text-slate-900">{cls?.nameEn || sec.classId}</td>
                      <td className="py-3 pr-4 text-slate-700">{sec.name}</td>
                      <td className="py-3 pr-4 text-slate-600">{sec.roomNo || '—'}</td>
                      <td className="py-3 pr-4 tabular-nums text-slate-700">{sec.capacity}</td>
                      <td className="py-3 pr-4 text-xs font-medium">
                        {sec.isActive ? (
                          <span className="text-emerald-800">Active</span>
                        ) : (
                          <span className="text-slate-500">Inactive</span>
                        )}
                      </td>
                      {canEdit && (
                        <td className="py-3 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() =>
                              runAction(
                                () => updateAcademicSection(tenantId, sec.id, {isActive: !sec.isActive}),
                                'Section status updated.',
                              )
                            }
                            className="text-xs text-slate-700 underline"
                          >
                            {sec.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => runAction(() => deleteAcademicSection(tenantId, sec.id), 'Section deleted.')}
                            className="text-xs text-red-600 underline"
                          >
                            Delete
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: SUBJECTS / KITABS */}
      {subTab === 'subjects' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-800" />
            <h3 className="text-base font-semibold text-slate-900">Subjects & Kitabs Catalog</h3>
          </div>
          {canEdit && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!subCode.trim() || !subNameEn.trim()) return;
                runAction(async () => {
                  await createSubject(tenantId, {
                    code: subCode,
                    nameEn: subNameEn,
                    nameBn: subNameBn || subNameEn,
                    nameAr: subNameAr || subNameEn,
                    subjectType: subCategory,
                    isActive: true,
                    sortOrder: sortedSubjects.length + 1,
                  });
                  setSubCode('');
                  setSubNameEn('');
                  setSubNameBn('');
                  setSubNameAr('');
                }, 'Subject created.');
              }}
              className="grid grid-cols-1 sm:grid-cols-6 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200"
            >
              <input
                required
                value={subCode}
                onChange={(e) => setSubCode(e.target.value)}
                placeholder="Code (e.g. FIQH-101)"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                required
                value={subNameEn}
                onChange={(e) => setSubNameEn(e.target.value)}
                placeholder="Name (English)"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                value={subNameBn}
                onChange={(e) => setSubNameBn(e.target.value)}
                placeholder="Name (Bangla)"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                value={subNameAr}
                onChange={(e) => setSubNameAr(e.target.value)}
                placeholder="Name (Arabic)"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <select
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value as SubjectCategory)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="kitab">Kitab</option>
                <option value="hifz">Hifz</option>
                <option value="tajweed">Tajweed</option>
                <option value="arabic">Arabic</option>
                <option value="general">General</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Subject
              </button>
            </form>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Code</th>
                  <th className="py-2.5 pr-4">English</th>
                  <th className="py-2.5 pr-4">Bangla</th>
                  <th className="py-2.5 pr-4">Arabic</th>
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 pr-4">Status</th>
                  {canEdit && <th className="py-2.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedSubjects.map((sub) => (
                  <tr key={sub.id}>
                    <td className="py-3 pr-4 font-mono-tabular text-xs font-semibold text-slate-800">{sub.code}</td>
                    <td className="py-3 pr-4 font-medium text-slate-900">{sub.nameEn}</td>
                    <td className="py-3 pr-4 text-slate-700">{sub.nameBn}</td>
                    <td className="py-3 pr-4 text-slate-700" dir="rtl">
                      {sub.nameAr}
                    </td>
                    <td className="py-3 pr-4 capitalize text-slate-600">{sub.subjectType}</td>
                    <td className="py-3 pr-4 text-xs font-medium">
                      {sub.isActive ? (
                        <span className="text-emerald-800">Active</span>
                      ) : (
                        <span className="text-slate-500">Inactive</span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="py-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () => updateSubject(tenantId, sub.id, {isActive: !sub.isActive}),
                              'Subject updated.',
                            )
                          }
                          className="text-xs text-slate-700 underline"
                        >
                          {sub.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => runAction(() => deleteSubject(tenantId, sub.id), 'Subject deleted.')}
                          className="text-xs text-red-600 underline"
                        >
                          Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: CLASS-SUBJECT MAPPING */}
      {subTab === 'mapping' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Class & Subject Assignment</h3>
            <p className="text-xs text-slate-500">
              Duplicate assignments for the same Academic Year + Jamaat + Subject are automatically blocked.
            </p>
          </div>
          {canEdit && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const yId = mapYearId || activeYearDefault;
                const cId = mapClassId || sortedClasses[0]?.id;
                const sId = mapSubjectId || sortedSubjects[0]?.id;
                if (!yId || !cId || !sId) return;
                runAction(async () => {
                  await assignSubjectToClass(tenantId, {
                    academicYearId: yId,
                    classId: cId,
                    subjectId: sId,
                    teacherId: mapTeacherId || undefined,
                    fullMarks: Number(mapFullMarks) || 100,
                    passMarks: Number(mapPassMarks) || 33,
                    sortOrder: classSubjects.length + 1,
                    isActive: true,
                  });
                }, 'Subject assigned to class.');
              }}
              className="grid grid-cols-1 sm:grid-cols-7 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200"
            >
              <select
                value={mapYearId || activeYearDefault}
                onChange={(e) => setMapYearId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Year</option>
                {sortedYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
              <select
                value={mapClassId || sortedClasses[0]?.id || ''}
                onChange={(e) => setMapClassId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Jamaat / Class</option>
                {sortedClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn}
                  </option>
                ))}
              </select>
              <select
                value={mapSubjectId || sortedSubjects[0]?.id || ''}
                onChange={(e) => setMapSubjectId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Subject / Kitab</option>
                {sortedSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.nameEn}
                  </option>
                ))}
              </select>
              <select
                value={mapTeacherId}
                onChange={(e) => setMapTeacherId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Assigned Ustad</option>
                {teachers
                  .filter((t) => t.staffType !== 'staff' && t.status !== 'archived')
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
              </select>
              <input
                type="number"
                min={1}
                max={1000}
                value={mapFullMarks}
                onChange={(e) => setMapFullMarks(e.target.value)}
                placeholder="Full Marks"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
              />
              <input
                type="number"
                min={0}
                max={1000}
                value={mapPassMarks}
                onChange={(e) => setMapPassMarks(e.target.value)}
                placeholder="Pass Marks"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
              />
              <button
                type="submit"
                disabled={busy || sortedYears.length === 0 || sortedClasses.length === 0 || sortedSubjects.length === 0}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Assign
              </button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Year</th>
                  <th className="py-2.5 pr-4">Jamaat</th>
                  <th className="py-2.5 pr-4">Subject</th>
                  <th className="py-2.5 pr-4">Assigned Ustad</th>
                  <th className="py-2.5 pr-4">Full / Pass</th>
                  {canEdit && <th className="py-2.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classSubjects.map((cs) => {
                  const yr = academicYears.find((y) => y.id === cs.academicYearId);
                  const cls = classes.find((c) => c.id === cs.classId);
                  const sub = subjects.find((s) => s.id === cs.subjectId);
                  const tch = teachers.find((t) => t.id === cs.teacherId);
                  return (
                    <tr key={cs.id}>
                      <td className="py-3 pr-4 text-xs text-slate-600">{yr?.name || cs.academicYearId}</td>
                      <td className="py-3 pr-4 font-medium text-slate-900">{cls?.nameEn || cs.classId}</td>
                      <td className="py-3 pr-4 text-slate-800">{sub ? `${sub.code} — ${sub.nameEn}` : cs.subjectId}</td>
                      <td className="py-3 pr-4 text-slate-700">{tch?.fullName || 'Unassigned'}</td>
                      <td className="py-3 pr-4 tabular-nums text-slate-700">
                        {cs.fullMarks} / {cs.passMarks}
                      </td>
                      {canEdit && (
                        <td className="py-3 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() =>
                              runAction(
                                () => updateClassSubject(tenantId, cs.id, {isActive: !cs.isActive}),
                                'Assignment status updated.',
                              )
                            }
                            className="text-xs text-slate-700 underline"
                          >
                            {cs.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => runAction(() => deleteClassSubject(tenantId, cs.id), 'Assignment removed.')}
                            className="text-xs text-red-600 underline"
                          >
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: SYLLABUSES */}
      {subTab === 'syllabus' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Kitab & Curriculum Syllabuses</h3>
          {canEdit && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const yId = sylYearId || activeYearDefault;
                const cId = sylClassId || sortedClasses[0]?.id;
                const sId = sylSubjectId || sortedSubjects[0]?.id;
                if (!yId || !cId || !sId || !sylKitab.trim() || !sylChapters.trim()) return;
                runAction(async () => {
                  if (sylEditingId) {
                    await updateSyllabus(
                      tenantId,
                      sylEditingId,
                      {
                        termId: sylTermId || undefined,
                        kitabName: sylKitab,
                        chaptersSummary: sylChapters,
                        notes: sylNotes,
                      },
                      fbUser,
                    );
                  } else {
                    await createSyllabus(
                      tenantId,
                      {
                        academicYearId: yId,
                        classId: cId,
                        subjectId: sId,
                        termId: sylTermId || undefined,
                        kitabName: sylKitab,
                        chaptersSummary: sylChapters,
                        notes: sylNotes,
                      },
                      fbUser,
                    );
                  }
                  setSylEditingId(null);
                  setSylKitab('');
                  setSylChapters('');
                  setSylNotes('');
                }, sylEditingId ? 'Syllabus updated.' : 'Syllabus added.');
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200"
            >
              <select
                value={sylYearId || activeYearDefault}
                onChange={(e) => setSylYearId(e.target.value)}
                disabled={Boolean(sylEditingId)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Academic Year</option>
                {sortedYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
              <select
                value={sylClassId || sortedClasses[0]?.id || ''}
                onChange={(e) => setSylClassId(e.target.value)}
                disabled={Boolean(sylEditingId)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Jamaat / Class</option>
                {sortedClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn}
                  </option>
                ))}
              </select>
              <select
                value={sylSubjectId || sortedSubjects[0]?.id || ''}
                onChange={(e) => setSylSubjectId(e.target.value)}
                disabled={Boolean(sylEditingId)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Subject</option>
                {sortedSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nameEn}
                  </option>
                ))}
              </select>
              <select
                value={sylTermId}
                onChange={(e) => setSylTermId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">All / Specific Term</option>
                {academicTerms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nameEn}
                  </option>
                ))}
              </select>
              <input
                required
                value={sylKitab}
                onChange={(e) => setSylKitab(e.target.value)}
                placeholder="Kitab / Textbook Name (e.g. Hidayatun Nahw)"
                className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                value={sylNotes}
                onChange={(e) => setSylNotes(e.target.value)}
                placeholder="Teaching notes (optional)"
                className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <textarea
                required
                rows={2}
                value={sylChapters}
                onChange={(e) => setSylChapters(e.target.value)}
                placeholder="Chapters, pages, or Hifz para targets..."
                className="sm:col-span-4 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <div className="sm:col-span-4 flex gap-2">
                <button
                  type="submit"
                  disabled={busy || sortedYears.length === 0 || sortedClasses.length === 0 || sortedSubjects.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" /> {sylEditingId ? 'Save Syllabus' : 'Save New Syllabus'}
                </button>
                {sylEditingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSylEditingId(null);
                      setSylKitab('');
                      setSylChapters('');
                      setSylNotes('');
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {syllabuses.map((syl) => {
              const cls = classes.find((c) => c.id === syl.classId);
              const sub = subjects.find((s) => s.id === syl.subjectId);
              const trm = academicTerms.find((t) => t.id === syl.termId);
              return (
                <div key={syl.id} className="rounded-lg border border-slate-200 p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-sm text-slate-900">{syl.kitabName}</h4>
                      <p className="text-xs text-slate-500">
                        {cls?.nameEn || syl.classId} • {sub?.nameEn || syl.subjectId}
                        {trm ? ` • ${trm.nameEn}` : ''}
                      </p>
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSylEditingId(syl.id);
                            setSylYearId(syl.academicYearId);
                            setSylClassId(syl.classId);
                            setSylSubjectId(syl.subjectId);
                            setSylTermId(syl.termId || '');
                            setSylKitab(syl.kitabName);
                            setSylChapters(syl.chaptersSummary);
                            setSylNotes(syl.notes || '');
                          }}
                          className="p-1 text-slate-600 hover:text-emerald-900"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => runAction(() => deleteSyllabus(tenantId, syl.id), 'Syllabus deleted.')}
                          className="p-1 text-red-600 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-slate-700 whitespace-pre-line">{syl.chaptersSummary}</p>
                  {syl.notes && <p className="text-xs text-slate-500 italic">{syl.notes}</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
