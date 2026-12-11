import { Download, Eye, Lock } from 'lucide-react';
import type { AppPanel } from '../types';
import { AppLogo } from './AppLogo';

interface AppCardProps {
  app: AppPanel;
  isUnlocked: boolean;
  isDownloading: boolean;
  onViewDetails: (app: AppPanel) => void;
  onDownloadOrUnlock: (app: AppPanel) => void;
}

export function AppCard({
  app,
  isUnlocked,
  isDownloading,
  onViewDetails,
  onDownloadOrUnlock,
}: AppCardProps) {
  const canDownload = isUnlocked && app.hasApk;

  return (
    <article className="glass-surface rounded-2xl p-6 flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5 hover:border-indigo-400/30">
      <div>
        <div className="flex items-start gap-4">
          <AppLogo src={app.logoUrl} alt={`${app.name} logo`} sizeClass="w-14 h-14" />
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-lg font-semibold text-white truncate">
              {app.name}
            </h3>
            <p className="mt-1 text-xs text-slate-400 truncate tabular-nums">
              <span>{app.category}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>v{app.version}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>{app.sizeLabel}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-center gap-3">
        <button
          type="button"
          onClick={() => onViewDetails(app)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium text-slate-200 bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 transition-colors whitespace-nowrap"
        >
          <Eye className="w-3.5 h-3.5 text-slate-400" />
          <span>View Details</span>
        </button>

        {canDownload ? (
          <button
            type="button"
            disabled={isDownloading}
            onClick={() => onDownloadOrUnlock(app)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60 transition-all whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isDownloading ? 'Preparing...' : 'Download APK'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onDownloadOrUnlock(app)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/25 transition-colors whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5 text-amber-300" />
            <span>{isUnlocked && !app.hasApk ? 'Pending APK' : 'LOCKED'}</span>
          </button>
        )}
      </div>
    </article>
  );
}
