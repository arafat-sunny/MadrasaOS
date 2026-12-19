import React, {useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  BedDouble,
  Download,
  Plus,
  Printer,
  ShoppingBag,
  Trash2,
  Utensils,
} from 'lucide-react';
import type {
  FinanceAccount,
  HostelAllocation,
  HostelRoom,
  MessExpense,
  MessMealLog,
  PaymentMethod,
  Student,
  Tenant,
} from '../../types/madrasa.ts';
import {
  addMessExpense,
  deleteHostelRoom,
  saveHostelAllocation,
  saveHostelRoom,
  saveMessMealLog,
} from '../../services/stage6Service.ts';

interface Props {
  tenant: Tenant;
  user: FirebaseUser;
  students: Student[];
  financeAccounts: FinanceAccount[];
  rooms: HostelRoom[];
  allocations: HostelAllocation[];
  meals: MessMealLog[];
  expenses: MessExpense[];
  isAdmin: boolean;
  canManage: boolean;
  onRefresh: () => Promise<void>;
  notify: (msg: string, tone?: 'ok' | 'err') => void;
}

const EXPENSE_CAT_LABELS: Record<MessExpense['category'], string> = {
  bazar: 'কাঁচা বাজার / Bazar',
  rice_grain: 'চাল ও ডাল / Rice & Grain',
  gas_fuel: 'গ্যাস ও জ্বালানি / Gas & Fuel',
  spices: 'মশলা ও তেল / Oil & Spices',
  cook_wages: 'বাবুর্চি বেতন / Cook Wages',
  other: 'অন্যান্য / Other',
};

