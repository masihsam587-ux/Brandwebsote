import { useState } from 'react';
import { adminService } from '../../api';
import type { User } from '../../api/types';
import { useToast } from '../../context/ToastContext';
import { CAProcessButton } from '../CALoader';

interface AdminNotificationsSectionProps {
  adminToken: string;
  users: User[];
  notifMode: 'all' | 'user';
  setNotifMode: (mode: 'all' | 'user') => void;
  targetUserId: string;
  setTargetUserId: (id: string) => void;
  onBusyChange: (busyLabel: string | null) => void;
}

export function AdminNotificationsSection({
  adminToken,
  users,
  notifMode,
  setNotifMode,
  targetUserId,
  setTargetUserId,
  onBusyChange,
}: AdminNotificationsSectionProps) {
  const { showToast } = useToast();
  const [userSearch, setUserSearch] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');
  const [sendingNotif, setSendingNotif] = useState(false);

  const filteredUsers = users.filter(
    (u) =>
      u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.id.toLowerCase().includes(userSearch.toLowerCase()) ||
      (u.sellerCode || '').toLowerCase().includes(userSearch.toLowerCase())
  );

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || sendingNotif) return;
    if (notifMode === 'user' && !targetUserId) {
      showToast('Please select a specific user to notify.', 'error');
      return;
    }
    if (!notifTitle.trim() || !notifMsg.trim()) {
      showToast('Title and message are required.', 'error');
      return;
    }
    setSendingNotif(true);
    onBusyChange('Saving changes...');
    try {
      await adminService.sendNotification(adminToken, {
        targetUserId: notifMode === 'all' ? null : targetUserId,
        title: notifTitle,
        message: notifMsg,
      });
      setNotifTitle('');
      setNotifMsg('');
      const recipient = users.find((u) => u.id === targetUserId);
      showToast(
        notifMode === 'all'
          ? 'Broadcast sent to all users.'
          : `Private notification sent to ${recipient?.name || 'selected user'}.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Dispatch failed', 'error');
    } finally {
      setSendingNotif(false);
      onBusyChange(null);
    }
  };

  return (
    <form onSubmit={handleSendNotification} className="max-w-xl space-y-4">
      <div className="flex gap-2 rounded-xl bg-[var(--ca-surface-subtle)] p-1">
        <button
          type="button"
          onClick={() => setNotifMode('user')}
          className={`flex-1 rounded-lg py-2 text-xs font-semibold ${
            notifMode === 'user'
              ? 'bg-[var(--ca-surface-solid)] text-[var(--ca-text)] shadow-sm'
              : 'text-[var(--ca-text-muted)]'
          }`}
        >
          Specific User (Private)
        </button>
        <button
          type="button"
          onClick={() => setNotifMode('all')}
          className={`flex-1 rounded-lg py-2 text-xs font-semibold ${
            notifMode === 'all'
              ? 'bg-[var(--ca-surface-solid)] text-[var(--ca-text)] shadow-sm'
              : 'text-[var(--ca-text-muted)]'
          }`}
        >
          Broadcast to All Users
        </button>
      </div>

      {notifMode === 'user' && (
        <div className="space-y-2 rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] p-4">
          <label className="block text-xs font-medium text-[var(--ca-text-muted)]">
            Select Customer or Seller (only this account receives the message)
          </label>
          <input
            type="text"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search name, email, user ID, or CA-..."
            className="w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3 py-2 text-xs"
          />
          <div className="max-h-44 space-y-1 overflow-y-auto">
            {filteredUsers.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setTargetUserId(u.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs ${
                  targetUserId === u.id
                    ? 'bg-[var(--ca-text)] text-[var(--ca-bg)]'
                    : 'hover:bg-[var(--ca-surface-subtle)]'
                }`}
              >
                <span className="truncate font-medium">
                  {u.name} <span className="opacity-70">({u.email})</span>
                </span>
                <span className="font-mono-nums shrink-0 opacity-75">
                  {u.sellerCode ? `${u.sellerCode} · ` : ''}
                  {u.id}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div
        className={`rounded-xl border px-3.5 py-2.5 text-xs ${
          notifMode === 'all'
            ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
            : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
        }`}
      >
        {notifMode === 'all' ? (
          <span>Notice: This will broadcast to every registered user.</span>
        ) : (
          <span>
            Private Recipient:{' '}
            <strong>
              {users.find((u) => u.id === targetUserId)?.name || 'None selected'}
            </strong>
            {users.find((u) => u.id === targetUserId)?.email
              ? ` (${users.find((u) => u.id === targetUserId)?.email})`
              : ''}
          </span>
        )}
      </div>

      <div>
        <label className="block text-xs font-medium text-[var(--ca-text-muted)]">
          Notification Title
        </label>
        <input
          type="text"
          value={notifTitle}
          onChange={(e) => setNotifTitle(e.target.value)}
          placeholder="Eid Collection Dispatch Schedule"
          className="mt-1 w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-3.5 py-2.5 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-[var(--ca-text-muted)]">Message</label>
        <textarea
          rows={3}
          value={notifMsg}
          onChange={(e) => setNotifMsg(e.target.value)}
          placeholder="Write your announcement or direct update..."
          className="mt-1 w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-3.5 py-2 text-sm"
        />
      </div>

      <CAProcessButton
        type="submit"
        loading={sendingNotif}
        className="rounded-xl bg-[var(--ca-text)] px-5 py-2.5 text-sm font-semibold text-[var(--ca-bg)]"
      >
        {notifMode === 'all' ? 'Send Broadcast to All' : 'Send Private Notification'}
      </CAProcessButton>
    </form>
  );
}
