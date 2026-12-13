import { useState, type ReactNode } from 'react';
import { AlertCircle, Mail, RefreshCw } from 'lucide-react';
import type { DashboardSectionId } from '../../lib/profileRoutes';
import type { UserDeveloperProfile } from '../../types/store';
import DashboardHeader from './DashboardHeader';
import DashboardSidebar from './DashboardSidebar';

interface DashboardLayoutProps {
  activeSection: DashboardSectionId;
  userProfile: UserDeveloperProfile;
  userEmail: string | null;
  syncStatus: 'local' | 'syncing' | 'synced' | 'unverified' | 'error';
  syncError: string | null;
  verificationSent: boolean;
  counts: {
    apps: number;
    collections: number;
    reviews: number;
    unreadNotifications: number;
    connections: number;
  };
  headerActions?: ReactNode;
  onNavigate: (path: string) => void;
  onSignOut: () => void;
  onSendVerification: () => void;
  onRefreshAuth: () => void;
  children: ReactNode;
}

export default function DashboardLayout({
  activeSection,
  userProfile,
  userEmail,
  syncStatus,
  syncError,
  verificationSent,
  counts,
  headerActions,
  onNavigate,
  onSignOut,
  onSendVerification,
  onRefreshAuth,
  children,
}: DashboardLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 py-4 sm:py-6">
      <div className="flex min-h-[calc(100vh-140px)] rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] overflow-x-clip">
        <DashboardSidebar
          activeSection={activeSection}
          userProfile={userProfile}
          userEmail={userEmail}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileNavOpen}
          counts={counts}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          onCloseMobile={() => setMobileNavOpen(false)}
          onNavigate={onNavigate}
          onSignOut={onSignOut}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <DashboardHeader
            activeSection={activeSection}
            unreadNotifications={counts.unreadNotifications}
            libraryCount={counts.apps}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            onNavigate={onNavigate}
            actions={headerActions}
          />

          {/* Account verification / cloud sync notice banner */}
          {syncStatus === 'unverified' && (
            <div className="mx-4 sm:mx-6 mt-4 rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Mail className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900 dark:text-amber-200">
                  <p className="font-semibold">Email verification required for cloud publishing</p>
                  <p className="text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                    Verify your email to enable Firestore sync, public curator profiles, and cloud share links.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onSendVerification}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {verificationSent ? 'Email Sent' : 'Send Verification'}
                </button>
                <button
                  type="button"
                  onClick={onRefreshAuth}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Check Status
                </button>
              </div>
            </div>
          )}

          {syncStatus === 'error' && syncError && (
            <div className="mx-4 sm:mx-6 mt-4 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
              <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-semibold">Cloud sync issue</p>
                <p className="mt-0.5 break-words">{syncError}</p>
              </div>
            </div>
          )}

          {/* Main Workspace Content */}
          <main className="flex-1 min-w-0 p-4 sm:p-6">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
