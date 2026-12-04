import { useMemo, useState } from 'react';
import {
  FolderKanban,
  FolderPlus,
  Globe,
  Lock,
  Pencil,
  Share2,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CollectionColor, LibraryCollection, LibraryItem } from '../../types/store';
import type { ActiveShareRoute } from '../../lib/libraryShare';
import { formatCompactNumber, formatRelativeDate } from '../../lib/githubApi';
import ShareLibraryModal from '../ShareLibraryModal';
import { COLLECTION_COLOR_STYLES } from './types';

const COLOR_OPTIONS: CollectionColor[] = ['blue', 'emerald', 'amber', 'violet', 'rose', 'slate'];

interface DashboardCollectionsSectionProps {
  user: User | null;
  githubUsername: string | null;
  items: LibraryItem[];
  collections: LibraryCollection[];
  onInspectRepo: (owner: string, repo: string) => void;
  onCreateCollection?: (
    name: string,
    color: CollectionColor,
    description?: string,
    isPublic?: boolean
  ) => void;
  onUpdateCollection?: (
    id: string,
    name: string,
    color: CollectionColor,
    description?: string,
    isPublic?: boolean
  ) => void;
  onDeleteCollection?: (id: string) => void;
  onPreviewSharedRoute: (route: ActiveShareRoute, url: string) => void;
}

