import { useMemo, useState } from 'react';
import { ArrowLeft, Compass, Lock } from 'lucide-react';
import type { DashboardSectionId } from '../lib/profileRoutes';
import { buildDashboardPath } from '../lib/profileRoutes';
import { FollowListModal } from './FollowListModal';
import DashboardLayout from './dashboard/DashboardLayout';
import DashboardOverview from './dashboard/DashboardOverview';
import ProfileManagement from './dashboard/ProfileManagement';
import DashboardAppsSection from './dashboard/DashboardAppsSection';
import DashboardCollectionsSection from './dashboard/DashboardCollectionsSection';
import ReviewsManager from './dashboard/ReviewsManager';
import ReputationOverview from './dashboard/ReputationOverview';
import NotificationCentre from './dashboard/NotificationCentre';
import ActivityTimeline from './dashboard/ActivityTimeline';
import GitHubConnections from './dashboard/GitHubConnections';
import type { DashboardWorkspaceProps } from './dashboard/types';

export type ProfileTabId = 'profile' | 'reputation' | 'notifications' | 'activity' | 'sync';

interface ProfileViewProps extends Omit<DashboardWorkspaceProps, 'activeSection' | 'onNavigate'> {
  activeSection?: DashboardSectionId;
  initialTab?: ProfileTabId;
  onNavigate?: (path: string) => void;
}

function mapLegacyTabToSection(tab?: ProfileTabId): DashboardSectionId {
  switch (tab) {
    case 'profile':
      return 'profile';
    case 'reputation':
      return 'reputation';
    case 'notifications':
      return 'notifications';
    case 'activity':
      return 'activity';
    case 'sync':
      return 'connections';
    default:
      return 'overview';
  }
}

