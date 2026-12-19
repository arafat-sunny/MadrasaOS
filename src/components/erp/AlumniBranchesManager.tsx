import React, {useMemo, useState} from 'react';
import {
  Building2,
  CalendarDays,
  Download,
  Edit3,
  GraduationCap,
  Plus,
  Printer,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  AlumniEvent,
  AlumniRecord,
  MadrasaBranch,
  Student,
  Tenant,
} from '../../types/madrasa.ts';
import {
  deleteAlumniEvent,
  deleteAlumniRecord,
  deleteMadrasaBranch,
  saveAlumniEvent,
  saveAlumniRecord,
  saveMadrasaBranch,
} from '../../services/stage7Service.ts';

interface Props {
  tenant: Tenant;
  students: Student[];
  alumni: AlumniRecord[];
  events: AlumniEvent[];
  branches: MadrasaBranch[];
  canManage: boolean;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  notify: (msg: string, tone?: 'ok' | 'err') => void;
}

const EVENT_TYPES: Record<AlumniEvent['eventType'], string> = {
  dastarbandi: 'দস্তারবন্দী সম্মেলন',
  reunion: 'ফারেগীন পুনর্মিলনী',
  seminar: 'ইলমি সেমিনার',
  mahfil: 'ওয়াজ ও দুআ মাহফিল',
};

