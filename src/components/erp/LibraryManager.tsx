import React, {useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Edit3,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  LibraryBook,
  LibraryIssue,
  Student,
  Teacher,
  Tenant,
} from '../../types/madrasa.ts';
import {
  deleteLibraryBook,
  issueLibraryBookAtomic,
  returnLibraryBookAtomic,
  saveLibraryBook,
} from '../../services/stage7Service.ts';

interface Props {
  tenant: Tenant;
  user: FirebaseUser;
  students: Student[];
  teachers: Teacher[];
  books: LibraryBook[];
  issues: LibraryIssue[];
  canManage: boolean;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  notify: (msg: string, tone?: 'ok' | 'err') => void;
}

const CATEGORY_LABELS: Record<LibraryBook['category'], string> = {
  tafsir: 'তাফসীর / Tafsir',
  hadith: 'হাদিস / Hadith',
  fiqh: 'ফিকহ / Fiqh',
  aqeedah: 'আকীদাহ / Aqeedah',
  arabic_grammar: 'নাহু-সরফ / Arabic Grammar',
  seerah: 'সীরাত / Seerah',
  history: 'ইতিহাস / History',
  other: 'অন্যান্য / Other',
};

export const LibraryManager: React.FC<Props> = ({
  tenant,
  user,
  students,
  teachers,
  books,
  issues,
  canManage,
  isAdmin,
  onRefresh,
  notify,
}) => {
  const today = new Date().toISOString().split('T')[0];
  const defaultDue = new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0];

  const [subTab, setSubTab] = useState<'catalog' | 'issues'>('catalog');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<LibraryBook['category'] | 'all'>('all');

  // Book form
  const [editingBookId, setEditingBookId] = useState<string | undefined>(undefined);
  const [bookCode, setBookCode] = useState('');
  const [title, setTitle] = useState('');
  const [titleAr, setTitleAr] = useState('');
  const [author, setAuthor] = useState('');
  const [category, setCategory] = useState<LibraryBook['category']>('hadith');
  const [shelfNo, setShelfNo] = useState('');
  const [publisher, setPublisher] = useState('');
  const [totalCopies, setTotalCopies] = useState(5);
  const [availableCopies, setAvailableCopies] = useState(5);
  const [savingBook, setSavingBook] = useState(false);

  // Issue form
  const [issueBookId, setIssueBookId] = useState(books[0]?.id || '');
  const [borrowerType, setBorrowerType] = useState<'student' | 'teacher'>('student');
  const [borrowerId, setBorrowerId] = useState(students[0]?.id || '');
  const [quantity, setQuantity] = useState(1);
  const [issueDate, setIssueDate] = useState(today);
  const [dueDate, setDueDate] = useState(defaultDue);
  const [issueNotes, setIssueNotes] = useState('');
  const [issuing, setIssuing] = useState(false);
  const [returningId, setReturningId] = useState<string | null>(null);

  const resetBookForm = () => {
    setEditingBookId(undefined);
    setBookCode('');
    setTitle('');
    setTitleAr('');
    setAuthor('');
    setCategory('hadith');
    setShelfNo('');
    setPublisher('');
    setTotalCopies(5);
    setAvailableCopies(5);
  };

  const handleEditBook = (b: LibraryBook) => {
    setEditingBookId(b.id);
    setBookCode(b.bookCode);
    setTitle(b.title);
    setTitleAr(b.titleAr || '');
    setAuthor(b.author);
    setCategory(b.category);
    setShelfNo(b.shelfNo || '');
    setPublisher(b.publisher || '');
    setTotalCopies(b.totalCopies);
    setAvailableCopies(b.availableCopies);
    setSubTab('catalog');
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSavingBook(true);
    try {
      await saveLibraryBook(
        tenant.id,
        {
          bookCode,
          title,
          titleAr,
          author,
          category,
          shelfNo,
          publisher,
          totalCopies,
          availableCopies: editingBookId ? availableCopies : totalCopies,
        },
        editingBookId,
      );
      resetBookForm();
      await onRefresh();
      notify(editingBookId ? 'কিতাবের তথ্য হালনাগাদ হয়েছে।' : 'নতুন কিতাব তালিকায় যুক্ত হয়েছে।', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'কিতাব সংরক্ষণ করা যায়নি।', 'err');
    } finally {
      setSavingBook(false);
    }
  };

  const handleDeleteBook = async (bookId: string) => {
    if (!isAdmin) return;
    try {
      await deleteLibraryBook(tenant.id, bookId);
      await onRefresh();
      notify('কিতাবটি মুছে ফেলা হয়েছে।', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।', 'err');
    }
  };

  const handleIssueBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setIssuing(true);
    try {
      const borrowerName =
        borrowerType === 'teacher'
          ? teachers.find((t) => t.id === borrowerId)?.fullName || ''
          : students.find((s) => s.id === borrowerId)?.nameBn ||
            students.find((s) => s.id === borrowerId)?.fullName ||
            '';
      if (!borrowerName) throw new Error('গ্রহীতা নির্বাচন করুন।');
      if (!issueBookId) throw new Error('একটি কিতাব নির্বাচন করুন।');

      await issueLibraryBookAtomic(tenant.id, user, {
        bookId: issueBookId,
        borrowerType,
        borrowerId,
        borrowerName,
        quantity,
        issueDate,
        dueDate,
        notes: issueNotes,
      });
      setIssueNotes('');
      setQuantity(1);
      await onRefresh();
      notify('কিতাব ইস্যু হয়েছে এবং মজুদ সংখ্যা আপডেট হয়েছে।', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'কিতাব ইস্যু করা যায়নি।', 'err');
    } finally {
      setIssuing(false);
    }
  };

  const handleReturnBook = async (issue: LibraryIssue) => {
    if (!canManage) return;
    setReturningId(issue.id);
    try {
      await returnLibraryBookAtomic(tenant.id, issue, today);
      await onRefresh();
      notify('কিতাব জমা নেওয়া হয়েছে এবং মজুদ সংখ্যা বেড়েছে।', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'জমা নেওয়া যায়নি।', 'err');
    } finally {
      setReturningId(null);
    }
  };

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books.filter((b) => {
      if (categoryFilter !== 'all' && b.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        (b.titleAr || '').toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.bookCode.toLowerCase().includes(q)
      );
    });
  }, [books, search, categoryFilter]);

  const kpis = useMemo(() => {
    const totalCopiesSum = books.reduce((sum, b) => sum + b.totalCopies, 0);
    const availableCopiesSum = books.reduce((sum, b) => sum + b.availableCopies, 0);
    const activeLoans = issues.filter((i) => i.status === 'issued').length;
    const overdueLoans = issues.filter((i) => i.status === 'issued' && i.dueDate < today).length;
    return {totalCopiesSum, availableCopiesSum, activeLoans, overdueLoans};
  }, [books, issues, today]);

  const activeIssues = useMemo(() => issues.filter((i) => i.status === 'issued'), [issues]);
  const returnedIssues = useMemo(() => issues.filter((i) => i.status !== 'issued'), [issues]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BookMarked className="h-5 w-5 text-emerald-700" />
            কুতুবখানা (লাইব্রেরি) ব্যবস্থাপনা
          </h2>
          <p className="text-sm text-slate-600">
            কিতাবের তালিকা, ছাত্র-উস্তাদদের কিতাব ইস্যু/জমা, সংখ্যা ও ফেরতের তারিখ ট্র্যাকিং।
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition ${
              subTab === 'catalog'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            কিতাবের তালিকা ({books.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('issues')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition ${
              subTab === 'issues'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            ইস্যু ও জমা ({activeIssues.length})
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">মোট কপি</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{kpis.totalCopiesSum}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">বর্তমানে মজুদ</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{kpis.availableCopiesSum}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">চলমান ইস্যু</p>
          <p className="mt-1 text-2xl font-bold text-sky-700 tabular-nums">{kpis.activeLoans}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">মেয়াদোত্তীর্ণ (Overdue)</p>
          <p className="mt-1 text-2xl font-bold text-rose-600 tabular-nums">{kpis.overdueLoans}</p>
        </div>
      </div>

      {subTab === 'catalog' && (
        <div className="grid gap-6 lg:grid-cols-5 items-start">
          {canManage && (
            <form onSubmit={handleSaveBook} className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Plus className="h-4 w-4 text-emerald-700" />
                  {editingBookId ? 'কিতাব সম্পাদনা' : 'নতুন কিতাব যুক্ত করুন'}
                </h3>
                {editingBookId && (
                  <button type="button" onClick={resetBookForm} className="text-xs text-slate-500 hover:underline">
                    বাতিল
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">কিতাব কোড</label>
                  <input
                    type="text"
                    value={bookCode}
                    onChange={(e) => setBookCode(e.target.value)}
                    placeholder="HD-101"
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">বিষয় / বিভাগ</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as LibraryBook['category'])}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {(Object.keys(CATEGORY_LABELS) as LibraryBook['category'][]).map((k) => (
                      <option key={k} value={k}>
                        {CATEGORY_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">কিতাবের নাম (বাংলা / ইংরেজি)</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  placeholder="যেমন: সহীহ বুখারী শরীফ"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">আরবি নাম (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={titleAr}
                  onChange={(e) => setTitleAr(e.target.value)}
                  dir="rtl"
                  placeholder="صحيح البخاري"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">মুসান্নিফ / লেখক</label>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">আলমারি / তাক নং</label>
                  <input
                    type="text"
                    value={shelfNo}
                    onChange={(e) => setShelfNo(e.target.value)}
                    placeholder="র‍্যাক-A2"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">মোট কপি</label>
                  <input
                    type="number"
                    min={0}
                    value={totalCopies}
                    onChange={(e) => setTotalCopies(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                {editingBookId ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">মজুদ কপি</label>
                    <input
                      type="number"
                      min={0}
                      max={totalCopies}
                      value={availableCopies}
                      onChange={(e) => setAvailableCopies(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">প্রকাশক</label>
                    <input
                      type="text"
                      value={publisher}
                      onChange={(e) => setPublisher(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={savingBook}
                className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {savingBook ? 'সংরক্ষণ হচ্ছে...' : editingBookId ? 'আপডেট করুন' : 'কিতাব সংরক্ষণ করুন'}
              </button>
            </form>
          )}

          <div className={`${canManage ? 'lg:col-span-3' : 'lg:col-span-5'} space-y-3`}>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="কিতাব, লেখক বা কোড দিয়ে খুঁজুন..."
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as LibraryBook['category'] | 'all')}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="all">সব বিভাগ</option>
                {(Object.keys(CATEGORY_LABELS) as LibraryBook['category'][]).map((k) => (
                  <option key={k} value={k}>
                    {CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">কোড</th>
                    <th className="px-4 py-3 font-semibold">কিতাব ও লেখক</th>
                    <th className="px-4 py-3 font-semibold">তাক</th>
                    <th className="px-4 py-3 font-semibold text-center">মজুদ / মোট</th>
                    {canManage && <th className="px-4 py-3 font-semibold text-right">পদক্ষেপ</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBooks.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">{b.bookCode}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{b.title}</p>
                        {b.titleAr && <p className="text-xs text-emerald-800">{b.titleAr}</p>}
                        <p className="text-xs text-slate-500">
                          {b.author} • {CATEGORY_LABELS[b.category]}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{b.shelfNo || '—'}</td>
                      <td className="px-4 py-3 text-center tabular-nums">
                        <span
                          className={`inline-flex rounded border px-2 py-0.5 text-xs font-semibold ${
                            b.availableCopies === 0
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : b.availableCopies <= 2
                                ? 'border-amber-200 bg-amber-50 text-amber-700'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {b.availableCopies} / {b.totalCopies}
                        </span>
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => handleEditBook(b)}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            aria-label="Edit book"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBook(b.id)}
                              className="rounded border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                              aria-label="Delete book"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                  {filteredBooks.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                        কোনো কিতাব পাওয়া যায়নি।
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'issues' && (
        <div className="grid gap-6 lg:grid-cols-5 items-start">
          {canManage && (
            <form onSubmit={handleIssueBook} className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <BookOpen className="h-4 w-4 text-emerald-700" />
                কিতাব ইস্যু করুন
              </h3>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">কিতাব নির্বাচন</label>
                <select
                  value={issueBookId}
                  onChange={(e) => setIssueBookId(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">-- কিতাব নির্বাচন --</option>
                  {books
                    .filter((b) => b.availableCopies > 0)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bookCode} — {b.title} (মজুদ: {b.availableCopies})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">গ্রহীতার ধরন</label>
                  <select
                    value={borrowerType}
                    onChange={(e) => {
                      const next = e.target.value as 'student' | 'teacher';
                      setBorrowerType(next);
                      setBorrowerId(next === 'teacher' ? teachers[0]?.id || '' : students[0]?.id || '');
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="student">ছাত্র</option>
                    <option value="teacher">উস্তাদ / স্টাফ</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">কপি সংখ্যা</label>
                  <input
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {borrowerType === 'teacher' ? 'উস্তাদ নির্বাচন' : 'ছাত্র নির্বাচন'}
                </label>
                <select
                  value={borrowerId}
                  onChange={(e) => setBorrowerId(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">-- নির্বাচন করুন --</option>
                  {borrowerType === 'teacher'
                    ? teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.employeeCode} — {t.fullName}
                        </option>
                      ))
                    : students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.admissionNo} — {s.nameBn || s.fullName}
                        </option>
                      ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ইস্যু তারিখ</label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ফেরতের তারিখ</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">মন্তব্য (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={issueNotes}
                  onChange={(e) => setIssueNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={issuing || !issueBookId}
                className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {issuing ? 'ইস্যু হচ্ছে...' : 'ইস্যু নিশ্চিত করুন'}
              </button>
            </form>
          )}

          <div className={`${canManage ? 'lg:col-span-3' : 'lg:col-span-5'} space-y-5`}>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">
                চলমান ইস্যু ({activeIssues.length})
              </div>
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">কিতাব</th>
                    <th className="px-4 py-2.5 font-semibold">গ্রহীতা</th>
                    <th className="px-4 py-2.5 font-semibold">ফেরতের তারিখ</th>
                    <th className="px-4 py-2.5 font-semibold text-right">পদক্ষেপ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeIssues.map((iss) => {
                    const isOverdue = iss.dueDate < today;
                    return (
                      <tr key={iss.id} className={isOverdue ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{iss.bookTitle}</p>
                          <p className="text-xs text-slate-500">
                            {iss.bookCode} • {iss.quantity} কপি
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-medium text-slate-800">{iss.borrowerName}</p>
                          <p className="text-slate-500">{iss.borrowerType === 'teacher' ? 'উস্তাদ' : 'ছাত্র'}</p>
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums">
                          <span className={isOverdue ? 'font-bold text-rose-700 inline-flex items-center gap-1' : 'text-slate-700'}>
                            {isOverdue && <AlertTriangle className="h-3.5 w-3.5" />}
                            {iss.dueDate}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => handleReturnBook(iss)}
                              disabled={returningId === iss.id}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              {returningId === iss.id ? '...' : 'জমা নিন'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {activeIssues.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-sm text-slate-500">
                        বর্তমানে কোনো কিতাব ইস্যু করা নেই।
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {returnedIssues.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">
                  ফেরতপ্রাপ্ত ইতিহাস ({returnedIssues.length})
                </div>
                <table className="w-full text-left text-sm">
                  <tbody className="divide-y divide-slate-100">
                    {returnedIssues.slice(0, 20).map((iss) => (
                      <tr key={iss.id} className="text-xs text-slate-600">
                        <td className="px-4 py-2.5 font-medium text-slate-800">
                          {iss.bookTitle} ({iss.quantity})
                        </td>
                        <td className="px-4 py-2.5">{iss.borrowerName}</td>
                        <td className="px-4 py-2.5 tabular-nums text-right inline-flex items-center gap-1 float-right text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> {iss.returnDate || iss.dueDate}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
