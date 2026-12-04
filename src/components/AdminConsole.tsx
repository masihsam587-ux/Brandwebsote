import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  Eye,
  EyeOff,
  FileText,
  Lock,
  MessageSquare,
  Package,
  ShoppingCart,
  X,
} from 'lucide-react';
import { adminService, api, productService } from '../api';
import { queryClient } from '../api/queryClient';
import { DEFAULT_TERMS_POLICY } from '../api/seedData';
import type {
  AdminOverview,
  Category,
  FeedbackThread,
  InstallmentPlan,
  ManualDashboardEntry,
  Order,
  Product,
  TermsPolicyDocument,
  User,
} from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AdminFeedbackSection } from './admin/AdminFeedbackSection';
import { AdminManualEntriesSection } from './admin/AdminManualEntriesSection';
import { AdminNotificationsSection } from './admin/AdminNotificationsSection';
import { AdminOrdersSection } from './admin/AdminOrdersSection';
import { AdminProductsPlansSection } from './admin/AdminProductsPlansSection';
import { AdminStatsSection } from './admin/AdminStatsSection';
import { AdminTermsSection } from './admin/AdminTermsSection';
import type { AdminTab } from './admin/adminShared';
import { CALoadingOverlay, CAProcessButton } from './CALoader';
import { AdminWorkspaceSkeleton, FriendlyErrorState } from './Skeletons';

const ADMIN_INACTIVITY_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 60;

function decodeTokenExpMs(token: string): number | null {
  try {
    const part = token.split('.')[0];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const parsed = JSON.parse(atob(padded)) as { exp?: number };
    if (typeof parsed.exp === 'number') {
      return parsed.exp < 1e12 ? parsed.exp * 1000 : parsed.exp;
    }
    return null;
  } catch {
    return null;
  }
}

interface AdminConsoleProps {
  mode: 'modal' | 'page';
  active?: boolean;
  onClose?: () => void;
}

