import React, {useEffect, useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  CreditCard,
  FileText,
  GraduationCap,
  Link2,
  Printer,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  FeePayment,
  OnlinePaymentRecord,
  PaymentGatewayConfig,
  PaymentGatewayId,
  PortalStudentLink,
  Student,
  StudentFeeInvoice,
  Tenant,
  TenantMembership,
  WebsiteNotice,
} from '../types/madrasa.ts';
import {
  deletePortalLink,
  getMyPortalLink,
  listPortalLinks,
  loadPortalWardBundle,
  submitStudentOnlineFeePayment,
  upsertPortalLink,
  type PortalWardBundle,
} from '../services/stage6Service.ts';

interface Props {
  tenant: Tenant;
  user: FirebaseUser;
  membership?: TenantMembership;
  gatewayConfig: PaymentGatewayConfig;
  allStudentsForAdmin: Student[];
  notices: WebsiteNotice[];
  membersForAdmin: TenantMembership[];
  isAdminOrStaff: boolean;
  notify: (msg: string, tone?: 'ok' | 'err') => void;
}

const DAY_LABELS: Record<string, string> = {
  saturday: 'শনিবার',
  sunday: 'রবিবার',
  monday: 'সোমবার',
  tuesday: 'মঙ্গলবার',
  wednesday: 'বুধবার',
  thursday: 'বৃহস্পতিবার',
};

