import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HeroBanner } from '../components/HeroBanner';
import { RankingGallery } from '../components/RankingGallery';
import { ViewToolbar } from '../components/ViewToolbar';
import { useAuth } from '../hooks/useAuth';
import { useDramaStore } from '../hooks/useDramaStore';
import { useTheme } from '../hooks/useTheme';
import type { Drama, ViewConfig } from '../lib/types';
import {
  countActiveFilterRules,
  filterDramas,
  searchDramas,
  sortDramas,
} from '../lib/viewEngine';
import { getAndroidBridge } from '../platform/tauri';

const AddPropertyModal = lazy(() =>
  import('../components/AddPropertyModal').then((m) => ({ default: m.AddPropertyModal }))
);
const DataTransferModal = lazy(() =>
  import('../components/DataTransferModal').then((m) => ({ default: m.DataTransferModal }))
);
const DramaPreviewDrawer = lazy(() =>
  import('../components/DramaPreviewDrawer').then((m) => ({ default: m.DramaPreviewDrawer }))
);
const ManageOptionsModal = lazy(() =>
  import('../components/ManageOptionsModal').then((m) => ({ default: m.ManageOptionsModal }))
);
const WatchOrderTable = lazy(() =>
  import('../components/WatchOrderTable').then((m) => ({ default: m.WatchOrderTable }))
);

