import { useEffect } from 'react';
import {
  Activity,
  Award,
  Bell,
  Bookmark,
  FolderKanban,
  GitBranch,
  LayoutDashboard,
  Lock,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import type { DashboardSectionId } from '../../lib/profileRoutes';
import { isPlainLeftClick } from '../../lib/profileRoutes';
import type { UserDeveloperProfile } from '../../types/store';
import { MemberAvatar } from '../ProfileCard';
import SpringCounterBadge from '../SpringCounterBadge';
import { DASHBOARD_SECTIONS, type DashboardSectionMeta } from './types';

interface DashboardSidebarProps {
  activeSection: DashboardSectionId;
  userProfile: UserDeveloperProfile;
  userEmail: string | null;
  collapsed: boolean;
  mobileOpen: boolean;
  counts: {
    apps: number;
    collections: number;
    reviews: number;
    unreadNotifications: number;
    connections: number;
  };
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onNavigate: (path: string) => void;
  onSignOut: () => void;
}

function SectionIcon({ id, className = 'h-4 w-4 shrink-0' }: { id: DashboardSectionId; className?: string }) {
  switch (id) {
    case 'overview':
      return <LayoutDashboard className={className} />;
    case 'profile':
      return <UserIcon className={className} />;
    case 'apps':
      return <Bookmark className={className} />;
    case 'collections':
      return <FolderKanban className={className} />;
    case 'reviews':
      return <MessageSquare className={className} />;
    case 'reputation':
      return <Award className={className} />;
    case 'notifications':
      return <Bell className={className} />;
    case 'activity':
      return <Activity className={className} />;
    case 'connections':
      return <GitBranch className={className} />;
  }
}

export default function DashboardSidebar({
  activeSection,
  userProfile,
  userEmail,
  collapsed,
  mobileOpen,
  counts,
  onToggleCollapse,
  onCloseMobile,
  onNavigate,
  onSignOut,
}: DashboardSidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
    onCloseMobile();
  };

  const getBadgeCount = (id: DashboardSectionId): number | null => {
    if (id === 'apps') return counts.apps;
    if (id === 'collections') return counts.collections;
    if (id === 'reviews') return counts.reviews;
    if (id === 'notifications') return counts.unreadNotifications;
    if (id === 'connections') return counts.connections;
    return null;
  };

  const groups: Array<{ key: DashboardSectionMeta['group']; label: string }> = [
    { key: 'workspace', label: 'Workspace' },
    { key: 'community', label: 'Community' },
    { key: 'integrations', label: 'Sync & Logs' },
  ];

  const accountName = userProfile.displayName || userEmail || 'Developer';

  const renderNavGroups = (isCompactRail: boolean) => (
    <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
      {groups.map((group) => {
        const items = DASHBOARD_SECTIONS.filter((s) => s.group === group.key);
        return (
          <div key={group.key}>
            {!isCompactRail && (
              <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {group.label}
              </div>
            )}
            <ul className="space-y-0.5">
              {items.map((item) => {
                const isActive = activeSection === item.id;
                const badge = getBadgeCount(item.id);
                const isUnreadNotif = item.id === 'notifications' && counts.unreadNotifications > 0;

                return (
                  <li key={item.id}>
                    <a
                      href={item.path}
                      onClick={(e) => handleLinkClick(e, item.path)}
                      title={isCompactRail ? item.label : undefined}
                      aria-current={isActive ? 'page' : undefined}
                      className={`group relative flex items-center gap-2.5 rounded-lg text-[13px] font-medium transition-colors min-h-[40px] ${
                        isCompactRail ? 'justify-center px-2 py-2' : 'px-2.5 py-2'
                      } ${
                        isActive
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/12 dark:text-blue-400'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                      }`}
                    >
                      <SectionIcon
                        id={item.id}
                        className={`h-4 w-4 shrink-0 ${
                          isActive
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'
                        }`}
                      />
                      {!isCompactRail && (
                        <>
                          <span className="truncate flex-1">{item.label}</span>
                          {badge !== null && (
                            <SpringCounterBadge
                              count={badge}
                              format={(n) => (n > 99 ? '99+' : String(n))}
                              className={`font-mono tabular-nums text-[11px] font-semibold ${
                                isUnreadNotif
                                  ? 'px-1.5 py-0.5 rounded bg-blue-600 text-white dark:bg-blue-500'
                                  : isActive
                                    ? 'text-blue-700 dark:text-blue-300'
                                    : 'text-slate-400 dark:text-slate-500'
                              }`}
                            />
                          )}
                        </>
                      )}
                      {isCompactRail && item.id === 'notifications' && (
                        <SpringCounterBadge
                          count={counts.unreadNotifications}
                          format={() => ''}
                          ariaLabel={`${counts.unreadNotifications} unread notifications`}
                          className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400"
                        />
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      {/* Account Preferences & Directory */}
      <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
        {!isCompactRail && (
          <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Account
          </div>
        )}
        <ul className="space-y-0.5">
          <li>
            <a
              href="/settings"
              onClick={(e) => handleLinkClick(e, '/settings')}
              title={isCompactRail ? 'Account Settings' : undefined}
              className={`flex items-center gap-2.5 rounded-lg text-[13px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white transition-colors min-h-[40px] ${
                isCompactRail ? 'justify-center px-2 py-2' : 'px-2.5 py-2'
              }`}
            >
              <Settings className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
              {!isCompactRail && <span className="truncate">Settings</span>}
            </a>
          </li>
          <li>
            <a
              href="/settings/privacy"
              onClick={(e) => handleLinkClick(e, '/settings/privacy')}
              title={isCompactRail ? 'Privacy Controls' : undefined}
              className={`flex items-center gap-2.5 rounded-lg text-[13px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white transition-colors min-h-[40px] ${
                isCompactRail ? 'justify-center px-2 py-2' : 'px-2.5 py-2'
              }`}
            >
              <Lock className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
              {!isCompactRail && <span className="truncate">Privacy Controls</span>}
            </a>
          </li>
          <li>
            <a
              href="/members"
              onClick={(e) => handleLinkClick(e, '/members')}
              title={isCompactRail ? 'Member Directory' : undefined}
              className={`flex items-center gap-2.5 rounded-lg text-[13px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white transition-colors min-h-[40px] ${
                isCompactRail ? 'justify-center px-2 py-2' : 'px-2.5 py-2'
              }`}
            >
              <Users className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
              {!isCompactRail && <span className="truncate">Members Directory</span>}
            </a>
          </li>
        </ul>
      </div>
    </div>
  );

  const renderFooter = (isCompactRail: boolean) => (
    <div className="border-t border-slate-200 dark:border-slate-800 p-2.5">
      {!isCompactRail && (
        <div className="flex items-center gap-2.5 px-2 py-2 mb-1">
          <MemberAvatar name={accountName} src={userProfile.photoUrl} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {accountName}
            </p>
            {userProfile.publicProfileSlug ? (
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                @{userProfile.publicProfileSlug}
              </p>
            ) : userEmail ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {userEmail}
              </p>
            ) : null}
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => {
          onCloseMobile();
          onSignOut();
        }}
        title={isCompactRail ? 'Sign Out' : undefined}
        className={`w-full flex items-center gap-2.5 rounded-lg text-[13px] font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 dark:text-slate-300 dark:hover:bg-rose-500/10 dark:hover:text-rose-400 transition-colors min-h-[40px] cursor-pointer ${
          isCompactRail ? 'justify-center px-2 py-2' : 'px-2.5 py-2'
        }`}
      >
        <LogOut className="h-4 w-4 shrink-0" />
        {!isCompactRail && <span>Sign Out</span>}
      </button>
    </div>
  );

  return (
    <>
      {/* Desktop Collapsible Workspace Sidebar (lg+) */}
      <aside
        aria-label="Dashboard navigation"
        className={`hidden lg:flex flex-col shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] rounded-l-xl transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-60 xl:w-64'
        }`}
      >
        <div
          className={`flex items-center h-12 border-b border-slate-200 dark:border-slate-800 px-3 ${
            collapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          {!collapsed && (
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Workspace
            </span>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="inline-flex items-center justify-center h-8 w-8 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {renderNavGroups(collapsed)}
        {renderFooter(collapsed)}
      </aside>

      {/* Mobile & Tablet Accessible Slide-Over Drawer (< lg) */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex flex-col w-[280px] max-w-[85vw] h-full bg-white dark:bg-[#121620] border-r border-slate-200 dark:border-slate-800 shadow-2xl">
            <div className="flex items-center justify-between h-14 px-4 border-b border-slate-200 dark:border-slate-800">
              <span className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Dashboard Menu
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="inline-flex items-center justify-center h-10 w-10 -mr-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {renderNavGroups(false)}
            {renderFooter(false)}
          </div>
        </div>
      )}
    </>
  );
}
