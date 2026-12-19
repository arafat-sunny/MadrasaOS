import React, {useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {Bell, CheckCheck, Plus, Send, X} from 'lucide-react';
import {
  createTenantNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/financeService.ts';
import type {
  NotificationCategory,
  RoleKey,
  TenantNotification,
} from '../types/madrasa.ts';

interface NotificationCenterProps {
  tenantId: string;
  fbUser: FirebaseUser;
  userRole: RoleKey;
  canBroadcast: boolean;
  notifications: TenantNotification[];
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: string) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  new_admission: 'New Admission',
  important_notice: 'Notice',
  attendance_reminder: 'Attendance',
  exam_announcement: 'Exam',
  fee_due_reminder: 'Fee Due',
  financial_approval_request: 'Approval',
  admin_update: 'Admin Update',
};

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  tenantId,
  fbUser,
  userRole,
  canBroadcast,
  notifications,
  onRefresh,
  onNavigateTab,
  onNotify,
}) => {
  const [open, setOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState<NotificationCategory>('important_notice');
  const [targetRole, setTargetRole] = useState<string>('all');
  const [busy, setBusy] = useState(false);

  const visibleNotifications = useMemo(
    () =>
      notifications.filter((n) => {
        if (n.targetUid && n.targetUid !== fbUser.uid) return false;
        if (
          n.targetRoles &&
          n.targetRoles.length > 0 &&
          !n.targetRoles.includes(userRole) &&
          userRole !== 'muhtamim' &&
          userRole !== 'madrasa_admin'
        ) {
          return false;
        }
        return true;
      }),
    [notifications, fbUser.uid, userRole],
  );

  const unreadCount = useMemo(
    () => visibleNotifications.filter((n) => !n.readByUids.includes(fbUser.uid)).length,
    [visibleNotifications, fbUser.uid],
  );

  const handleOpenItem = async (item: TenantNotification) => {
    try {
      await markNotificationRead(tenantId, item, fbUser.uid);
      await onRefresh();
    } catch {
      // ignore read status sync error
    }
    if (item.linkTab) {
      onNavigateTab(item.linkTab);
      setOpen(false);
    }
  };

  const handleMarkAll = async () => {
    setBusy(true);
    try {
      await markAllNotificationsRead(tenantId, visibleNotifications, fbUser.uid);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to mark notifications read.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await createTenantNotification(
        tenantId,
        {
          category,
          title,
          message,
          targetRoles: targetRole === 'all' ? undefined : [targetRole as RoleKey],
          linkTab:
            category === 'attendance_reminder'
              ? 'attendance'
              : category === 'exam_announcement'
                ? 'exams'
                : category === 'fee_due_reminder' || category === 'financial_approval_request'
                  ? 'finance'
                  : category === 'new_admission'
                    ? 'admissions'
                    : undefined,
        },
        fbUser,
      );
      setTitle('');
      setMessage('');
      setComposing(false);
      onNotify('success', 'Internal alert dispatched to tenant inbox.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to send notification.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open notifications"
        className="relative inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] rounded-full bg-red-600 px-1 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-end bg-slate-900/20 p-4 sm:p-6">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden mt-12">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Tenant Notifications ({unreadCount} unread)
                </h3>
                <p className="text-[11px] text-slate-500">
                  In-app active · Email / SMS / Push channels ready
                </p>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleMarkAll()}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <CheckCheck className="h-3 w-3" />
                    <span>Read all</span>
                  </button>
                )}
                {canBroadcast && (
                  <button
                    type="button"
                    onClick={() => setComposing((p) => !p)}
                    className="inline-flex items-center gap-1 rounded bg-emerald-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Alert</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {composing && canBroadcast && (
              <form onSubmit={handleSendAlert} className="border-b border-slate-200 bg-slate-50 p-4 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as NotificationCategory)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([val, lbl]) => (
                      <option key={val} value={val}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <select
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="all">All Madrasa Staff</option>
                    <option value="ustad">Ustads (Teachers)</option>
                    <option value="muhasib">Muhasib (Accountants)</option>
                    <option value="muhtamim">Muhtamim Only</option>
                    <option value="katib">Katib (Office)</option>
                  </select>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Alert Title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
                <textarea
                  required
                  rows={2}
                  placeholder="Notification details..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <Send className="h-3 w-3" />
                    <span>Send Alert</span>
                  </button>
                </div>
              </form>
            )}

            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
              {visibleNotifications.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">
                  No notifications in your madrasa inbox yet.
                </p>
              ) : (
                visibleNotifications.map((item) => {
                  const isUnread = !item.readByUids.includes(fbUser.uid);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleOpenItem(item)}
                      className={`w-full text-start px-4 py-3 hover:bg-slate-50 transition-colors ${
                        isUnread ? 'bg-emerald-50/40' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                        {isUnread && (
                          <span className="text-[10px] font-bold text-amber-700">NEW</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs font-semibold text-slate-900">{item.title}</p>
                      <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">{item.message}</p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
