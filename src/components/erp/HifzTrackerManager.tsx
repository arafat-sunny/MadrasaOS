import React, {useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Plus,
  Printer,
  Save,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type {
  HifzDailyLog,
  HifzEvaluation,
  HifzQualityGrade,
  HifzTrackType,
  Student,
  Tenant,
} from '../../types/madrasa.ts';
import {
  deleteHifzLog,
  saveHifzEvaluation,
  saveHifzLog,
} from '../../services/stage6Service.ts';

interface Props {
  tenant: Tenant;
  user: FirebaseUser;
  students: Student[];
  logs: HifzDailyLog[];
  evaluations: HifzEvaluation[];
  canManage: boolean;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  notify: (msg: string, tone?: 'ok' | 'err') => void;
}

const GRADE_META: Record<HifzQualityGrade, {label: string; cls: string}> = {
  mumtaz: {label: 'মুমতাজ / Mumtaz', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200'},
  jayyid_jiddan: {label: 'জায়্যিদ জিদ্দান / Very Good', cls: 'bg-teal-50 text-teal-700 border-teal-200'},
  jayyid: {label: 'জায়্যিদ / Good', cls: 'bg-sky-50 text-sky-700 border-sky-200'},
  maqbul: {label: 'মাকবুল / Acceptable', cls: 'bg-amber-50 text-amber-700 border-amber-200'},
  needs_repeat: {label: 'পুনরায় / Needs Repeat', cls: 'bg-rose-50 text-rose-700 border-rose-200'},
};

const TRACK_LABELS: Record<HifzTrackType, string> = {
  hifz: 'হিফজ / Hifz',
  nazera: 'নাযেরা / Nazera',
  qaida: 'কায়দা / Qaida',
};

export const HifzTrackerManager: React.FC<Props> = ({
  tenant,
  user,
  students,
  logs,
  evaluations,
  canManage,
  isAdmin,
  onRefresh,
  notify,
}) => {
  const today = new Date().toISOString().split('T')[0];
  const thisMonth = today.slice(0, 7);

  const [subTab, setSubTab] = useState<'daily' | 'progress' | 'monthly'>('daily');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [trackFilter, setTrackFilter] = useState<HifzTrackType | 'all'>('all');
  const [selectedStudentFilter, setSelectedStudentFilter] = useState<string>('all');
  const [saving, setSaving] = useState(false);

  // Daily Log Form
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [studentId, setStudentId] = useState<string>(students[0]?.id || '');
  const [logDate, setLogDate] = useState<string>(today);
  const [trackType, setTrackType] = useState<HifzTrackType>('hifz');
  const [paraNo, setParaNo] = useState<number>(1);
  const [sabaqDetail, setSabaqDetail] = useState<string>('');
  const [sabaqLines, setSabaqLines] = useState<number>(15);
  const [sabqiDetail, setSabqiDetail] = useState<string>('');
  const [amukhtaDetail, setAmukhtaDetail] = useState<string>('');
  const [lokmaCount, setLokmaCount] = useState<number>(0);
  const [qualityGrade, setQualityGrade] = useState<HifzQualityGrade>('mumtaz');
  const [ustadRemarks, setUstadRemarks] = useState<string>('');

  // Monthly evaluation form
  const [evalStudentId, setEvalStudentId] = useState<string>(students[0]?.id || '');
  const [evalMonth, setEvalMonth] = useState<string>(thisMonth);
  const [evalTrack, setEvalTrack] = useState<HifzTrackType>('hifz');
  const [evalCompletedParas, setEvalCompletedParas] = useState<number>(1);
  const [evalGrade, setEvalGrade] = useState<HifzQualityGrade>('mumtaz');
  const [evalComment, setEvalComment] = useState<string>('');

  const [printReportStudentId, setPrintReportStudentId] = useState<string | null>(null);

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (dateFilter && l.logDate !== dateFilter) return false;
      if (trackFilter !== 'all' && l.trackType !== trackFilter) return false;
      if (selectedStudentFilter !== 'all' && l.studentId !== selectedStudentFilter) return false;
      return true;
    });
  }, [logs, dateFilter, trackFilter, selectedStudentFilter]);

  const studentProgress = useMemo(() => {
    const map = new Map<
      string,
      {
        student: Student;
        maxPara: number;
        totalLogs: number;
        totalLokma: number;
        totalLines: number;
        lastLog?: HifzDailyLog;
        completedParas: Set<number>;
      }
    >();
    for (const st of students) {
      map.set(st.id, {
        student: st,
        maxPara: 0,
        totalLogs: 0,
        totalLokma: 0,
        totalLines: 0,
        completedParas: new Set(),
      });
    }
    for (const log of logs) {
      const entry = map.get(log.studentId);
      if (!entry) continue;
      entry.totalLogs += 1;
      entry.totalLokma += Number(log.lokmaCount || 0);
      entry.totalLines += Number(log.sabaqLines || 0);
      entry.completedParas.add(log.paraNo);
      if (log.paraNo > entry.maxPara) entry.maxPara = log.paraNo;
      if (!entry.lastLog || log.logDate > entry.lastLog.logDate) {
        entry.lastLog = log;
      }
    }
    return Array.from(map.values())
      .filter((row) => row.totalLogs > 0 || row.student.departmentName?.toLowerCase().includes('hifz'))
      .sort((a, b) => b.totalLogs - a.totalLogs || a.student.fullName.localeCompare(b.student.fullName));
  }, [students, logs]);

  const todayCount = logs.filter((l) => l.logDate === today).length;
  const totalLokmaThisMonth = logs
    .filter((l) => l.logDate.startsWith(thisMonth))
    .reduce((acc, l) => acc + Number(l.lokmaCount || 0), 0);
  const avgLines = logs.length
    ? Math.round(logs.reduce((acc, l) => acc + Number(l.sabaqLines || 0), 0) / logs.length)
    : 0;

  const resetLogForm = () => {
    setEditingId(undefined);
    setSabaqDetail('');
    setSabqiDetail('');
    setAmukhtaDetail('');
    setSabaqLines(15);
    setLokmaCount(0);
    setUstadRemarks('');
    setQualityGrade('mumtaz');
  };

  const handleEditLog = (log: HifzDailyLog) => {
    setEditingId(log.id);
    setStudentId(log.studentId);
    setLogDate(log.logDate);
    setTrackType(log.trackType);
    setParaNo(log.paraNo);
    setSabaqDetail(log.sabaqDetail);
    setSabaqLines(log.sabaqLines);
    setSabqiDetail(log.sabqiDetail);
    setAmukhtaDetail(log.amukhtaDetail);
    setLokmaCount(log.lokmaCount);
    setQualityGrade(log.qualityGrade);
    setUstadRemarks(log.ustadRemarks || '');
    setSubTab('daily');
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === studentId);
    if (!stu) {
      notify('অনুগ্রহ করে একজন ছাত্র নির্বাচন করুন। / Please select a student.', 'err');
      return;
    }
    if (!sabaqDetail.trim()) {
      notify('সবক-এর বিবরণ লিখুন। / Please enter Sabaq details.', 'err');
      return;
    }
    setSaving(true);
    try {
      await saveHifzLog(
        tenant.id,
        user,
        {
          studentId: stu.id,
          studentName: stu.fullName,
          admissionNo: stu.admissionNo,
          logDate,
          trackType,
          paraNo,
          sabaqDetail,
          sabaqLines,
          sabqiDetail: sabqiDetail || '—',
          amukhtaDetail: amukhtaDetail || '—',
          lokmaCount,
          qualityGrade,
          ustadRemarks,
        },
        editingId,
      );
      notify(editingId ? 'হিফজ রেকর্ড আপডেট হয়েছে।' : 'দৈনিক সবক / সবকী / আমুখতা সংরক্ষিত হয়েছে।');
      resetLogForm();
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সংরক্ষণে সমস্যা হয়েছে।', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLog = async (id: string) => {
    setSaving(true);
    try {
      await deleteHifzLog(tenant.id, id);
      notify('রেকর্ড মুছে ফেলা হয়েছে।');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'মুছতে সমস্যা হয়েছে।', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === evalStudentId);
    if (!stu) {
      notify('একজন ছাত্র নির্বাচন করুন।', 'err');
      return;
    }
    const monthLogs = logs.filter((l) => l.studentId === stu.id && l.logDate.startsWith(evalMonth));
    const totalLokma = monthLogs.reduce((acc, l) => acc + Number(l.lokmaCount || 0), 0);
    const totalLines = monthLogs.reduce((acc, l) => acc + Number(l.sabaqLines || 0), 0);
    const avgL = monthLogs.length ? Math.round((totalLines / monthLogs.length) * 10) / 10 : 0;

    setSaving(true);
    try {
      await saveHifzEvaluation(tenant.id, user, {
        studentId: stu.id,
        studentName: stu.fullName,
        admissionNo: stu.admissionNo,
        evaluationMonth: evalMonth,
        trackType: evalTrack,
        completedParas: evalCompletedParas,
        totalLogsCount: monthLogs.length,
        totalLokmaCount: totalLokma,
        averageLinesPerDay: avgL,
        overallGrade: evalGrade,
        ustadComment: evalComment,
      });
      notify('মাসিক হিফজ মূল্যায়ন সংরক্ষিত হয়েছে।');
      setEvalComment('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'মূল্যায়ন সংরক্ষণে সমস্যা হয়েছে।', 'err');
    } finally {
      setSaving(false);
    }
  };

  const reportLogs = printReportStudentId
    ? logs.filter((l) => l.studentId === printReportStudentId)
    : [];
  const reportStudent = students.find((s) => s.id === printReportStudentId);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-emerald-700" />
            হিফজ ও নাযেরা ডেইলি ট্র্যাকার (সবক / সবকী / আমুখতা)
          </h2>
          <p className="text-sm text-slate-600">
            দৈনিক সবক, সাত সবক, আমুখতা, পারা অগ্রগতি, লোকমা/ভুলের হিসাব এবং মাসিক মূল্যায়ন রিপোর্ট।
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSubTab('daily')}
            className={`px-3 py-2 text-sm font-medium rounded-lg border transition ${
              subTab === 'daily'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            দৈনিক এন্ট্রি / Daily Logs
          </button>
          <button
            type="button"
            onClick={() => setSubTab('progress')}
            className={`px-3 py-2 text-sm font-medium rounded-lg border transition ${
              subTab === 'progress'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            পারা অগ্রগতি / Para 1–30
          </button>
          <button
            type="button"
            onClick={() => setSubTab('monthly')}
            className={`px-3 py-2 text-sm font-medium rounded-lg border transition ${
              subTab === 'monthly'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            মাসিক মূল্যায়ন / Monthly
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">আজকের সবক এন্ট্রি / Today</p>
          <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">{todayCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">মোট রেকর্ড / Total Logs</p>
          <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">{logs.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">গড় লাইন (সবক) / Avg Lines</p>
          <p className="text-2xl font-semibold text-emerald-700 tabular-nums mt-1">{avgLines}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">চলতি মাসের লোকমা / Lokma</p>
          <p className="text-2xl font-semibold text-amber-700 tabular-nums mt-1">{totalLokmaThisMonth}</p>
        </div>
      </div>

      {subTab === 'daily' && (
        <div className="no-print space-y-6">
          {canManage && (
            <form
              onSubmit={handleSaveLog}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-emerald-700" />
                  {editingId ? 'সবক রেকর্ড সম্পাদনা করুন' : 'নতুন দৈনিক সবক / সবকী / আমুখতা যুক্ত করুন'}
                </h3>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetLogForm}
                    className="text-xs text-slate-600 hover:text-slate-900 underline"
                  >
                    বাতিল / Cancel
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ছাত্র / Student</label>
                  <select
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    required
                  >
                    <option value="">নির্বাচন করুন</option>
                    {students.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.fullName} ({st.admissionNo})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">তারিখ / Date</label>
                  <input
                    type="date"
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">বিভাগ / Track</label>
                  <select
                    value={trackType}
                    onChange={(e) => setTrackType(e.target.value as HifzTrackType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="hifz">হিফজ / Hifz</option>
                    <option value="nazera">নাযেরা / Nazera</option>
                    <option value="qaida">কায়দা / Qaida</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">পারা নং (১–৩০)</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={paraNo}
                    onChange={(e) => setParaNo(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">সবক / Sabaq *</label>
                  <input
                    type="text"
                    value={sabaqDetail}
                    onChange={(e) => setSabaqDetail(e.target.value)}
                    placeholder="যেমন: পৃষ্ঠা ৪, লাইন ১-১৫"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">সবকী / সাত সবক (Sabqi)</label>
                  <input
                    type="text"
                    value={sabqiDetail}
                    onChange={(e) => setSabqiDetail(e.target.value)}
                    placeholder="যেমন: পারা ১০, অর্ধেক"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">আমুখতা / Manzil</label>
                  <input
                    type="text"
                    value={amukhtaDetail}
                    onChange={(e) => setAmukhtaDetail(e.target.value)}
                    placeholder="যেমন: পারা ১-২"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">লাইন সংখ্যা / Lines</label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={sabaqLines}
                    onChange={(e) => setSabaqLines(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">লোকমা / ভুল (Lokma)</label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={lokmaCount}
                    onChange={(e) => setLokmaCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">মান / Quality Grade</label>
                  <select
                    value={qualityGrade}
                    onChange={(e) => setQualityGrade(e.target.value as HifzQualityGrade)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(GRADE_META).map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">উস্তাদের মন্তব্য / Remarks</label>
                  <input
                    type="text"
                    value={ustadRemarks}
                    onChange={(e) => setUstadRemarks(e.target.value)}
                    placeholder="মশক ভালো, তাজবীদ ঠিক..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'সংরক্ষণ হচ্ছে...' : editingId ? 'আপডেট করুন' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          )}

          {/* Filters + Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
              <select
                value={trackFilter}
                onChange={(e) => setTrackFilter(e.target.value as HifzTrackType | 'all')}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">সকল বিভাগ / All Tracks</option>
                <option value="hifz">হিফজ / Hifz</option>
                <option value="nazera">নাযেরা / Nazera</option>
                <option value="qaida">কায়দা / Qaida</option>
              </select>
              <select
                value={selectedStudentFilter}
                onChange={(e) => setSelectedStudentFilter(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">সকল ছাত্র / All Students</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))}
              </select>
              {(dateFilter || trackFilter !== 'all' || selectedStudentFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFilter('');
                    setTrackFilter('all');
                    setSelectedStudentFilter('all');
                  }}
                  className="text-xs text-emerald-700 hover:underline"
                >
                  ফিল্টার রিসেট
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3 text-left">তারিখ</th>
                    <th className="px-4 py-3 text-left">ছাত্র</th>
                    <th className="px-4 py-3 text-left">পারা</th>
                    <th className="px-4 py-3 text-left">সবক</th>
                    <th className="px-4 py-3 text-left">সবকী / আমুখতা</th>
                    <th className="px-4 py-3 text-right">লাইন</th>
                    <th className="px-4 py-3 text-right">লোকমা</th>
                    <th className="px-4 py-3 text-left">মান</th>
                    {canManage && <th className="px-4 py-3 text-right">অ্যাকশন</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                        কোনো হিফজ/নাযেরা রেকর্ড পাওয়া যায়নি।
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-700">
                          {log.logDate}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{log.studentName}</div>
                          <div className="text-xs text-slate-500">
                            {log.admissionNo} · {TRACK_LABELS[log.trackType]}
                          </div>
                        </td>
                        <td className="px-4 py-3 tabular-nums font-medium text-emerald-800">
                          পারা {log.paraNo}
                        </td>
                        <td className="px-4 py-3 text-slate-800">{log.sabaqDetail}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          <div>সবকী: {log.sabqiDetail}</div>
                          <div>আমুখতা: {log.amukhtaDetail}</div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{log.sabaqLines}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium text-amber-700">
                          {log.lokmaCount}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 text-xs border rounded-md whitespace-nowrap ${
                              GRADE_META[log.qualityGrade]?.cls || 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            {GRADE_META[log.qualityGrade]?.label || log.qualityGrade}
                          </span>
                        </td>
                        {canManage && (
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() => handleEditLog(log)}
                              className="text-xs text-emerald-700 hover:underline"
                            >
                              সম্পাদনা
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteLog(log.id)}
                                className="text-xs text-rose-600 hover:underline inline-flex items-center gap-0.5"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'progress' && (
        <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-semibold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-700" />
              ছাত্রভিত্তিক পারা (১–৩০) অগ্রগতি ও খতম ট্র্যাকিং
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {studentProgress.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-sm">
                এখনও কোনো ছাত্রের হিফজ লগ যুক্ত হয়নি।
              </div>
            ) : (
              studentProgress.map((row) => {
                const pct = Math.min(100, Math.round((row.completedParas.size / 30) * 100));
                return (
                  <div key={row.student.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {row.student.fullName}{' '}
                          <span className="text-xs font-normal text-slate-500">
                            ({row.student.admissionNo})
                          </span>
                        </p>
                        <p className="text-xs text-slate-600 tabular-nums">
                          সর্বোচ্চ পারা: {row.maxPara}/30 · স্পর্শকৃত পারা: {row.completedParas.size} · মোট লগ:{' '}
                          {row.totalLogs} · মোট লোকমা: {row.totalLokma}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPrintReportStudentId(row.student.id);
                          setTimeout(() => window.print(), 150);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        রিপোর্ট প্রিন্ট
                      </button>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-600" style={{width: `${pct}%`}} />
                    </div>
                    <div className="grid grid-cols-10 sm:grid-cols-15 gap-1">
                      {Array.from({length: 30}, (_, idx) => {
                        const p = idx + 1;
                        const active = row.completedParas.has(p);
                        return (
                          <div
                            key={p}
                            className={`text-center py-1 text-[11px] rounded border tabular-nums ${
                              active
                                ? 'bg-emerald-600 text-white border-emerald-700 font-medium'
                                : 'bg-slate-50 text-slate-400 border-slate-200'
                            }`}
                          >
                            {p}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {subTab === 'monthly' && (
        <div className="no-print space-y-6">
          {canManage && (
            <form
              onSubmit={handleSaveEvaluation}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-emerald-700" />
                মাসিক হিফজ ও নাযেরা মূল্যায়ন যুক্ত করুন
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ছাত্র</label>
                  <select
                    value={evalStudentId}
                    onChange={(e) => setEvalStudentId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    required
                  >
                    <option value="">নির্বাচন করুন</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">মাস</label>
                  <input
                    type="month"
                    value={evalMonth}
                    onChange={(e) => setEvalMonth(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">বিভাগ</label>
                  <select
                    value={evalTrack}
                    onChange={(e) => setEvalTrack(e.target.value as HifzTrackType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="hifz">হিফজ</option>
                    <option value="nazera">নাযেরা</option>
                    <option value="qaida">কায়দা</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">সম্পন্ন পারা (০–৩০)</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={evalCompletedParas}
                    onChange={(e) => setEvalCompletedParas(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">সামগ্রিক মান</label>
                  <select
                    value={evalGrade}
                    onChange={(e) => setEvalGrade(e.target.value as HifzQualityGrade)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(GRADE_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={evalComment}
                  onChange={(e) => setEvalComment(e.target.value)}
                  placeholder="মাসিক পর্যবেক্ষণ ও অভিভাবকের জন্য পরামর্শ..."
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  মূল্যায়ন সংরক্ষণ
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">মাস</th>
                  <th className="px-4 py-3 text-left">ছাত্র</th>
                  <th className="px-4 py-3 text-right">সম্পন্ন পারা</th>
                  <th className="px-4 py-3 text-right">মোট দিন</th>
                  <th className="px-4 py-3 text-right">গড় লাইন</th>
                  <th className="px-4 py-3 text-right">মোট লোকমা</th>
                  <th className="px-4 py-3 text-left">মান ও মন্তব্য</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {evaluations.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      এখনও কোনো মাসিক মূল্যায়ন তৈরি করা হয়নি।
                    </td>
                  </tr>
                ) : (
                  evaluations.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-4 py-3 tabular-nums font-medium">{ev.evaluationMonth}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{ev.studentName}</div>
                        <div className="text-xs text-slate-500">{TRACK_LABELS[ev.trackType]}</div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{ev.completedParas} / 30</td>
                      <td className="px-4 py-3 text-right tabular-nums">{ev.totalLogsCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{ev.averageLinesPerDay}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-amber-700">{ev.totalLokmaCount}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 text-xs border rounded-md ${
                            GRADE_META[ev.overallGrade]?.cls || 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          {GRADE_META[ev.overallGrade]?.label || ev.overallGrade}
                        </span>
                        {ev.ustadComment && <div className="text-xs text-slate-600 mt-1">{ev.ustadComment}</div>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Printable Student Hifz Progress Report */}
      {reportStudent && (
        <div className="print-container hidden print:block bg-white p-8 text-slate-900">
          <div className="text-center border-b border-slate-300 pb-4 mb-6">
            <h1 className="text-xl font-bold">{tenant.nameBn || tenant.nameEn}</h1>
            <p className="text-sm text-slate-600">হিফজ ও নাযেরা অগ্রগতি প্রতিবেদন / Hifz Progress Report</p>
            <p className="text-sm mt-2">
              ছাত্র: <strong>{reportStudent.fullName}</strong> ({reportStudent.admissionNo})
            </p>
          </div>
          <table className="w-full text-xs border border-slate-300">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left">তারিখ</th>
                <th className="border border-slate-300 p-2 text-left">পারা</th>
                <th className="border border-slate-300 p-2 text-left">সবক</th>
                <th className="border border-slate-300 p-2 text-left">সবকী</th>
                <th className="border border-slate-300 p-2 text-left">আমুখতা</th>
                <th className="border border-slate-300 p-2 text-right">লোকমা</th>
              </tr>
            </thead>
            <tbody>
              {reportLogs.slice(0, 60).map((l) => (
                <tr key={l.id}>
                  <td className="border border-slate-300 p-1.5">{l.logDate}</td>
                  <td className="border border-slate-300 p-1.5">{l.paraNo}</td>
                  <td className="border border-slate-300 p-1.5">{l.sabaqDetail}</td>
                  <td className="border border-slate-300 p-1.5">{l.sabqiDetail}</td>
                  <td className="border border-slate-300 p-1.5">{l.amukhtaDetail}</td>
                  <td className="border border-slate-300 p-1.5 text-right">{l.lokmaCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
