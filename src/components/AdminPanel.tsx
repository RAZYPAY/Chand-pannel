import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type {
  AdminOverview,
  AdminStatus,
  AppCategory,
  AppPanel,
  PaymentRecord,
  UserProfile,
} from '../types';
import { AppLogo } from './AppLogo';

interface AdminPanelProps {
  adminToken: string | null;
  onAdminAuthenticated: (token: string, email: string) => void;
  onAdminLogout: () => void;
  onAppsChanged: () => void;
}

type AdminTab = 'overview' | 'apps' | 'users' | 'payments';

const CATEGORIES: Exclude<AppCategory, 'All'>[] = [
  'Payment Panels',
  'Merchant Tools',
  'Payout & Utility',
  'Analytics',
];

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function AdminPanel({
  adminToken,
  onAdminAuthenticated,
  onAdminLogout,
  onAppsChanged,
}: AdminPanelProps) {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loadingData, setLoadingData] = useState(false);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [apps, setApps] = useState<AppPanel[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'success' | 'failed' | 'pending'>('all');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Add/Edit App Modal State
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<AppPanel | null>(null);
  const [appName, setAppName] = useState('');
  const [appCategory, setAppCategory] = useState<Exclude<AppCategory, 'All'>>('Payment Panels');
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [appShortDesc, setAppShortDesc] = useState('');
  const [appFullDesc, setAppFullDesc] = useState('');
  const [appPublished, setAppPublished] = useState(true);
  const [appAuthorized, setAppAuthorized] = useState(true);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [savingApp, setSavingApp] = useState(false);

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');

  // UPI Screenshot Proof Preview Modal
  const [proofModalPayment, setProofModalPayment] = useState<PaymentRecord | null>(null);
  const [proofImageUrl, setProofImageUrl] = useState<string | null>(null);
  const [loadingProof, setLoadingProof] = useState(false);
  const [verifyingPaymentId, setVerifyingPaymentId] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      if (proofImageUrl) URL.revokeObjectURL(proofImageUrl);
    };
  }, [proofImageUrl]);

  useEffect(() => {
    apiRequest<AdminStatus>('/api/admin/status')
      .then((res) => setStatus(res))
      .catch(() => setStatus({ claimed: true, envConfigured: false }));
  }, []);

  const loadOverview = async (tokenToUse: string) => {
    setLoadingData(true);
    try {
      const res = await apiRequest<{
        overview: AdminOverview;
        apps: AppPanel[];
        users: UserProfile[];
        payments: PaymentRecord[];
      }>('/api/admin/overview', { token: tokenToUse });
      setOverview(res.overview);
      setApps(res.apps);
      setUsers(res.users);
      setPayments(res.payments);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAdminLogout();
      } else {
        setActionError(err instanceof ApiError ? err.message : 'Failed to load admin data.');
      }
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (adminToken) {
      loadOverview(adminToken);
    }
  }, [adminToken]);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ token: string; adminEmail: string }>('/api/admin/setup', {
        method: 'POST',
        body: { email, password },
      });
      setStatus({ claimed: true, envConfigured: false, adminEmail: res.adminEmail });
      onAdminAuthenticated(res.token, res.adminEmail);
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Admin setup failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ token: string; adminEmail: string }>('/api/admin/login', {
        method: 'POST',
        body: { email: email || undefined, password },
      });
      onAdminAuthenticated(res.token, res.adminEmail);
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Invalid admin credentials.');
    } finally {
      setAuthLoading(false);
    }
  };

  const openCreateApp = () => {
    setEditingApp(null);
    setAppName('');
    setAppCategory('Payment Panels');
    setAppVersion('1.0.0');
    setAppShortDesc('');
    setAppFullDesc('');
    setAppPublished(true);
    setAppAuthorized(true);
    setLogoFile(null);
    setApkFile(null);
    setActionError(null);
    setAppModalOpen(true);
  };

  const openEditApp = (app: AppPanel) => {
    setEditingApp(app);
    setAppName(app.name);
    setAppCategory(app.category);
    setAppVersion(app.version);
    setAppShortDesc(app.shortDescription);
    setAppFullDesc(app.fullDescription);
    setAppPublished(app.isPublished);
    setAppAuthorized(app.isAuthorized);
    setLogoFile(null);
    setApkFile(null);
    setActionError(null);
    setAppModalOpen(true);
  };

  const handleSaveApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSavingApp(true);
    setActionError(null);
    setActionMsg(null);

    try {
      const formData = new FormData();
      formData.append('name', appName);
      formData.append('category', appCategory);
      formData.append('version', appVersion);
      formData.append('shortDescription', appShortDesc);
      formData.append('fullDescription', appFullDesc);
      formData.append('isPublished', String(appPublished));
      formData.append('isAuthorized', String(appAuthorized));
      if (logoFile) formData.append('logo', logoFile);
      if (apkFile) formData.append('apk', apkFile);

      if (editingApp) {
        await apiRequest(`/api/admin/apps/${editingApp.id}`, {
          method: 'PATCH',
          token: adminToken,
          body: formData,
          isFormData: true,
        });
        setActionMsg(`Updated "${appName}" successfully.`);
      } else {
        await apiRequest('/api/admin/apps', {
          method: 'POST',
          token: adminToken,
          body: formData,
          isFormData: true,
        });
        setActionMsg(`Added "${appName}" to the marketplace.`);
      }

      setAppModalOpen(false);
      await loadOverview(adminToken);
      onAppsChanged();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to save app.');
    } finally {
      setSavingApp(false);
    }
  };

  const handleTogglePublish = async (app: AppPanel) => {
    if (!adminToken) return;
    try {
      const formData = new FormData();
      formData.append('isPublished', String(!app.isPublished));
      await apiRequest(`/api/admin/apps/${app.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: formData,
        isFormData: true,
      });
      await loadOverview(adminToken);
      onAppsChanged();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to update publish state.');
    }
  };

  const handleDeleteApp = async (app: AppPanel) => {
    if (!adminToken) return;
    try {
      await apiRequest(`/api/admin/apps/${app.id}`, {
        method: 'DELETE',
        token: adminToken,
      });
      setActionMsg(`Deleted "${app.name}".`);
      await loadOverview(adminToken);
      onAppsChanged();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to delete app.');
    }
  };

  const handleToggleUserAccess = async (u: UserProfile) => {
    if (!adminToken) return;
    try {
      await apiRequest(`/api/admin/users/${u.id}/access`, {
        method: 'PATCH',
        token: adminToken,
        body: { hasLifetimeAccess: !u.hasLifetimeAccess },
      });
      setActionMsg(
        `Updated lifetime access for ${u.name} (${!u.hasLifetimeAccess ? 'Granted' : 'Revoked'}).`
      );
      await loadOverview(adminToken);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to update user access.');
    }
  };

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !resetTarget) return;
    try {
      await apiRequest(`/api/admin/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        token: adminToken,
        body: { newPassword: resetNewPassword },
      });
      setActionMsg(`Password reset for ${resetTarget.name}.`);
      setResetTarget(null);
      setResetNewPassword('');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to reset password.');
    }
  };

  const handleOpenProofModal = async (payment: PaymentRecord) => {
    if (!adminToken || !payment.screenshotFilename) return;
    if (proofImageUrl) {
      URL.revokeObjectURL(proofImageUrl);
      setProofImageUrl(null);
    }
    setProofModalPayment(payment);
    setLoadingProof(true);
    try {
      const res = await fetch(
        `/api/admin/screenshots/${encodeURIComponent(payment.screenshotFilename)}`,
        {
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      if (!res.ok) {
        throw new Error('Unable to load payment screenshot.');
      }
      const blob = await res.blob();
      setProofImageUrl(URL.createObjectURL(blob));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load screenshot.');
      setProofModalPayment(null);
    } finally {
      setLoadingProof(false);
    }
  };

  const closeProofModal = () => {
    setProofModalPayment(null);
    if (proofImageUrl) {
      URL.revokeObjectURL(proofImageUrl);
      setProofImageUrl(null);
    }
  };

  const handleApprovePayment = async (payment: PaymentRecord) => {
    if (!adminToken) return;
    setVerifyingPaymentId(payment.id);
    setActionError(null);
    try {
      await apiRequest(`/api/admin/payments/${payment.id}/approve`, {
        method: 'POST',
        token: adminToken,
      });
      setActionMsg(
        `Verified payment${payment.utrNumber ? ` (UTR ${payment.utrNumber})` : ''} and unlocked lifetime APK downloads.`
      );
      closeProofModal();
      await loadOverview(adminToken);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to approve payment.');
    } finally {
      setVerifyingPaymentId(null);
    }
  };

  const handleRejectPayment = async (payment: PaymentRecord) => {
    if (!adminToken) return;
    setVerifyingPaymentId(payment.id);
    setActionError(null);
    try {
      await apiRequest(`/api/admin/payments/${payment.id}/reject`, {
        method: 'POST',
        token: adminToken,
        body: { reason: 'UTR / screenshot could not be verified.' },
      });
      setActionMsg(
        `Rejected submission${payment.utrNumber ? ` (UTR ${payment.utrNumber})` : ''}. Downloads remain locked.`
      );
      closeProofModal();
      await loadOverview(adminToken);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to reject payment.');
    } finally {
      setVerifyingPaymentId(null);
    }
  };

  // Unauthenticated Admin Login or First-Run Setup
  if (!adminToken) {
    const needsFirstRunSetup = status && !status.claimed && !status.envConfigured;

    return (
      <section className="max-w-md mx-auto px-4 py-14">
        <div className="glass-surface rounded-2xl p-7">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-400/30 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-purple-300" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-white">
                {needsFirstRunSetup ? 'Claim Admin Console' : 'Admin Console Login'}
              </h1>
              <p className="text-xs text-slate-400">
                {needsFirstRunSetup
                  ? 'First-run setup: choose your administrator credentials.'
                  : 'Authorized administrators only.'}
              </p>
            </div>
          </div>

          {authError && (
            <div className="mt-4 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200">
              {authError}
            </div>
          )}

          <form
            onSubmit={needsFirstRunSetup ? handleSetup : handleLogin}
            className="mt-6 space-y-4"
          >
            {!status?.envConfigured && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Admin Email
                </label>
                <input
                  type="email"
                  required={Boolean(needsFirstRunSetup)}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@chandpannel.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {status?.envConfigured ? 'Admin Passcode' : 'Admin Password'}
              </label>
              <input
                type="password"
                required
                minLength={needsFirstRunSetup ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={needsFirstRunSetup ? 'Minimum 8 characters' : 'Enter admin password'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
              />
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60 transition-all"
            >
              {authLoading
                ? 'Authenticating...'
                : needsFirstRunSetup
                  ? 'Claim Admin Access'
                  : 'Sign In to Admin'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  const filteredPayments =
    paymentFilter === 'all'
      ? payments
      : payments.filter((p) => p.status === paymentFilter);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-800/80">
        <div>
          <p className="text-xs font-medium text-purple-300">Protected Administration</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            CHAND PANNEL Admin Console
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={openCreateApp}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 transition-all whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add New App</span>
          </button>
          <button
            type="button"
            onClick={onAdminLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-slate-800 w-fit">
        {(
          [
            { id: 'overview', label: 'Overview & Stats' },
            { id: 'apps', label: `Apps (${apps.length})` },
            { id: 'users', label: `Members (${users.length})` },
            {
              id: 'payments',
              label:
                overview && overview.pendingPayments > 0
                  ? `UPI Proofs (${overview.pendingPayments} Pending)`
                  : `UPI Proofs (${payments.length})`,
            },
          ] as { id: AdminTab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {actionMsg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between">
          <span>{actionMsg}</span>
          <button type="button" onClick={() => setActionMsg(null)} className="text-emerald-300 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {actionError && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-200 flex items-center justify-between">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="text-rose-300 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loadingData && !overview ? (
        <div className="glass-surface rounded-2xl p-10 text-center text-sm text-slate-400">
          Loading administrative metrics...
        </div>
      ) : null}

      {/* OVERVIEW TAB */}
      {tab === 'overview' && overview && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-surface-subtle rounded-2xl p-5">
              <span className="text-xs text-slate-400 block">Registered Users</span>
              <span className="mt-2 block font-mono text-2xl font-bold text-white tabular-nums">
                {overview.totalUsers}
              </span>
              <span className="mt-1 block text-xs text-emerald-300 tabular-nums">
                {overview.lifetimeUsers} Lifetime Unlocked
              </span>
            </div>
            <div className="glass-surface-subtle rounded-2xl p-5">
              <span className="text-xs text-slate-400 block">Verified Revenue</span>
              <span className="mt-2 block font-mono text-2xl font-bold text-white tabular-nums">
                ₹{overview.totalRevenueInr.toLocaleString('en-IN')}
              </span>
              <span className="mt-1 block text-xs text-slate-400 tabular-nums">
                {overview.pendingPayments} pending · {overview.successfulPayments} paid · {overview.failedPayments} rejected
              </span>
            </div>
            <div className="glass-surface-subtle rounded-2xl p-5">
              <span className="text-xs text-slate-400 block">App Panels</span>
              <span className="mt-2 block font-mono text-2xl font-bold text-white tabular-nums">
                {overview.totalApps}
              </span>
              <span className="mt-1 block text-xs text-slate-400 tabular-nums">
                {overview.publishedApps} published
              </span>
            </div>
            <div className="glass-surface-subtle rounded-2xl p-5">
              <span className="text-xs text-slate-400 block">Total APK Downloads</span>
              <span className="mt-2 block font-mono text-2xl font-bold text-white tabular-nums">
                {overview.totalDownloads}
              </span>
              <span className="mt-1 block text-xs text-slate-400">
                Server-verified streams
              </span>
            </div>
          </div>

          <div className="glass-surface rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800/80">
              <h2 className="font-display text-base font-semibold text-white">
                Download Statistics by App Panel
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                    <th className="py-3 px-6 font-medium">App Panel</th>
                    <th className="py-3 px-6 font-medium">Category</th>
                    <th className="py-3 px-6 font-medium">Status</th>
                    <th className="py-3 px-6 font-medium text-right">Downloads</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {apps.map((app) => (
                    <tr key={app.id} className="hover:bg-slate-900/40">
                      <td className="py-3 px-6 font-medium text-white flex items-center gap-3">
                        <AppLogo src={app.logoUrl} alt={app.name} sizeClass="w-8 h-8" roundedClass="rounded-lg" />
                        <span>{app.name}</span>
                      </td>
                      <td className="py-3 px-6 text-slate-300">{app.category}</td>
                      <td className="py-3 px-6 text-xs">
                        {app.isPublished ? (
                          <span className="text-emerald-300">Published</span>
                        ) : (
                          <span className="text-slate-400">Unpublished</span>
                        )}
                      </td>
                      <td className="py-3 px-6 text-right font-mono text-white tabular-nums">
                        {app.downloadCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* APPS MANAGER TAB */}
      {tab === 'apps' && (
        <div className="glass-surface rounded-2xl divide-y divide-slate-800/80">
          {apps.map((app) => (
            <div
              key={app.id}
              className="p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
            >
              <div className="flex items-start gap-4 min-w-0">
                <AppLogo src={app.logoUrl} alt={app.name} sizeClass="w-14 h-14" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-base font-semibold text-white">
                      {app.name}
                    </h3>
                    <span className="text-xs text-slate-400">
                      · {app.category} · v{app.version} · {app.sizeLabel}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300 line-clamp-2 max-w-2xl">
                    {app.shortDescription}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-400 font-mono tabular-nums">
                    APK: {app.apkOriginalName || 'None uploaded'} · {app.downloadCount} downloads ·{' '}
                    <span className={app.isPublished ? 'text-emerald-300' : 'text-amber-300'}>
                      {app.isPublished ? 'Published' : 'Hidden'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleTogglePublish(app)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 transition-colors"
                >
                  {app.isPublished ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{app.isPublished ? 'Unpublish' : 'Publish'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEditApp(app)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-indigo-200 bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/30 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit / Upload</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteApp(app)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-200 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* USERS TAB */}
      {tab === 'users' && (
        <div className="glass-surface rounded-2xl overflow-hidden">
          {users.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No registered users yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                    <th className="py-3 px-6 font-medium">User</th>
                    <th className="py-3 px-6 font-medium">Mobile</th>
                    <th className="py-3 px-6 font-medium">Membership</th>
                    <th className="py-3 px-6 font-medium">Joined</th>
                    <th className="py-3 px-6 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-900/40">
                      <td className="py-3 px-6 font-medium text-white">{u.name}</td>
                      <td className="py-3 px-6 font-mono text-xs text-slate-300 tabular-nums">
                        +91 {u.mobile}
                      </td>
                      <td className="py-3 px-6 text-xs">
                        {u.hasLifetimeAccess ? (
                          <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Lifetime Unlocked
                          </span>
                        ) : (
                          <span className="text-slate-400">Free (Locked)</span>
                        )}
                      </td>
                      <td className="py-3 px-6 font-mono text-xs text-slate-400 tabular-nums">
                        {formatDate(u.createdAt)}
                      </td>
                      <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleUserAccess(u)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-400/30 text-indigo-100 transition-colors"
                        >
                          {u.hasLifetimeAccess ? 'Revoke Access' : 'Grant Lifetime'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(u);
                            setResetNewPassword('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition-colors"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>Reset PW</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PAYMENTS / UPI VERIFICATION TAB */}
      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'pending', label: `Pending (${payments.filter((p) => p.status === 'pending').length})` },
                { key: 'success', label: 'Verified' },
                { key: 'failed', label: 'Rejected' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setPaymentFilter(item.key)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  paymentFilter === item.key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="glass-surface rounded-2xl overflow-hidden">
            {filteredPayments.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No UPI submissions match this filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                      <th className="py-3 px-5 font-medium">UTR / Reference</th>
                      <th className="py-3 px-5 font-medium">Payer / Member</th>
                      <th className="py-3 px-5 font-medium">Amount</th>
                      <th className="py-3 px-5 font-medium">Screenshot</th>
                      <th className="py-3 px-5 font-medium">Status</th>
                      <th className="py-3 px-5 font-medium">Date</th>
                      <th className="py-3 px-5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-900/40">
                        <td className="py-3 px-5">
                          <div className="font-mono text-xs font-semibold text-white">
                            {p.utrNumber || p.razorpayPaymentId || p.razorpayOrderId}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {p.razorpayOrderId}
                          </div>
                        </td>
                        <td className="py-3 px-5">
                          <div className="text-white font-medium">
                            {p.payerContact || p.userName || 'Guest Member'}
                          </div>
                          <div className="font-mono text-xs text-slate-400 tabular-nums">
                            {p.userMobile}
                          </div>
                        </td>
                        <td className="py-3 px-5 font-mono text-white tabular-nums">
                          ₹{Math.round(p.amountPaise / 100)}
                        </td>
                        <td className="py-3 px-5">
                          {p.screenshotFilename ? (
                            <button
                              type="button"
                              onClick={() => handleOpenProofModal(p)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-indigo-200 bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/30 transition-colors whitespace-nowrap"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              <span>View Screenshot</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500">—</span>
                          )}
                        </td>
                        <td className="py-3 px-5 text-xs">
                          {p.status === 'success' && (
                            <span className="inline-flex items-center gap-1 text-emerald-300 font-medium whitespace-nowrap">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Verified
                            </span>
                          )}
                          {p.status === 'failed' && (
                            <div>
                              <span className="inline-flex items-center gap-1 text-rose-300 font-medium whitespace-nowrap">
                                <XCircle className="w-3.5 h-3.5" />
                                Rejected
                              </span>
                              {p.failureReason && (
                                <p className="text-[11px] text-slate-400 mt-0.5 max-w-[200px]">
                                  {p.failureReason}
                                </p>
                              )}
                            </div>
                          )}
                          {p.status === 'pending' && (
                            <span className="inline-flex items-center gap-1 text-amber-300 font-medium whitespace-nowrap">
                              <Clock className="w-3.5 h-3.5" />
                              Pending Review
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-5 font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDate(p.verifiedAt || p.createdAt)}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          {p.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={verifyingPaymentId === p.id}
                                onClick={() => handleApprovePayment(p)}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 transition-colors"
                              >
                                Approve &amp; Unlock
                              </button>
                              <button
                                type="button"
                                disabled={verifyingPaymentId === p.id}
                                onClick={() => handleRejectPayment(p)}
                                className="px-3 py-1.5 rounded-lg text-xs font-medium text-rose-200 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 disabled:opacity-60 transition-colors"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">Reviewed</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ADD / EDIT APP MODAL */}
      {appModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-surface w-full max-w-xl rounded-2xl p-6 sm:p-7 relative max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setAppModalOpen(false)}
              aria-label="Close app form"
              className="absolute top-4 right-4 w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800/70"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 className="font-display text-xl font-bold text-white">
              {editingApp ? `Edit ${editingApp.name}` : 'Add Authorized App Panel'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Only list applications and APK builds you are authorized to distribute.
            </p>

            <form onSubmit={handleSaveApp} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    App Name
                  </label>
                  <input
                    type="text"
                    required
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    placeholder="e.g., Rush Pay"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Category
                  </label>
                  <select
                    value={appCategory}
                    onChange={(e) =>
                      setAppCategory(e.target.value as Exclude<AppCategory, 'All'>)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Version
                  </label>
                  <input
                    type="text"
                    required
                    value={appVersion}
                    onChange={(e) => setAppVersion(e.target.value)}
                    placeholder="e.g., 2.4.0"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={appPublished}
                      onChange={(e) => setAppPublished(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950 text-indigo-600"
                    />
                    <span>Published on Storefront</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Short Description
                </label>
                <input
                  type="text"
                  required
                  value={appShortDesc}
                  onChange={(e) => setAppShortDesc(e.target.value)}
                  placeholder="Concise 1–2 line summary for app cards"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Full Description
                </label>
                <textarea
                  rows={3}
                  required
                  value={appFullDesc}
                  onChange={(e) => setAppFullDesc(e.target.value)}
                  placeholder="Detailed panel capabilities and release notes"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Upload App Logo (PNG/JPG/WebP)
                  </label>
                  <label className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-dashed border-slate-700 hover:border-indigo-500 text-xs text-slate-300 cursor-pointer">
                    <Upload className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span className="truncate">
                      {logoFile ? logoFile.name : 'Choose logo image...'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Upload Authorized APK (.apk)
                  </label>
                  <label className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-dashed border-slate-700 hover:border-purple-500 text-xs text-slate-300 cursor-pointer">
                    <Upload className="w-4 h-4 text-purple-400 shrink-0" />
                    <span className="truncate">
                      {apkFile
                        ? apkFile.name
                        : editingApp?.apkOriginalName || 'Choose .apk build...'}
                    </span>
                    <input
                      type="file"
                      accept=".apk"
                      onChange={(e) => setApkFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <label className="flex items-start gap-2.5 rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={appAuthorized}
                  onChange={(e) => setAppAuthorized(e.target.checked)}
                  className="mt-0.5 rounded border-slate-700 bg-slate-950 text-indigo-600"
                />
                <span>
                  I confirm that the website owner is authorized to distribute this application and APK file.
                </span>
              </label>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setAppModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingApp}
                  className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60"
                >
                  {savingApp ? 'Saving...' : editingApp ? 'Save Changes' : 'Create App'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RESET USER PASSWORD MODAL */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-surface w-full max-w-sm rounded-2xl p-6 relative">
            <h3 className="font-display text-lg font-bold text-white">
              Reset Password for {resetTarget.name}
            </h3>
            <p className="mt-1 text-xs text-slate-400 font-mono">+91 {resetTarget.mobile}</p>
            <form onSubmit={handleResetUserPassword} className="mt-4 space-y-4">
              <input
                type="password"
                required
                minLength={6}
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                placeholder="New password (min 6 chars)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3.5 py-2 rounded-xl text-xs text-slate-300 bg-slate-900 border border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPI PAYMENT SCREENSHOT PROOF MODAL */}
      {proofModalPayment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-surface w-full max-w-lg rounded-2xl p-6 relative max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={closeProofModal}
              aria-label="Close screenshot preview"
              className="absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800/70"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="font-display text-lg font-bold text-white pr-8">
              UPI Payment Proof
            </h3>
            <p className="mt-1 text-xs text-slate-400 font-mono">
              {proofModalPayment.utrNumber
                ? `UTR: ${proofModalPayment.utrNumber}`
                : proofModalPayment.razorpayOrderId}
              {proofModalPayment.payerContact ? ` · ${proofModalPayment.payerContact}` : ''}
            </p>

            <div className="mt-4 rounded-xl bg-slate-950 border border-slate-800 p-3 flex items-center justify-center min-h-[240px]">
              {loadingProof ? (
                <span className="text-xs text-slate-400">Loading screenshot...</span>
              ) : proofImageUrl ? (
                <img
                  src={proofImageUrl}
                  alt="Submitted UPI payment screenshot"
                  className="max-h-[420px] w-auto rounded-lg object-contain"
                />
              ) : (
                <span className="text-xs text-rose-300">Unable to display image.</span>
              )}
            </div>

            {proofModalPayment.status === 'pending' && (
              <div className="mt-5 flex flex-wrap justify-end gap-3">
                <button
                  type="button"
                  disabled={verifyingPaymentId === proofModalPayment.id}
                  onClick={() => handleRejectPayment(proofModalPayment)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-rose-200 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 disabled:opacity-60"
                >
                  Reject Proof
                </button>
                <button
                  type="button"
                  disabled={verifyingPaymentId === proofModalPayment.id}
                  onClick={() => handleApprovePayment(proofModalPayment)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60"
                >
                  Approve &amp; Unlock
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
