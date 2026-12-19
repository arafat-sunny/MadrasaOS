import React, {useEffect, useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  CheckCircle2,
  CreditCard,
  Printer,
  Save,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  FinanceAccount,
  OnlinePaymentRecord,
  PaymentGatewayConfig,
  Tenant,
  TenantMembership,
} from '../../types/madrasa.ts';
import {
  fetchIntegrationStatus,
  rejectOnlinePayment,
  savePaymentGatewayConfig,
  verifyOnlinePaymentAtomic,
  type IntegrationStatus,
} from '../../services/stage6Service.ts';

interface Props {
  tenant: Tenant;
  user: FirebaseUser;
  membership?: TenantMembership;
  config: PaymentGatewayConfig;
  payments: OnlinePaymentRecord[];
  financeAccounts: FinanceAccount[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
  notify: (msg: string, tone?: 'ok' | 'err') => void;
}

const STATUS_BADGE: Record<OnlinePaymentRecord['status'], {label: string; cls: string}> = {
  pending_verification: {label: 'যাচাই বাকি / Pending', cls: 'bg-amber-50 text-amber-800 border-amber-200'},
  sandbox_completed: {label: 'Sandbox Demo', cls: 'bg-sky-50 text-sky-700 border-sky-200'},
  verified: {label: 'অনুমোদিত / Verified', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200'},
  rejected: {label: 'বাতিল / Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-200'},
};

export const OnlinePaymentsManager: React.FC<Props> = ({
  tenant,
  user,
  membership,
  config,
  payments,
  financeAccounts,
  canManage,
  onRefresh,
  notify,
}) => {
  const [subTab, setSubTab] = useState<'queue' | 'ledger' | 'settings'>('queue');
  const [draft, setDraft] = useState<PaymentGatewayConfig>(config);
  const [statusInfo, setStatusInfo] = useState<IntegrationStatus | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string>(financeAccounts[0]?.id || '');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [printPayment, setPrintPayment] = useState<OnlinePaymentRecord | null>(null);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  useEffect(() => {
    if (!selectedAccountId && financeAccounts[0]?.id) {
      setSelectedAccountId(financeAccounts[0].id);
    }
  }, [financeAccounts, selectedAccountId]);

  useEffect(() => {
    let active = true;
    fetchIntegrationStatus(user, tenant.id)
      .then((res) => {
        if (active) setStatusInfo(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user, tenant.id]);

  const queuePayments = useMemo(
    () => payments.filter((p) => p.status === 'pending_verification' || p.status === 'sandbox_completed'),
    [payments],
  );
  const verifiedTotal = useMemo(
    () => payments.filter((p) => p.status === 'verified').reduce((acc, p) => acc + Number(p.amountBdt || 0), 0),
    [payments],
  );
  const verifiedTrxIds = useMemo(
    () =>
      payments
        .filter((p) => p.status === 'verified' && p.gatewayTrxId)
        .map((p) => String(p.gatewayTrxId)),
    [payments],
  );

  const handleApprove = async (payment: OnlinePaymentRecord) => {
    const account = financeAccounts.find((a) => a.id === selectedAccountId);
    if (!account) {
      notify('অনুগ্রহ করে প্রথমে একটি অ্যাকাউন্ট (ক্যাশ/ব্যাংক) নির্বাচন করুন।', 'err');
      return;
    }
    setBusyId(payment.id);
    try {
      await verifyOnlinePaymentAtomic({
        user,
        tenantId: tenant.id,
        membership,
        payment,
        accountId: account.id,
        accountName: account.name,
        existingTrxIds: verifiedTrxIds,
      });
      notify(`পেমেন্ট ${payment.orderRef} যাচাই ও মূল হিসাব খাতায় পোস্ট করা হয়েছে।`);
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'যাচাইয়ে ব্যর্থ।', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (payment: OnlinePaymentRecord) => {
    setBusyId(payment.id);
    try {
      await rejectOnlinePayment(tenant.id, user, payment.id, 'ট্রানজেকশন আইডি মিলেনি / Rejected by finance');
      notify(`পেমেন্ট ${payment.orderRef} বাতিল করা হয়েছে।`);
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'বাতিল করতে ব্যর্থ।', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await savePaymentGatewayConfig(tenant.id, user, {
        mode: draft.mode,
        bkashEnabled: draft.bkashEnabled,
        bkashMerchantNo: draft.bkashMerchantNo,
        nagadEnabled: draft.nagadEnabled,
        nagadMerchantNo: draft.nagadMerchantNo,
        rocketEnabled: draft.rocketEnabled,
        rocketMerchantNo: draft.rocketMerchantNo,
        sslcommerzEnabled: draft.sslcommerzEnabled,
        sslcommerzLabel: draft.sslcommerzLabel,
        publicDonationEnabled: draft.publicDonationEnabled,
        studentOnlineFeeEnabled: draft.studentOnlineFeeEnabled,
        autoReceiptEnabled: draft.autoReceiptEnabled,
        instructionsBn: draft.instructionsBn,
      });
      notify('অনলাইন পেমেন্ট গেটওয়ে সেটিংস সংরক্ষিত হয়েছে।');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সংরক্ষণে ব্যর্থ।', 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-emerald-700" />
            অনলাইন পেমেন্ট গেটওয়ে (bKash / Nagad / Rocket / SSLCommerz)
          </h2>
          <p className="text-sm text-slate-600">
            ছাত্র ফি ও পাবলিক ওয়েবসাইটের অনলাইন দান যাচাই, ডিজিটাল রসিদ এবং স্বয়ংক্রিয় লেজার পোস্টিং।
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['queue', `যাচাই কিউ (${queuePayments.length})`],
              ['ledger', 'সকল অনলাইন লেনদেন'],
              ['settings', 'গেটওয়ে সেটিংস'],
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

      {/* KPIs */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">যাচাইয়ের অপেক্ষায়</p>
          <p className="text-2xl font-semibold text-amber-700 tabular-nums mt-1">{queuePayments.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">অনুমোদিত আদায়</p>
          <p className="text-2xl font-semibold text-emerald-700 tabular-nums mt-1">
            ৳{verifiedTotal.toLocaleString()}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">গেটওয়ে মোড</p>
          <p className="text-lg font-semibold text-slate-900 capitalize mt-1">{config.mode.replace('_', ' ')}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">মোট রেকর্ড</p>
          <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">{payments.length}</p>
        </div>
      </div>

      {subTab === 'queue' && (
        <div className="no-print space-y-4">
          {canManage && financeAccounts.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
              <span className="text-sm font-medium text-slate-700">যাচাই শেষে যে অ্যাকাউন্টে জমা হবে:</span>
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {financeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} (ব্যালেন্স: ৳{acc.currentBalanceBdt.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">রেফ / রসিদ</th>
                  <th className="px-4 py-3 text-left">উদ্দেশ্য ও দাতা/ছাত্র</th>
                  <th className="px-4 py-3 text-left">গেটওয়ে ও TrxID</th>
                  <th className="px-4 py-3 text-right">টাকা (৳)</th>
                  <th className="px-4 py-3 text-left">অবস্থা</th>
                  {canManage && <th className="px-4 py-3 text-right">সিদ্ধান্ত</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {queuePayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-10 text-center text-slate-500">
                      যাচাইয়ের অপেক্ষায় কোনো অনলাইন পেমেন্ট নেই।
                    </td>
                  </tr>
                ) : (
                  queuePayments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-medium text-slate-900">{p.orderRef}</div>
                        <div className="text-xs text-slate-500">রসিদ: {p.receiptNo}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{p.payerName}</div>
                        <div className="text-xs text-slate-500">
                          {p.purpose === 'donation'
                            ? `দান (${p.donationCategory || 'general'})`
                            : `ছাত্র ফি (${p.studentName || p.studentId || ''})`}{' '}
                          · {p.payerPhone}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="uppercase font-medium text-slate-800">{p.gateway}</div>
                        <div className="text-xs text-slate-500 tabular-nums">{p.gatewayTrxId || '—'}</div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        ৳{p.amountBdt.toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex px-2 py-0.5 text-xs border rounded ${STATUS_BADGE[p.status].cls}`}>
                          {STATUS_BADGE[p.status].label}
                        </span>
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => handleApprove(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-emerald-700 text-white rounded hover:bg-emerald-800 disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            অনুমোদন ও পোস্ট
                          </button>
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => handleReject(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200 rounded hover:bg-rose-100 disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            বাতিল
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'ledger' && (
        <div className="no-print bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-4 py-3 text-left">রসিদ নং</th>
                <th className="px-4 py-3 text-left">প্রদানকারী</th>
                <th className="px-4 py-3 text-left">উদ্দেশ্য</th>
                <th className="px-4 py-3 text-left">মাধ্যম / TrxID</th>
                <th className="px-4 py-3 text-right">টাকা (৳)</th>
                <th className="px-4 py-3 text-left">অবস্থা</th>
                <th className="px-4 py-3 text-right">রসিদ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 tabular-nums font-medium">{p.receiptNo}</td>
                  <td className="px-4 py-3">
                    <div>{p.payerName}</div>
                    <div className="text-xs text-slate-500">{p.payerPhone}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {p.purpose === 'donation' ? `দান (${p.donationCategory})` : `ছাত্র ফি`}
                  </td>
                  <td className="px-4 py-3 text-xs uppercase">
                    {p.gateway} {p.gatewayTrxId ? `· ${p.gatewayTrxId}` : ''}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold">
                    ৳{p.amountBdt.toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 text-xs border rounded ${STATUS_BADGE[p.status].cls}`}>
                      {STATUS_BADGE[p.status].label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setPrintPayment(p);
                        setTimeout(() => window.print(), 150);
                      }}
                      className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      প্রিন্ট
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'settings' && (
        <form onSubmit={handleSaveConfig} className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-start gap-2 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
            <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              এখানে শুধুমাত্র প্রদর্শিত মার্চেন্ট/ব্যক্তিগত নম্বর ও মোড সংরক্ষিত হয়। কোনো API Secret Key, Password বা
              Store Passwd এই ফর্ম বা ডাটাবেসে সংরক্ষণ করা হয় না (সার্ভারের <code>.env</code> ফাইলে রাখতে হয়)।
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">চেকআউট মোড</label>
              <select
                value={draft.mode}
                disabled={!canManage}
                onChange={(e) => setDraft({...draft, mode: e.target.value as PaymentGatewayConfig['mode']})}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="sandbox">Sandbox / Demo Mode (কোনো আসল টাকা কাটবে না)</option>
                <option value="manual_verify">Manual TrxID Verification (নম্বর + TrxID যাচাই)</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-5 text-sm">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.publicDonationEnabled}
                  disabled={!canManage}
                  onChange={(e) => setDraft({...draft, publicDonationEnabled: e.target.checked})}
                />
                পাবলিক ওয়েবসাইটে দান চালু
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.studentOnlineFeeEnabled}
                  disabled={!canManage}
                  onChange={(e) => setDraft({...draft, studentOnlineFeeEnabled: e.target.checked})}
                />
                অভিভাবক পোর্টালে অনলাইন ফি চালু
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={draft.bkashEnabled}
                    disabled={!canManage}
                    onChange={(e) => setDraft({...draft, bkashEnabled: e.target.checked})}
                  />
                  bKash
                </label>
                <span className="text-[11px] text-slate-500">
                  {statusInfo?.bkashConfigured ? 'API Key Ready' : 'Sandbox / Manual'}
                </span>
              </div>
              <input
                value={draft.bkashMerchantNo || ''}
                disabled={!canManage}
                onChange={(e) => setDraft({...draft, bkashMerchantNo: e.target.value})}
                placeholder="bKash নম্বর (যেমন: 017XXXXXXXX)"
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={draft.nagadEnabled}
                    disabled={!canManage}
                    onChange={(e) => setDraft({...draft, nagadEnabled: e.target.checked})}
                  />
                  Nagad
                </label>
                <span className="text-[11px] text-slate-500">
                  {statusInfo?.nagadConfigured ? 'API Ready' : 'Sandbox / Manual'}
                </span>
              </div>
              <input
                value={draft.nagadMerchantNo || ''}
                disabled={!canManage}
                onChange={(e) => setDraft({...draft, nagadMerchantNo: e.target.value})}
                placeholder="Nagad নম্বর"
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={draft.rocketEnabled}
                    disabled={!canManage}
                    onChange={(e) => setDraft({...draft, rocketEnabled: e.target.checked})}
                  />
                  Rocket
                </label>
                <span className="text-[11px] text-slate-500">
                  {statusInfo?.rocketConfigured ? 'API Ready' : 'Sandbox / Manual'}
                </span>
              </div>
              <input
                value={draft.rocketMerchantNo || ''}
                disabled={!canManage}
                onChange={(e) => setDraft({...draft, rocketMerchantNo: e.target.value})}
                placeholder="Rocket নম্বর"
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={draft.sslcommerzEnabled}
                    disabled={!canManage}
                    onChange={(e) => setDraft({...draft, sslcommerzEnabled: e.target.checked})}
                  />
                  SSLCommerz
                </label>
                <span className="text-[11px] text-slate-500">
                  {statusInfo?.sslcommerzConfigured ? 'API Key Ready' : 'Sandbox / Manual'}
                </span>
              </div>
              <input
                value={draft.sslcommerzLabel || ''}
                disabled={!canManage}
                onChange={(e) => setDraft({...draft, sslcommerzLabel: e.target.value})}
                placeholder="কার্ড / ইন্টারনেট ব্যাংকিং (SSLCommerz)"
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">পেমেন্ট নির্দেশিকা (বাংলা)</label>
            <textarea
              rows={2}
              disabled={!canManage}
              value={draft.instructionsBn || ''}
              onChange={(e) => setDraft({...draft, instructionsBn: e.target.value})}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          {canManage && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {saving ? 'সংরক্ষণ হচ্ছে...' : 'সেটিংস সংরক্ষণ করুন'}
              </button>
            </div>
          )}
        </form>
      )}

      {/* Printable Digital Receipt */}
      {printPayment && (
        <div className="print-container hidden print:block bg-white p-8 text-slate-900">
          <div className="border-2 border-slate-800 p-6 max-w-xl mx-auto space-y-4">
            <div className="text-center border-b border-slate-300 pb-3">
              <h1 className="text-xl font-bold">{tenant.nameBn || tenant.nameEn}</h1>
              <p className="text-sm text-slate-600">{tenant.address}</p>
              <p className="text-sm font-semibold mt-1">ডিজিটাল পেমেন্ট রসিদ / Digital Receipt</p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>রসিদ নং: <strong>{printPayment.receiptNo}</strong></div>
              <div className="text-right">অর্ডার রেফ: <strong>{printPayment.orderRef}</strong></div>
              <div>প্রদানকারী: <strong>{printPayment.payerName}</strong></div>
              <div className="text-right">মোবাইল: {printPayment.payerPhone}</div>
              <div>মাধ্যম: <strong className="uppercase">{printPayment.gateway}</strong></div>
              <div className="text-right">TrxID: {printPayment.gatewayTrxId || '—'}</div>
              <div>উদ্দেশ্য: {printPayment.purpose === 'donation' ? `দান (${printPayment.donationCategory})` : 'ছাত্র ফি'}</div>
              <div className="text-right">অবস্থা: <strong>{printPayment.status}</strong></div>
            </div>
            <div className="border-t border-b border-slate-300 py-3 flex items-center justify-between text-lg font-bold">
              <span>মোট পরিমাণ</span>
              <span className="tabular-nums">৳{printPayment.amountBdt.toLocaleString()}</span>
            </div>
            <p className="text-xs text-center text-slate-500">
              জাযাকাল্লাহু খাইরান! এটি একটি কম্পিউটার জেনারেটেড রসিদ।
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
