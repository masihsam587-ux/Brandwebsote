import { useState, type Dispatch, type SetStateAction } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { adminService } from '../../api';
import type { AdminOverview, ManualDashboardEntry } from '../../api/types';
import { useToast } from '../../context/ToastContext';
import { formatPKR } from '../../utils/commerce';
import { adminManualEntrySchema } from '../../utils/validation';
import { CAProcessButton } from '../CALoader';
import { INPUT_SOLID_SM_CLS } from './adminShared';

interface AdminManualEntriesSectionProps {
  adminToken: string;
  manualEntries: ManualDashboardEntry[];
  setManualEntries: Dispatch<SetStateAction<ManualDashboardEntry[]>>;
  onOverviewUpdate: (overview: AdminOverview) => void;
  onBusyChange: (busyLabel: string | null) => void;
}

export function AdminManualEntriesSection({
  adminToken,
  manualEntries,
  setManualEntries,
  onOverviewUpdate,
  onBusyChange,
}: AdminManualEntriesSectionProps) {
  const { showToast } = useToast();

  const [manualFormOpen, setManualFormOpen] = useState(false);
  const [manualDate, setManualDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [manualLabel, setManualLabel] = useState('');
  const [manualRevenue, setManualRevenue] = useState('');
  const [manualCogs, setManualCogs] = useState('');
  const [manualOrdersCount, setManualOrdersCount] = useState('1');
  const [manualCommission, setManualCommission] = useState('0');
  const [manualNotes, setManualNotes] = useState('');
  const [savingManual, setSavingManual] = useState(false);
  const [deletingManualId, setDeletingManualId] = useState<string | null>(null);

  const handleAddManualEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || savingManual) return;
    const parsedEntry = adminManualEntrySchema.safeParse({
      date: manualDate,
      label: manualLabel,
      revenue: manualRevenue === '' ? 0 : manualRevenue,
      costOfGoods: manualCogs === '' ? 0 : manualCogs,
      commissionAmount: manualCommission === '' ? 0 : manualCommission,
      ordersCount: manualOrdersCount === '' ? 0 : manualOrdersCount,
      notes: manualNotes.trim() || undefined,
    });
    if (!parsedEntry.success) {
      showToast(parsedEntry.error.issues[0]?.message || 'Check manual entry fields.', 'error');
      return;
    }
    setSavingManual(true);
    onBusyChange('Saving changes...');
    try {
      const created = await adminService.addManualEntry(adminToken, {
        date: parsedEntry.data.date,
        label: parsedEntry.data.label,
        revenue: parsedEntry.data.revenue,
        costOfGoods: parsedEntry.data.costOfGoods,
        commissionAmount: parsedEntry.data.commissionAmount,
        ordersCount: parsedEntry.data.ordersCount,
        notes: parsedEntry.data.notes,
      });
      setManualEntries((prev) => [created, ...prev]);
      const ov = await adminService.getOverview(adminToken);
      onOverviewUpdate(ov);
      setManualLabel('');
      setManualRevenue('');
      setManualCogs('');
      setManualOrdersCount('1');
      setManualCommission('0');
      setManualNotes('');
      setManualFormOpen(false);
      showToast('Manual dashboard entry added & charts updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add manual entry', 'error');
    } finally {
      setSavingManual(false);
      onBusyChange(null);
    }
  };

  const handleDeleteManualEntry = async (entryId: string) => {
    if (!adminToken || deletingManualId) return;
    setDeletingManualId(entryId);
    try {
      await adminService.deleteManualEntry(adminToken, entryId);
      setManualEntries((prev) => prev.filter((m) => m.id !== entryId));
      const ov = await adminService.getOverview(adminToken);
      onOverviewUpdate(ov);
      showToast('Manual entry removed.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete entry', 'error');
    } finally {
      setDeletingManualId(null);
    }
  };

  return (
    <div className="space-y-4 rounded-xl bg-[var(--ca-surface-subtle)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--ca-text)]">
            Manual Dashboard Data Entries
          </h3>
          <p className="text-xs text-[var(--ca-text-muted)]">
            Record offline store sales, COGS, and commissions so KPIs and charts reflect all
            business figures.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setManualFormOpen((v) => !v)}
          className="btn-press inline-flex items-center gap-1.5 rounded-xl bg-[var(--ca-text)] px-3.5 py-2 text-xs font-semibold text-[var(--ca-bg)]"
        >
          <Plus className="h-3.5 w-3.5" />
          {manualFormOpen ? 'Close Entry Form' : 'Add Manual Entry'}
        </button>
      </div>

      {manualFormOpen && (
        <form
          onSubmit={handleAddManualEntry}
          className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-bg)] p-4 sm:grid-cols-3"
        >
          <div>
            <label className="block text-[11px] text-[var(--ca-text-muted)]">Entry Date *</label>
            <input
              type="date"
              required
              value={manualDate}
              onChange={(e) => setManualDate(e.target.value)}
              className={`font-mono-nums ${INPUT_SOLID_SM_CLS}`}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-[var(--ca-text-muted)]">
              Batch / Sale Description *
            </label>
            <input
              type="text"
              required
              maxLength={150}
              value={manualLabel}
              onChange={(e) => setManualLabel(e.target.value)}
              placeholder="e.g. Store Walk-In Batch"
              className={INPUT_SOLID_SM_CLS}
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--ca-text-muted)]">
              Revenue (PKR) *
            </label>
            <input
              type="number"
              min={0}
              required
              value={manualRevenue}
              onChange={(e) => setManualRevenue(e.target.value)}
              placeholder="25000"
              className={`font-mono-nums ${INPUT_SOLID_SM_CLS}`}
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--ca-text-muted)]">
              Cost of Goods (PKR) *
            </label>
            <input
              type="number"
              min={0}
              required
              value={manualCogs}
              onChange={(e) => setManualCogs(e.target.value)}
              placeholder="14000"
              className={`font-mono-nums ${INPUT_SOLID_SM_CLS}`}
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--ca-text-muted)]">Orders Count</label>
            <input
              type="number"
              min={0}
              value={manualOrdersCount}
              onChange={(e) => setManualOrdersCount(e.target.value)}
              className={`font-mono-nums ${INPUT_SOLID_SM_CLS}`}
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--ca-text-muted)]">
              Commission Paid/Payable (PKR)
            </label>
            <input
              type="number"
              min={0}
              value={manualCommission}
              onChange={(e) => setManualCommission(e.target.value)}
              className={`font-mono-nums ${INPUT_SOLID_SM_CLS}`}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-[var(--ca-text-muted)]">
              Notes (optional)
            </label>
            <input
              type="text"
              maxLength={500}
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Optional batch details"
              className={INPUT_SOLID_SM_CLS}
            />
          </div>
          <div className="flex justify-end sm:col-span-3">
            <CAProcessButton
              type="submit"
              loading={savingManual}
              className="rounded-xl bg-[var(--ca-accent)] px-4 py-2 text-xs font-semibold text-[var(--ca-accent-fg)]"
            >
              Save &amp; Update Dashboard
            </CAProcessButton>
          </div>
        </form>
      )}

      {manualEntries.length === 0 ? (
        <p className="text-xs text-[var(--ca-text-muted)]">
          No manual dashboard entries recorded.
        </p>
      ) : (
        <div className="space-y-2">
          {manualEntries.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3.5 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <p className="font-semibold text-[var(--ca-text)]">
                  {entry.label}{' '}
                  <span className="font-mono-nums font-normal text-[var(--ca-text-muted)]">
                    · {entry.date} ({entry.ordersCount}{' '}
                    {entry.ordersCount === 1 ? 'order' : 'orders'})
                  </span>
                </p>
                <p className="font-mono-nums mt-0.5 text-[11px] text-[var(--ca-text-muted)]">
                  Revenue {formatPKR(entry.revenue)} · COGS {formatPKR(entry.costOfGoods)}
                  {entry.commissionAmount > 0
                    ? ` · Commission ${formatPKR(entry.commissionAmount)}`
                    : ''}
                  {entry.notes ? ` · ${entry.notes}` : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={deletingManualId === entry.id}
                onClick={() => handleDeleteManualEntry(entry.id)}
                aria-label={`Delete ${entry.label}`}
                className="rounded-lg border border-red-500/20 p-1.5 text-red-600 hover:bg-red-500/10 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
