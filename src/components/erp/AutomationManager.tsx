import React, {useEffect, useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  BellRing,
  CheckCircle2,
  Mail,
  MessageSquare,
  Save,
  Send,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import type {
  AutomationSettings,
  CommChannel,
  CommEventType,
  CommunicationLog,
  DonationRecord,
  ExamMarkEntry,
  Examination,
  Student,
  StudentAttendance,
  StudentFeeInvoice,
  Tenant,
  TenantMembership,
} from '../../types/madrasa.ts';
import {
  dispatchAutomationMessage,
  fetchIntegrationStatus,
  saveAutomationSettings,
  type IntegrationStatus,
} from '../../services/stage6Service.ts';

interface Props {
  tenant: Tenant;
  user: FirebaseUser;
  membership?: TenantMembership;
  settings: AutomationSettings;
  logs: CommunicationLog[];
  students: Student[];
  attendance: StudentAttendance[];
  invoices: StudentFeeInvoice[];
  examinations: Examination[];
  examMarks: ExamMarkEntry[];
  donations: DonationRecord[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  notify: (msg: string, tone?: 'ok' | 'err') => void;
}

const CHANNEL_LABEL: Record<CommChannel, string> = {
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  email: 'Email',
};

export const AutomationManager: React.FC<Props> = ({
  tenant,
  user,
  membership,
  settings,
  logs,
  students,
  attendance,
  invoices,
  examinations,
  examMarks,
  donations,
  isAdmin,
  onRefresh,
  notify,
}) => {
  const today = new Date().toISOString().split('T')[0];
  const [subTab, setSubTab] = useState<'dispatch' | 'templates' | 'logs'>('dispatch');
  const [draft, setDraft] = useState<AutomationSettings>(settings);
  const [statusInfo, setStatusInfo] = useState<IntegrationStatus | null>(null);
  const [saving, setSaving] = useState(false);

  // Dispatch center
  const [targetType, setTargetType] = useState<'absence' | 'fee_due' | 'exam_result' | 'donation' | 'manual'>('absence');
  const [channel, setChannel] = useState<CommChannel>('sms');
  const [manualName, setManualName] = useState('');
  const [manualAddress, setManualAddress] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [dispatching, setDispatching] = useState(false);
  const [selectedExamId, setSelectedExamId] = useState(examinations.find((e) => e.status === 'published')?.id || '');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    let active = true;
    fetchIntegrationStatus(user, tenant.id)
      .then((res) => {
        if (active) setStatusInfo(res);
      })
      .catch(() => {
        if (active) setStatusInfo(null);
      });
    return () => {
      active = false;
    };
  }, [user, tenant.id]);

  const studentMap = useMemo(() => {
    const m = new Map<string, Student>();
    students.forEach((s) => m.set(s.id, s));
    return m;
  }, [students]);

  const recipients = useMemo(() => {
    const madrasa = tenant.nameBn || tenant.nameEn;
    if (targetType === 'absence') {
      return attendance
        .filter((a) => a.date === today && a.status === 'absent')
        .map((a) => {
          const st = studentMap.get(a.studentId);
          return {
            id: a.id,
            name: a.studentName,
            address: channel === 'email' ? '' : st?.guardianPhone || st?.contactNumber || '',
            msg: `আসসালামু আলাইকুম। ${madrasa} থেকে জানানো যাচ্ছে যে আপনার সন্তান ${a.studentName} (${a.jamatName}) আজ ${today} তারিখে অনুপস্থিত।`,
          };
        })
        .filter((r) => r.address.length >= 4);
    }
    if (targetType === 'fee_due') {
      return invoices
        .filter((i) => i.balanceDueBdt > 0 && i.status !== 'waived')
        .slice(0, 30)
        .map((inv) => {
          const st = studentMap.get(inv.studentId);
          return {
            id: inv.id,
            name: inv.studentName,
            address: channel === 'email' ? '' : st?.guardianPhone || st?.contactNumber || '',
            msg: `আসসালামু আলাইকুম। ${inv.studentName} এর ${inv.billingMonth || ''} মাসের বকেয়া ফি ৳${inv.balanceDueBdt}। অনুগ্রহ করে পরিশোধ করুন। - ${madrasa}`,
          };
        })
        .filter((r) => r.address.length >= 4);
    }
    if (targetType === 'exam_result') {
      const ex = examinations.find((e) => e.id === selectedExamId);
      if (!ex) return [];
      const byStudent = new Map<string, {name: string; total: number; full: number}>();
      for (const mk of examMarks.filter((m) => m.examId === ex.id)) {
        const cur = byStudent.get(mk.studentId) || {name: mk.studentName, total: 0, full: 0};
        cur.total += Number(mk.marksObtained || 0);
        cur.full += Number(mk.fullMarks || 0);
        byStudent.set(mk.studentId, cur);
      }
      return Array.from(byStudent.entries())
        .map(([sid, val]) => {
          const st = studentMap.get(sid);
          return {
            id: sid,
            name: val.name,
            address: channel === 'email' ? '' : st?.guardianPhone || st?.contactNumber || '',
            msg: `মোবারকবাদ! ${val.name} এর ${ex.name} পরীক্ষার ফলাফল প্রকাশিত। প্রাপ্ত নম্বর: ${val.total}/${val.full}। - ${madrasa}`,
          };
        })
        .filter((r) => r.address.length >= 4);
    }
    if (targetType === 'donation') {
      return donations
        .filter((d) => !d.isReversed)
        .slice(0, 20)
        .map((d) => ({
          id: d.id,
          name: d.donorName,
          address: channel === 'email' ? '' : d.donorPhone || '',
          msg: `জাযাকাল্লাহু খাইরান! ${madrasa}-এ আপনার ৳${d.amountBdt} (${d.category}) দান গৃহীত হয়েছে। রসিদ: ${d.receiptNo}।`,
        }))
        .filter((r) => r.address.length >= 4);
    }
    return [];
  }, [targetType, attendance, today, studentMap, channel, invoices, examinations, selectedExamId, examMarks, donations, tenant]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveAutomationSettings(tenant.id, user, {
        senderName: draft.senderName,
        smsEnabled: draft.smsEnabled,
        whatsappEnabled: draft.whatsappEnabled,
        emailEnabled: draft.emailEnabled,
        autoAbsenceAlert: draft.autoAbsenceAlert,
        autoFeeReminder: draft.autoFeeReminder,
        autoExamResultAlert: draft.autoExamResultAlert,
        autoDonationReceipt: draft.autoDonationReceipt,
        templates: draft.templates,
      });
      notify('অটোমেশন সেটিংস ও টেমপ্লেট সংরক্ষিত হয়েছে।');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সংরক্ষণে ব্যর্থ।', 'err');
    } finally {
      setSaving(false);
    }
  };

  const eventMap: Record<typeof targetType, CommEventType> = {
    absence: 'absence_alert',
    fee_due: 'fee_reminder',
    exam_result: 'exam_result',
    donation: 'donation_receipt',
    manual: 'general_notice',
  };

  const handleSendBulk = async () => {
    if (targetType === 'manual') {
      if (!manualAddress.trim() || !customMessage.trim()) {
        notify('প্রাপকের ঠিকানা ও বার্তা লিখুন।', 'err');
        return;
      }
      setDispatching(true);
      try {
        const res = await dispatchAutomationMessage({
          user,
          tenantId: tenant.id,
          membership,
          channel,
          eventType: 'general_notice',
          recipientName: manualName || 'Recipient',
          recipientAddress: manualAddress,
          message: customMessage,
        });
        notify(
          res.status === 'sent'
            ? 'বার্তা সফলভাবে পাঠানো হয়েছে।'
            : `বার্তা লগ করা হয়েছে (${res.status})।`,
        );
        setCustomMessage('');
        setManualAddress('');
        setManualName('');
        await onRefresh();
      } catch (err) {
        notify(err instanceof Error ? err.message : 'পাঠাতে ব্যর্থ।', 'err');
      } finally {
        setDispatching(false);
      }
      return;
    }

    if (recipients.length === 0) {
      notify('পাঠানোর মতো কোনো বৈধ প্রাপক পাওয়া যায়নি।', 'err');
      return;
    }

    setDispatching(true);
    let sentOrLogged = 0;
    try {
      for (const r of recipients.slice(0, 25)) {
        await dispatchAutomationMessage({
          user,
          tenantId: tenant.id,
          membership,
          channel,
          eventType: eventMap[targetType],
          recipientName: r.name,
          recipientAddress: r.address,
          message: customMessage.trim() || r.msg,
          relatedEntityId: r.id,
        });
        sentOrLogged += 1;
      }
      notify(`${sentOrLogged} টি বার্তা প্রসেস ও লগ করা হয়েছে।`);
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'বাল্ক ডিসপ্যাচে সমস্যা হয়েছে।', 'err');
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
            <BellRing className="w-5 h-5 text-emerald-700" />
            SMS, WhatsApp ও ইমেইল অটোমেশন
          </h2>
          <p className="text-sm text-slate-600">
            অনুপস্থিতি অ্যালার্ট, মাসিক ফি রিমাইন্ডার, পরীক্ষার ফলাফল এবং দাতাদের রসিদ ও ধন্যবাদ বার্তা।
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['dispatch', 'বার্তা পাঠান / Dispatch'],
              ['templates', 'টেমপ্লেট ও সেটিংস'],
              ['logs', 'পাঠানোর লগ / Logs'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3 py-2 text-sm font-medium rounded-lg border transition ${
                subTab === id
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Live vs Simulated Readiness Banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-4 h-4 text-emerald-700" />
            <span className="text-sm font-medium text-slate-800">SMS গেটওয়ে</span>
          </div>
          <span
            className={`text-xs px-2 py-0.5 rounded border ${
              statusInfo?.smsConfigured
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {statusInfo?.smsConfigured ? 'Live Connected' : 'Simulated / Sandbox'}
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="w-4 h-4 text-emerald-700" />
            <span className="text-sm font-medium text-slate-800">WhatsApp API</span>
          </div>
          <span
            className={`text-xs px-2 py-0.5 rounded border ${
              statusInfo?.whatsappConfigured
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {statusInfo?.whatsappConfigured ? 'Live Connected' : 'Simulated / Sandbox'}
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-emerald-700" />
            <span className="text-sm font-medium text-slate-800">Email SMTP / Webhook</span>
          </div>
          <span
            className={`text-xs px-2 py-0.5 rounded border ${
              statusInfo?.emailConfigured
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {statusInfo?.emailConfigured ? 'Live Connected' : 'Simulated / Sandbox'}
          </span>
        </div>
      </div>

      {subTab === 'dispatch' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
            <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              সার্ভার এনভায়রনমেন্টে (<code>.env</code>) লাইভ গেটওয়ে API কী না দেওয়া থাকলে প্রতিটি বার্তা
              নিরাপদে <strong>simulated</strong> স্ট্যাটাসে অডিট লগে সংরক্ষিত হবে—কোনো গোপন কী ব্রাউজার বা ডাটাবেসে রাখা হয় না।
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">প্রাপকের ধরন</label>
              <select
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as typeof targetType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="absence">আজকের অনুপস্থিত ছাত্রদের অভিভাবক</option>
                <option value="fee_due">বকেয়া ফি রিমাইন্ডার তালিকা</option>
                <option value="exam_result">প্রকাশিত পরীক্ষার ফলাফল</option>
                <option value="donation">দাতাদের রসিদ ও ধন্যবাদ</option>
                <option value="manual">একক / কাস্টম বার্তা</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">চ্যানেল</label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as CommChannel)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="sms">SMS</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="email">Email</option>
              </select>
            </div>
            {targetType === 'exam_result' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">পরীক্ষা নির্বাচন</label>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">নির্বাচন করুন</option>
                  {examinations.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} ({ex.status})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {targetType === 'manual' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="প্রাপকের নাম"
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                value={manualAddress}
                onChange={(e) => setManualAddress(e.target.value)}
                placeholder={channel === 'email' ? 'ইমেইল ঠিকানা' : 'মোবাইল নম্বর (যেমন: 017XXXXXXXX)'}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg p-3 text-sm text-slate-700 bg-slate-50">
              পাওয়া গেছে: <strong className="tabular-nums">{recipients.length}</strong> জন বৈধ প্রাপক
              {recipients.length > 0 && (
                <div className="mt-2 text-xs text-slate-600 space-y-1 max-h-36 overflow-y-auto">
                  {recipients.slice(0, 6).map((r) => (
                    <div key={r.id}>
                      • <strong>{r.name}</strong> ({r.address}) — {r.msg}
                    </div>
                  ))}
                  {recipients.length > 6 && <div>... এবং আরও {recipients.length - 6} জন</div>}
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {targetType === 'manual' ? 'বার্তা *' : 'ঐচ্ছিক কাস্টম বার্তা (খালি রাখলে অটো টেমপ্লেট ব্যবহৃত হবে)'}
            </label>
            <textarea
              rows={3}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              placeholder="আপনার বার্তা লিখুন..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={dispatching}
              onClick={handleSendBulk}
              className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              {dispatching ? 'পাঠানো হচ্ছে...' : 'বার্তা পাঠান / লগ করুন'}
            </button>
          </div>
        </div>
      )}

      {subTab === 'templates' && (
        <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">প্রেরকের নাম / Sender ID</label>
              <input
                value={draft.senderName}
                onChange={(e) => setDraft({...draft, senderName: e.target.value})}
                disabled={!isAdmin}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-5 text-sm">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.autoAbsenceAlert}
                  disabled={!isAdmin}
                  onChange={(e) => setDraft({...draft, autoAbsenceAlert: e.target.checked})}
                />
                অনুপস্থিতি অ্যালার্ট
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.autoFeeReminder}
                  disabled={!isAdmin}
                  onChange={(e) => setDraft({...draft, autoFeeReminder: e.target.checked})}
                />
                ফি রিমাইন্ডার
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.autoExamResultAlert}
                  disabled={!isAdmin}
                  onChange={(e) => setDraft({...draft, autoExamResultAlert: e.target.checked})}
                />
                পরীক্ষার ফলাফল
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.autoDonationReceipt}
                  disabled={!isAdmin}
                  onChange={(e) => setDraft({...draft, autoDonationReceipt: e.target.checked})}
                />
                দাতার রসিদ
              </label>
            </div>
          </div>

          <div className="space-y-3">
            {draft.templates.map((tpl, idx) => (
              <div key={tpl.eventType} className="border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-900">{tpl.label}</span>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={tpl.enabled}
                      disabled={!isAdmin}
                      onChange={(e) => {
                        const next = [...draft.templates];
                        next[idx] = {...tpl, enabled: e.target.checked};
                        setDraft({...draft, templates: next});
                      }}
                    />
                    সক্রিয়
                  </label>
                </div>
                <textarea
                  rows={2}
                  disabled={!isAdmin}
                  value={tpl.messageTemplate}
                  onChange={(e) => {
                    const next = [...draft.templates];
                    next[idx] = {...tpl, messageTemplate: e.target.value};
                    setDraft({...draft, templates: next});
                  }}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            ))}
          </div>

          {isAdmin && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {saving ? 'সংরক্ষণ হচ্ছে...' : 'টেমপ্লেট সংরক্ষণ করুন'}
              </button>
            </div>
          )}
        </form>
      )}

      {subTab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-4 py-3 text-left">চ্যানেল</th>
                <th className="px-4 py-3 text-left">প্রাপক</th>
                <th className="px-4 py-3 text-left">বার্তা সংক্ষেপ</th>
                <th className="px-4 py-3 text-left">অবস্থা</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-slate-500">
                    এখনও কোনো বার্তা লগ নেই।
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3 font-medium whitespace-nowrap">
                      {CHANNEL_LABEL[l.channel]}
                      <div className="text-[11px] font-normal text-slate-500">{l.eventType}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{l.recipientName}</div>
                      <div className="text-xs text-slate-500 tabular-nums">{l.recipientAddress}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 max-w-md">{l.messagePreview}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded border ${
                          l.status === 'sent'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : l.status === 'failed'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {l.status === 'sent' && <CheckCircle2 className="w-3 h-3" />}
                        {l.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
