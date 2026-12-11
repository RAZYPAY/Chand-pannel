import { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Lock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { AppPanel, DownloadHistoryItem, UserProfile } from '../types';
import { AppLogo } from './AppLogo';

interface UserDashboardProps {
  user: UserProfile | null;
  apps: AppPanel[];
  downloadHistory: DownloadHistoryItem[];
  downloadingAppId: number | null;
  onUnlockClick: () => void;
  onRefreshStatus: () => Promise<UserProfile | null>;
  onDownloadApp: (app: AppPanel) => void;
  onViewDetails: (app: AppPanel) => void;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function UserDashboard({
  user,
  apps,
  downloadHistory,
  downloadingAppId,
  onUnlockClick,
  onRefreshStatus,
  onDownloadApp,
  onViewDetails,
}: UserDashboardProps) {
  const [refreshing, setRefreshing] = useState(false);
  const isUnlocked = Boolean(user?.hasLifetimeAccess);
  const paymentStatus = user?.paymentStatus ?? 'none';

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshStatus();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-800/80">
        <div>
          <p className="text-xs font-medium text-indigo-300">Member Workspace</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            {isUnlocked ? 'Lifetime Downloads Unlocked' : 'CHAND PANNEL Downloads'}
          </h1>
        </div>

        {!isUnlocked && (
          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
            {user && (
              <button
                type="button"
                disabled={refreshing}
                onClick={handleRefresh}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? 'Checking...' : 'Refresh Status'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onUnlockClick}
              className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 transition-all whitespace-nowrap"
            >
              {paymentStatus === 'pending' ? 'View UPI QR / Check UTR' : 'Unlock All – ₹199'}
            </button>
          </div>
        )}
      </div>

      {/* Membership & Payment Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-surface-subtle rounded-2xl p-5">
          <span className="text-xs text-slate-400 block">Membership Status</span>
          <div className="mt-2 flex items-center gap-2">
            {isUnlocked ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span className="font-display text-lg font-semibold text-white">
              {isUnlocked ? 'Lifetime Member' : 'Locked'}
            </span>
          </div>
        </div>

        <div className="glass-surface-subtle rounded-2xl p-5">
          <span className="text-xs text-slate-400 block">Payment Status</span>
          <div className="mt-2 flex items-center gap-2">
            {paymentStatus === 'success' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            {paymentStatus === 'pending' && (
              <Clock className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            {paymentStatus === 'failed' && (
              <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span className="font-display text-lg font-semibold text-white capitalize">
              {paymentStatus === 'none'
                ? 'Not Paid'
                : paymentStatus === 'pending'
                  ? 'Pending Review'
                  : paymentStatus === 'success'
                    ? 'Verified'
                    : 'Rejected'}
            </span>
          </div>
        </div>

        <div className="glass-surface-subtle rounded-2xl p-5">
          <span className="text-xs text-slate-400 block">Lifetime Access</span>
          <div className="mt-2 flex items-center gap-2">
            <ShieldCheck
              className={`w-4 h-4 shrink-0 ${
                isUnlocked ? 'text-emerald-400' : 'text-slate-500'
              }`}
            />
            <span className="font-display text-lg font-semibold text-white">
              {isUnlocked ? 'Active (Unlocked)' : 'Locked'}
            </span>
          </div>
        </div>

        <div className="glass-surface-subtle rounded-2xl p-5">
          <span className="text-xs text-slate-400 block">Purchase Date</span>
          <span className="mt-2 block font-mono text-sm font-medium text-slate-200 tabular-nums">
            {formatDate(user?.purchaseDate ?? null)}
          </span>
        </div>
      </div>

      {/* Available APK Downloads */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-white">
            Available APK Downloads
          </h2>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {apps.length} Panels
          </span>
        </div>

        <div className="glass-surface rounded-2xl divide-y divide-slate-800/80">
          {apps.map((app) => {
            const canDownload = isUnlocked && app.hasApk;
            return (
              <div
                key={app.id}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <AppLogo src={app.logoUrl} alt={app.name} sizeClass="w-12 h-12" />
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold text-white truncate">
                      {app.name}
                    </h3>
                    <p className="text-xs text-slate-400 tabular-nums truncate">
                      <span>{app.category}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>v{app.version}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{app.sizeLabel}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => onViewDetails(app)}
                    className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-slate-800 transition-colors whitespace-nowrap"
                  >
                    Details
                  </button>
                  {canDownload ? (
                    <button
                      type="button"
                      disabled={downloadingAppId === app.id}
                      onClick={() => onDownloadApp(app)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60 transition-all whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {downloadingAppId === app.id ? 'Preparing...' : 'Download APK'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onUnlockClick}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-amber-200 bg-amber-500/10 border border-amber-400/25 hover:bg-amber-500/20 transition-colors whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>{isUnlocked ? 'Pending APK' : 'LOCKED'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Download History */}
      <div className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-white">
          Download History
        </h2>
        <div className="glass-surface rounded-2xl overflow-hidden">
          {downloadHistory.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No APK downloads recorded yet. Once unlocked, your verified downloads will appear here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                    <th className="py-3 px-6 font-medium">App Panel</th>
                    <th className="py-3 px-6 font-medium text-right">Downloaded At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {downloadHistory.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-900/40">
                      <td className="py-3 px-6 font-medium text-white">{item.appName}</td>
                      <td className="py-3 px-6 text-right font-mono text-xs text-slate-300 tabular-nums">
                        {formatDate(item.downloadedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
