import React, {useEffect, useMemo, useState} from 'react';
import {
  Award,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Plus,
  Printer,
  Save,
  Scale,
  Trash2,
} from 'lucide-react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  callCalculateExamResultsApi,
  createExamination,
  createGradingScale,
  deleteExamination,
  deleteGradingScale,
  saveExamMarksBatch,
  updateExaminationStatus,
} from '../../services/erpService.ts';
import {
  calculateExamResults,
  DEFAULT_GPA_GRADING_BANDS,
  DEFAULT_MARKS_ONLY_BANDS,
  DEFAULT_QAWMI_GRADING_BANDS,
  type ExamCalculationOutput,
} from '../../lib/erpMath.ts';
import {downloadCsv} from '../UIPrimitives.tsx';
import type {
  AcademicTerm,
  AcademicYear,
  ClassSubject,
  ExamMarkEntry,
  Examination,
  ExaminationSubjectConfig,
  GradingRuleBand,
  GradingScale,
  JamatClass,
  Student,
  Subject,
  TenantMembership,
} from '../../types/madrasa.ts';

type ExamSubTab = 'exams' | 'marks' | 'results' | 'print' | 'scales';

interface ExamsResultsManagerProps {
  tenantId: string;
  tenantSlug: string;
  madrasaName: string;
  fbUser: FirebaseUser;
  membership: TenantMembership | null;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  academicYears: AcademicYear[];
  academicTerms: AcademicTerm[];
  classes: JamatClass[];
  subjects: Subject[];
  classSubjects: ClassSubject[];
  students: Student[];
  gradingScales: GradingScale[];
  examinations: Examination[];
  examMarks: ExamMarkEntry[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const ExamsResultsManager: React.FC<ExamsResultsManagerProps> = ({
  tenantId,
  tenantSlug,
  madrasaName,
  fbUser,
  membership,
  canCreate,
  canEdit,
  canDelete,
  canExport,
  academicYears,
  academicTerms,
  classes,
  subjects,
  classSubjects,
  students,
  gradingScales,
  examinations,
  examMarks,
  onRefresh,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<ExamSubTab>('exams');
  const [busy, setBusy] = useState(false);

  // Create Exam state
  const [examName, setExamName] = useState('');
  const [examYearId, setExamYearId] = useState(() => academicYears.find((y) => y.isCurrent)?.id || academicYears[0]?.id || '');
  const [examTermId, setExamTermId] = useState('');
  const [examClassId, setExamClassId] = useState(() => classes[0]?.id || '');
  const [examDate, setExamDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [examScaleId, setExamScaleId] = useState(() => gradingScales[0]?.id || '');
  const [examSubjects, setExamSubjects] = useState<ExaminationSubjectConfig[]>([]);

  // Marks Entry state
  const [activeExamId, setActiveExamId] = useState(() => examinations[0]?.id || '');
  const [activeSubjectId, setActiveSubjectId] = useState('');
  const [markDrafts, setMarkDrafts] = useState<
    Record<string, {marksObtained: string; isAbsent: boolean; remarks: string}>
  >({});

  // Server Results state
  const [computedOutput, setComputedOutput] = useState<ExamCalculationOutput | null>(null);
  const [selectedStudentForSheet, setSelectedStudentForSheet] = useState('');

  // Grading Scale builder state
  const [scaleName, setScaleName] = useState('');
  const [scaleSystemType, setScaleSystemType] = useState<GradingScale['systemType']>('qawmi_taqdir');
  const [scaleBands, setScaleBands] = useState<GradingRuleBand[]>(DEFAULT_QAWMI_GRADING_BANDS);

  useEffect(() => {
    if (!examYearId && academicYears.length > 0) {
      setExamYearId(academicYears.find((y) => y.isCurrent)?.id || academicYears[0].id);
    }
    if (!examClassId && classes.length > 0) {
      setExamClassId(classes[0].id);
    }
    if (!examScaleId && gradingScales.length > 0) {
      setExamScaleId(gradingScales.find((s) => s.isDefault)?.id || gradingScales[0].id);
    }
    if (!activeExamId && examinations.length > 0) {
      setActiveExamId(examinations[0].id);
    }
  }, [academicYears, classes, gradingScales, examinations, examYearId, examClassId, examScaleId, activeExamId]);

  // Populate default examSubjects from classSubjects when class changes
  useEffect(() => {
    if (!examClassId) return;
    const mapped = classSubjects.filter(
      (cs) => cs.classId === examClassId && cs.isActive && (!examYearId || cs.academicYearId === examYearId),
    );
    if (mapped.length > 0) {
      setExamSubjects(
        mapped.map((cs) => {
          const s = subjects.find((item) => item.id === cs.subjectId);
          return {
            subjectId: cs.subjectId,
            subjectName: s?.nameEn || 'Kitab / Subject',
            fullMarks: cs.fullMarks,
            passMarks: cs.passMarks,
            assessmentType: s?.subjectType === 'hifz' ? 'hifz' : 'written',
          };
        }),
      );
    } else if (subjects.length > 0) {
      setExamSubjects(
        subjects.slice(0, 4).map((s) => ({
          subjectId: s.id,
          subjectName: s.nameEn,
          fullMarks: 100,
          passMarks: 33,
          assessmentType: s.subjectType === 'hifz' ? 'hifz' : 'written',
        })),
      );
    } else {
      setExamSubjects([]);
    }
  }, [examClassId, examYearId, classSubjects, subjects]);

  const activeExam = useMemo(
    () => examinations.find((e) => e.id === activeExamId) || null,
    [examinations, activeExamId],
  );

  useEffect(() => {
    if (activeExam && activeExam.subjects.length > 0) {
      if (!activeExam.subjects.some((s) => s.subjectId === activeSubjectId)) {
        setActiveSubjectId(activeExam.subjects[0].subjectId);
      }
    } else {
      setActiveSubjectId('');
    }
  }, [activeExam, activeSubjectId]);

  const examClassStudents = useMemo(() => {
    if (!activeExam) return [];
    return students
      .filter(
        (s) =>
          s.status === 'active' &&
          (s.classId === activeExam.classId ||
            s.jamatName.toLowerCase() === activeExam.jamatName.toLowerCase()),
      )
      .sort((a, b) => a.admissionNo.localeCompare(b.admissionNo));
  }, [activeExam, students]);

  useEffect(() => {
    if (!activeExam || !activeSubjectId) {
      setMarkDrafts({});
      return;
    }
    const next: Record<string, {marksObtained: string; isAbsent: boolean; remarks: string}> = {};
    for (const stu of examClassStudents) {
      const existing = examMarks.find(
        (m) =>
          m.examId === activeExam.id &&
          m.studentId === stu.id &&
          m.subjectId === activeSubjectId,
      );
      next[stu.id] = {
        marksObtained: existing ? String(existing.marksObtained) : '',
        isAbsent: existing ? Boolean(existing.isAbsent) : false,
        remarks: existing?.remarks || '',
      };
    }
    setMarkDrafts(next);
  }, [activeExam, activeSubjectId, examClassStudents, examMarks]);

  const activeExamScale = useMemo(() => {
    if (!activeExam) return gradingScales[0];
    return gradingScales.find((s) => s.id === activeExam.gradingScaleId) || gradingScales[0];
  }, [activeExam, gradingScales]);

  const activeSubjectConfig = useMemo(
    () => activeExam?.subjects.find((s) => s.subjectId === activeSubjectId) || null,
    [activeExam, activeSubjectId],
  );

  // Instant local preview while allowing server-authoritative recomputation
  const previewResults = useMemo(() => {
    if (computedOutput && computedOutput.examId === activeExam?.id) {
      return computedOutput;
    }
    if (!activeExam) return null;
    const marksForExam = examMarks.filter((m) => m.examId === activeExam.id);
    if (marksForExam.length === 0) return null;
    return calculateExamResults({
      examination: activeExam,
      gradingScale: activeExamScale,
      markEntries: marksForExam,
    });
  }, [computedOutput, activeExam, activeExamScale, examMarks]);

  useEffect(() => {
    if (previewResults && previewResults.results.length > 0 && !selectedStudentForSheet) {
      setSelectedStudentForSheet(previewResults.results[0].studentId);
    }
  }, [previewResults, selectedStudentForSheet]);

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const yr = academicYears.find((y) => y.id === examYearId);
    const term = academicTerms.find((t) => t.id === examTermId);
    const cls = classes.find((c) => c.id === examClassId);
    if (!cls || examSubjects.length === 0) {
      onNotify('error', 'Select a Jamaat/Class and include at least one subject.');
      return;
    }
    setBusy(true);
    try {
      const created = await createExamination(
        tenantId,
        {
          name: examName.trim(),
          academicYearId: yr?.id || 'default-year',
          academicYearName: yr?.name || String(new Date().getFullYear()),
          termId: term?.id,
          termName: term?.nameEn || 'Annual Exam',
          classId: cls.id,
          jamatName: cls.nameEn,
          examDate,
          gradingScaleId: examScaleId || 'default-qawmi',
          subjects: examSubjects,
          status: 'marks_entry',
        },
        fbUser,
      );
      await onRefresh();
      setActiveExamId(created.id);
      setExamName('');
      onNotify('success', `Examination "${created.name}" created.`);
      setSubTab('marks');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to create examination.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMarks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExam || !activeSubjectConfig) {
      onNotify('error', 'Select an examination and subject first.');
      return;
    }
    if (examClassStudents.length === 0) {
      onNotify('error', 'No active students enrolled in this Jamaat.');
      return;
    }

    setBusy(true);
    try {
      const entries = examClassStudents.map((stu) => {
        const draft = markDrafts[stu.id] || {marksObtained: '0', isAbsent: false, remarks: ''};
        const numeric = draft.isAbsent ? 0 : Math.max(0, Math.min(activeSubjectConfig.fullMarks, Number(draft.marksObtained) || 0));
        return {
          studentId: stu.id,
          studentName: stu.fullName,
          admissionNo: stu.admissionNo,
          subjectId: activeSubjectConfig.subjectId,
          subjectName: activeSubjectConfig.subjectName,
          fullMarks: activeSubjectConfig.fullMarks,
          passMarks: activeSubjectConfig.passMarks,
          marksObtained: numeric,
          isAbsent: draft.isAbsent,
          remarks: draft.remarks || undefined,
        };
      });

      await saveExamMarksBatch({
        tenantId,
        exam: activeExam,
        gradingScale: activeExamScale,
        entries,
        existingMarks: examMarks,
        fbUser,
      });
      setComputedOutput(null);
      await onRefresh();
      onNotify('success', `Saved marks for ${activeSubjectConfig.subjectName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save marks.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateServerResults = async () => {
    if (!activeExam) return;
    setBusy(true);
    try {
      const marksForExam = examMarks.filter((m) => m.examId === activeExam.id);
      const result = await callCalculateExamResultsApi({
        fbUser,
        tenantId,
        membership,
        examination: activeExam,
        gradingScale: activeExamScale,
        markEntries: marksForExam,
      });
      setComputedOutput(result as ExamCalculationOutput);
      onNotify('success', 'Server-side GPA, Taqdir grades, and merit rankings computed.');
      setSubTab('results');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Result calculation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateScale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scaleName.trim()) return;
    setBusy(true);
    try {
      await createGradingScale(tenantId, {
        name: scaleName.trim(),
        systemType: scaleSystemType,
        bands: scaleBands,
        isDefault: gradingScales.length === 0,
      });
      setScaleName('');
      await onRefresh();
      onNotify('success', 'Grading scale saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save grading scale.');
    } finally {
      setBusy(false);
    }
  };

  const selectedSheetStudent = useMemo(
    () => previewResults?.results.find((r) => r.studentId === selectedStudentForSheet) || previewResults?.results[0] || null,
    [previewResults, selectedStudentForSheet],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Examinations, Marks & Results</h2>
          <p className="text-xs text-slate-500">
            Configurable Qawmi Taqdir & GPA grading scales, marks entry grid, server merit ranking, and print-ready tabulation.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {id: 'exams', label: 'Examinations', icon: ClipboardCheck},
              {id: 'marks', label: 'Marks Entry Grid', icon: Save},
              {id: 'results', label: 'Results & Merit List', icon: Award},
              {id: 'print', label: 'Marksheet & Tabulation', icon: Printer},
              {id: 'scales', label: 'Grading Scales', icon: Scale},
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

      {/* 1. EXAMINATIONS SETUP */}
      {subTab === 'exams' && (
        <div className="space-y-5">
          {canCreate && (
            <form onSubmit={handleCreateExam} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <h3 className="text-base font-semibold text-slate-900">Create Examination</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Exam Title (e.g. Salana Exam 2026)"
                  value={examName}
                  onChange={(e) => setExamName(e.target.value)}
                  className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={examYearId}
                  onChange={(e) => setExamYearId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
                <select
                  value={examTermId}
                  onChange={(e) => setExamTermId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Annual / General Term</option>
                  {academicTerms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  value={examClassId}
                  onChange={(e) => setExamClassId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  required
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Grading Scale</label>
                  <select
                    value={examScaleId}
                    onChange={(e) => setExamScaleId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Default Qawmi Standard Taqdir</option>
                    {gradingScales.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.name} ({sc.systemType})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setExamSubjects((prev) => [
                        ...prev,
                        {
                          subjectId: subjects[prev.length % Math.max(1, subjects.length)]?.id || `sub-${Date.now()}`,
                          subjectName: `Kitab ${prev.length + 1}`,
                          fullMarks: 100,
                          passMarks: 33,
                          assessmentType: 'written',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Subject Paper</span>
                  </button>
                </div>
              </div>

              {examSubjects.length > 0 && (
                <div className="rounded-lg border border-slate-200 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="px-3 py-2 text-start font-medium">Subject / Kitab</th>
                        <th className="px-3 py-2 text-start font-medium">Type</th>
                        <th className="px-3 py-2 text-end font-medium">Full Marks</th>
                        <th className="px-3 py-2 text-end font-medium">Pass Marks</th>
                        <th className="px-3 py-2 text-end font-medium">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {examSubjects.map((es, idx) => (
                        <tr key={`${es.subjectId}-${idx}`}>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={es.subjectName}
                              onChange={(e) =>
                                setExamSubjects((prev) =>
                                  prev.map((row, i) => (i === idx ? {...row, subjectName: e.target.value} : row)),
                                )
                              }
                              className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={es.assessmentType}
                              onChange={(e) =>
                                setExamSubjects((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {...row, assessmentType: e.target.value as ExaminationSubjectConfig['assessmentType']}
                                      : row,
                                  ),
                                )
                              }
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              <option value="written">Written</option>
                              <option value="oral">Oral (Maqtab/Dars)</option>
                              <option value="hifz">Hifz / Sunani</option>
                              <option value="practical">Practical</option>
                            </select>
                          </td>
                          <td className="px-3 py-2 text-end">
                            <input
                              type="number"
                              min={1}
                              value={es.fullMarks}
                              onChange={(e) =>
                                setExamSubjects((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? {...row, fullMarks: Math.max(1, Number(e.target.value) || 100)} : row,
                                  ),
                                )
                              }
                              className="w-20 rounded border border-slate-300 px-2 py-1 text-xs text-end tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2 text-end">
                            <input
                              type="number"
                              min={0}
                              value={es.passMarks}
                              onChange={(e) =>
                                setExamSubjects((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? {...row, passMarks: Math.max(0, Number(e.target.value) || 33)} : row,
                                  ),
                                )
                              }
                              className="w-20 rounded border border-slate-300 px-2 py-1 text-xs text-end tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2 text-end">
                            <button
                              type="button"
                              onClick={() => setExamSubjects((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {busy ? 'Creating...' : 'Create Examination'}
              </button>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            {examinations.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">No examinations scheduled yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="px-4 py-3 text-start font-medium">Exam</th>
                    <th className="px-4 py-3 text-start font-medium">Jamaat / Term</th>
                    <th className="px-4 py-3 text-start font-medium">Date</th>
                    <th className="px-4 py-3 text-start font-medium">Papers</th>
                    <th className="px-4 py-3 text-start font-medium">Status</th>
                    <th className="px-4 py-3 text-end font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {examinations.map((ex) => (
                    <tr key={ex.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{ex.name}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {ex.jamatName} · {ex.termName}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600">{ex.examDate}</td>
                      <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600">{ex.subjects.length}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-semibold capitalize ${
                            ex.status === 'published'
                              ? 'text-emerald-800'
                              : ex.status === 'marks_entry'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {ex.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveExamId(ex.id);
                              setSubTab('marks');
                            }}
                            className="rounded border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Marks
                          </button>
                          {canEdit && ex.status !== 'published' && (
                            <button
                              type="button"
                              onClick={() =>
                                void updateExaminationStatus(tenantId, ex.id, 'published', fbUser)
                                  .then(onRefresh)
                                  .then(() => onNotify('success', 'Examination results marked published.'))
                              }
                              className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                            >
                              Publish
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() =>
                                void deleteExamination(tenantId, ex.id)
                                  .then(onRefresh)
                                  .then(() => onNotify('success', 'Examination deleted.'))
                              }
                              className="text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 2. MARKS ENTRY GRID */}
      {subTab === 'marks' && (
        <form onSubmit={handleSaveMarks} className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Select Examination</label>
              <select
                value={activeExamId}
                onChange={(e) => {
                  setActiveExamId(e.target.value);
                  setComputedOutput(null);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {examinations.length === 0 ? (
                  <option value="">Create an exam first</option>
                ) : (
                  examinations.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} ({ex.jamatName})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Select Subject Paper</label>
              <select
                value={activeSubjectId}
                onChange={(e) => setActiveSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {(activeExam?.subjects || []).map((s) => (
                  <option key={s.subjectId} value={s.subjectId}>
                    {s.subjectName} (Full: {s.fullMarks}, Pass: {s.passMarks})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!activeExam || busy}
                onClick={() => void handleGenerateServerResults()}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-900 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 disabled:opacity-50"
              >
                <Calculator className="h-4 w-4" />
                <span>Calculate Results (Server)</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            {!activeExam || !activeSubjectConfig ? (
              <p className="p-8 text-center text-sm text-slate-500">Select an examination and subject to enter marks.</p>
            ) : examClassStudents.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">
                No active students found in {activeExam.jamatName}.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="px-4 py-3 text-start font-medium">Adm. No</th>
                    <th className="px-4 py-3 text-start font-medium">Student Name</th>
                    <th className="px-4 py-3 text-end font-medium">
                      Marks (/{activeSubjectConfig.fullMarks})
                    </th>
                    <th className="px-4 py-3 text-center font-medium">Absent</th>
                    <th className="px-4 py-3 text-start font-medium">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {examClassStudents.map((stu) => {
                    const draft = markDrafts[stu.id] || {marksObtained: '', isAbsent: false, remarks: ''};
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-xs text-slate-700">
                          {stu.studentCode || stu.admissionNo}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">{stu.fullName}</td>
                        <td className="px-4 py-3 text-end">
                          <input
                            type="number"
                            min={0}
                            max={activeSubjectConfig.fullMarks}
                            step="0.5"
                            disabled={draft.isAbsent || (!canCreate && !canEdit)}
                            value={draft.isAbsent ? '0' : draft.marksObtained}
                            onChange={(e) =>
                              setMarkDrafts((prev) => ({
                                ...prev,
                                [stu.id]: {...draft, marksObtained: e.target.value},
                              }))
                            }
                            className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-end font-mono-tabular disabled:bg-slate-100"
                          />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            disabled={!canCreate && !canEdit}
                            checked={draft.isAbsent}
                            onChange={(e) =>
                              setMarkDrafts((prev) => ({
                                ...prev,
                                [stu.id]: {...draft, isAbsent: e.target.checked},
                              }))
                            }
                            className="rounded border-slate-300 text-red-700"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="text"
                            disabled={!canCreate && !canEdit}
                            placeholder="Optional note"
                            value={draft.remarks}
                            onChange={(e) =>
                              setMarkDrafts((prev) => ({
                                ...prev,
                                [stu.id]: {...draft, remarks: e.target.value},
                              }))
                            }
                            className="w-full min-w-[140px] rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {activeExam && examClassStudents.length > 0 && (canCreate || canEdit) && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{busy ? 'Saving Marks...' : 'Save Subject Marks'}</span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* 3. RESULTS & MERIT LIST */}
      {subTab === 'results' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-[260px]">
              <label className="block text-xs font-medium text-slate-700 mb-1">Examination</label>
              <select
                value={activeExamId}
                onChange={(e) => {
                  setActiveExamId(e.target.value);
                  setComputedOutput(null);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {examinations.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name} ({ex.jamatName})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!activeExam || busy}
                onClick={() => void handleGenerateServerResults()}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Calculator className="h-3.5 w-3.5" />
                <span>{busy ? 'Computing...' : 'Recompute via Server'}</span>
              </button>
              {canExport && previewResults && (
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `${tenantSlug}-${activeExam?.jamatName || 'exam'}-merit-list.csv`,
                      ['MeritPos', 'AdmNo', 'Student', 'TotalObtained', 'FullMarks', 'Percentage', 'GPA', 'Grade', 'Status'],
                      previewResults.results.map((r) => [
                        r.meritPosition ?? '-',
                        r.admissionNo,
                        r.studentName,
                        r.totalObtained,
                        r.totalFullMarks,
                        `${r.percentage}%`,
                        r.gpa,
                        r.overallGradeLabel,
                        r.overallPassed ? 'PASSED' : 'FAILED',
                      ]),
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Merit CSV</span>
                </button>
              )}
            </div>
          </div>

          {!previewResults ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Enter marks for this examination and run calculation to view the merit list and subject analytics.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Evaluated</p>
                  <p className="mt-1 text-xl font-bold font-mono-tabular text-slate-900">
                    {previewResults.summary.totalStudents}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Passed</p>
                  <p className="mt-1 text-xl font-bold font-mono-tabular text-emerald-800">
                    {previewResults.summary.passedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Failed</p>
                  <p className="mt-1 text-xl font-bold font-mono-tabular text-red-700">
                    {previewResults.summary.failedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Pass Rate</p>
                  <p className="mt-1 text-xl font-bold font-mono-tabular text-slate-900">
                    {previewResults.summary.passRate}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Highest Total</p>
                  <p className="mt-1 text-xl font-bold font-mono-tabular text-emerald-900">
                    {previewResults.summary.highestTotal}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="px-4 py-3 text-start font-medium">Merit</th>
                      <th className="px-4 py-3 text-start font-medium">Adm. No</th>
                      <th className="px-4 py-3 text-start font-medium">Student</th>
                      <th className="px-4 py-3 text-end font-medium">Total</th>
                      <th className="px-4 py-3 text-end font-medium">%</th>
                      <th className="px-4 py-3 text-end font-medium">GPA</th>
                      <th className="px-4 py-3 text-start font-medium">Taqdir / Grade</th>
                      <th className="px-4 py-3 text-end font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewResults.results.map((r) => (
                      <tr key={r.studentId} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono-tabular font-bold text-emerald-900">
                          {r.meritPosition ? `#${r.meritPosition}` : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{r.admissionNo}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{r.studentName}</td>
                        <td className="px-4 py-3 text-end font-mono-tabular">
                          {r.totalObtained} / {r.totalFullMarks}
                        </td>
                        <td className="px-4 py-3 text-end font-mono-tabular">{r.percentage}%</td>
                        <td className="px-4 py-3 text-end font-mono-tabular">{r.gpa.toFixed(2)}</td>
                        <td className="px-4 py-3 text-xs font-semibold text-slate-800">
                          {r.overallGradeLabel}
                        </td>
                        <td className="px-4 py-3 text-end">
                          <span
                            className={`text-xs font-semibold ${
                              r.overallPassed ? 'text-emerald-800' : 'text-red-700'
                            }`}
                          >
                            {r.overallPassed ? 'Passed' : 'Failed'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                <div className="px-4 py-3 border-b border-slate-100">
                  <h3 className="text-sm font-semibold text-slate-900">Subject-Wise Performance</h3>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="px-4 py-2.5 text-start font-medium">Subject</th>
                      <th className="px-4 py-2.5 text-end font-medium">Appeared</th>
                      <th className="px-4 py-2.5 text-end font-medium">Passed</th>
                      <th className="px-4 py-2.5 text-end font-medium">Pass Rate</th>
                      <th className="px-4 py-2.5 text-end font-medium">Highest</th>
                      <th className="px-4 py-2.5 text-end font-medium">Average</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewResults.subjectStats.map((st) => (
                      <tr key={st.subjectId}>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{st.subjectName}</td>
                        <td className="px-4 py-2.5 text-end font-mono-tabular">{st.appearedCount}</td>
                        <td className="px-4 py-2.5 text-end font-mono-tabular">{st.passedCount}</td>
                        <td className="px-4 py-2.5 text-end font-mono-tabular">{st.passRate}%</td>
                        <td className="px-4 py-2.5 text-end font-mono-tabular">{st.highestMarks}</td>
                        <td className="px-4 py-2.5 text-end font-mono-tabular">{st.averageMarks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* 4. PRINTABLE MARKSHEET & TABULATION SHEET */}
      {subTab === 'print' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap gap-3">
              <select
                value={activeExamId}
                onChange={(e) => {
                  setActiveExamId(e.target.value);
                  setComputedOutput(null);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {examinations.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name} ({ex.jamatName})
                  </option>
                ))}
              </select>
              {previewResults && (
                <select
                  value={selectedStudentForSheet}
                  onChange={(e) => setSelectedStudentForSheet(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {previewResults.results.map((r) => (
                    <option key={r.studentId} value={r.studentId}>
                      {r.studentName} ({r.admissionNo})
                    </option>
                  ))}
                </select>
              )}
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print Marksheet & Tabulation</span>
            </button>
          </div>

          {!previewResults ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No calculated marks available yet for printing.
            </div>
          ) : (
            <div className="print-container space-y-8">
              {/* Individual Student Marksheet */}
              {selectedSheetStudent && (
                <div className="rounded-xl border border-slate-300 bg-white p-6 space-y-4">
                  <div className="text-center border-b border-slate-200 pb-4">
                    <h3 className="text-xl font-bold text-slate-900">{madrasaName}</h3>
                    <p className="text-sm font-medium text-emerald-900 mt-0.5">
                      Academic Transcript / Student Marksheet — {previewResults.examName}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Jamaat: {previewResults.jamatName} · Grading System: {previewResults.gradingScaleName}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500">Student Name:</span>{' '}
                      <span className="font-semibold text-slate-900">{selectedSheetStudent.studentName}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Adm. No:</span>{' '}
                      <span className="font-mono font-semibold text-slate-900">{selectedSheetStudent.admissionNo}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Merit Position:</span>{' '}
                      <span className="font-mono font-semibold text-emerald-900">
                        {selectedSheetStudent.meritPosition ? `#${selectedSheetStudent.meritPosition}` : 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Overall Result:</span>{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedSheetStudent.overallGradeLabel} ({selectedSheetStudent.percentage}%)
                      </span>
                    </div>
                  </div>

                  <table className="w-full text-xs border border-slate-200">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="px-3 py-2 text-start font-medium">Subject / Kitab</th>
                        <th className="px-3 py-2 text-end font-medium">Full Marks</th>
                        <th className="px-3 py-2 text-end font-medium">Pass Marks</th>
                        <th className="px-3 py-2 text-end font-medium">Obtained</th>
                        <th className="px-3 py-2 text-end font-medium">%</th>
                        <th className="px-3 py-2 text-start font-medium">Taqdir / Grade</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedSheetStudent.subjectResults.map((sr) => (
                        <tr key={sr.subjectId}>
                          <td className="px-3 py-2 font-medium text-slate-900">{sr.subjectName}</td>
                          <td className="px-3 py-2 text-end font-mono-tabular">{sr.fullMarks}</td>
                          <td className="px-3 py-2 text-end font-mono-tabular">{sr.passMarks}</td>
                          <td className="px-3 py-2 text-end font-mono-tabular font-semibold">
                            {sr.isAbsent ? 'ABS' : sr.marksObtained}
                          </td>
                          <td className="px-3 py-2 text-end font-mono-tabular">{sr.percentage}%</td>
                          <td className="px-3 py-2 font-medium">{sr.gradeLabel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="flex justify-between pt-6 text-xs text-slate-600">
                    <span>Nazim-e-Talimat Signature</span>
                    <span>Muhtamim / Principal Seal</span>
                  </div>
                </div>
              )}

              {/* Class Tabulation Sheet */}
              <div className="rounded-xl border border-slate-300 bg-white p-6 space-y-3 overflow-x-auto">
                <div className="border-b border-slate-200 pb-3">
                  <h4 className="text-base font-bold text-slate-900">
                    Class Tabulation Sheet — {previewResults.examName} ({previewResults.jamatName})
                  </h4>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600">
                      <th className="px-2 py-2 text-start font-medium">Rank</th>
                      <th className="px-2 py-2 text-start font-medium">Adm. No</th>
                      <th className="px-2 py-2 text-start font-medium">Student</th>
                      {previewResults.subjectStats.map((st) => (
                        <th key={st.subjectId} className="px-2 py-2 text-end font-medium">
                          {st.subjectName}
                        </th>
                      ))}
                      <th className="px-2 py-2 text-end font-medium">Total</th>
                      <th className="px-2 py-2 text-start font-medium">Taqdir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewResults.results.map((r) => (
                      <tr key={r.studentId}>
                        <td className="px-2 py-2 font-mono-tabular font-semibold">
                          {r.meritPosition ? `#${r.meritPosition}` : '—'}
                        </td>
                        <td className="px-2 py-2 font-mono">{r.admissionNo}</td>
                        <td className="px-2 py-2 font-medium text-slate-900">{r.studentName}</td>
                        {previewResults.subjectStats.map((st) => {
                          const cell = r.subjectResults.find((sr) => sr.subjectId === st.subjectId);
                          return (
                            <td key={st.subjectId} className="px-2 py-2 text-end font-mono-tabular">
                              {cell ? (cell.isAbsent ? 'ABS' : cell.marksObtained) : '—'}
                            </td>
                          );
                        })}
                        <td className="px-2 py-2 text-end font-mono-tabular font-bold">{r.totalObtained}</td>
                        <td className="px-2 py-2 font-medium">{r.overallGradeLabel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. GRADING SCALES */}
      {subTab === 'scales' && (
        <div className="space-y-5">
          {canCreate && (
            <form onSubmit={handleCreateScale} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900">Configure Grading Scale</h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setScaleSystemType('qawmi_taqdir');
                      setScaleName('Qawmi Standard Taqdir (Befaq)');
                      setScaleBands(DEFAULT_QAWMI_GRADING_BANDS);
                    }}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Load Qawmi Taqdir
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScaleSystemType('gpa_standard');
                      setScaleName('Standard GPA (5.00)');
                      setScaleBands(DEFAULT_GPA_GRADING_BANDS);
                    }}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Load GPA 5.0
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScaleSystemType('marks_only');
                      setScaleName('Marks Pass / Fail');
                      setScaleBands(DEFAULT_MARKS_ONLY_BANDS);
                    }}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Load Marks Only
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Scale Name"
                  value={scaleName}
                  onChange={(e) => setScaleName(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={scaleSystemType}
                  onChange={(e) => setScaleSystemType(e.target.value as GradingScale['systemType'])}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="qawmi_taqdir">Qawmi Taqdir (Mumtaz / Jayyid)</option>
                  <option value="gpa_standard">Standard GPA</option>
                  <option value="marks_only">Marks Only</option>
                </select>
              </div>

              <div className="rounded-lg border border-slate-200 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="px-3 py-2 text-start font-medium">Grade / Taqdir Label</th>
                      <th className="px-3 py-2 text-end font-medium">Min %</th>
                      <th className="px-3 py-2 text-end font-medium">Max %</th>
                      <th className="px-3 py-2 text-end font-medium">GPA Point</th>
                      <th className="px-3 py-2 text-center font-medium">Passing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {scaleBands.map((b, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-medium text-slate-900">{b.gradeLabel}</td>
                        <td className="px-3 py-2 text-end font-mono-tabular">{b.minPercentage}%</td>
                        <td className="px-3 py-2 text-end font-mono-tabular">{b.maxPercentage}%</td>
                        <td className="px-3 py-2 text-end font-mono-tabular">{b.gpaPoint.toFixed(2)}</td>
                        <td className="px-3 py-2 text-center">
                          {b.isPassing ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 mx-auto" />
                          ) : (
                            <span className="text-red-700 font-semibold">Fail</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                Save Grading Scale
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {gradingScales.map((sc) => (
              <div key={sc.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">{sc.name}</h4>
                    <p className="text-xs text-slate-500 capitalize">
                      {sc.systemType.replace('_', ' ')} {sc.isDefault ? '· Default' : ''}
                    </p>
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() =>
                        void deleteGradingScale(tenantId, sc.id)
                          .then(onRefresh)
                          .then(() => onNotify('success', 'Grading scale removed.'))
                      }
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100">
                  {sc.bands.map((b, i) => (
                    <div key={i} className="flex justify-between font-mono-tabular">
                      <span>{b.gradeLabel}</span>
                      <span>
                        {b.minPercentage}%–{b.maxPercentage}% ({b.gpaPoint.toFixed(1)})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