export function HomePage() {
  const navigate = useNavigate();
  const { isOwner, canEdit, editorialMode, setEditorialMode, user, signOut } = useAuth();
  const {
    dramas,
    options,
    properties,
    views,
    banner,
    loading,
    offlineFallback,
    pendingSyncCount,
    syncingPending,
    error,
    optionsMap,
    optionsByProperty,
    propertyMap,
    rankNumberMap,
    syncPendingEdits,
    createDrama,
    updateDrama,
    deleteDrama,
    reorderDramaRank,
    updateViewConfig,
    createView,
    renameView,
    duplicateView,
    deleteView,
    updateBanner,
    addOption,
    renameOption,
    recolorOption,
    reorderOptions,
    deleteOption,
    addProperty,
    renameProperty,
    deleteProperty,
    reorderProperties,
    applyNotionImport,
    restoreBackup,
  } = useDramaStore();

  const { palette, setPalette } = useTheme();

  const [selectedViewId, setSelectedViewId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDramaId, setSelectedDramaId] = useState<string | null>(null);
  const [manageOptionsProp, setManageOptionsProp] = useState<string | null>(null);
  const [addPropertyOpen, setAddPropertyOpen] = useState(false);
  const [dataModalOpen, setDataModalOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toolbarPinned, setToolbarPinned] = useState(false);
  const toolbarSentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const checkPinned = () => {
      const el = toolbarSentinelRef.current;
      if (!el) return;
      const rawTop = getComputedStyle(document.documentElement)
        .getPropertyValue('--safe-top')
        .trim();
      const safeTop = Number.parseFloat(rawTop) || 0;
      const pinned = el.getBoundingClientRect().top <= safeTop + 2;
      setToolbarPinned((prev) => (prev === pinned ? prev : pinned));
    };
    checkPinned();
    window.addEventListener('scroll', checkPinned, { passive: true });
    window.addEventListener('resize', checkPinned, { passive: true });
    return () => {
      window.removeEventListener('scroll', checkPinned);
      window.removeEventListener('resize', checkPinned);
    };
  }, []);

  useEffect(() => {
    getAndroidBridge()?.setSystemBarLight?.(palette === 'matcha' && toolbarPinned);
    return () => {
      getAndroidBridge()?.setSystemBarLight?.(palette === 'matcha');
    };
  }, [palette, toolbarPinned]);

  useEffect(() => {
    function onCloseOverlay(e: Event) {
      if (manageOptionsProp) {
        e.preventDefault();
        setManageOptionsProp(null);
      } else if (addPropertyOpen) {
        e.preventDefault();
        setAddPropertyOpen(false);
      } else if (dataModalOpen) {
        e.preventDefault();
        setDataModalOpen(false);
      } else if (selectedDramaId) {
        e.preventDefault();
        setSelectedDramaId(null);
      }
    }
    window.addEventListener('drama-close-overlay', onCloseOverlay);
    return () => window.removeEventListener('drama-close-overlay', onCloseOverlay);
  }, [manageOptionsProp, addPropertyOpen, dataModalOpen, selectedDramaId]);

  const activeView = useMemo(
    () =>
      views.find((v) => v.id === selectedViewId) ||
      views.find((v) => v.is_default) ||
      views[0] ||
      null,
    [views, selectedViewId]
  );

  const activeDramas = useMemo(() => {
    const searched = searchDramas(dramas, searchQuery);
    const filtered = filterDramas(searched, activeView?.config?.filters, propertyMap);
    const defaultSorts =
      activeView?.layout === 'table'
        ? [{ property: 'watchOrder', direction: 'asc' as const }]
        : [{ property: 'rank_position', direction: 'asc' as const }];
    const sorts = activeView?.config?.sorts?.length ? activeView.config.sorts : defaultSorts;
    return sortDramas(filtered, sorts);
  }, [dramas, searchQuery, activeView, propertyMap]);

  const finishedCount = useMemo(
    () => dramas.filter((d) => d.watch_status === 'Finished').length,
    [dramas]
  );
  const watchlistCount = useMemo(
    () => dramas.filter((d) => d.watch_status !== 'Finished').length,
    [dramas]
  );

  const selectedDrama: Drama | null = useMemo(
    () => dramas.find((d) => d.id === selectedDramaId) || null,
    [dramas, selectedDramaId]
  );

  const canDragRank =
    canEdit &&
    activeView?.layout === 'gallery' &&
    !searchQuery.trim() &&
    countActiveFilterRules(activeView.config?.filters) === 0 &&
    (!activeView.config?.sorts?.length ||
      activeView.config.sorts[0]?.property === 'rank_position');

  function handleSelectDrama(drama: Drama) {
    const orderedIds = activeDramas.map((d) => d.id);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      navigate(`/drama/${drama.id}`, { state: { orderedIds } });
    } else {
      setSelectedDramaId(drama.id);
    }
  }

  async function handleUpdateConfig(patch: Partial<ViewConfig>) {
    if (!activeView) return;
    setActionError(null);
    try {
      await updateViewConfig(activeView.id, patch, canEdit);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save view settings');
    }
  }

  async function handleCreateDrama() {
    setActionError(null);
    try {
      const created = await createDrama('Untitled Drama');
      const orderedIds = [...activeDramas.map((d) => d.id), created.id];
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        navigate(`/drama/${created.id}`, { state: { orderedIds } });
      } else {
        setSelectedDramaId(created.id);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create drama');
    }
  }

  const visibleColumns =
    activeView?.config?.visibleProperties ||
    (activeView?.layout === 'table'
      ? [
          'title',
          'genres',
          'tags',
          'rating',
          'releaseDate',
          'totalEpisodes',
          'whereToWatch',
          'director',
          'writer',
          'clickToWatch',
        ]
      : ['rating', 'type', 'cast', 'genres', 'totalEpisodes', 'tags', 'availableInDramaKey', 'note']);

  return (
    <div className="theme-canvas min-h-screen">
      <div
        style={{
          height: 'var(--safe-top)',
          backgroundColor: toolbarPinned ? 'var(--surface-solid)' : 'transparent',
        }}
        className="pointer-events-none fixed inset-x-0 top-0 z-40 transition-colors duration-200"
        aria-hidden="true"
      />

      <HeroBanner
        banner={banner}
        isOwner={isOwner}
        canEdit={canEdit}
        editorialMode={editorialMode}
        onToggleEditorialMode={setEditorialMode}
        ownerEmail={user?.email}
        totalCount={dramas.length}
        finishedCount={finishedCount}
        watchlistCount={watchlistCount}
        offlineFallback={offlineFallback}
        pendingSyncCount={pendingSyncCount}
        syncingPending={syncingPending}
        onSyncPending={syncPendingEdits}
        onUpdateBanner={updateBanner}
        onSignOut={signOut}
      />

      <div ref={toolbarSentinelRef} className="h-px w-full" aria-hidden="true" />

      <ViewToolbar
        views={views}
        activeView={activeView}
        onSelectView={setSelectedViewId}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        properties={properties}
        optionsByProperty={optionsByProperty}
        canEdit={canEdit}
        palette={palette}
        onPaletteChange={setPalette}
        onUpdateConfig={handleUpdateConfig}
        onCreateDrama={handleCreateDrama}
        onCreateView={async (name, layout) => {
          const created = await createView(name, layout);
          setSelectedViewId(created.id);
        }}
        onRenameView={renameView}
        onDuplicateView={async (id) => {
          const dup = await duplicateView(id);
          setSelectedViewId(dup.id);
        }}
        onDeleteView={async (id) => {
          await deleteView(id);
          setSelectedViewId(null);
        }}
        onOpenManageOptions={() => setManageOptionsProp('genres')}
        onOpenManageProperties={() => setAddPropertyOpen(true)}
        onOpenDataModal={() => setDataModalOpen(true)}
      />

      <main
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 6rem)' }}
        className="mx-auto max-w-[1440px] px-4 pt-3 sm:px-8 sm:pt-4 md:px-12"
      >
        {error || actionError ? (
          <div
            style={{
              borderColor: 'var(--danger-border)',
              backgroundColor: 'var(--danger-bg)',
              color: 'var(--danger-fg)',
            }}
            className="mt-4 border-l-2 px-4 py-3 text-sm"
          >
            {error || actionError}
          </div>
        ) : null}

        {loading ? (
          <div className="mt-8 space-y-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
                className="h-24 animate-pulse border-b"
              />
            ))}
          </div>
        ) : activeView?.layout === 'table' ? (
          <Suspense
            fallback={
              <div
                style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
                className="mt-8 h-64 animate-pulse rounded-xl border"
              />
            }
          >
            <WatchOrderTable
              dramas={activeDramas}
              config={activeView.config || {}}
              propertyMap={propertyMap}
              optionsMap={optionsMap}
              optionsByProperty={optionsByProperty}
              isOwner={canEdit}
              onUpdateConfig={handleUpdateConfig}
              onSelectDrama={handleSelectDrama}
            />
          </Suspense>
        ) : (
          <RankingGallery
            dramas={activeDramas}
            config={activeView?.config || {}}
            optionsMap={optionsMap}
            optionsByProperty={optionsByProperty}
            propertyMap={propertyMap}
            rankNumberMap={rankNumberMap}
            isOwner={canEdit}
            canDragRank={canDragRank}
            onReorderRank={async (groupItems, oldIdx, newIdx) => {
              setActionError(null);
              try {
                await reorderDramaRank(groupItems, oldIdx, newIdx);
              } catch (err) {
                setActionError(err instanceof Error ? err.message : 'Failed to reorder rank');
              }
            }}
            onSelectDrama={handleSelectDrama}
          />
        )}
      </main>

      <Suspense fallback={null}>
        <DramaPreviewDrawer
          drama={selectedDrama}
          rankNumber={selectedDrama ? rankNumberMap.get(selectedDrama.id) : undefined}
          properties={properties}
          optionsMap={optionsMap}
          optionsByProperty={optionsByProperty}
          isOwner={isOwner}
          canEdit={canEdit}
          editorialMode={editorialMode}
          onToggleEditorialMode={setEditorialMode}
          onUpdateDrama={updateDrama}
          onDeleteDrama={deleteDrama}
          onCreateOption={(property, name) => addOption({ property, name })}
          onOpenManageOptions={(key) => setManageOptionsProp(key)}
          onOpenAddProperty={() => setAddPropertyOpen(true)}
          onClose={() => setSelectedDramaId(null)}
        />

        {canEdit && manageOptionsProp ? (
          <ManageOptionsModal
            initialPropertyKey={manageOptionsProp}
            properties={properties}
            optionsByProperty={optionsByProperty}
            dramas={dramas}
            onAddOption={addOption}
            onRenameOption={renameOption}
            onRecolorOption={recolorOption}
            onReorderOptions={reorderOptions}
            onDeleteOption={deleteOption}
            onClose={() => setManageOptionsProp(null)}
          />
        ) : null}

        {canEdit && addPropertyOpen ? (
          <AddPropertyModal
            properties={properties}
            onAddProperty={addProperty}
            onRenameProperty={renameProperty}
            onDeleteProperty={deleteProperty}
            onReorderProperties={reorderProperties}
            onClose={() => setAddPropertyOpen(false)}
          />
        ) : null}

        {canEdit && dataModalOpen ? (
          <DataTransferModal
            allDramas={dramas}
            filteredDramas={activeDramas}
            properties={properties}
            options={options}
            views={views}
            banner={banner}
            visibleColumns={visibleColumns}
            onApplyNotionImport={applyNotionImport}
            onRestoreBackup={restoreBackup}
            onClose={() => setDataModalOpen(false)}
          />
        ) : null}
      </Suspense>
    </div>
  );
}
