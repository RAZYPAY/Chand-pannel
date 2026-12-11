import { Lock, Menu, Unlock, X } from 'lucide-react';
import { useState } from 'react';
import type { UserProfile } from '../types';

export type ActiveView = 'home' | 'dashboard' | 'admin';

interface NavbarProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView, sectionId?: string) => void;
  user: UserProfile | null;
  onUnlockClick: () => void;
}

export function Navbar({
  activeView,
  onNavigate,
  user,
  onUnlockClick,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLink = (view: ActiveView, sectionId?: string) => {
    setMobileMenuOpen(false);
    onNavigate(view, sectionId);
  };

  const isUnlocked = Boolean(user?.hasLifetimeAccess);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#060918]/85 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleLink('home')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg py-1"
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 32 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="shrink-0"
          >
            <defs>
              <linearGradient id="apMarkGrad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
                <stop stopColor="#4F46E5" />
                <stop offset="1" stopColor="#9333EA" />
              </linearGradient>
            </defs>
            <rect x="2" y="2" width="28" height="28" rx="8" fill="url(#apMarkGrad)" />
            <path
              d="M10 11.5C10 10.6716 10.6716 10 11.5 10H15V15H10V11.5ZM17 10H20.5C21.3284 10 22 10.6716 22 11.5V15H17V10ZM10 17H15V22H11.5C10.6716 22 10 21.3284 10 20.5V17ZM17 17H22V20.5C22 21.3284 21.3284 22 20.5 22H17V17Z"
              fill="#F8FAFC"
            />
          </svg>
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            CHAND PANNEL
          </span>
        </button>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
        >
          <button
            type="button"
            onClick={() => handleLink('home', 'apps-collection')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white py-1 border-b-2 ${
              activeView === 'home'
                ? 'border-indigo-500 text-white'
                : 'border-transparent'
            }`}
          >
            Explore Apps
          </button>
          <button
            type="button"
            onClick={() => handleLink('home', 'lifetime-unlock')}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-white py-1 border-b-2 border-transparent"
          >
            Pricing
          </button>
          <button
            type="button"
            onClick={() => handleLink('dashboard')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white py-1 border-b-2 ${
              activeView === 'dashboard'
                ? 'border-indigo-500 text-white'
                : 'border-transparent'
            }`}
          >
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => handleLink('admin')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white py-1 border-b-2 ${
              activeView === 'admin'
                ? 'border-purple-500 text-white'
                : 'border-transparent'
            }`}
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: Single primary action (Unlock / Unlocked) */}
        <div className="flex items-center gap-3 shrink-0">
          {isUnlocked ? (
            <button
              type="button"
              onClick={() => handleLink('dashboard')}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Unlock className="w-4 h-4" />
              <span>Unlocked</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onUnlockClick}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 transition-all shadow-sm whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Unlock ₹199</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-800 text-slate-200 hover:bg-slate-800/60"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-800/80 bg-[#070B1E]/95 backdrop-blur-xl px-4 py-4 space-y-2">
          <button
            type="button"
            onClick={() => handleLink('home', 'apps-collection')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-slate-800/60"
          >
            Explore Apps
          </button>
          <button
            type="button"
            onClick={() => handleLink('home', 'lifetime-unlock')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-slate-800/60"
          >
            Pricing (₹199 Lifetime)
          </button>
          <button
            type="button"
            onClick={() => handleLink('dashboard')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-slate-800/60"
          >
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => handleLink('admin')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-slate-800/60"
          >
            Admin Panel
          </button>
          <div className="pt-2 border-t border-slate-800">
            {isUnlocked ? (
              <button
                type="button"
                onClick={() => handleLink('dashboard')}
                className="w-full px-4 py-2.5 rounded-lg text-sm font-semibold bg-emerald-500/20 border border-emerald-400/30 text-emerald-100"
              >
                Lifetime Access Unlocked
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onUnlockClick();
                }}
                className="w-full px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600"
              >
                Unlock All – ₹199
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