export const GuardianStudentPortal: React.FC<Props> = ({
  tenant,
  user,
  membership,
  gatewayConfig,
  allStudentsForAdmin,
  notices,
  membersForAdmin,
  isAdminOrStaff,
  notify,
}) => {
  const [loading, setLoading] = useState(true);
  const [bundle, setBundle] = useState<PortalWardBundle | null>(null);
  const [activeStudentId, setActiveStudentId] = useState<string>('');
  const [section, setSection] = useState<'overview' | 'attendance' | 'results' | 'routine' | 'fees' | 'hifz' | 'notices' | 'linking'>('overview');

  // Admin preview & linking
  const [portalLinks, setPortalLinks] = useState<PortalStudentLink[]>([]);
  const [linkMemberUid, setLinkMemberUid] = useState('');
  const [linkRole, setLinkRole] = useState<'guardian' | 'student'>('guardian');
  const [linkStudentIds, setLinkStudentIds] = useState<string[]>([]);
  const [previewStudentId, setPreviewStudentId] = useState(allStudentsForAdmin[0]?.id || '');

  // Online fee payment modal
  const [payInvoice, setPayInvoice] = useState<StudentFeeInvoice | null>(null);
  const [payGateway, setPayGateway] = useState<PaymentGatewayId>('bkash');
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payPhone, setPayPhone] = useState<string>('');
  const [payTrxId, setPayTrxId] = useState<string>('');
  const [paying, setPaying] = useState(false);

  // Receipt printing
  const [printReceipt, setPrintReceipt] = useState<{
    receiptNo: string;
    title: string;
    studentName: string;
    amountBdt: number;
    method: string;
    date: string;
    status: string;
  } | null>(null);

  const loadData = async (overrideStudentId?: string) => {
    setLoading(true);
    try {
      let targetIds: string[] = [];
      if (isAdminOrStaff) {
        const links = await listPortalLinks(tenant.id);
        setPortalLinks(links);
        const pick = overrideStudentId || previewStudentId || allStudentsForAdmin[0]?.id || '';
        if (pick) {
          targetIds = [pick];
          setPreviewStudentId(pick);
        }
      } else {
        const myLink = await getMyPortalLink(tenant.id, user.uid);
        targetIds = myLink?.studentIds || [];
      }
      const data = await loadPortalWardBundle(tenant.id, targetIds, isAdminOrStaff);
      setBundle(data);
      if (data.students.length > 0 && !data.students.some((s) => s.id === activeStudentId)) {
        setActiveStudentId(data.students[0].id);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'পোর্টাল তথ্য লোড করা যায়নি।', 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [tenant.id, user.uid, isAdminOrStaff]);

  const activeStudent = useMemo(
    () => bundle?.students.find((s) => s.id === activeStudentId) || bundle?.students[0] || null,
    [bundle, activeStudentId],
  );

  const myAttendance = useMemo(
    () => (bundle?.attendance || []).filter((a) => a.studentId === activeStudent?.id),
    [bundle, activeStudent],
  );
  const myMarks = useMemo(
    () => (bundle?.marks || []).filter((m) => m.studentId === activeStudent?.id),
    [bundle, activeStudent],
  );
  const myRoutine = useMemo(
    () => (bundle?.routines || []).filter((r) => r.classId === activeStudent?.classId),
    [bundle, activeStudent],
  );
  const myInvoices = useMemo(
    () => (bundle?.invoices || []).filter((i) => i.studentId === activeStudent?.id),
    [bundle, activeStudent],
  );
  const myFeePayments = useMemo(
    () => (bundle?.feePayments || []).filter((p) => p.studentId === activeStudent?.id),
    [bundle, activeStudent],
  );
  const myOnlinePayments = useMemo(
    () => (bundle?.onlinePayments || []).filter((p) => p.studentId === activeStudent?.id),
    [bundle, activeStudent],
  );
  const myHifz = useMemo(
    () => (bundle?.hifzLogs || []).filter((h) => h.studentId === activeStudent?.id),
    [bundle, activeStudent],
  );

  const presentCount = myAttendance.filter((a) => a.status === 'present').length;
  const attRate = myAttendance.length ? Math.round((presentCount / myAttendance.length) * 100) : 0;
  const totalDue = myInvoices.reduce((acc, i) => acc + Number(i.balanceDueBdt || 0), 0);

  const openPayModal = (inv: StudentFeeInvoice) => {
    setPayInvoice(inv);
    setPayAmount(inv.balanceDueBdt);
    setPayPhone(activeStudent?.guardianPhone || activeStudent?.contactNumber || '');
    setPayTrxId('');
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice || !activeStudent) return;
    setPaying(true);
    try {
      const rec = await submitStudentOnlineFeePayment({
        user,
        tenantId: tenant.id,
        invoice: payInvoice,
        gateway: payGateway,
        amountBdt: payAmount,
        payerName: user.displayName || activeStudent.guardianName || activeStudent.fullName,
        payerPhone: payPhone,
        gatewayTrxId: payTrxId,
        mode: gatewayConfig.mode,
      });
      notify(
        rec.status === 'pending_verification'
          ? `পেমেন্ট জমা হয়েছে (রসিদ: ${rec.receiptNo})। অফিস যাচাইয়ের পর লেজারে আপডেট হবে।`
          : `ডেমো/স্যান্ডবক্স পেমেন্ট সম্পন্ন হয়েছে (রসিদ: ${rec.receiptNo})।`,
      );
      setPayInvoice(null);
      await loadData(activeStudent.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'পেমেন্ট সম্পন্ন করা যায়নি।', 'err');
    } finally {
      setPaying(false);
    }
  };

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const member = membersForAdmin.find((m) => m.userId === linkMemberUid);
    if (!member || linkStudentIds.length === 0) {
      notify('অ্যাকাউন্ট এবং অন্তত একজন ছাত্র নির্বাচন করুন।', 'err');
      return;
    }
    try {
      await upsertPortalLink(tenant.id, user, {
        userUid: member.userId,
        userEmail: member.userEmail,
        roleKey: linkRole,
        studentIds: linkStudentIds,
        displayName: member.displayName,
      });
      notify('অভিভাবক/ছাত্র পোর্টাল লিংক সংরক্ষিত হয়েছে।');
      setLinkStudentIds([]);
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'লিংক সংরক্ষণে ব্যর্থ।', 'err');
    }
  };

  const triggerPrintFee = (p: FeePayment) => {
    setPrintReceipt({
      receiptNo: p.receiptNo,
      title: `ফি রসিদ (${p.feeName})`,
      studentName: p.studentName,
      amountBdt: p.amountBdt,
      method: p.paymentMethod.toUpperCase(),
      date: p.paymentDate,
      status: 'Paid',
    });
    setTimeout(() => window.print(), 150);
  };

  const triggerPrintOnline = (p: OnlinePaymentRecord) => {
    setPrintReceipt({
      receiptNo: p.receiptNo,
      title: 'অনলাইন ফি রসিদ',
      studentName: p.studentName || p.payerName,
      amountBdt: p.amountBdt,
      method: p.gateway.toUpperCase(),
      date: new Date().toISOString().split('T')[0],
      status: p.status,
    });
    setTimeout(() => window.print(), 150);
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-600 text-sm">
        অভিভাবক ও ছাত্র পোর্টাল লোড হচ্ছে...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-emerald-700" />
            অভিভাবক ও ছাত্র পোর্টাল ({tenant.nameBn || tenant.nameEn})
          </h2>
          <p className="text-sm text-slate-600">
            সন্তানের হাজিরা, পরীক্ষার ফলাফল, ক্লাস রুটিন, বকেয়া ফি, অনলাইন পেমেন্ট, হিফজ অগ্রগতি ও নোটিশ।
          </p>
        </div>
        {isAdminOrStaff && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={previewStudentId}
              onChange={(e) => {
                setPreviewStudentId(e.target.value);
                setActiveStudentId(e.target.value);
                loadData(e.target.value);
              }}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {allStudentsForAdmin.map((s) => (
                <option key={s.id} value={s.id}>
                  প্রিভিউ: {s.fullName} ({s.admissionNo})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSection('linking')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-lg hover:bg-emerald-100"
            >
              <Link2 className="w-4 h-4" />
              অ্যাকাউন্ট লিংকিং
            </button>
          </div>
        )}
      </div>

      {/* Multiple Ward Switcher */}
      {bundle && bundle.students.length > 1 && (
        <div className="no-print flex flex-wrap gap-2">
          {bundle.students.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setActiveStudentId(st.id)}
              className={`px-3 py-1.5 text-sm rounded-lg border ${
                activeStudent?.id === st.id
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {st.fullName} ({st.jamatName})
            </button>
          ))}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="no-print flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            ['overview', 'সারাংশ'],
            ['attendance', 'হাজিরা'],
            ['results', 'ফলাফল'],
            ['routine', 'রুটিন'],
            ['fees', 'ফি ও পেমেন্ট'],
            ['hifz', 'হিফজ অগ্রগতি'],
            ['notices', 'নোটিশ'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`px-3 py-1.5 text-sm font-medium rounded-lg transition ${
              section === id
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!activeStudent && section !== 'linking' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <p className="font-medium text-slate-900">আপনার অ্যাকাউন্টের সাথে এখনো কোনো ছাত্র যুক্ত করা হয়নি।</p>
          <p className="text-sm text-slate-600">
            অনুগ্রহ করে মাদ্রাসা প্রশাসনের সাথে যোগাযোগ করে আপনার অ্যাকাউন্টের সাথে সন্তানের আইডি যুক্ত করুন।
            (ভূমিকা: {membership?.roleKey || 'member'})
          </p>
        </div>
      ) : (
        <div className="no-print space-y-6">
          {section === 'overview' && activeStudent && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">{activeStudent.fullName}</h3>
                  <p className="text-sm text-slate-600">
                    ভর্তি নং: {activeStudent.admissionNo} · জামাত: {activeStudent.jamatName || '—'} · পিতা:{' '}
                    {activeStudent.fatherName || '—'}
                  </p>
                </div>
                <span className="px-3 py-1 text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg capitalize">
                  {activeStudent.status}
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500 flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5 text-emerald-700" /> হাজিরার হার
                  </p>
                  <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">{attRate}%</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500 flex items-center gap-1">
                    <CreditCard className="w-3.5 h-3.5 text-amber-700" /> মোট বকেয়া ফি
                  </p>
                  <p className="text-2xl font-semibold text-amber-700 tabular-nums mt-1">
                    ৳{totalDue.toLocaleString()}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500 flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5 text-emerald-700" /> সর্বশেষ হিফজ পারা
                  </p>
                  <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                    {myHifz[0] ? `পারা ${myHifz[0].paraNo}` : '—'}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500 flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5 text-sky-700" /> প্রকাশিত নোটিশ
                  </p>
                  <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                    {notices.filter((n) => n.status === 'published').length}
                  </p>
                </div>
              </div>
            </div>
          )}

          {section === 'attendance' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3 text-left">তারিখ</th>
                    <th className="px-4 py-3 text-left">জামাত</th>
                    <th className="px-4 py-3 text-left">অবস্থা</th>
                    <th className="px-4 py-3 text-left">মন্তব্য</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myAttendance.length === 0 ? (
                    <tr><td colSpan={4} className="p-8 text-center text-slate-500">কোনো হাজিরা রেকর্ড নেই।</td></tr>
                  ) : (
                    myAttendance.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-3 tabular-nums">{a.date}</td>
                        <td className="px-4 py-3">{a.jamatName}</td>
                        <td className="px-4 py-3 capitalize font-medium">{a.status}</td>
                        <td className="px-4 py-3 text-slate-500">{a.remarks || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {section === 'results' && (
            <div className="space-y-4">
              {myMarks.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500 text-sm">
                  এখনও কোনো প্রকাশিত পরীক্ষার ফলাফল পাওয়া যায়নি।
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                      <tr>
                        <th className="px-4 py-3 text-left">বিষয়</th>
                        <th className="px-4 py-3 text-right">প্রাপ্ত নম্বর</th>
                        <th className="px-4 py-3 text-right">পূর্ণমান</th>
                        <th className="px-4 py-3 text-left">গ্রেড</th>
                        <th className="px-4 py-3 text-left">ফলাফল</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {myMarks.map((mk) => (
                        <tr key={mk.id}>
                          <td className="px-4 py-3 font-medium">{mk.subjectName}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{mk.isAbsent ? 'Abs' : mk.marksObtained}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{mk.fullMarks}</td>
                          <td className="px-4 py-3">{mk.gradeLabel}</td>
                          <td className="px-4 py-3">{mk.passed ? 'উত্তীর্ণ' : 'অনুত্তীর্ণ'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {section === 'routine' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3 text-left">বার</th>
                    <th className="px-4 py-3 text-left">সময়</th>
                    <th className="px-4 py-3 text-left">বিষয়</th>
                    <th className="px-4 py-3 text-left">উস্তাদ</th>
                    <th className="px-4 py-3 text-left">রুম</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myRoutine.length === 0 ? (
                    <tr><td colSpan={5} className="p-8 text-center text-slate-500">ক্লাস রুটিন পাওয়া যায়নি।</td></tr>
                  ) : (
                    myRoutine.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-medium">{DAY_LABELS[r.dayOfWeek] || r.dayOfWeek}</td>
                        <td className="px-4 py-3 tabular-nums">{r.startTime} – {r.endTime}</td>
                        <td className="px-4 py-3">{r.subjectName}</td>
                        <td className="px-4 py-3">{r.teacherName}</td>
                        <td className="px-4 py-3">{r.roomNo || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {section === 'fees' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <div className="p-4 border-b border-slate-200 font-semibold text-slate-900">ফি ইনভয়েস সমূহ</div>
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 text-left">ইনভয়েস / মাস</th>
                      <th className="px-4 py-3 text-right">মোট ফি</th>
                      <th className="px-4 py-3 text-right">পরিশোধিত</th>
                      <th className="px-4 py-3 text-right">বকেয়া</th>
                      <th className="px-4 py-3 text-left">অবস্থা</th>
                      <th className="px-4 py-3 text-right">পেমেন্ট</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {myInvoices.length === 0 ? (
                      <tr><td colSpan={6} className="p-8 text-center text-slate-500">কোনো ইনভয়েস নেই।</td></tr>
                    ) : (
                      myInvoices.map((inv) => (
                        <tr key={inv.id}>
                          <td className="px-4 py-3">
                            <div className="font-medium tabular-nums">{inv.invoiceNo}</div>
                            <div className="text-xs text-slate-500">{inv.billingMonth || inv.feeType}</div>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">৳{inv.amountDueBdt}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-emerald-700">৳{inv.paidAmountBdt}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-amber-700 font-semibold">৳{inv.balanceDueBdt}</td>
                          <td className="px-4 py-3 capitalize text-xs">{inv.status}</td>
                          <td className="px-4 py-3 text-right">
                            {inv.balanceDueBdt > 0 && gatewayConfig.studentOnlineFeeEnabled && (
                              <button
                                type="button"
                                onClick={() => openPayModal(inv)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                অনলাইনে দিন
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <div className="p-4 border-b border-slate-200 font-semibold text-slate-900">রসিদ ও পেমেন্ট ইতিহাস</div>
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 text-left">রসিদ নং</th>
                      <th className="px-4 py-3 text-left">মাধ্যম</th>
                      <th className="px-4 py-3 text-right">টাকা</th>
                      <th className="px-4 py-3 text-left">অবস্থা</th>
                      <th className="px-4 py-3 text-right">প্রিন্ট</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {myFeePayments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 tabular-nums font-medium">{p.receiptNo}</td>
                        <td className="px-4 py-3 uppercase text-xs">{p.paymentMethod}</td>
                        <td className="px-4 py-3 text-right tabular-nums">৳{p.amountBdt}</td>
                        <td className="px-4 py-3 text-xs text-emerald-700">Paid ({p.paymentDate})</td>
                        <td className="px-4 py-3 text-right">
                          <button type="button" onClick={() => triggerPrintFee(p)} className="text-xs text-emerald-700 hover:underline inline-flex items-center gap-1">
                            <Printer className="w-3.5 h-3.5" /> রসিদ
                          </button>
                        </td>
                      </tr>
                    ))}
                    {myOnlinePayments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 tabular-nums font-medium">{p.receiptNo}</td>
                        <td className="px-4 py-3 uppercase text-xs">{p.gateway} (Online)</td>
                        <td className="px-4 py-3 text-right tabular-nums">৳{p.amountBdt}</td>
                        <td className="px-4 py-3 text-xs">{p.status}</td>
                        <td className="px-4 py-3 text-right">
                          <button type="button" onClick={() => triggerPrintOnline(p)} className="text-xs text-emerald-700 hover:underline inline-flex items-center gap-1">
                            <Printer className="w-3.5 h-3.5" /> রসিদ
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'hifz' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3 text-left">তারিখ</th>
                    <th className="px-4 py-3 text-left">পারা</th>
                    <th className="px-4 py-3 text-left">সবক</th>
                    <th className="px-4 py-3 text-left">সবকী / আমুখতা</th>
                    <th className="px-4 py-3 text-right">লোকমা</th>
                    <th className="px-4 py-3 text-left">মান</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myHifz.length === 0 ? (
                    <tr><td colSpan={6} className="p-8 text-center text-slate-500">কোনো হিফজ রেকর্ড নেই।</td></tr>
                  ) : (
                    myHifz.map((h) => (
                      <tr key={h.id}>
                        <td className="px-4 py-3 tabular-nums">{h.logDate}</td>
                        <td className="px-4 py-3 tabular-nums font-medium">পারা {h.paraNo}</td>
                        <td className="px-4 py-3">{h.sabaqDetail}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{h.sabqiDetail} / {h.amukhtaDetail}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-amber-700">{h.lokmaCount}</td>
                        <td className="px-4 py-3 capitalize text-xs">{h.qualityGrade.replace('_', ' ')}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {section === 'notices' && (
            <div className="space-y-3">
              {notices.filter((n) => n.status === 'published').length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500 text-sm">
                  কোনো প্রকাশিত নোটিশ নেই।
                </div>
              ) : (
                notices
                  .filter((n) => n.status === 'published')
                  .map((n) => (
                    <div key={n.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-semibold text-slate-900">{n.titleBn || n.titleEn}</h4>
                        <span className="text-xs text-slate-500 inline-flex items-center gap-1 tabular-nums">
                          <Calendar className="w-3.5 h-3.5" /> {n.publishDate}
                        </span>
                      </div>
                      <p className="text-sm text-slate-600">{n.bodyBn || n.bodyEn}</p>
                    </div>
                  ))
              )}
            </div>
          )}

          {section === 'linking' && isAdminOrStaff && (
            <div className="space-y-6">
              <form onSubmit={handleSaveLink} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-emerald-700" />
                  অভিভাবক/ছাত্র অ্যাকাউন্টের সাথে ছাত্র যুক্ত করুন
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <select
                    value={linkMemberUid}
                    onChange={(e) => setLinkMemberUid(e.target.value)}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    required
                  >
                    <option value="">সদস্য অ্যাকাউন্ট নির্বাচন করুন</option>
                    {membersForAdmin.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.displayName} ({m.userEmail}) — {m.roleKey}
                      </option>
                    ))}
                  </select>
                  <select
                    value={linkRole}
                    onChange={(e) => setLinkRole(e.target.value as 'guardian' | 'student')}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="guardian">অভিভাবক / Guardian</option>
                    <option value="student">ছাত্র / Student</option>
                  </select>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-700 mb-2">সন্তান / ছাত্র নির্বাচন করুন (একাধিক হতে পারে):</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto border border-slate-200 rounded-lg p-3">
                    {allStudentsForAdmin.map((st) => {
                      const checked = linkStudentIds.includes(st.id);
                      return (
                        <label key={st.id} className="inline-flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setLinkStudentIds((prev) =>
                                e.target.checked ? [...prev, st.id] : prev.filter((id) => id !== st.id),
                              );
                            }}
                          />
                          {st.fullName} ({st.admissionNo})
                        </label>
                      );
                    })}
                  </div>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  লিংক সংরক্ষণ করুন
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 text-left">অ্যাকাউন্ট</th>
                      <th className="px-4 py-3 text-left">ভূমিকা</th>
                      <th className="px-4 py-3 text-left">যুক্ত ছাত্র সংখ্যা</th>
                      <th className="px-4 py-3 text-right">মুছুন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {portalLinks.length === 0 ? (
                      <tr><td colSpan={4} className="p-8 text-center text-slate-500">এখনও কোনো লিংক নেই।</td></tr>
                    ) : (
                      portalLinks.map((lnk) => (
                        <tr key={lnk.id}>
                          <td className="px-4 py-3">
                            <div className="font-medium">{lnk.displayName || lnk.userEmail}</div>
                            <div className="text-xs text-slate-500">{lnk.userEmail}</div>
                          </td>
                          <td className="px-4 py-3 capitalize">{lnk.roleKey}</td>
                          <td className="px-4 py-3 tabular-nums">{lnk.studentIds.length}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                await deletePortalLink(tenant.id, lnk.userUid);
                                notify('লিংক সরানো হয়েছে।');
                                await loadData();
                              }}
                              className="text-rose-600 hover:text-rose-800"
                            >
                              <Trash2 className="w-4 h-4 inline" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Online Fee Payment Modal */}
      {payInvoice && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handlePaySubmit}
            className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-semibold text-slate-900">অনলাইন ফি পরিশোধ ({payInvoice.invoiceNo})</h3>
              <button type="button" onClick={() => setPayInvoice(null)} className="text-slate-500 hover:text-slate-900">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              {gatewayConfig.instructionsBn ||
                'স্যান্ডবক্স/ডেমো মোডে বাস্তব টাকা কাটা হবে না। ম্যানুয়াল যাচাই মোডে পেমেন্ট করে TrxID দিন।'}
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">গেটওয়ে নির্বাচন</label>
              <select
                value={payGateway}
                onChange={(e) => setPayGateway(e.target.value as PaymentGatewayId)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {gatewayConfig.bkashEnabled && (
                  <option value="bkash">bKash {gatewayConfig.bkashMerchantNo ? `(${gatewayConfig.bkashMerchantNo})` : ''}</option>
                )}
                {gatewayConfig.nagadEnabled && (
                  <option value="nagad">Nagad {gatewayConfig.nagadMerchantNo ? `(${gatewayConfig.nagadMerchantNo})` : ''}</option>
                )}
                {gatewayConfig.rocketEnabled && (
                  <option value="rocket">Rocket {gatewayConfig.rocketMerchantNo ? `(${gatewayConfig.rocketMerchantNo})` : ''}</option>
                )}
                {gatewayConfig.sslcommerzEnabled && <option value="sslcommerz">SSLCommerz (Card/Bank)</option>}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">পরিমাণ (৳)</label>
                <input
                  type="number"
                  min={1}
                  max={payInvoice.balanceDueBdt}
                  step="any"
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">মোবাইল নম্বর</label>
                <input
                  value={payPhone}
                  onChange={(e) => setPayPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>
            </div>
            {gatewayConfig.mode === 'manual_verify' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ট্রানজেকশন আইডি (TrxID) *</label>
                <input
                  value={payTrxId}
                  onChange={(e) => setPayTrxId(e.target.value)}
                  placeholder="যেমন: BKA9842X1"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>
            )}
            <button
              type="submit"
              disabled={paying}
              className="w-full py-2.5 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60"
            >
              {paying ? 'প্রসেস হচ্ছে...' : `৳${payAmount} পরিশোধ নিশ্চিত করুন`}
            </button>
          </form>
        </div>
      )}

      {/* Printable Receipt */}
      {printReceipt && (
        <div className="print-container hidden print:block bg-white p-8 text-slate-900">
          <div className="border-2 border-slate-800 p-6 max-w-lg mx-auto space-y-4">
            <div className="text-center border-b border-slate-300 pb-3">
              <h1 className="text-xl font-bold">{tenant.nameBn || tenant.nameEn}</h1>
              <p className="text-sm font-semibold">{printReceipt.title}</p>
            </div>
            <div className="space-y-1 text-sm">
              <div>রসিদ নং: <strong>{printReceipt.receiptNo}</strong></div>
              <div>ছাত্র: <strong>{printReceipt.studentName}</strong></div>
              <div>মাধ্যম: {printReceipt.method}</div>
              <div>তারিখ: {printReceipt.date}</div>
              <div>অবস্থা: {printReceipt.status}</div>
            </div>
            <div className="border-t border-b border-slate-300 py-3 flex justify-between text-lg font-bold">
              <span>মোট পরিমাণ</span>
              <span className="tabular-nums">৳{printReceipt.amountBdt.toLocaleString()}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
