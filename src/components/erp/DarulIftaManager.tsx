import React, {useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  CheckCircle2,
  Globe,
  MessageSquareQuote,
  Scale,
  Search,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  FatwaQuestion,
  FatwaStatus,
  Tenant,
  TenantMembership,
} from '../../types/madrasa.ts';
import {
  deleteFatwaQuestion,
  updateFatwaWorkflow,
} from '../../services/stage7Service.ts';

interface Props {
  tenant: Tenant;
  user: FirebaseUser;
  fatwas: FatwaQuestion[];
  members: TenantMembership[];
  canManage: boolean;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  notify: (msg: string, tone?: 'ok' | 'err') => void;
}

const STATUS_META: Record<FatwaStatus, {label: string; cls: string}> = {
  submitted: {label: 'নতুন প্রশ্ন', cls: 'bg-amber-50 text-amber-800 border-amber-200'},
  assigned: {label: 'মুফতি নির্ধারিত', cls: 'bg-sky-50 text-sky-800 border-sky-200'},
  draft_ready: {label: 'খসড়া প্রস্তুত', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200'},
  approved: {label: 'অনুমোদিত', cls: 'bg-teal-50 text-teal-800 border-teal-200'},
  published: {label: 'প্রকাশিত', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200'},
  rejected: {label: 'প্রত্যাখ্যাত', cls: 'bg-rose-50 text-rose-700 border-rose-200'},
};

const CATEGORY_LABELS: Record<FatwaQuestion['category'], string> = {
  ibadat: 'ইবাদাত (নামাজ, রোজা, যাকাত, হজ)',
  muamalat: 'মুআমালাত (লেনদেন ও ব্যবসা)',
  nikah_talaq: 'নিকাহ ও তালাক',
  inheritance: 'মীরাস / উত্তরাধিকার',
  aqeedah: 'আকীদাহ ও বিশ্বাস',
  general: 'সাধারণ মাসআলা',
};

export const DarulIftaManager: React.FC<Props> = ({
  tenant,
  user,
  fatwas,
  members,
  canManage,
  isAdmin,
  onRefresh,
  notify,
}) => {
  const [statusFilter, setStatusFilter] = useState<FatwaStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(fatwas[0]?.id || null);

  // Editor state
  const selected = useMemo(
    () => fatwas.find((f) => f.id === selectedId) || null,
    [fatwas, selectedId],
  );

  const [fatwaNo, setFatwaNo] = useState(selected?.fatwaNo || '');
  const [assignedMuftiUid, setAssignedMuftiUid] = useState(selected?.assignedMuftiUid || '');
  const [answerText, setAnswerText] = useState(selected?.answerText || '');
  const [kitabReferences, setKitabReferences] = useState(selected?.kitabReferences || '');
  const [saving, setSaving] = useState(false);

  const openItem = (f: FatwaQuestion) => {
    setSelectedId(f.id);
    setFatwaNo(f.fatwaNo || '');
    setAssignedMuftiUid(f.assignedMuftiUid || '');
    setAnswerText(f.answerText || '');
    setKitabReferences(f.kitabReferences || '');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return fatwas.filter((f) => {
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (!q) return true;
      return (
        f.questionTitle.toLowerCase().includes(q) ||
        f.questionText.toLowerCase().includes(q) ||
        (f.fatwaNo || '').toLowerCase().includes(q) ||
        f.askerName.toLowerCase().includes(q)
      );
    });
  }, [fatwas, statusFilter, search]);

  const counts = useMemo(() => {
    return {
      total: fatwas.length,
      pending: fatwas.filter((f) => f.status === 'submitted' || f.status === 'assigned').length,
      draft: fatwas.filter((f) => f.status === 'draft_ready').length,
      published: fatwas.filter((f) => f.status === 'published').length,
    };
  }, [fatwas]);

  const handleTransition = async (nextStatus: FatwaStatus) => {
    if (!selected || !canManage) return;
    if ((nextStatus === 'draft_ready' || nextStatus === 'approved' || nextStatus === 'published') && !answerText.trim()) {
      notify('খসড়া বা প্রকাশ করার আগে উত্তর (জবাব) লিখুন।', 'err');
      return;
    }
    setSaving(true);
    try {
      const assignedMember = members.find((m) => m.userId === assignedMuftiUid);
      await updateFatwaWorkflow(tenant.id, user, selected.id, {
        status: nextStatus,
        fatwaNo,
        assignedMuftiUid: assignedMuftiUid || undefined,
        assignedMuftiName: assignedMember?.displayName || assignedMember?.userEmail || selected.assignedMuftiName,
        answerText,
        kitabReferences,
      });
      await onRefresh();
      notify(`ফতোয়ার অবস্থা "${STATUS_META[nextStatus].label}" হিসেবে আপডেট হয়েছে।`, 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'আপডেট করা যায়নি।', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!isAdmin) return;
    try {
      await deleteFatwaQuestion(tenant.id, id);
      if (selectedId === id) setSelectedId(null);
      await onRefresh();
      notify('প্রশ্নটি মুছে ফেলা হয়েছে।', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।', 'err');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Scale className="h-5 w-5 text-emerald-700" />
          দারুল ইফতা ও অনলাইন ফতোয়া ব্যবস্থাপনা
        </h2>
        <p className="text-sm text-slate-600">
          ওয়েবসাইট থেকে প্রাপ্ত প্রশ্ন গ্রহণ, মুফতি নির্ধারণ, খসড়া পর্যালোচনা ও অনুমোদিত ফতোয়া পাবলিক আর্কাইভে প্রকাশ।
        </p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">মোট প্রশ্ন</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{counts.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">অপেক্ষমাণ / দায়িত্বে</p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">{counts.pending}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">পর্যালোচনার অপেক্ষায়</p>
          <p className="mt-1 text-2xl font-bold text-indigo-700 tabular-nums">{counts.draft}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">ওয়েবসাইটে প্রকাশিত</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{counts.published}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-5 items-start">
        {/* Queue List */}
        <div className="lg:col-span-2 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="প্রশ্ন বা ফতোয়া নং খুঁজুন..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as FatwaStatus | 'all')}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="all">সব অবস্থা</option>
              {(Object.keys(STATUS_META) as FatwaStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_META[st].label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
            {filtered.map((f) => {
              const active = selectedId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => openItem(f)}
                  className={`w-full text-left rounded-xl border p-3.5 transition ${
                    active
                      ? 'border-emerald-600 bg-emerald-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-mono text-slate-500">
                      {f.fatwaNo || 'নম্বর নির্ধারিত নয়'}
                    </span>
                    <span
                      className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_META[f.status].cls}`}
                    >
                      {STATUS_META[f.status].label}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-900 line-clamp-2">
                    {f.questionTitle}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    প্রশ্নকারী: {f.askerName} • {CATEGORY_LABELS[f.category].split(' ')[0]}
                  </p>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                কোনো প্রশ্ন পাওয়া যায়নি।
              </div>
            )}
          </div>
        </div>

        {/* Detail & Workflow Editor */}
        <div className="lg:col-span-3">
          {selected ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <span
                    className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${STATUS_META[selected.status].cls}`}
                  >
                    {STATUS_META[selected.status].label}
                  </span>
                  <h3 className="mt-2 text-lg font-bold text-slate-900">{selected.questionTitle}</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    প্রশ্নকারী: <strong>{selected.askerName}</strong>
                    {selected.askerDistrict ? ` (${selected.askerDistrict})` : ''}
                    {selected.askerPhone ? ` • ${selected.askerPhone}` : ''}
                    {' • '}বিভাগ: {CATEGORY_LABELS[selected.category]}
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleDelete(selected.id)}
                    className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
                    aria-label="Delete fatwa question"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200 p-4">
                <p className="text-xs font-semibold text-slate-500 mb-1">প্রশ্নের বিবরণ (ইস্তিফতা):</p>
                <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {selected.questionText}
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ফতোয়া নম্বর</label>
                  <input
                    type="text"
                    value={fatwaNo}
                    onChange={(e) => setFatwaNo(e.target.value)}
                    disabled={!canManage}
                    placeholder="যেমন: FTW-1446-014"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">দায়িত্বপ্রাপ্ত মুফতি / আলেম</label>
                  <select
                    value={assignedMuftiUid}
                    onChange={(e) => setAssignedMuftiUid(e.target.value)}
                    disabled={!canManage}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                  >
                    <option value="">-- মুফতি নির্বাচন করুন --</option>
                    {members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.displayName || m.userEmail} ({m.roleKey})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  উত্তর / শরঈ বিধান (জবাব)
                </label>
                <textarea
                  rows={6}
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  disabled={!canManage}
                  placeholder="বিস্তারিত শরঈ উত্তর ও দলীল লিখুন..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  কিতাবের হাওয়ালা / তথ্যসূত্র (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={kitabReferences}
                  onChange={(e) => setKitabReferences(e.target.value)}
                  disabled={!canManage}
                  placeholder="যেমন: রদ্দুল মুহতার ৩/১২২, ফাতাওয়া আলমগীরী"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>

              {canManage && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleTransition('assigned')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                  >
                    <UserCheck className="h-3.5 w-3.5" /> মুফতিকে দায়িত্ব দিন
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleTransition('draft_ready')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                  >
                    <MessageSquareQuote className="h-3.5 w-3.5" /> খসড়া সংরক্ষণ
                  </button>
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleTransition('approved')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> অনুমোদন
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleTransition('published')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <Globe className="h-3.5 w-3.5" /> ওয়েবসাইটে প্রকাশ করুন
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleTransition('rejected')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" /> প্রত্যাখ্যান
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center space-y-2">
              <Scale className="mx-auto h-10 w-10 text-slate-300" />
              <p className="text-sm font-medium text-slate-700">একটি প্রশ্ন নির্বাচন করুন</p>
              <p className="text-xs text-slate-500">
                বাম পাশের তালিকা থেকে যেকোনো প্রশ্ন খুলে মুফতি নির্ধারণ ও জবাব লিখুন।
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
