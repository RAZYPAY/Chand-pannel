import { Download, Lock, ShieldCheck, X } from 'lucide-react';
import type { AppPanel } from '../types';
import { AppLogo } from './AppLogo';

interface AppDetailsModalProps {
  app: AppPanel | null;
  isUnlocked: boolean;
  isDownloading: boolean;
  onClose: () => void;
  onDownloadOrUnlock: (app: AppPanel) => void;
}

export function AppDetailsModal({
  app,
  isUnlocked,
  isDownloading,
  onClose,
  onDownloadOrUnlock,
}: AppDetailsModalProps) {
  if (!app) return null;

  const canDownload = isUnlocked && app.hasApk;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-details-title"
    >
      <div className="glass-surface w-full max-w-xl rounded-2xl p-6 sm:p-8 shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close app details"
          className="absolute top-5 right-5 w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-4 pr-10">
          <AppLogo src={app.logoUrl} alt={`${app.name} logo`} sizeClass="w-16 h-16" />
          <div>
            <h2 id="app-details-title" className="font-display text-2xl font-bold text-white">
              {app.name}
            </h2>
            <p className="mt-1 text-sm text-slate-400 tabular-nums">
              <span>{app.category}</span>
              <span aria-hidden="true" className="mx-2">·</span>
              <span>Version {app.version}</span>
              <span aria-hidden="true" className="mx-2">·</span>
              <span>{app.sizeLabel}</span>
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Panel Overview
            </h3>
            <p className="mt-2 text-sm text-slate-200 leading-relaxed">
              {app.fullDescription}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-800/80 text-sm">
            <div>
              <span className="text-xs text-slate-400 block">Distribution Status</span>
              <span className="mt-1 inline-flex items-center gap-1.5 font-medium text-emerald-300">
                <ShieldCheck className="w-4 h-4" />
                Authorized Package
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-400 block">Total Downloads</span>
              <span className="mt-1 font-mono font-medium text-white tabular-nums block">
                {app.downloadCount.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800/80">
            {canDownload ? (
              <button
                type="button"
                disabled={isDownloading}
                onClick={() => onDownloadOrUnlock(app)}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60 transition-all"
              >
                <Download className="w-4 h-4" />
                <span>{isDownloading ? 'Generating Secure Link...' : `Download ${app.name} APK`}</span>
              </button>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl bg-slate-900/75 border border-slate-800 px-4 py-3 text-xs text-slate-300">
                  {isUnlocked
                    ? 'The administrator has not attached an APK build file to this panel yet.'
                    : 'APK downloads are locked. Unlock lifetime access to all authorized app panels for a one-time ₹199 payment.'}
                </div>
                {!isUnlocked && (
                  <button
                    type="button"
                    onClick={() => onDownloadOrUnlock(app)}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 transition-all"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Unlock All APK Downloads – ₹199</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