export default function ProfileView({
  activeSection,
  initialTab,
  user,
  githubUsername,
  userProfile,
  syncStatus,
  syncError,
  verificationSent,
  authLoading,
  items,
  collections,
  connectedOrganizations,
  starsSyncConfig,
  starsSyncing,
  starsSyncError,
  communityActivity,
  reputation,
  notifications,
  followersCount,
  followingCount,
  myFollowingList = [],
  myFollowersList = [],
  incomingFollowRequests = [],
  outgoingFollowRequests = [],
  followBusyUid = null,
  onToggleFollowMember,
  onCancelFollowRequest,
  onApproveFollowRequest,
  onDeclineFollowRequest,
  onRemoveFollower,
  onNavigate,
  onGoStorefront,
  onOpenLibraryWorkspace,
  onOpenProfileEditor,
  onOpenPrivacyCentre,
  onOpenMemberDirectory,
  onMarkNotificationRead,
  onDeleteNotification,
  onOpenAuth,
  onSignOut,
  onSendVerification,
  onRefreshAuth,
  onSaveProfile,
  onPublishPublicProfile,
  onUnpublishPublicProfile,
  onPreviewPublicProfile,
  onPreviewSharedRoute,
  onOpenSharedRepoShareId,
  onInspectRepo,
  onRemoveLibraryItem,
  onUpdateItemCuration,
  onCreateCollection,
  onUpdateCollection,
  onDeleteCollection,
  onRemoveUpvote,
  onDeleteReview,
  onConnectOrganization,
  onSyncOrganization,
  onDisconnectOrganization,
  onEnableAutoImportStars,
  onDisableAutoImportStars,
  onSyncGitHubStars,
}: ProfileViewProps) {
  const [followModalTab, setFollowModalTab] = useState<'followers' | 'following' | null>(null);
  const resolvedSection: DashboardSectionId = activeSection ?? mapLegacyTabToSection(initialTab);
  const canCloudWrite = Boolean(user && user.emailVerified);

  const handleNavigate = (path: string) => {
    if (onNavigate) {
      onNavigate(path);
      return;
    }
    if (path === '/') {
      onGoStorefront();
    } else if (path === '/settings/profile') {
      onOpenProfileEditor();
    } else if (path === '/settings/privacy') {
      onOpenPrivacyCentre();
    }
  };

  const counts = useMemo(() => {
    const reviewsCount = communityActivity.filter((a) => a.kind === 'review').length;
    const unreadNotifications =
      notifications.filter((n) => !n.read).length + incomingFollowRequests.length;
    const connectionsCount =
      connectedOrganizations.length + (starsSyncConfig.enabled ? 1 : 0);
    return {
      apps: items.length,
      collections: collections.length,
      reviews: reviewsCount,
      unreadNotifications,
      connections: connectionsCount,
    };
  }, [
    communityActivity,
    notifications,
    incomingFollowRequests.length,
    connectedOrganizations.length,
    starsSyncConfig.enabled,
    items.length,
    collections.length,
  ]);

  // Loading state while Firebase Auth hydrates
  if (authLoading) {
    return (
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-8">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 space-y-4">
          <div className="h-6 w-48 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-4 w-80 max-w-full rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 pt-2">
            {[0, 1, 2, 3].map((k) => (
              <div
                key={k}
                className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Fallback signed-out guard
  if (!user) {
    return (
      <div className="w-full max-w-xl mx-auto px-4 py-12">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-6 sm:p-8 text-center">
          <Lock className="h-8 w-8 text-slate-400 mx-auto" />
          <h1 className="mt-3 text-lg font-display font-bold text-slate-900 dark:text-white">
            Sign in to open your Developer Dashboard
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Access your saved repositories, collections, reviews, reputation, notifications, and GitHub sync settings.
          </p>
          <div className="mt-5 flex items-center justify-center flex-wrap gap-2.5">
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 min-h-[40px] rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={onGoStorefront}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Storefront
            </button>
          </div>
        </div>
      </div>
    );
  }

  const headerActions = (
    <button
      type="button"
      onClick={onGoStorefront}
      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#181E2B] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
    >
      <Compass className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
      <span className="hidden sm:inline">Storefront</span>
    </button>
  );

  return (
    <DashboardLayout
      activeSection={resolvedSection}
      userProfile={userProfile}
      userEmail={user.email ?? null}
      syncStatus={syncStatus}
      syncError={syncError}
      verificationSent={verificationSent}
      counts={counts}
      headerActions={headerActions}
      onNavigate={handleNavigate}
      onSignOut={onSignOut}
      onSendVerification={onSendVerification}
      onRefreshAuth={onRefreshAuth}
    >
      {resolvedSection === 'overview' && (
        <DashboardOverview
          user={user}
          githubUsername={githubUsername}
          userProfile={userProfile}
          syncStatus={syncStatus}
          items={items}
          collections={collections}
          connectedOrganizations={connectedOrganizations}
          starsSyncConfig={starsSyncConfig}
          starsSyncing={starsSyncing}
          starsSyncError={starsSyncError}
          communityActivity={communityActivity}
          reputation={reputation}
          notifications={notifications}
          followersCount={followersCount}
          followingCount={followingCount}
          myFollowingList={myFollowingList}
          myFollowersList={myFollowersList}
          incomingFollowRequests={incomingFollowRequests}
          outgoingFollowRequests={outgoingFollowRequests}
          followBusyUid={followBusyUid}
          onToggleFollowMember={onToggleFollowMember}
          onCancelFollowRequest={onCancelFollowRequest}
          onApproveFollowRequest={onApproveFollowRequest}
          onDeclineFollowRequest={onDeclineFollowRequest}
          onOpenFollowList={(tab) => setFollowModalTab(tab)}
          onOpenMemberDirectory={onOpenMemberDirectory}
          onNavigate={handleNavigate}
          onGoStorefront={onGoStorefront}
          onOpenLibraryWorkspace={onOpenLibraryWorkspace}
          onOpenProfileEditor={onOpenProfileEditor}
          onPreviewPublicProfile={onPreviewPublicProfile}
          onInspectRepo={onInspectRepo}
          onMarkNotificationRead={onMarkNotificationRead}
          onSyncGitHubStars={onSyncGitHubStars}
        />
      )}

      {resolvedSection === 'profile' && (
        <ProfileManagement
          user={user}
          githubUsername={githubUsername}
          userProfile={userProfile}
          canCloudWrite={canCloudWrite}
          onSaveProfile={onSaveProfile}
          onPublishPublicProfile={onPublishPublicProfile}
          onUnpublishPublicProfile={onUnpublishPublicProfile}
          onPreviewPublicProfile={onPreviewPublicProfile}
          onOpenProfileEditor={onOpenProfileEditor}
          onOpenPrivacyCentre={onOpenPrivacyCentre}
        />
      )}

      {resolvedSection === 'apps' && (
        <DashboardAppsSection
          items={items}
          collections={collections}
          onInspectRepo={onInspectRepo}
          onGoStorefront={onGoStorefront}
          onOpenLibraryWorkspace={onOpenLibraryWorkspace}
          onRemoveLibraryItem={onRemoveLibraryItem}
          onUpdateItemCuration={onUpdateItemCuration}
        />
      )}

      {resolvedSection === 'collections' && (
        <DashboardCollectionsSection
          user={user}
          githubUsername={githubUsername}
          items={items}
          collections={collections}
          onInspectRepo={onInspectRepo}
          onCreateCollection={onCreateCollection}
          onUpdateCollection={onUpdateCollection}
          onDeleteCollection={onDeleteCollection}
          onPreviewSharedRoute={onPreviewSharedRoute}
        />
      )}

      {resolvedSection === 'reviews' && (
        <ReviewsManager
          communityActivity={communityActivity}
          onInspectRepo={onInspectRepo}
          onDeleteReview={onDeleteReview}
          onGoStorefront={onGoStorefront}
        />
      )}

      {resolvedSection === 'reputation' && <ReputationOverview reputation={reputation} />}

      {resolvedSection === 'notifications' && (
        <NotificationCentre
          notifications={notifications}
          incomingFollowRequests={incomingFollowRequests}
          onApproveFollowRequest={onApproveFollowRequest}
          onDeclineFollowRequest={onDeclineFollowRequest}
          onMarkNotificationRead={onMarkNotificationRead}
          onDeleteNotification={onDeleteNotification}
          onPreviewPublicProfile={onPreviewPublicProfile}
        />
      )}

      {resolvedSection === 'activity' && (
        <ActivityTimeline
          user={user}
          canCloudWrite={canCloudWrite}
          communityActivity={communityActivity}
          onPreviewSharedRoute={onPreviewSharedRoute}
          onOpenSharedRepoShareId={onOpenSharedRepoShareId}
          onInspectRepo={onInspectRepo}
          onRemoveUpvote={onRemoveUpvote}
          onDeleteReview={onDeleteReview}
        />
      )}

      {resolvedSection === 'connections' && (
        <GitHubConnections
          githubUsername={githubUsername}
          collections={collections}
          connectedOrganizations={connectedOrganizations}
          starsSyncConfig={starsSyncConfig}
          starsSyncing={starsSyncing}
          starsSyncError={starsSyncError}
          onEnableAutoImportStars={onEnableAutoImportStars}
          onDisableAutoImportStars={onDisableAutoImportStars}
          onSyncGitHubStars={onSyncGitHubStars}
          onConnectOrganization={onConnectOrganization}
          onSyncOrganization={onSyncOrganization}
          onDisconnectOrganization={onDisconnectOrganization}
        />
      )}

      {onToggleFollowMember && (
        <FollowListModal
          isOpen={followModalTab !== null}
          initialTab={followModalTab ?? 'followers'}
          targetUid={user.uid}
          targetUsername={userProfile.publicProfileSlug || githubUsername || 'me'}
          targetDisplayName={userProfile.displayName || user.displayName || 'Developer'}
          targetAccountPrivacy={userProfile.privacy?.accountPrivacy ?? 'public'}
          followersCount={followersCount}
          followingCount={followingCount}
          currentUserUid={user.uid}
          myFollowingList={myFollowingList}
          myFollowersList={myFollowersList}
          myOutgoingRequests={outgoingFollowRequests}
          busyUid={followBusyUid}
          onClose={() => setFollowModalTab(null)}
          onOpenMemberProfile={onPreviewPublicProfile}
          onToggleFollow={onToggleFollowMember}
          onCancelFollowRequest={onCancelFollowRequest}
          onRemoveFollower={onRemoveFollower}
        />
      )}
    </DashboardLayout>
  );
}

export { buildDashboardPath };
