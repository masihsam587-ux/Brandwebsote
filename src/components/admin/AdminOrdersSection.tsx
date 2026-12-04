import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { Bell, MapPin, Phone, X } from 'lucide-react';
import { adminService } from '../../api';
import type { AdminOverview, Order, OrderStatus } from '../../api/types';
import { useToast } from '../../context/ToastContext';
import { calculateOrderPaidSummary, formatPKR } from '../../utils/commerce';
import { maskPhone } from '../../utils/security';

interface AdminOrdersSectionProps {
  adminToken: string;
  orders: Order[];
  setOrders: Dispatch<SetStateAction<Order[]>>;
  selectedOrder: Order | null;
  setSelectedOrder: Dispatch<SetStateAction<Order | null>>;
  onOverviewUpdate: (overview: AdminOverview) => void;
  onMessageUser: (userId: string) => void;
}

export function AdminOrdersSection({
  adminToken,
  orders,
  setOrders,
  selectedOrder,
  setSelectedOrder,
  onOverviewUpdate,
  onMessageUser,
}: AdminOrdersSectionProps) {
  const { showToast } = useToast();
  const [visibleOrdersCount, setVisibleOrdersCount] = useState(12);

  useEffect(() => {
    if (!selectedOrder || typeof window === 'undefined') return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSelectedOrder(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedOrder, setSelectedOrder]);

  const handleOrderStatus = async (orderId: string, status: OrderStatus) => {
    if (!adminToken) return;
    try {
      const updated = await adminService.updateOrderStatus(adminToken, orderId, status);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      if (selectedOrder?.id === orderId) setSelectedOrder(updated);
      const ov = await adminService.getOverview(adminToken);
      onOverviewUpdate(ov);
      showToast(
        status === 'complete' && updated.referralSellerId
          ? `Order ${orderId} completed · 10% commission credited.`
          : `Order ${orderId} updated to ${status}.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleToggleInstallment = async (
    orderId: string,
    installmentNumber: number,
    paid: boolean,
    isAdvance = false
  ) => {
    if (!adminToken) return;
    try {
      const updated = await adminService.toggleInstallmentPayment(
        adminToken,
        orderId,
        installmentNumber,
        paid,
        isAdvance
      );
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      setSelectedOrder(updated);
      showToast('Installment ledger updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update ledger', 'error');
    }
  };

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ca-text-muted)]">
          <span>Tap any order card to open full customer &amp; installment details.</span>
          <span className="font-mono-nums font-medium text-[var(--ca-text)]">
            {orders.length} {orders.length === 1 ? 'order' : 'orders'}
          </span>
        </div>

        {orders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--ca-border)] p-8 text-center text-xs text-[var(--ca-text-muted)]">
            No orders placed yet.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {orders.slice(0, visibleOrdersCount).map((ord) => (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => setSelectedOrder(ord)}
                  className={`btn-press flex w-full flex-col justify-between rounded-xl p-4 text-left transition-all ${
                    selectedOrder?.id === ord.id
                      ? 'bg-[var(--ca-surface-subtle)] ring-1 ring-[var(--ca-accent)]'
                      : 'bg-[var(--ca-surface-subtle)]/75 hover:bg-[var(--ca-surface-subtle)]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-nums text-xs font-bold text-[var(--ca-text)]">
                        {ord.id}
                      </span>
                      <span className="rounded-full bg-[var(--ca-accent)]/12 px-2.5 py-0.5 text-[11px] font-medium capitalize text-[var(--ca-accent)]">
                        {ord.status}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-[var(--ca-text)]">
                      {ord.customerName}
                    </p>
                    <p className="font-mono-nums text-xs text-[var(--ca-text-muted)]">
                      {ord.city} · {maskPhone(ord.phone)}
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
                    <span className="text-[var(--ca-text-muted)]">
                      {ord.paymentMethod === 'installments'
                        ? `Installments (${ord.planLabel})`
                        : 'Cash on Delivery'}
                      {ord.referralCode ? ` · Ref ${ord.referralCode}` : ''}
                    </span>
                    <span className="font-mono-nums font-semibold text-[var(--ca-text)]">
                      {formatPKR(ord.totalAmount)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
            {orders.length > visibleOrdersCount && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleOrdersCount((c) => c + 12)}
                  className="btn-press rounded-xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-4 py-2 text-xs font-semibold text-[var(--ca-text)] hover:bg-[var(--ca-surface-subtle)]"
                >
                  Load More Orders ({orders.length - visibleOrdersCount} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Glassmorphism Popup Modal for Selected Order Details (portaled above backdrop-filter stacking contexts) */}
      {selectedOrder &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Order details for ${selectedOrder.customerName}`}
            onClick={() => setSelectedOrder(null)}
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-3 sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="glass-panel flex max-h-[84dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl shadow-xl sm:max-h-[90dvh]"
            >
              {/* Popup Header */}
              <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-2 sm:px-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display truncate text-xl font-semibold text-[var(--ca-text)]">
                      {selectedOrder.customerName}
                    </h3>
                    <span className="rounded-full bg-[var(--ca-accent)]/15 px-2.5 py-0.5 text-[11px] font-medium capitalize text-[var(--ca-accent)]">
                      {selectedOrder.status}
                    </span>
                  </div>
                  <p className="font-mono-nums mt-0.5 text-xs text-[var(--ca-text-muted)]">
                    {selectedOrder.id} · {new Date(selectedOrder.createdAt).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  aria-label="Close order details popup"
                  className="shrink-0 rounded-xl border border-[var(--ca-border)] p-2 text-[var(--ca-text-muted)] hover:bg-[var(--ca-surface-subtle)] hover:text-[var(--ca-text)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Popup Body */}
              <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs sm:p-6">
                {/* Customer Contact & Shipping */}
                <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)]/80 p-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <p className="flex items-center gap-1.5 font-semibold text-[var(--ca-text)]">
                      <Phone className="h-3.5 w-3.5 text-[var(--ca-accent)]" />
                      Contact Details
                    </p>
                    <p className="text-[var(--ca-text-muted)]">
                      Phone:{' '}
                      <a
                        href={`tel:${selectedOrder.phone}`}
                        className="font-medium text-[var(--ca-text)] underline-offset-2 hover:underline"
                      >
                        {selectedOrder.phone}
                      </a>
                    </p>
                    <p className="text-[var(--ca-text-muted)]">
                      WhatsApp:{' '}
                      <a
                        href={`https://wa.me/${selectedOrder.whatsapp.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-[var(--ca-text)] underline-offset-2 hover:underline"
                      >
                        {selectedOrder.whatsapp}
                      </a>
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <p className="flex items-center gap-1.5 font-semibold text-[var(--ca-text)]">
                      <MapPin className="h-3.5 w-3.5 text-[var(--ca-accent)]" />
                      Delivery Destination
                    </p>
                    <p className="text-[var(--ca-text)]">{selectedOrder.address}</p>
                    <p className="text-[var(--ca-text-muted)]">
                      {selectedOrder.city} · Postal {selectedOrder.postalCode}
                    </p>
                  </div>

                  {selectedOrder.notes && (
                    <p className="border-t border-[var(--ca-border)] pt-2 text-[var(--ca-text-muted)] sm:col-span-2">
                      <strong className="text-[var(--ca-text)]">Customer Notes:</strong>{' '}
                      {selectedOrder.notes}
                    </p>
                  )}
                </div>

                {/* Referral Commission Banner */}
                {selectedOrder.referralCode && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--ca-accent)]/30 bg-[var(--ca-accent)]/10 px-4 py-3">
                    <div>
                      <p className="font-semibold text-[var(--ca-text)]">
                        Referred by Seller{' '}
                        <span className="font-mono-nums">{selectedOrder.referralCode}</span>
                      </p>
                      <p className="text-[11px] text-[var(--ca-text-muted)]">
                        10% referral commission (
                        {selectedOrder.commissionCredited
                          ? 'Credited to seller'
                          : 'Pending completion'}
                        )
                      </p>
                    </div>
                    <span className="font-mono-nums text-sm font-bold text-[var(--ca-accent)]">
                      {formatPKR(selectedOrder.commissionAmount)}
                    </span>
                  </div>
                )}

                {/* Items List */}
                <div className="rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)]/80 p-4">
                  <p className="font-semibold text-[var(--ca-text)]">Ordered Pieces</p>
                  <ul className="mt-2 space-y-2">
                    {selectedOrder.items.map((it, i) => (
                      <li key={i} className="flex items-center justify-between gap-3">
                        <span className="text-[var(--ca-text)]">
                          {it.title} × {it.quantity}{' '}
                          {it.selectedSize ? `(${it.selectedSize})` : ''}
                        </span>
                        <span className="font-mono-nums shrink-0 font-medium text-[var(--ca-text)]">
                          {formatPKR(it.unitPrice * it.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex items-center justify-between border-t border-[var(--ca-border)] pt-2.5 text-sm font-bold text-[var(--ca-text)]">
                    <span>
                      Total (
                      {selectedOrder.paymentMethod === 'installments'
                        ? selectedOrder.planLabel
                        : 'COD'}
                      )
                    </span>
                    <span className="font-mono-nums">{formatPKR(selectedOrder.totalAmount)}</span>
                  </div>
                </div>

                {/* Installment Payments Received Tracker */}
                {selectedOrder.paymentMethod === 'installments' && (
                  <div className="rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)]/80 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-[var(--ca-text)]">Installments Received</strong>
                      <span className="font-mono-nums font-semibold text-[var(--ca-text)]">
                        Paid {formatPKR(calculateOrderPaidSummary(selectedOrder).paidAmount)} /{' '}
                        {formatPKR(selectedOrder.totalAmount)}
                      </span>
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      {selectedOrder.advanceAmount > 0 && (
                        <label className="flex items-center justify-between rounded-xl bg-[var(--ca-surface-subtle)] px-3 py-2">
                          <span>Advance ({formatPKR(selectedOrder.advanceAmount)})</span>
                          <input
                            type="checkbox"
                            checked={selectedOrder.advancePaid}
                            onChange={(e) =>
                              handleToggleInstallment(
                                selectedOrder.id,
                                0,
                                e.target.checked,
                                true
                              )
                            }
                          />
                        </label>
                      )}
                      {selectedOrder.installmentSchedule.map((row) => (
                        <label
                          key={row.installmentNumber}
                          className="flex items-center justify-between rounded-xl bg-[var(--ca-surface-subtle)] px-3 py-2"
                        >
                          <span>
                            Month {row.installmentNumber} · {row.dueDate} ·{' '}
                            <span className="font-mono-nums">{formatPKR(row.amount)}</span>
                          </span>
                          <input
                            type="checkbox"
                            checked={row.paid}
                            onChange={(e) =>
                              handleToggleInstallment(
                                selectedOrder.id,
                                row.installmentNumber,
                                e.target.checked,
                                false
                              )
                            }
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* Actions Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ca-border)] pt-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleOrderStatus(selectedOrder.id, 'rejected')}
                      className="rounded-xl border border-red-500/30 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOrderStatus(selectedOrder.id, 'proceeding')}
                      className="rounded-xl border border-[var(--ca-border)] px-3 py-2 text-xs font-medium text-[var(--ca-text)] hover:bg-[var(--ca-surface-subtle)]"
                    >
                      Proceed
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOrderStatus(selectedOrder.id, 'complete')}
                      className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Complete &amp; Credit 10%
                    </button>
                  </div>

                  {selectedOrder.userId && selectedOrder.userId !== 'guest' && (
                    <button
                      type="button"
                      onClick={() => onMessageUser(selectedOrder.userId)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ca-border)] px-3 py-2 text-xs font-medium text-[var(--ca-text)] hover:bg-[var(--ca-surface-subtle)]"
                    >
                      <Bell className="h-3.5 w-3.5" />
                      Message User
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