export function AdminConsole({ mode, active = true, onClose }: AdminConsoleProps) {
  const { user: authUser } = useAuth();
  const { showToast } = useToast();
  const isSupabaseMode = api.mode === 'supabase';

  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [adminEmail, setAdminEmail] = useState(authUser?.email || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authBtnStatus, setAuthBtnStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const [remainingLockoutSec, setRemainingLockoutSec] = useState(0);

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [feedback, setFeedback] = useState<FeedbackThread[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [plans, setPlans] = useState<InstallmentPlan[]>([]);
  const [manualEntries, setManualEntries] = useState<ManualDashboardEntry[]>([]);
  const [termsDoc, setTermsDoc] = useState<TermsPolicyDocument>(DEFAULT_TERMS_POLICY);

  // Notification targeting shared with Orders "Message User" shortcut
  const [notifMode, setNotifMode] = useState<'all' | 'user'>('user');
  const [targetUserId, setTargetUserId] = useState<string>('');

  const lockAdminSession = useCallback(
    (reason?: string) => {
      setAdminToken(null);
      setAuthBtnStatus('idle');
      setSelectedOrder(null);
      setOverview(null);
      setOrders([]);
      setUsers([]);
      setFeedback([]);
      setManualEntries([]);
      setDataError(null);
      setBusyLabel(null);
      setPassword('');
      setConfirmPassword('');
      queryClient.removeQueries({ queryKey: ['admin'] });
      if (reason) {
        showToast(reason, 'info');
      }
    },
    [showToast]
  );

  // Ensure <meta name="robots" content="noindex,nofollow"> while Admin view / #admin lock modal is active
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    let robots = document.head.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    const existed = Boolean(robots);
    const prevContent = robots?.getAttribute('content') || 'index,follow';
    if (!robots) {
      robots = document.createElement('meta');
      robots.setAttribute('name', 'robots');
      document.head.appendChild(robots);
    }
    robots.setAttribute('content', 'noindex,nofollow');
    return () => {
      if (!robots) return;
      if (existed) {
        robots.setAttribute('content', prevContent);
      } else {
        robots.remove();
      }
    };
  }, [active]);

  // 60-second client lockout ticker after 5 failed attempts
  useEffect(() => {
    if (!lockoutUntil) {
      setRemainingLockoutSec(0);
      return;
    }
    const tick = () => {
      const diff = Math.ceil((lockoutUntil - Date.now()) / 1000);
      if (diff <= 0) {
        setLockoutUntil(null);
        setRemainingLockoutSec(0);
        setFailedAttempts(0);
      } else {
        setRemainingLockoutSec(diff);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [lockoutUntil]);

  // 15-minute inactivity auto-lock + JWT/HMAC exp watcher
  useEffect(() => {
    if (!active || !adminToken) return;

    let inactivityTimer: number;
    const resetInactivity = () => {
      window.clearTimeout(inactivityTimer);
      inactivityTimer = window.setTimeout(() => {
        lockAdminSession('Admin auto-locked after 15 minutes of inactivity.');
      }, ADMIN_INACTIVITY_MS);
    };

    const events: (keyof WindowEventMap)[] = ['mousemove', 'keydown', 'pointerdown', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetInactivity, { passive: true }));
    resetInactivity();

    const expMs = decodeTokenExpMs(adminToken);
    const expChecker = window.setInterval(() => {
      if (expMs && Date.now() >= expMs) {
        lockAdminSession('Admin session token expired. Locked for security.');
      }
    }, 15000);

    return () => {
      window.clearTimeout(inactivityTimer);
      window.clearInterval(expChecker);
      events.forEach((ev) => window.removeEventListener(ev, resetInactivity));
    };
  }, [active, adminToken, lockAdminSession]);

  useEffect(() => {
    if (!active) return;
    setAuthError(null);
    if (authUser?.email && !adminEmail) {
      setAdminEmail(authUser.email);
    }
    if (!adminToken) {
      adminService
        .getAuthStatus()
        .then((s) => setConfigured(s.configured))
        .catch(() => setConfigured(true));
    }
  }, [active, adminToken, authUser?.email, adminEmail]);

  const loadAllAdminData = useCallback(
    async (token: string) => {
      setLoadingData(true);
      setDataError(null);
      try {
        const [ov, ords, usrs, fbs, prods, cats, pls, mans, terms] = await Promise.all([
          adminService.getOverview(token),
          adminService.listAllOrders(token),
          adminService.listAllUsers(token),
          adminService.listFeedbackThreads(token),
          adminService.listAdminProducts(token),
          productService.listCategories(),
          productService.listInstallmentPlans(),
          adminService.listManualEntries(token),
          productService.getTermsPolicy(),
        ]);
        setOverview(ov);
        setOrders(ords);
        setUsers(usrs);
        setFeedback(fbs);
        setProducts(prods);
        setCategories(cats);
        setPlans(pls);
        setManualEntries(mans);
        setTermsDoc(terms);
        setTargetUserId((prev) =>
          prev && usrs.some((u) => u.id === prev) ? prev : usrs[0]?.id || ''
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load admin workspace';
        if (/401|403|unauthori|expired|token|password/i.test(msg)) {
          showToast(msg, 'error');
          lockAdminSession();
        } else {
          setDataError(msg);
          showToast(msg, 'error');
        }
      } finally {
        setLoadingData(false);
      }
    },
    [lockAdminSession, showToast]
  );

  useEffect(() => {
    if (active && adminToken) {
      loadAllAdminData(adminToken);
    }
  }, [active, adminToken, loadAllAdminData]);

  const triggerAuthError = (msg: string) => {
    setAuthError(msg);
    setAuthBtnStatus('error');
    window.setTimeout(() => setAuthBtnStatus('idle'), 500);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authLoading || remainingLockoutSec > 0) return;
    setAuthError(null);
    setAuthBtnStatus('idle');

    if (isSupabaseMode && !adminEmail.trim() && !authUser?.email) {
      triggerAuthError('Admin email is required.');
      return;
    }
    if (!password) {
      triggerAuthError('Password is required.');
      return;
    }
    if (configured === false) {
      if (password.length < 8) {
        triggerAuthError('Initial admin password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        triggerAuthError('Passwords do not match.');
        return;
      }
    }

    setAuthLoading(true);
    try {
      const res =
        configured === false
          ? await adminService.setupInitialPassword(password)
          : await adminService.verifyAdminPassword(
              password,
              (adminEmail || authUser?.email || '').trim() || undefined
            );
      setAdminToken(res.token);
      setFailedAttempts(0);
      setLockoutUntil(null);
      setPassword('');
      setConfirmPassword('');
      setAuthBtnStatus('success');
      showToast('Admin session verified (15m auto-lock active).', 'success');
    } catch (err) {
      const nextFails = failedAttempts + 1;
      setFailedAttempts(nextFails);
      if (nextFails >= MAX_FAILED_ATTEMPTS) {
        const until = Date.now() + LOCKOUT_SECONDS * 1000;
        setLockoutUntil(until);
        setRemainingLockoutSec(LOCKOUT_SECONDS);
        triggerAuthError(
          `Too many incorrect attempts. Locked for ${LOCKOUT_SECONDS}s (server rate limits also apply).`
        );
      } else {
        const base = err instanceof Error ? err.message : 'Verification failed.';
        triggerAuthError(`${base} (${MAX_FAILED_ATTEMPTS - nextFails} attempts remaining)`);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const isModal = mode === 'modal';

  // Dedicated Full-Screen Glass Lock Screen when not yet verified
  if (!adminToken) {
    return (
      <div
        className={
          isModal
            ? 'glass-panel ca-fade-in relative w-full max-w-md overflow-hidden rounded-2xl p-6 shadow-xl sm:p-8'
            : 'glass-panel ca-fade-in relative mx-auto my-8 w-full max-w-md overflow-hidden rounded-2xl p-6 sm:p-8'
        }
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--ca-accent)]/12 font-display text-sm font-semibold text-[var(--ca-accent)]">
              CA
            </div>
            <h2 className="font-display text-2xl font-semibold text-[var(--ca-text)]">
              {configured === false ? 'Set Admin Password' : 'Admin Lock Screen'}
            </h2>
          </div>

          {isModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin lock screen"
              className="btn-press inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--ca-text-muted)] hover:bg-[var(--ca-surface-subtle)] hover:text-[var(--ca-text)]"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <p className="text-xs leading-relaxed text-[var(--ca-text-muted)]">
          {configured === false
            ? 'No ADMIN_PASSWORD env secret is set yet. Claim your initial admin password (hashed server-side).'
            : 'Enter your server-verified administrator password to unlock. Sessions auto-lock after 15 minutes of inactivity.'}
        </p>

        <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
          {authError && remainingLockoutSec === 0 && (
            <div
              role="alert"
              className="ca-shake rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400"
            >
              {authError}
            </div>
          )}

          {remainingLockoutSec > 0 && (
            <div
              role="alert"
              aria-live="polite"
              className="ca-shake rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-700 dark:text-amber-300"
            >
              Too many incorrect attempts. Locked for{' '}
              <span className="font-mono-nums font-bold">{remainingLockoutSec}s</span> (backend rate
              limits also apply).
            </div>
          )}

          {isSupabaseMode && configured !== false && (
            <div>
              <label
                htmlFor="admin-email-input"
                className="block text-xs font-medium text-[var(--ca-text-muted)]"
              >
                Admin Email
              </label>
              <input
                id="admin-email-input"
                type="email"
                required
                value={adminEmail}
                disabled={remainingLockoutSec > 0}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@example.com"
                className="mt-1 w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-3.5 py-2.5 text-sm text-[var(--ca-text)] focus:border-[var(--ca-accent)] focus:outline-none disabled:opacity-50"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="admin-password-input"
              className="block text-xs font-medium text-[var(--ca-text-muted)]"
            >
              Admin Password
            </label>
            <div className="relative mt-1">
              <input
                id="admin-password-input"
                type={showPwd ? 'text' : 'password'}
                value={password}
                disabled={remainingLockoutSec > 0}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus={isModal}
                placeholder="Enter administrator password"
                className={`w-full rounded-xl border bg-[var(--ca-surface-solid)] px-3.5 py-2.5 pr-12 text-sm text-[var(--ca-text)] focus:outline-none disabled:opacity-50 ${
                  authError
                    ? 'border-red-500/70 focus:border-red-500'
                    : 'border-[var(--ca-border)] focus:border-[var(--ca-accent)]'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                aria-label="Toggle password visibility"
                className="absolute right-0 top-1/2 inline-flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center text-[var(--ca-text-muted)] hover:text-[var(--ca-text)]"
              >
                {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {configured === false && (
            <div>
              <label
                htmlFor="admin-password-confirm"
                className="block text-xs font-medium text-[var(--ca-text-muted)]"
              >
                Confirm Admin Password
              </label>
              <input
                id="admin-password-confirm"
                type={showPwd ? 'text' : 'password'}
                value={confirmPassword}
                disabled={remainingLockoutSec > 0}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-3.5 py-2.5 text-sm text-[var(--ca-text)] focus:border-[var(--ca-accent)] focus:outline-none disabled:opacity-50"
              />
            </div>
          )}

          <CAProcessButton
            type="submit"
            loading={authLoading}
            status={authBtnStatus}
            disabled={remainingLockoutSec > 0}
            className="w-full rounded-xl bg-[var(--ca-text)] py-3 text-sm font-semibold text-[var(--ca-bg)] hover:opacity-90"
          >
            <Lock className="h-4 w-4" />
            {configured === false
              ? 'Claim Password & Unlock'
              : remainingLockoutSec > 0
              ? `Locked (${remainingLockoutSec}s)`
              : 'Unlock'}
          </CAProcessButton>

          <div className="flex items-center justify-between pt-1 text-xs">
            {isModal && onClose ? (
              <button
                type="button"
                onClick={onClose}
                className="btn-press inline-flex min-h-[44px] items-center gap-1.5 font-medium text-[var(--ca-text-muted)] hover:text-[var(--ca-text)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to site
              </button>
            ) : (
              <Link
                to="/"
                className="btn-press inline-flex min-h-[44px] items-center gap-1.5 font-medium text-[var(--ca-text-muted)] hover:text-[var(--ca-text)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to site
              </Link>
            )}
            <span className="text-[11px] text-[var(--ca-text-muted)]">Backend rate-limited</span>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div
      className={
        isModal
          ? 'glass-panel ca-fade-in flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl shadow-xl'
          : 'glass-panel ca-fade-in flex w-full flex-col overflow-hidden rounded-2xl'
      }
    >
      <CALoadingOverlay open={Boolean(busyLabel)} label={busyLabel || 'Saving changes...'} />

      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--ca-border)] px-4 py-3.5 sm:px-7 sm:py-4">
        <div className="flex min-w-0 items-center gap-2">
          <Lock className="h-4 w-4 shrink-0 text-[var(--ca-accent)]" />
          <span className="font-display truncate text-base font-semibold text-[var(--ca-text)] sm:text-xl">
            CA Admin Console
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => lockAdminSession('Admin console locked.')}
            className="btn-press inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--ca-border)] px-3 py-1.5 text-xs font-medium text-[var(--ca-text-muted)] hover:bg-[var(--ca-surface-subtle)] hover:text-[var(--ca-text)]"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock
          </button>
          {isModal && onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin panel"
              className="btn-press inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--ca-text-muted)] hover:bg-[var(--ca-surface-subtle)] hover:text-[var(--ca-text)]"
            >
              <X className="h-5 w-5" />
            </button>
          ) : (
            <Link
              to="/"
              className="btn-press inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--ca-border)] px-3 py-1.5 text-xs font-medium text-[var(--ca-text-muted)] hover:bg-[var(--ca-surface-subtle)] hover:text-[var(--ca-text)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to site
            </Link>
          )}
        </div>
      </div>

      <div className={isModal ? 'flex flex-1 flex-col overflow-hidden' : 'flex flex-col'}>
        {/* Section Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-[var(--ca-border)] px-5 py-2.5 sm:px-7">
          {(
            [
              { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
              { id: 'orders', label: `Orders (${orders.length})`, icon: ShoppingCart },
              { id: 'notifications', label: 'Notifications', icon: Bell },
              { id: 'feedback', label: `Feedback (${feedback.length})`, icon: MessageSquare },
              { id: 'products', label: 'Products & Plans', icon: Package },
              { id: 'terms', label: 'Terms & Policy', icon: FileText },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`btn-press inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                  tab === item.id
                    ? 'bg-[var(--ca-text)] text-[var(--ca-bg)]'
                    : 'text-[var(--ca-text-muted)] hover:bg-[var(--ca-surface-subtle)] hover:text-[var(--ca-text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className={isModal ? 'flex-1 overflow-y-auto p-5 sm:p-7' : 'p-5 sm:p-7'}>
          {loadingData && !overview ? (
            <AdminWorkspaceSkeleton />
          ) : dataError && !overview ? (
            <FriendlyErrorState
              title="Could not load admin workspace"
              message={dataError}
              onRetry={() => adminToken && loadAllAdminData(adminToken)}
            />
          ) : (
            <div className="ca-fade-in">
              {tab === 'dashboard' && overview && (
                <div className="space-y-6">
                  <AdminStatsSection overview={overview} />
                  <AdminManualEntriesSection
                    adminToken={adminToken}
                    manualEntries={manualEntries}
                    setManualEntries={setManualEntries}
                    onOverviewUpdate={setOverview}
                    onBusyChange={setBusyLabel}
                  />
                </div>
              )}

              {tab === 'orders' && (
                <AdminOrdersSection
                  adminToken={adminToken}
                  orders={orders}
                  setOrders={setOrders}
                  selectedOrder={selectedOrder}
                  setSelectedOrder={setSelectedOrder}
                  onOverviewUpdate={setOverview}
                  onMessageUser={(uid) => {
                    setNotifMode('user');
                    setTargetUserId(uid);
                    setSelectedOrder(null);
                    setTab('notifications');
                  }}
                />
              )}

              {tab === 'notifications' && (
                <AdminNotificationsSection
                  adminToken={adminToken}
                  users={users}
                  notifMode={notifMode}
                  setNotifMode={setNotifMode}
                  targetUserId={targetUserId}
                  setTargetUserId={setTargetUserId}
                  onBusyChange={setBusyLabel}
                />
              )}

              {tab === 'feedback' && (
                <AdminFeedbackSection
                  adminToken={adminToken}
                  feedback={feedback}
                  setFeedback={setFeedback}
                />
              )}

              {tab === 'products' && (
                <AdminProductsPlansSection
                  adminToken={adminToken}
                  products={products}
                  setProducts={setProducts}
                  categories={categories}
                  setCategories={setCategories}
                  plans={plans}
                  setPlans={setPlans}
                  onOverviewUpdate={setOverview}
                  onBusyChange={setBusyLabel}
                />
              )}

              {tab === 'terms' && (
                <AdminTermsSection
                  adminToken={adminToken}
                  termsDoc={termsDoc}
                  setTermsDoc={setTermsDoc}
                  onBusyChange={setBusyLabel}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