export const HostelMessManager: React.FC<Props> = ({
  tenant,
  user,
  students,
  financeAccounts,
  rooms,
  allocations,
  meals,
  expenses,
  isAdmin,
  canManage,
  onRefresh,
  notify,
}) => {
  const today = new Date().toISOString().split('T')[0];
  const [subTab, setSubTab] = useState<'rooms' | 'meals' | 'expenses' | 'report'>('rooms');
  const [reportMonth, setReportMonth] = useState<string>(today.slice(0, 7));
  const [saving, setSaving] = useState(false);

  // Room form
  const [roomNo, setRoomNo] = useState('');
  const [buildingName, setBuildingName] = useState('দারুল ইকামা ভবন');
  const [floorLabel, setFloorLabel] = useState('২য় তলা');
  const [capacity, setCapacity] = useState(12);
  const [roomType, setRoomType] = useState<'paid' | 'lillah' | 'mixed'>('mixed');
  const [seatRent, setSeatRent] = useState(1500);

  // Seat allocation form
  const [allocRoomId, setAllocRoomId] = useState('');
  const [allocStudentId, setAllocStudentId] = useState('');
  const [seatNo, setSeatNo] = useState('');
  const [boarderType, setBoarderType] = useState<'paid' | 'lillah'>('paid');
  const [allocFee, setAllocFee] = useState(1500);

  // Meal log form
  const [mealDate, setMealDate] = useState(today);
  const [paidBoarders, setPaidBoarders] = useState(0);
  const [lillahBoarders, setLillahBoarders] = useState(0);
  const [staffGuests, setStaffGuests] = useState(0);
  const [breakfastCount, setBreakfastCount] = useState(0);
  const [lunchCount, setLunchCount] = useState(0);
  const [dinnerCount, setDinnerCount] = useState(0);
  const [mealNotes, setMealNotes] = useState('');

  // Bazar expense form
  const [expDate, setExpDate] = useState(today);
  const [itemSummary, setItemSummary] = useState('');
  const [expCat, setExpCat] = useState<MessExpense['category']>('bazar');
  const [vendorName, setVendorName] = useState('');
  const [expAmount, setExpAmount] = useState<number>(0);
  const [expMethod, setExpMethod] = useState<PaymentMethod>('cash');
  const [syncAccountId, setSyncAccountId] = useState<string>('');

  const activeAllocations = useMemo(
    () => allocations.filter((a) => a.status === 'active'),
    [allocations],
  );
  const paidCount = activeAllocations.filter((a) => a.boarderType === 'paid').length;
  const lillahCount = activeAllocations.filter((a) => a.boarderType === 'lillah').length;
  const totalCapacity = rooms.reduce((acc, r) => acc + Number(r.capacity || 0), 0);

  const monthMeals = useMemo(
    () => meals.filter((m) => m.mealDate.startsWith(reportMonth)),
    [meals, reportMonth],
  );
  const monthExpenses = useMemo(
    () => expenses.filter((e) => e.expenseDate.startsWith(reportMonth)),
    [expenses, reportMonth],
  );
  const totalMonthMeals = monthMeals.reduce((acc, m) => acc + Number(m.totalMeals || 0), 0);
  const totalMonthExpense = monthExpenses.reduce((acc, e) => acc + Number(e.amountBdt || 0), 0);
  const avgMealRate = totalMonthMeals > 0 ? totalMonthExpense / totalMonthMeals : 0;

  const monthPaidBoarderMeals = monthMeals.reduce((acc, m) => acc + Number(m.paidBoarderCount || 0) * 3, 0);
  const monthLillahBoarderMeals = monthMeals.reduce((acc, m) => acc + Number(m.lillahBoarderCount || 0) * 3, 0);
  const estLillahFoodCost = monthLillahBoarderMeals * avgMealRate;
  const estPaidFoodCost = monthPaidBoarderMeals * avgMealRate;

  const prefillBoarders = () => {
    setPaidBoarders(paidCount);
    setLillahBoarders(lillahCount);
    const total = paidCount + lillahCount + staffGuests;
    setBreakfastCount(total);
    setLunchCount(total);
    setDinnerCount(total);
  };

  const handleAddRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomNo.trim()) return;
    setSaving(true);
    try {
      await saveHostelRoom(tenant.id, {
        roomNo,
        buildingName,
        floorLabel,
        capacity,
        roomType,
        monthlySeatRentBdt: seatRent,
        isActive: true,
      });
      setRoomNo('');
      notify('হোস্টেল রুম যুক্ত হয়েছে।');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'রুম সংরক্ষণে ব্যর্থ।', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleAllocateSeat = async (e: React.FormEvent) => {
    e.preventDefault();
    const room = rooms.find((r) => r.id === allocRoomId);
    const stu = students.find((s) => s.id === allocStudentId);
    if (!room || !stu) {
      notify('রুম এবং ছাত্র নির্বাচন করুন।', 'err');
      return;
    }
    const occupied = activeAllocations.filter((a) => a.roomId === room.id).length;
    if (occupied >= room.capacity) {
      notify('এই রুমে আর কোনো খালি সিট নেই।', 'err');
      return;
    }
    setSaving(true);
    try {
      await saveHostelAllocation(tenant.id, {
        roomId: room.id,
        roomNo: room.roomNo,
        seatNo: seatNo.trim() || `S-${occupied + 1}`,
        studentId: stu.id,
        studentName: stu.fullName,
        admissionNo: stu.admissionNo,
        jamatName: stu.jamatName || '—',
        boarderType,
        monthlyFeeBdt: boarderType === 'lillah' ? 0 : allocFee,
        startDate: today,
        status: 'active',
      });
      setSeatNo('');
      notify('সিট বরাদ্দ সম্পন্ন হয়েছে।');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সিট বরাদ্দে ব্যর্থ।', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleVacate = async (alloc: HostelAllocation) => {
    setSaving(true);
    try {
      await saveHostelAllocation(
        tenant.id,
        {
          roomId: alloc.roomId,
          roomNo: alloc.roomNo,
          seatNo: alloc.seatNo,
          studentId: alloc.studentId,
          studentName: alloc.studentName,
          admissionNo: alloc.admissionNo,
          jamatName: alloc.jamatName,
          boarderType: alloc.boarderType,
          monthlyFeeBdt: alloc.monthlyFeeBdt,
          startDate: alloc.startDate,
          endDate: today,
          status: 'vacated',
        },
        alloc.id,
      );
      notify('সিট খালি করা হয়েছে।');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'আপডেটে ব্যর্থ।', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveMessMealLog(tenant.id, user, {
        mealDate,
        paidBoarderCount: paidBoarders,
        lillahBoarderCount: lillahBoarders,
        staffGuestCount: staffGuests,
        breakfastCount,
        lunchCount,
        dinnerCount,
        notes: mealNotes,
      });
      setMealNotes('');
      notify('দৈনিক মিল হিসাব সংরক্ষিত হয়েছে।');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'মিল হিসাব সংরক্ষণে ব্যর্থ।', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemSummary.trim() || expAmount <= 0) {
      notify('বাজারের বিবরণ ও সঠিক টাকার পরিমাণ দিন।', 'err');
      return;
    }
    const syncAcc = financeAccounts.find((a) => a.id === syncAccountId);
    setSaving(true);
    try {
      await addMessExpense(
        tenant.id,
        user,
        {
          expenseDate: expDate,
          itemSummary,
          category: expCat,
          vendorName,
          amountBdt: expAmount,
          paymentMethod: expMethod,
        },
        syncAcc ? {accountId: syncAcc.id, accountName: syncAcc.name} : undefined,
      );
      setItemSummary('');
      setVendorName('');
      setExpAmount(0);
      notify(syncAcc ? 'বাজার খরচ সংরক্ষিত ও হিসাব খাতায় ভাউচার যুক্ত হয়েছে।' : 'বাজার খরচ সংরক্ষিত হয়েছে।');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'খরচ সংরক্ষণে ব্যর্থ।', 'err');
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    const rows = [
      ['Date', 'Category', 'Item', 'Vendor', 'Amount BDT', 'Method'],
      ...monthExpenses.map((e) => [
        e.expenseDate,
        e.category,
        e.itemSummary.replace(/,/g, ' '),
        (e.vendorName || '').replace(/,/g, ' '),
        String(e.amountBdt),
        e.paymentMethod,
      ]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mess-expenses-${reportMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
            <BedDouble className="w-5 h-5 text-emerald-700" />
            বোর্ডিং, মেস ও দারুল ইকামা ব্যবস্থাপনা
          </h2>
          <p className="text-sm text-slate-600">
            রুম/সিট বরাদ্দ, দৈনিক খাবারের মিল হিসাব, বাজার খরচ এবং লিল্লাহ বনাম পেইড বোর্ডারদের পৃথক রিপোর্ট।
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['rooms', 'রুম ও সিট'],
              ['meals', 'দৈনিক মিল'],
              ['expenses', 'বাজার খরচ'],
              ['report', 'মাসিক রিপোর্ট'],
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
          <p className="text-xs text-slate-500">মোট আসন / Occupied</p>
          <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">
            {activeAllocations.length} / {totalCapacity}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">পেইড বোর্ডার / Paid</p>
          <p className="text-2xl font-semibold text-emerald-700 tabular-nums mt-1">{paidCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">লিল্লাহ বোর্ডার / Lillah</p>
          <p className="text-2xl font-semibold text-sky-700 tabular-nums mt-1">{lillahCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">গড় মিল রেট ({reportMonth})</p>
          <p className="text-2xl font-semibold text-amber-700 tabular-nums mt-1">
            ৳{avgMealRate.toFixed(1)}
          </p>
        </div>
      </div>

      {subTab === 'rooms' && (
        <div className="no-print space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {isAdmin && (
              <form onSubmit={handleAddRoom} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-emerald-700" />
                  নতুন রুম যুক্ত করুন
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={roomNo}
                    onChange={(e) => setRoomNo(e.target.value)}
                    placeholder="রুম নং (যেমন: ২০১)"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                  <input
                    value={buildingName}
                    onChange={(e) => setBuildingName(e.target.value)}
                    placeholder="ভবনের নাম"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                  <input
                    value={floorLabel}
                    onChange={(e) => setFloorLabel(e.target.value)}
                    placeholder="তলা (যেমন: ২য় তলা)"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={capacity}
                    onChange={(e) => setCapacity(Number(e.target.value))}
                    placeholder="ধারণক্ষমতা"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                  <select
                    value={roomType}
                    onChange={(e) => setRoomType(e.target.value as 'paid' | 'lillah' | 'mixed')}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="mixed">মিশ্র (পেইড ও লিল্লাহ)</option>
                    <option value="paid">পেইড বোর্ডার</option>
                    <option value="lillah">লিল্লাহ বোর্ডিং</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={seatRent}
                    onChange={(e) => setSeatRent(Number(e.target.value))}
                    placeholder="মাসিক সিট ভাড়া (৳)"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60"
                >
                  রুম সংরক্ষণ
                </button>
              </form>
            )}

            {canManage && (
              <form onSubmit={handleAllocateSeat} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="font-semibold text-slate-900">ছাত্রকে সিট বরাদ্দ দিন</h3>
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={allocRoomId}
                    onChange={(e) => {
                      setAllocRoomId(e.target.value);
                      const rm = rooms.find((r) => r.id === e.target.value);
                      if (rm) setAllocFee(rm.monthlySeatRentBdt);
                    }}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    required
                  >
                    <option value="">রুম নির্বাচন করুন</option>
                    {rooms.map((r) => {
                      const occ = activeAllocations.filter((a) => a.roomId === r.id).length;
                      return (
                        <option key={r.id} value={r.id}>
                          রুম {r.roomNo} ({occ}/{r.capacity})
                        </option>
                      );
                    })}
                  </select>
                  <select
                    value={allocStudentId}
                    onChange={(e) => setAllocStudentId(e.target.value)}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    required
                  >
                    <option value="">ছাত্র নির্বাচন করুন</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.admissionNo})
                      </option>
                    ))}
                  </select>
                  <input
                    value={seatNo}
                    onChange={(e) => setSeatNo(e.target.value)}
                    placeholder="সিট নং (যেমন: A-1)"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <select
                    value={boarderType}
                    onChange={(e) => {
                      const val = e.target.value as 'paid' | 'lillah';
                      setBoarderType(val);
                      if (val === 'lillah') setAllocFee(0);
                    }}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="paid">পেইড বোর্ডার</option>
                    <option value="lillah">লিল্লাহ বোর্ডার</option>
                  </select>
                  {boarderType === 'paid' && (
                    <input
                      type="number"
                      min={0}
                      value={allocFee}
                      onChange={(e) => setAllocFee(Number(e.target.value))}
                      placeholder="মাসিক ফি (৳)"
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums col-span-2"
                    />
                  )}
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60"
                >
                  সিট বরাদ্দ করুন
                </button>
              </form>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">রুম / ভবন</th>
                  <th className="px-4 py-3 text-left">ধরন</th>
                  <th className="px-4 py-3 text-right">ধারণক্ষমতা</th>
                  <th className="px-4 py-3 text-right">বরাদ্দকৃত</th>
                  <th className="px-4 py-3 text-right">মাসিক ভাড়া</th>
                  {isAdmin && <th className="px-4 py-3 text-right">অ্যাকশন</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rooms.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      এখনও কোনো হোস্টেল রুম যুক্ত হয়নি।
                    </td>
                  </tr>
                ) : (
                  rooms.map((rm) => {
                    const occ = activeAllocations.filter((a) => a.roomId === rm.id).length;
                    return (
                      <tr key={rm.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">রুম {rm.roomNo}</div>
                          <div className="text-xs text-slate-500">
                            {rm.buildingName} {rm.floorLabel ? `· ${rm.floorLabel}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 capitalize">{rm.roomType}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{rm.capacity}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium text-emerald-700">{occ}</td>
                        <td className="px-4 py-3 text-right tabular-nums">৳{rm.monthlySeatRentBdt}</td>
                        {isAdmin && (
                          <td className="px-4 py-3 text-right">
                            {occ === 0 && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteHostelRoom(tenant.id, rm.id);
                                  notify('রুম মুছে ফেলা হয়েছে।');
                                  await onRefresh();
                                }}
                                className="text-rose-600 hover:text-rose-800"
                              >
                                <Trash2 className="w-4 h-4 inline" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <div className="p-4 border-b border-slate-200 font-semibold text-slate-900">
              বর্তমান আবাসিক তালিকা ({activeAllocations.length})
            </div>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">ছাত্র</th>
                  <th className="px-4 py-3 text-left">রুম ও সিট</th>
                  <th className="px-4 py-3 text-left">ক্যাটাগরি</th>
                  <th className="px-4 py-3 text-right">মাসিক ফি</th>
                  {canManage && <th className="px-4 py-3 text-right">অ্যাকশন</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeAllocations.map((al) => (
                  <tr key={al.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{al.studentName}</div>
                      <div className="text-xs text-slate-500">
                        {al.admissionNo} · {al.jamatName}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      রুম {al.roomNo} / সিট {al.seatNo}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 text-xs rounded-md border ${
                          al.boarderType === 'lillah'
                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {al.boarderType === 'lillah' ? 'লিল্লাহ' : 'পেইড'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">৳{al.monthlyFeeBdt}</td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleVacate(al)}
                          className="text-xs text-rose-600 hover:underline"
                        >
                          সিট খালি করুন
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

      {subTab === 'meals' && (
        <div className="no-print space-y-6">
          {canManage && (
            <form onSubmit={handleSaveMeal} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                  <Utensils className="w-4 h-4 text-emerald-700" />
                  দৈনিক খাবারের মিল হিসাব
                </h3>
                <button
                  type="button"
                  onClick={prefillBoarders}
                  className="text-xs text-emerald-700 border border-emerald-200 bg-emerald-50 px-2.5 py-1 rounded-lg hover:bg-emerald-100"
                >
                  বর্তমান বোর্ডার সংখ্যা বসান ({paidCount} পেইড / {lillahCount} লিল্লাহ)
                </button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">তারিখ</label>
                  <input
                    type="date"
                    value={mealDate}
                    onChange={(e) => setMealDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">পেইড বোর্ডার</label>
                  <input
                    type="number"
                    min={0}
                    value={paidBoarders}
                    onChange={(e) => setPaidBoarders(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">লিল্লাহ বোর্ডার</label>
                  <input
                    type="number"
                    min={0}
                    value={lillahBoarders}
                    onChange={(e) => setLillahBoarders(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">উস্তাদ / মেহমান</label>
                  <input
                    type="number"
                    min={0}
                    value={staffGuests}
                    onChange={(e) => setStaffGuests(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">নাস্তা (সকাল)</label>
                  <input
                    type="number"
                    min={0}
                    value={breakfastCount}
                    onChange={(e) => setBreakfastCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">দুপুরের খাবার</label>
                  <input
                    type="number"
                    min={0}
                    value={lunchCount}
                    onChange={(e) => setLunchCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">রাতের খাবার</label>
                  <input
                    type="number"
                    min={0}
                    value={dinnerCount}
                    onChange={(e) => setDinnerCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">নোট</label>
                  <input
                    value={mealNotes}
                    onChange={(e) => setMealNotes(e.target.value)}
                    placeholder="মেনু বা বিশেষ নোট"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-600 tabular-nums">
                  মোট মিল: <strong>{breakfastCount + lunchCount + dinnerCount}</strong>
                </p>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60"
                >
                  মিল হিসাব সংরক্ষণ
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">তারিখ</th>
                  <th className="px-4 py-3 text-right">পেইড</th>
                  <th className="px-4 py-3 text-right">লিল্লাহ</th>
                  <th className="px-4 py-3 text-right">মেহমান</th>
                  <th className="px-4 py-3 text-right">সকাল</th>
                  <th className="px-4 py-3 text-right">দুপুর</th>
                  <th className="px-4 py-3 text-right">রাত</th>
                  <th className="px-4 py-3 text-right">মোট মিল</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {meals.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-500">
                      এখনও কোনো মিল রেকর্ড পাওয়া যায়নি।
                    </td>
                  </tr>
                ) : (
                  meals.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 tabular-nums font-medium">{m.mealDate}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{m.paidBoarderCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-sky-700">{m.lillahBoarderCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{m.staffGuestCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{m.breakfastCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{m.lunchCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{m.dinnerCount}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">{m.totalMeals}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'expenses' && (
        <div className="no-print space-y-6">
          {canManage && (
            <form onSubmit={handleAddExpense} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-emerald-700" />
                দৈনিক বাজার ও রান্নাঘরের খরচ
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
                <input
                  value={itemSummary}
                  onChange={(e) => setItemSummary(e.target.value)}
                  placeholder="বিবরণ (যেমন: চাল ২ বস্তা, মাছ, সবজি)"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
                <select
                  value={expCat}
                  onChange={(e) => setExpCat(e.target.value as MessExpense['category'])}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(EXPENSE_CAT_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <input
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="দোকান / সরবরাহকারী (ঐচ্ছিক)"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={expAmount || ''}
                  onChange={(e) => setExpAmount(Number(e.target.value))}
                  placeholder="মোট টাকা (৳)"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  required
                />
                <select
                  value={expMethod}
                  onChange={(e) => setExpMethod(e.target.value as PaymentMethod)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="cash">নগদ / Cash</option>
                  <option value="bank">ব্যাংক / Bank</option>
                  <option value="mfs">MFS (bKash/Nagad/Rocket)</option>
                  <option value="cheque">চেক / Cheque</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <select
                  value={syncAccountId}
                  onChange={(e) => setSyncAccountId(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">শুধু মেস খাতায় রাখুন (হিসাব ভাউচার ছাড়া)</option>
                  {financeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      মূল হিসাব ভাউচার তৈরি করুন: {acc.name} (৳{acc.currentBalanceBdt})
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60"
                >
                  বাজার খরচ সংরক্ষণ
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">তারিখ</th>
                  <th className="px-4 py-3 text-left">বিবরণ</th>
                  <th className="px-4 py-3 text-left">খাত</th>
                  <th className="px-4 py-3 text-left">মাধ্যম</th>
                  <th className="px-4 py-3 text-right">টাকা (৳)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-500">
                      এখনও কোনো বাজার খরচ যুক্ত হয়নি।
                    </td>
                  </tr>
                ) : (
                  expenses.map((ex) => (
                    <tr key={ex.id}>
                      <td className="px-4 py-3 tabular-nums">{ex.expenseDate}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{ex.itemSummary}</div>
                        {ex.vendorName && <div className="text-xs text-slate-500">{ex.vendorName}</div>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{EXPENSE_CAT_LABELS[ex.category]}</td>
                      <td className="px-4 py-3 uppercase text-xs text-slate-600">{ex.paymentMethod}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        ৳{ex.amountBdt.toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'report' && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium text-slate-700">মাস নির্বাচন:</label>
              <input
                type="month"
                value={reportMonth}
                onChange={(e) => setReportMonth(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Download className="w-4 h-4" />
                CSV ডাউনলোড
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
              >
                <Printer className="w-4 h-4" />
                প্রিন্ট রিপোর্ট
              </button>
            </div>
          </div>

          <div className="print-container bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-slate-900">
                {tenant.nameBn || tenant.nameEn} — মাসিক খাবার ও বোর্ডিং রিপোর্ট ({reportMonth})
              </h3>
              <p className="text-xs text-slate-500">
                লিল্লাহ ও পেইড বোর্ডারদের পৃথক খাবারের আনুমানিক খরচ ও গড় মিল রেট
              </p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="border border-slate-200 rounded-lg p-3">
                <p className="text-xs text-slate-500">মোট মিল সংখ্যা</p>
                <p className="text-xl font-semibold tabular-nums">{totalMonthMeals}</p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <p className="text-xs text-slate-500">মোট বাজার খরচ</p>
                <p className="text-xl font-semibold tabular-nums">৳{totalMonthExpense.toLocaleString()}</p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <p className="text-xs text-slate-500">পেইড বোর্ডার আনুমানিক ব্যয়</p>
                <p className="text-xl font-semibold text-emerald-700 tabular-nums">
                  ৳{Math.round(estPaidFoodCost).toLocaleString()}
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <p className="text-xs text-slate-500">লিল্লাহ বোর্ডার আনুমানিক ব্যয়</p>
                <p className="text-xl font-semibold text-sky-700 tabular-nums">
                  ৳{Math.round(estLillahFoodCost).toLocaleString()}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              গড় মিল রেট হিসাব: ৳{totalMonthExpense.toLocaleString()} ÷ {totalMonthMeals || 1} মিল = ৳
              {avgMealRate.toFixed(2)} প্রতি মিল। (লিল্লাহ খাত থেকে অনুমানিক ৳
              {Math.round(estLillahFoodCost).toLocaleString()} ভর্তুকি প্রয়োজন।)
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
