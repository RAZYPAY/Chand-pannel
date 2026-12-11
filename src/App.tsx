import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import { AdminPanel } from './components/AdminPanel';
import { AppCard } from './components/AppCard';
import { AppDetailsModal } from './components/AppDetailsModal';
import { Footer } from './components/Footer';
import { type ActiveView, Navbar } from './components/Navbar';
import { UpiPaymentModal } from './components/UpiPaymentModal';
import { UserDashboard } from './components/UserDashboard';
import { apiRequest, ApiError } from './lib/api';
import type {
  AppPanel,
  DownloadHistoryItem,
  UserProfile,
} from './types';

const HERO_IMAGE_PATH = '/src/assets/images/hero_panel_showcase_1796946216266.jpg';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [apps, setApps] = useState<AppPanel[]>([]);
  const [loadingApps, setLoadingApps] = useState<boolean>(true);
  const [appsError, setAppsError] = useState<string | null>(null);
  const [heroImgError, setHeroImgError] = useState(false);

  // In-memory session tokens (never persisted in localStorage/sessionStorage)
  const [userToken, setUserToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [downloadHistory, setDownloadHistory] = useState<DownloadHistoryItem[]>([]);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  // Modals & Interactive States
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selectedApp, setSelectedApp] = useState<AppPanel | null>(null);
  const [downloadingAppId, setDownloadingAppId] = useState<number | null>(null);

  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const showToast = useCallback(
    (type: 'success' | 'error' | 'info', message: string) => {
      setToast({ type, message });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(timer);
  }, [toast]);

  const fetchApps = useCallback(async () => {
    setLoadingApps(true);
    setAppsError(null);
    try {
      const data = await apiRequest<{ apps: AppPanel[]; totalApps: number }>('/api/apps');
      setApps(data.apps);
    } catch (err) {
      setAppsError(err instanceof ApiError ? err.message : 'Unable to load app panels.');
    } finally {
      setLoadingApps(false);
    }
  }, []);

  useEffect(() => {
    fetchApps();
  }, [fetchApps]);

  const refreshProfile = useCallback(
    async (tokenOverride?: string): Promise<UserProfile | null> => {
      const activeToken = tokenOverride ?? userToken;
      if (!activeToken) return null;
      try {
        const res = await apiRequest<{
          user: UserProfile;
          downloadHistory: DownloadHistoryItem[];
        }>('/api/auth/me', { token: activeToken });
        setUser(res.user);
        setDownloadHistory(res.downloadHistory);
        return res.user;
      } catch {
        return null;
      }
    },
    [userToken]
  );

  const handleUnlockFlow = () => {
    if (user?.hasLifetimeAccess) {
      setActiveView('dashboard');
      return;
    }
    setSelectedApp(null);
    setCheckoutOpen(true);
  };

  const handleNavigate = (view: ActiveView, sectionId?: string) => {
    if (sectionId === 'lifetime-unlock') {
      handleUnlockFlow();
      return;
    }
    setActiveView(view);
    if (view === 'home' && sectionId) {
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleAdminLogout = async () => {
    if (adminToken) {
      await apiRequest('/api/admin/logout', {
        method: 'POST',
        token: adminToken,
      }).catch(() => undefined);
    }
    setAdminToken(null);
    showToast('info', 'Admin session ended.');
  };

  const handleDownloadOrUnlock = async (app: AppPanel) => {
    if (!user || !userToken || !user.hasLifetimeAccess) {
      handleUnlockFlow();
      return;
    }
    if (!app.hasApk) {
      showToast('info', `${app.name} APK package is pending upload by the administrator.`);
      return;
    }

    setDownloadingAppId(app.id);
    try {
      const res = await apiRequest<{ downloadUrl: string; filename: string }>(
        `/api/apps/${app.id}/download-link`,
        {
          method: 'POST',
          token: userToken,
        }
      );

      const anchor = document.createElement('a');
      anchor.href = res.downloadUrl;
      anchor.download = res.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      showToast('success', `Downloading ${app.name} (${res.filename})...`);
      setTimeout(() => {
        refreshProfile();
        fetchApps();
      }, 600);
    } catch (err) {
      showToast(
        'error',
        err instanceof ApiError ? err.message : 'Unable to start verified download.'
      );
    } finally {
      setDownloadingAppId(null);
    }
  };

  const isUnlocked = Boolean(user?.hasLifetimeAccess);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#060918] text-slate-100 relative">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 overflow-hidden -z-10"
        >
          <div className="absolute -top-40 -left-32 w-[520px] h-[520px] rounded-full bg-indigo-700/15 blur-[120px]" />
          <div className="absolute top-32 -right-32 w-[480px] h-[480px] rounded-full bg-purple-700/15 blur-[120px]" />
        </div>

        <Navbar
          activeView={activeView}
          onNavigate={handleNavigate}
          user={user}
          onUnlockClick={handleUnlockFlow}
        />

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 max-w-sm w-full px-4 sm:px-0">
            <div
              role="status"
              className={`glass-surface rounded-xl px-4 py-3 text-xs font-medium shadow-xl flex items-center justify-between gap-3 ${
                toast.type === 'success'
                  ? 'border-emerald-500/40 text-emerald-200'
                  : toast.type === 'error'
                    ? 'border-rose-500/40 text-rose-200'
                    : 'border-indigo-500/40 text-indigo-100'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
                className="text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1">
          {activeView === 'home' && (
            <>
              {/* Compact Hero Showcase */}
              <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-2">
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                >
                  <div className="glass-surface rounded-2xl p-2 overflow-hidden relative">
                    {!heroImgError ? (
                      <img
                        src={HERO_IMAGE_PATH}
                        alt="CHAND PANNEL dark glassmorphic app marketplace preview"
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImgError(true)}
                        className="w-full h-56 sm:h-72 lg:h-80 object-cover rounded-xl"
                      />
                    ) : (
                      <div className="w-full h-56 sm:h-72 lg:h-80 rounded-xl bg-gradient-to-br from-indigo-950 via-slate-900 to-purple-950 flex flex-col items-center justify-center p-6 text-center">
                        <ShieldCheck className="w-12 h-12 text-indigo-300" />
                      </div>
                    )}
                  </div>
                </motion.div>
              </section>

              {/* App Panel Collection */}
              <section
                id="apps-collection"
                className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8"
              >
                {appsError ? (
                  <div className="glass-surface rounded-2xl p-8 text-center">
                    <p className="text-sm text-rose-200">{appsError}</p>
                    <button
                      type="button"
                      onClick={fetchApps}
                      className="mt-4 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500"
                    >
                      Retry
                    </button>
                  </div>
                ) : loadingApps ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <div
                        key={n}
                        className="glass-surface rounded-2xl p-6 h-56 animate-pulse"
                      />
                    ))}
                  </div>
                ) : apps.length === 0 ? (
                  <div className="glass-surface rounded-2xl p-10 text-center">
                    <p className="text-sm text-slate-300">
                      No published app panels are available right now.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {apps.map((app) => (
                      <AppCard
                        key={app.id}
                        app={app}
                        isUnlocked={isUnlocked}
                        isDownloading={downloadingAppId === app.id}
                        onViewDetails={(item) => setSelectedApp(item)}
                        onDownloadOrUnlock={handleDownloadOrUnlock}
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {activeView === 'dashboard' && (
            <UserDashboard
              user={user}
              apps={apps}
              downloadHistory={downloadHistory}
              downloadingAppId={downloadingAppId}
              onUnlockClick={handleUnlockFlow}
              onRefreshStatus={async () => {
                const latest = await refreshProfile();
                if (latest?.hasLifetimeAccess) {
                  showToast('success', 'Admin verified your UPI payment! Downloads unlocked.');
                } else if (latest?.paymentStatus === 'pending') {
                  showToast('info', 'Still awaiting Admin verification.');
                }
                return latest;
              }}
              onDownloadApp={handleDownloadOrUnlock}
              onViewDetails={(item) => setSelectedApp(item)}
            />
          )}

          {activeView === 'admin' && (
            <AdminPanel
              adminToken={adminToken}
              onAdminAuthenticated={(token) => {
                setAdminToken(token);
                showToast('success', 'Signed in to CHAND PANNEL Admin Console.');
              }}
              onAdminLogout={handleAdminLogout}
              onAppsChanged={fetchApps}
            />
          )}
        </main>

        <Footer />

        <AppDetailsModal
          app={selectedApp}
          isUnlocked={isUnlocked}
          isDownloading={selectedApp ? downloadingAppId === selectedApp.id : false}
          onClose={() => setSelectedApp(null)}
          onDownloadOrUnlock={handleDownloadOrUnlock}
        />

        <UpiPaymentModal
          open={checkoutOpen}
          token={userToken}
          user={user}
          onClose={() => setCheckoutOpen(false)}
          onSubmitted={(updatedUser, sessionToken, infoMessage) => {
            if (sessionToken) setUserToken(sessionToken);
            setUser(updatedUser);
            if (infoMessage) showToast('info', infoMessage);
          }}
          onVerified={(updatedUser, sessionToken, history, utrNumber) => {
            if (sessionToken) setUserToken(sessionToken);
            setUser(updatedUser);
            if (history) setDownloadHistory(history);
            setCheckoutOpen(false);
            showToast(
              'success',
              `Payment verified${utrNumber ? ` (UTR ${utrNumber})` : ''}. Lifetime APK downloads are now unlocked!`
            );
          }}
          onRefreshStatus={() => refreshProfile()}
        />
      </div>
    </MotionConfig>
  );
}
