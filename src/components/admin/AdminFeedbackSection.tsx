import { useState, type Dispatch, type SetStateAction } from 'react';
import { Search, UserCheck } from 'lucide-react';
import { adminService } from '../../api';
import type { FeedbackThread } from '../../api/types';
import { useToast } from '../../context/ToastContext';
import { CAProcessButton } from '../CALoader';

interface AdminFeedbackSectionProps {
  adminToken: string;
  feedback: FeedbackThread[];
  setFeedback: Dispatch<SetStateAction<FeedbackThread[]>>;
}

export function AdminFeedbackSection({
  adminToken,
  feedback,
  setFeedback,
}: AdminFeedbackSectionProps) {
  const { showToast } = useToast();
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [feedbackSearch, setFeedbackSearch] = useState('');
  const [feedbackUserFilter, setFeedbackUserFilter] = useState<string>('all');
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState<'all' | 'open' | 'replied'>(
    'all'
  );
  const [replyingFeedbackId, setReplyingFeedbackId] = useState<string | null>(null);

  const uniqueSenders = Array.from(
    new Map(
      feedback.map((t) => [t.userId, { id: t.userId, name: t.userName, email: t.userEmail }])
    ).values()
  );

  const filteredThreads = feedback.filter((t) => {
    if (feedbackUserFilter !== 'all' && t.userId !== feedbackUserFilter) return false;
    if (feedbackStatusFilter !== 'all' && t.status !== feedbackStatusFilter) return false;
    const q = feedbackSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      t.userName.toLowerCase().includes(q) ||
      t.userEmail.toLowerCase().includes(q) ||
      t.userId.toLowerCase().includes(q) ||
      t.subject.toLowerCase().includes(q)
    );
  });

  const handleFeedbackReply = async (threadId: string) => {
    if (!adminToken || replyingFeedbackId) return;
    const text = (replyMap[threadId] || '').trim();
    if (!text) return;
    const targetThread = feedback.find((t) => t.id === threadId);
    setReplyingFeedbackId(threadId);
    try {
      const updated = await adminService.replyFeedbackThread(adminToken, threadId, text);
      setFeedback((prev) => prev.map((t) => (t.id === threadId ? updated : t)));
      setReplyMap((prev) => ({ ...prev, [threadId]: '' }));
      showToast(
        `Private reply sent to ${targetThread?.userName || 'customer'} only.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to reply', 'error');
    } finally {
      setReplyingFeedbackId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Specific User Filter & Search Controls */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] p-4 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ca-text-muted)]" />
          <input
            type="text"
            value={feedbackSearch}
            onChange={(e) => setFeedbackSearch(e.target.value)}
            placeholder="Search user name, email, or subject..."
            aria-label="Search feedback by user or subject"
            className="w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] py-2 pl-8 pr-3 text-xs"
          />
        </div>

        <select
          aria-label="Filter feedback by specific user"
          value={feedbackUserFilter}
          onChange={(e) => setFeedbackUserFilter(e.target.value)}
          className="w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3 py-2 text-xs"
        >
          <option value="all">All Users Who Sent Feedback ({uniqueSenders.length})</option>
          {uniqueSenders.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.email})
            </option>
          ))}
        </select>

        <div className="flex gap-1 rounded-xl bg-[var(--ca-surface-subtle)] p-1 text-xs">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'open', label: 'Needs Reply' },
              { id: 'replied', label: 'Replied' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setFeedbackStatusFilter(st.id)}
              className={`flex-1 rounded-lg py-1.5 font-medium ${
                feedbackStatusFilter === st.id
                  ? 'bg-[var(--ca-surface-solid)] text-[var(--ca-text)] shadow-sm'
                  : 'text-[var(--ca-text-muted)]'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {filteredThreads.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--ca-border)] p-8 text-center text-sm text-[var(--ca-text-muted)]">
          No customer feedback threads match this filter.
        </p>
      ) : (
        filteredThreads.map((thread) => (
          <div
            key={thread.id}
            className="space-y-3 rounded-xl bg-[var(--ca-surface-subtle)] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <div>
                <p className="text-sm font-semibold text-[var(--ca-text)]">{thread.subject}</p>
                <p className="mt-0.5 text-xs text-[var(--ca-text-muted)]">
                  From: <strong className="text-[var(--ca-text)]">{thread.userName}</strong> (
                  {thread.userEmail}) · <span className="font-mono-nums">{thread.userId}</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${
                    thread.status === 'open'
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {thread.status === 'open' ? 'Needs reply' : thread.status}
                </span>
                {feedbackUserFilter !== thread.userId && (
                  <button
                    type="button"
                    onClick={() => setFeedbackUserFilter(thread.userId)}
                    className="rounded-lg border border-[var(--ca-border)] px-2 py-1 text-[11px] font-medium text-[var(--ca-text-muted)] hover:text-[var(--ca-text)]"
                  >
                    Focus User
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2">
              {thread.messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl px-3.5 py-2.5 text-xs ${
                    m.senderRole === 'admin'
                      ? 'bg-[var(--ca-accent)]/12 text-[var(--ca-text)]'
                      : 'bg-[var(--ca-surface-subtle)] text-[var(--ca-text)]'
                  }`}
                >
                  <span className="font-semibold">{m.senderName}: </span>
                  <span>{m.body}</span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 rounded-xl bg-[var(--ca-surface-subtle)]/70 p-2.5">
              <p className="flex items-start gap-1.5 text-[11px] font-medium leading-relaxed text-[var(--ca-text-muted)]">
                <UserCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Replying privately to{' '}
                  <strong className="text-[var(--ca-text)]">{thread.userName}</strong> (
                  {thread.userEmail}) only
                </span>
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={replyMap[thread.id] || ''}
                  onChange={(e) =>
                    setReplyMap((prev) => ({ ...prev, [thread.id]: e.target.value }))
                  }
                  placeholder={`Write private reply to ${thread.userName}...`}
                  className="flex-1 rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3 py-2 text-xs"
                />
                <CAProcessButton
                  type="button"
                  loading={replyingFeedbackId === thread.id}
                  onClick={() => handleFeedbackReply(thread.id)}
                  className="rounded-xl bg-[var(--ca-text)] px-4 py-2 text-xs font-semibold text-[var(--ca-bg)]"
                >
                  Reply to {thread.userName.split(' ')[0]}
                </CAProcessButton>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