export const AlumniBranchesManager: React.FC<Props> = ({
  tenant,
  students,
  alumni,
  events,
  branches,
  canManage,
  isAdmin,
  onRefresh,
  notify,
}) => {
  const today = new Date().toISOString().split('T')[0];
  const [subTab, setSubTab] = useState<'alumni' | 'events' | 'branches'>('alumni');

  // Alumni form & filter
  const [searchAlumni, setSearchAlumni] = useState('');
  const [importStudentId, setImportStudentId] = useState('');
  const [editingAlumniId, setEditingAlumniId] = useState<string | undefined>(undefined);
  const [fullName, setFullName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [lastJamat, setLastJamat] = useState('দাওরায়ে হাদিস');
  const [passingYear, setPassingYear] = useState('2025 / 1446H');
  const [dastarbandiBatch, setDastarbandiBatch] = useState('');
  const [currentOccupation, setCurrentOccupation] = useState('');
  const [currentInstitution, setCurrentInstitution] = useState('');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('');
  const [savingAlumni, setSavingAlumni] = useState(false);

  // Event form
  const [eventTitle, setEventTitle] = useState('');
  const [eventType, setEventType] = useState<AlumniEvent['eventType']>('dastarbandi');
  const [eventDate, setEventDate] = useState(today);
  const [venue, setVenue] = useState('');
  const [expectedGuests, setExpectedGuests] = useState(200);
  const [isPublic, setIsPublic] = useState(true);
  const [eventDesc, setEventDesc] = useState('');
  const [savingEvent, setSavingEvent] = useState(false);

  // Branch form
  const [editingBranchId, setEditingBranchId] = useState<string | undefined>(undefined);
  const [branchCode, setBranchCode] = useState('');
  const [branchName, setBranchName] = useState('');
  const [branchNameBn, setBranchNameBn] = useState('');
  const [address, setAddress] = useState('');
  const [branchDistrict, setBranchDistrict] = useState(tenant.district || '');
  const [branchPhone, setBranchPhone] = useState('');
  const [headName, setHeadName] = useState('');
  const [studentCount, setStudentCount] = useState(0);
  const [teacherCount, setTeacherCount] = useState(0);
  const [monthlyIncomeEstBdt, setMonthlyIncomeEstBdt] = useState(0);
  const [monthlyExpenseEstBdt, setMonthlyExpenseEstBdt] = useState(0);
  const [branchActive, setBranchActive] = useState(true);
  const [savingBranch, setSavingBranch] = useState(false);

  const handleImportStudent = () => {
    const st = students.find((s) => s.id === importStudentId);
    if (!st) return;
    setEditingAlumniId(undefined);
    setFullName(st.nameBn || st.fullName);
    setFatherName(st.fatherName || '');
    setLastJamat(st.jamatName);
    setPhone(st.guardianPhone || st.contactNumber || '');
    notify('ছাত্রের তথ্য ফর্মে আনা হয়েছে — সাল ও বর্তমান পেশা দিয়ে সংরক্ষণ করুন।', 'ok');
  };

  const resetAlumniForm = () => {
    setEditingAlumniId(undefined);
    setImportStudentId('');
    setFullName('');
    setFatherName('');
    setLastJamat('দাওরায়ে হাদিস');
    setPassingYear('2025 / 1446H');
    setDastarbandiBatch('');
    setCurrentOccupation('');
    setCurrentInstitution('');
    setPhone('');
    setDistrict('');
  };

  const handleSaveAlumni = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSavingAlumni(true);
    try {
      await saveAlumniRecord(
        tenant.id,
        {
          sourceStudentId: importStudentId || undefined,
          fullName,
          fatherName,
          lastJamat,
          passingYear,
          dastarbandiBatch,
          currentOccupation,
          currentInstitution,
          phone,
          district,
        },
        editingAlumniId,
      );
      resetAlumniForm();
      await onRefresh();
      notify(editingAlumniId ? 'ফারেগীনের তথ্য আপডেট হয়েছে।' : 'ফারেগীন তালিকায় যুক্ত হয়েছে।', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সংরক্ষণ করা যায়নি।', 'err');
    } finally {
      setSavingAlumni(false);
    }
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSavingEvent(true);
    try {
      await saveAlumniEvent(tenant.id, {
        title: eventTitle,
        eventType,
        eventDate,
        venue,
        expectedGuests,
        isPublic,
        description: eventDesc,
      });
      setEventTitle('');
      setVenue('');
      setEventDesc('');
      await onRefresh();
      notify('সম্মেলন / দস্তারবন্দী অনুষ্ঠান সংরক্ষিত হয়েছে।', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'অনুষ্ঠান সংরক্ষণ করা যায়নি।', 'err');
    } finally {
      setSavingEvent(false);
    }
  };

  const resetBranchForm = () => {
    setEditingBranchId(undefined);
    setBranchCode('');
    setBranchName('');
    setBranchNameBn('');
    setAddress('');
    setBranchDistrict(tenant.district || '');
    setBranchPhone('');
    setHeadName('');
    setStudentCount(0);
    setTeacherCount(0);
    setMonthlyIncomeEstBdt(0);
    setMonthlyExpenseEstBdt(0);
    setBranchActive(true);
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSavingBranch(true);
    try {
      await saveMadrasaBranch(
        tenant.id,
        {
          branchCode,
          branchName,
          branchNameBn,
          address,
          district: branchDistrict,
          phone: branchPhone,
          headName,
          studentCount,
          teacherCount,
          monthlyIncomeEstBdt,
          monthlyExpenseEstBdt,
          isActive: branchActive,
        },
        editingBranchId,
      );
      resetBranchForm();
      await onRefresh();
      notify(editingBranchId ? 'শাখার তথ্য হালনাগাদ হয়েছে।' : 'নতুন শাখা যুক্ত হয়েছে।', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'শাখা সংরক্ষণ করা যায়নি।', 'err');
    } finally {
      setSavingBranch(false);
    }
  };

  const filteredAlumni = useMemo(() => {
    const q = searchAlumni.trim().toLowerCase();
    return alumni.filter((a) => {
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.lastJamat.toLowerCase().includes(q) ||
        a.passingYear.toLowerCase().includes(q) ||
        (a.currentInstitution || '').toLowerCase().includes(q) ||
        (a.district || '').toLowerCase().includes(q)
      );
    });
  }, [alumni, searchAlumni]);

  const branchSummary = useMemo(() => {
    const active = branches.filter((b) => b.isActive);
    const totalStudents = active.reduce((s, b) => s + b.studentCount, 0);
    const totalTeachers = active.reduce((s, b) => s + b.teacherCount, 0);
    const totalIncome = active.reduce((s, b) => s + b.monthlyIncomeEstBdt, 0);
    const totalExpense = active.reduce((s, b) => s + b.monthlyExpenseEstBdt, 0);
    return {
      activeCount: active.length,
      totalStudents,
      totalTeachers,
      totalIncome,
      totalExpense,
      netSurplus: totalIncome - totalExpense,
    };
  }, [branches]);

  const exportBranchCsv = () => {
    const header = [
      'Branch Code',
      'Branch Name',
      'District',
      'Head/Nazim',
      'Students',
      'Teachers',
      'Monthly Income (BDT)',
      'Monthly Expense (BDT)',
      'Surplus/Deficit (BDT)',
      'Status',
    ];
    const rows = branches.map((b) => [
      b.branchCode,
      b.branchNameBn || b.branchName,
      b.district,
      b.headName,
      String(b.studentCount),
      String(b.teacherCount),
      String(b.monthlyIncomeEstBdt),
      String(b.monthlyExpenseEstBdt),
      String(b.monthlyIncomeEstBdt - b.monthlyExpenseEstBdt),
      b.isActive ? 'Active' : 'Inactive',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tenant.slug}-branches-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-emerald-700" />
            ফারেগীন (Alumni) ও মাল্টি-ব্রাঞ্চ (শাখা) ব্যবস্থাপনা
          </h2>
          <p className="text-sm text-slate-600">
            প্রাক্তন ছাত্রদের তালিকা, দস্তারবন্দী সম্মেলন এবং মারকায মাদ্রাসার সকল শাখার সম্মিলিত রিপোর্ট।
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('alumni')}
            className={`px-3 py-2 text-xs font-semibold rounded-lg border transition ${
              subTab === 'alumni'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            ফারেগীন তালিকা ({alumni.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('events')}
            className={`px-3 py-2 text-xs font-semibold rounded-lg border transition ${
              subTab === 'events'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            দস্তারবন্দী ও সম্মেলন ({events.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('branches')}
            className={`px-3 py-2 text-xs font-semibold rounded-lg border transition ${
              subTab === 'branches'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            শাখাসমূহ ও রিপোর্ট ({branches.length})
          </button>
        </div>
      </div>

      {/* TAB 1: ALUMNI */}
      {subTab === 'alumni' && (
        <div className="grid gap-6 lg:grid-cols-5 items-start">
          {canManage && (
            <form onSubmit={handleSaveAlumni} className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <UserPlus className="h-4 w-4 text-emerald-700" />
                  {editingAlumniId ? 'ফারেগীন সম্পাদনা' : 'নতুন ফারেগীন যুক্ত করুন'}
                </h3>
                {editingAlumniId && (
                  <button type="button" onClick={resetAlumniForm} className="text-xs text-slate-500 hover:underline">
                    বাতিল
                  </button>
                )}
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
                <label className="block text-[11px] font-semibold text-slate-600">
                  বর্তমান ছাত্র তালিকা থেকে তথ্য আনুন (ঐচ্ছিক)
                </label>
                <div className="flex gap-2">
                  <select
                    value={importStudentId}
                    onChange={(e) => setImportStudentId(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="">-- ছাত্র নির্বাচন করুন --</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.admissionNo} — {s.nameBn || s.fullName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleImportStudent}
                    disabled={!importStudentId}
                    className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                  >
                    আনুন
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">পূর্ণ নাম</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">পিতার নাম</label>
                  <input
                    type="text"
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">সর্বশেষ জামাত</label>
                  <input
                    type="text"
                    required
                    value={lastJamat}
                    onChange={(e) => setLastJamat(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ফারেগ হওয়ার সাল</label>
                  <input
                    type="text"
                    required
                    value={passingYear}
                    onChange={(e) => setPassingYear(e.target.value)}
                    placeholder="2024 / 1445H"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">দস্তারবন্দী ব্যাচ</label>
                  <input
                    type="text"
                    value={dastarbandiBatch}
                    onChange={(e) => setDastarbandiBatch(e.target.value)}
                    placeholder="১২তম ব্যাচ"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">মোবাইল</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">বর্তমান পেশা / খিদমত</label>
                  <input
                    type="text"
                    value={currentOccupation}
                    onChange={(e) => setCurrentOccupation(e.target.value)}
                    placeholder="মুহাদ্দিস / ইমাম"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">জেলা</label>
                  <input
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">বর্তমান প্রতিষ্ঠান / মসজিদ</label>
                <input
                  type="text"
                  value={currentInstitution}
                  onChange={(e) => setCurrentInstitution(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={savingAlumni}
                className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {savingAlumni ? 'সংরক্ষণ হচ্ছে...' : editingAlumniId ? 'আপডেট করুন' : 'ফারেগীন সংরক্ষণ করুন'}
              </button>
            </form>
          )}

          <div className={`${canManage ? 'lg:col-span-3' : 'lg:col-span-5'} space-y-3`}>
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchAlumni}
                onChange={(e) => setSearchAlumni(e.target.value)}
                placeholder="নাম, সাল, জামাত বা জেলা দিয়ে খুঁজুন..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
              />
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">নাম ও পিতা</th>
                    <th className="px-4 py-3 font-semibold">জামাত ও সাল</th>
                    <th className="px-4 py-3 font-semibold">বর্তমান খিদমত</th>
                    {canManage && <th className="px-4 py-3 font-semibold text-right">পদক্ষেপ</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAlumni.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{a.fullName}</p>
                        <p className="text-xs text-slate-500">
                          {a.fatherName ? `পিতা: ${a.fatherName}` : ''}
                          {a.phone ? ` • ${a.phone}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-slate-800">{a.lastJamat}</p>
                        <p className="text-slate-500 tabular-nums">
                          {a.passingYear}
                          {a.dastarbandiBatch ? ` • ${a.dastarbandiBatch}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <p>{a.currentOccupation || '—'}</p>
                        <p className="text-slate-500">{[a.currentInstitution, a.district].filter(Boolean).join(', ')}</p>
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAlumniId(a.id);
                              setFullName(a.fullName);
                              setFatherName(a.fatherName || '');
                              setLastJamat(a.lastJamat);
                              setPassingYear(a.passingYear);
                              setDastarbandiBatch(a.dastarbandiBatch || '');
                              setCurrentOccupation(a.currentOccupation || '');
                              setCurrentInstitution(a.currentInstitution || '');
                              setPhone(a.phone || '');
                              setDistrict(a.district || '');
                            }}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteAlumniRecord(tenant.id, a.id);
                                await onRefresh();
                                notify('ফারেগীন রেকর্ড মুছে ফেলা হয়েছে।', 'ok');
                              }}
                              className="rounded border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                  {filteredAlumni.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-sm text-slate-500">
                        এখনো কোনো ফারেগীন যুক্ত করা হয়নি।
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EVENTS */}
      {subTab === 'events' && (
        <div className="grid gap-6 lg:grid-cols-5 items-start">
          {canManage && (
            <form onSubmit={handleSaveEvent} className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 text-emerald-700" />
                দস্তারবন্দী / সম্মেলন তৈরি করুন
              </h3>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">অনুষ্ঠানের শিরোনাম</label>
                <input
                  type="text"
                  required
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="যেমন: বার্ষিক দস্তারবন্দী সম্মেলন ১৪৪৭"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ধরন</label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value as AlumniEvent['eventType'])}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {(Object.keys(EVENT_TYPES) as AlumniEvent['eventType'][]).map((k) => (
                      <option key={k} value={k}>
                        {EVENT_TYPES[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">তারিখ</label>
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">স্থান / মাঠ</label>
                  <input
                    type="text"
                    required
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="মাদ্রাসা ময়দান"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">আনুমানিক উপস্থিতি</label>
                  <input
                    type="number"
                    min={0}
                    value={expectedGuests}
                    onChange={(e) => setExpectedGuests(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">বিবরণ / কর্মসূচি</label>
                <textarea
                  rows={3}
                  value={eventDesc}
                  onChange={(e) => setEventDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                />
                পাবলিক ওয়েবসাইটে প্রদর্শনযোগ্য
              </label>
              <button
                type="submit"
                disabled={savingEvent}
                className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {savingEvent ? 'সংরক্ষণ হচ্ছে...' : 'অনুষ্ঠান সংরক্ষণ করুন'}
              </button>
            </form>
          )}

          <div className={`${canManage ? 'lg:col-span-3' : 'lg:col-span-5'} space-y-3`}>
            {events.map((ev) => (
              <div key={ev.id} className="rounded-xl border border-slate-200 bg-white p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      {EVENT_TYPES[ev.eventType]}
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">{ev.eventDate}</span>
                  </div>
                  <h4 className="text-base font-bold text-slate-900">{ev.title}</h4>
                  <p className="text-xs text-slate-600">
                    স্থান: {ev.venue} • আনুমানিক অতিথি: <strong className="tabular-nums">{ev.expectedGuests}</strong> জন
                  </p>
                  {ev.description && <p className="text-xs text-slate-500 pt-1">{ev.description}</p>}
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteAlumniEvent(tenant.id, ev.id);
                      await onRefresh();
                      notify('অনুষ্ঠানটি মুছে ফেলা হয়েছে।', 'ok');
                    }}
                    className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
            {events.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
                এখনো কোনো দস্তারবন্দী বা পুনর্মিলনী অনুষ্ঠান যুক্ত করা হয়নি।
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MULTI-BRANCH */}
      {subTab === 'branches' && (
        <div className="space-y-5">
          {/* Combined KPI Rollup */}
          <div className="print-container space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-emerald-700" />
                  {tenant.nameBn || tenant.nameEn} — শাখাসমূহের সম্মিলিত রিপোর্ট
                </h3>
                <p className="text-xs text-slate-500">সক্রিয় শাখা: {branchSummary.activeCount} টি</p>
              </div>
              <div className="no-print flex gap-2">
                <button
                  type="button"
                  onClick={exportBranchCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" /> CSV এক্সপোর্ট
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <Printer className="h-3.5 w-3.5" /> রিপোর্ট প্রিন্ট
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">মোট সক্রিয় শাখা</p>
                <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{branchSummary.activeCount}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">মোট ছাত্র</p>
                <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{branchSummary.totalStudents}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">মোট উস্তাদ</p>
                <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{branchSummary.totalTeachers}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">মাসিক আয় (৳)</p>
                <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                  {branchSummary.totalIncome.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">মাসিক উদ্বৃত্ত / ঘাটতি (৳)</p>
                <p
                  className={`mt-1 text-xl font-bold tabular-nums ${
                    branchSummary.netSurplus >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {branchSummary.netSurplus.toLocaleString()}
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-5 items-start">
            {isAdmin && (
              <form onSubmit={handleSaveBranch} className="no-print lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Plus className="h-4 w-4 text-emerald-700" />
                    {editingBranchId ? 'শাখা সম্পাদনা' : 'নতুন শাখা যুক্ত করুন'}
                  </h3>
                  {editingBranchId && (
                    <button type="button" onClick={resetBranchForm} className="text-xs text-slate-500 hover:underline">
                      বাতিল
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">শাখা কোড</label>
                    <input
                      type="text"
                      required
                      value={branchCode}
                      onChange={(e) => setBranchCode(e.target.value)}
                      placeholder="BR-01"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">জেলা</label>
                    <input
                      type="text"
                      required
                      value={branchDistrict}
                      onChange={(e) => setBranchDistrict(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">শাখার নাম (ইংরেজি)</label>
                  <input
                    type="text"
                    required
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    placeholder="Uttara Campus"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">শাখার নাম (বাংলা)</label>
                  <input
                    type="text"
                    value={branchNameBn}
                    onChange={(e) => setBranchNameBn(e.target.value)}
                    placeholder="উত্তরা শাখা"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ঠিকানা</label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">শাখা প্রধান / নাযিম</label>
                    <input
                      type="text"
                      required
                      value={headName}
                      onChange={(e) => setHeadName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ফোন</label>
                    <input
                      type="text"
                      value={branchPhone}
                      onChange={(e) => setBranchPhone(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ছাত্র সংখ্যা</label>
                    <input
                      type="number"
                      min={0}
                      value={studentCount}
                      onChange={(e) => setStudentCount(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">উস্তাদ সংখ্যা</label>
                    <input
                      type="number"
                      min={0}
                      value={teacherCount}
                      onChange={(e) => setTeacherCount(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">আনুমানিক মাসিক আয় (৳)</label>
                    <input
                      type="number"
                      min={0}
                      value={monthlyIncomeEstBdt}
                      onChange={(e) => setMonthlyIncomeEstBdt(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">আনুমানিক মাসিক ব্যয় (৳)</label>
                    <input
                      type="number"
                      min={0}
                      value={monthlyExpenseEstBdt}
                      onChange={(e) => setMonthlyExpenseEstBdt(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={branchActive}
                    onChange={(e) => setBranchActive(e.target.checked)}
                  />
                  সক্রিয় শাখা
                </label>
                <button
                  type="submit"
                  disabled={savingBranch}
                  className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {savingBranch ? 'সংরক্ষণ হচ্ছে...' : editingBranchId ? 'শাখা আপডেট করুন' : 'শাখা যুক্ত করুন'}
                </button>
              </form>
            )}

            <div className={`${isAdmin ? 'lg:col-span-3' : 'lg:col-span-5'} overflow-x-auto rounded-xl border border-slate-200 bg-white`}>
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">শাখা ও নাযিম</th>
                    <th className="px-4 py-3 font-semibold text-center">ছাত্র / উস্তাদ</th>
                    <th className="px-4 py-3 font-semibold text-right">আয় / ব্যয় (৳)</th>
                    {isAdmin && <th className="no-print px-4 py-3 font-semibold text-right">পদক্ষেপ</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {branches.map((b) => {
                    const diff = b.monthlyIncomeEstBdt - b.monthlyExpenseEstBdt;
                    return (
                      <tr key={b.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-slate-500">{b.branchCode}</span>
                            <span className="font-semibold text-slate-900">{b.branchNameBn || b.branchName}</span>
                            {!b.isActive && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                                নিষ্ক্রিয়
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500">
                            নাযিম: {b.headName} • {b.district}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-center text-xs tabular-nums">
                          <strong>{b.studentCount}</strong> / {b.teacherCount}
                        </td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums">
                          <p className="text-emerald-700">+{b.monthlyIncomeEstBdt.toLocaleString()}</p>
                          <p className="text-rose-600">-{b.monthlyExpenseEstBdt.toLocaleString()}</p>
                          <p className="font-bold text-slate-800">নিট: {diff.toLocaleString()}</p>
                        </td>
                        {isAdmin && (
                          <td className="no-print px-4 py-3 text-right whitespace-nowrap space-x-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBranchId(b.id);
                                setBranchCode(b.branchCode);
                                setBranchName(b.branchName);
                                setBranchNameBn(b.branchNameBn || '');
                                setAddress(b.address);
                                setBranchDistrict(b.district);
                                setBranchPhone(b.phone || '');
                                setHeadName(b.headName);
                                setStudentCount(b.studentCount);
                                setTeacherCount(b.teacherCount);
                                setMonthlyIncomeEstBdt(b.monthlyIncomeEstBdt);
                                setMonthlyExpenseEstBdt(b.monthlyExpenseEstBdt);
                                setBranchActive(b.isActive);
                              }}
                              className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteMadrasaBranch(tenant.id, b.id);
                                await onRefresh();
                                notify('শাখাটি মুছে ফেলা হয়েছে।', 'ok');
                              }}
                              className="rounded border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {branches.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-sm text-slate-500">
                        এখনো কোনো শাখা যুক্ত করা হয়নি।
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