export default function DashboardCollectionsSection({
  user,
  githubUsername,
  items,
  collections,
  onInspectRepo,
  onCreateCollection,
  onUpdateCollection,
  onDeleteCollection,
  onPreviewSharedRoute,
}: DashboardCollectionsSectionProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<CollectionColor>('blue');
  const [isPublic, setIsPublic] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sharingCollection, setSharingCollection] = useState<LibraryCollection | null>(null);

  const itemsByCollection = useMemo(() => {
    const map = new Map<string, LibraryItem[]>();
    for (const item of items) {
      if (!item.collectionId) continue;
      const list = map.get(item.collectionId) ?? [];
      list.push(item);
      map.set(item.collectionId, list);
    }
    return map;
  }, [items]);

  const openCreateForm = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setColor('blue');
    setIsPublic(true);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (col: LibraryCollection) => {
    setEditingId(col.id);
    setName(col.name);
    setDescription(col.description ?? '');
    setColor(col.color);
    setIsPublic(Boolean(col.isPublic));
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Collection name is required.');
      return;
    }
    if (editingId && onUpdateCollection) {
      onUpdateCollection(editingId, cleanName, color, description.trim() || undefined, isPublic);
    } else if (onCreateCollection) {
      onCreateCollection(cleanName, color, description.trim() || undefined, isPublic);
    }
    setFormOpen(false);
    setEditingId(null);
  };

  const shareModalItems = sharingCollection
    ? itemsByCollection.get(sharingCollection.id) ?? []
    : [];

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
          {collections.length} {collections.length === 1 ? 'collection' : 'collections'} ·{' '}
          {collections.filter((c) => c.isPublic).length} public
        </div>
        {onCreateCollection && (
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>New Collection</span>
          </button>
        )}
      </div>

      {/* Create / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-blue-200 dark:border-blue-800/70 bg-white dark:bg-[#121620] p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              {editingId ? 'Edit Collection' : 'Create Collection'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              aria-label="Close form"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="dash-col-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Collection Name *
              </label>
              <input
                id="dash-col-name"
                type="text"
                maxLength={50}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Self-Hosted Stack"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Color Marker
              </label>
              <div className="flex items-center gap-2 py-1.5">
                {COLOR_OPTIONS.map((c) => {
                  const meta = COLLECTION_COLOR_STYLES[c];
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      title={meta.label}
                      aria-label={`Select ${meta.label}`}
                      className={`h-7 w-7 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
                        color === c
                          ? 'border-slate-900 dark:border-white scale-110'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                    >
                      <span className={`h-4 w-4 rounded-full ${meta.dot}`} />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="dash-col-desc"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Description
            </label>
            <input
              id="dash-col-desc"
              type="text"
              maxLength={160}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of what this collection curates"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D111A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
            />
            <span>Visible on my public curator profile</span>
          </label>

          {formError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{formError}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
            >
              {editingId ? 'Save Changes' : 'Create Collection'}
            </button>
          </div>
        </form>
      )}

      {/* Collections Grid */}
      {collections.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-8 text-center">
          <FolderKanban className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="mt-3 text-sm font-display font-semibold text-slate-900 dark:text-white">
            No collections yet
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Create collections to group saved software by language, environment, or project and share them with teammates.
          </p>
          {onCreateCollection && (
            <button
              type="button"
              onClick={openCreateForm}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Create First Collection
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {collections.map((col) => {
            const colItems = itemsByCollection.get(col.id) ?? [];
            const style = COLLECTION_COLOR_STYLES[col.color] ?? COLLECTION_COLOR_STYLES.blue;

            return (
              <article
                key={col.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-4 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className={`h-3 w-3 rounded-full mt-1 shrink-0 ${style.dot}`} />
                      <div className="min-w-0">
                        <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white truncate">
                          {col.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 font-mono tabular-nums">
                          <span>
                            {colItems.length} {colItems.length === 1 ? 'repo' : 'repos'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-sans">
                            {col.isPublic ? (
                              <>
                                <Globe className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                Public
                              </>
                            ) : (
                              <>
                                <Lock className="h-3 w-3 text-slate-400" />
                                Private
                              </>
                            )}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Updated {formatRelativeDate(col.updatedAt)}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSharingCollection(col)}
                        disabled={colItems.length === 0}
                        title="Share collection"
                        aria-label={`Share ${col.name}`}
                        className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </button>
                      {onUpdateCollection && (
                        <button
                          type="button"
                          onClick={() => openEditForm(col)}
                          title="Edit collection"
                          aria-label={`Edit ${col.name}`}
                          className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {onDeleteCollection && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(col.id)}
                          title="Delete collection"
                          aria-label={`Delete ${col.name}`}
                          className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {col.description && (
                    <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400">
                      {col.description}
                    </p>
                  )}

                  {/* Repo Preview List */}
                  {colItems.length > 0 ? (
                    <ul className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
                      {colItems.slice(0, 4).map((repo) => (
                        <li
                          key={repo.fullName}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => onInspectRepo(repo.owner, repo.repo)}
                            className="font-mono text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-400 truncate text-left cursor-pointer"
                          >
                            {repo.fullName}
                          </button>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                            <Star className="h-3 w-3 text-amber-500" />
                            {formatCompactNumber(repo.stars)}
                          </span>
                        </li>
                      ))}
                      {colItems.length > 4 && (
                        <li className="text-[11px] font-mono text-slate-400">
                          +{colItems.length - 4} more repositories
                        </li>
                      )}
                    </ul>
                  ) : (
                    <p className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-400 dark:text-slate-500">
                      No repositories assigned yet. Assign saved apps from the Saved Software tab.
                    </p>
                  )}
                </div>

                {confirmDeleteId === col.id && onDeleteCollection && (
                  <div className="pt-3 border-t border-rose-200 dark:border-rose-900/60 flex items-center justify-between gap-2 text-xs">
                    <span className="text-rose-700 dark:text-rose-300">
                      Delete collection? Saved repos remain in your library.
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteCollection(col.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Share Collection Modal */}
      {sharingCollection && (
        <ShareLibraryModal
          open={Boolean(sharingCollection)}
          items={shareModalItems}
          activeCollection={sharingCollection}
          scopeLabel={sharingCollection.name}
          user={user}
          githubUsername={githubUsername}
          onClose={() => setSharingCollection(null)}
          onPreviewSharedRoute={onPreviewSharedRoute}
        />
      )}
    </div>
  );
}
