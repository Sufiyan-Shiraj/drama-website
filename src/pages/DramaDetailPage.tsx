import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { AddPropertyModal } from '../components/AddPropertyModal';
import { DramaDetailContent } from '../components/DramaDetailContent';
import { ManageOptionsModal } from '../components/ManageOptionsModal';
import { OwnerModeSwitch } from '../components/OwnerModeSwitch';
import { useAuth } from '../hooks/useAuth';
import { useDramaStore } from '../hooks/useDramaStore';
import { useTheme } from '../hooks/useTheme';
import type { Drama } from '../lib/types';

function shouldIgnoreSwipeTarget(target: EventTarget | null): boolean {
  let el = target as HTMLElement | null;
  while (el) {
    const tag = el.tagName;
    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      tag === 'BUTTON' ||
      tag === 'A' ||
      el.isContentEditable
    ) {
      return true;
    }
    if (el.scrollWidth > el.clientWidth + 4) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

export function DramaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { isOwner, canEdit, editorialMode, setEditorialMode } = useAuth();
  const {
    dramas,
    properties,
    optionsMap,
    optionsByProperty,
    rankNumberMap,
    loading,
    updateDrama,
    deleteDrama,
    addOption,
    renameOption,
    recolorOption,
    reorderOptions,
    deleteOption,
    addProperty,
    renameProperty,
    deleteProperty,
    reorderProperties,
  } = useDramaStore();

  useTheme();
  const [manageOptionsProp, setManageOptionsProp] = useState<string | null>(null);
  const [addPropOpen, setAddPropOpen] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [id]);

  useEffect(() => {
    function onCloseOverlay(e: Event) {
      if (manageOptionsProp) {
        e.preventDefault();
        setManageOptionsProp(null);
      } else if (addPropOpen) {
        e.preventDefault();
        setAddPropOpen(false);
      }
    }
    window.addEventListener('drama-close-overlay', onCloseOverlay);
    return () => window.removeEventListener('drama-close-overlay', onCloseOverlay);
  }, [manageOptionsProp, addPropOpen]);

  const drama = dramas.find((d) => d.id === id) || null;

  const navIds = useMemo(() => {
    const stateIds = (location.state as { orderedIds?: unknown } | null)?.orderedIds;
    const validSet = new Set(dramas.map((d) => d.id));
    if (Array.isArray(stateIds)) {
      const filtered = stateIds.filter(
        (item): item is string => typeof item === 'string' && validSet.has(item)
      );
      if (filtered.length > 0 && (!id || filtered.includes(id))) {
        return filtered;
      }
    }
    return [...dramas]
      .sort((a, b) => {
        const ra = a.rank_position ?? 9e9;
        const rb = b.rank_position ?? 9e9;
        if (ra !== rb) return ra - rb;
        return (a.watch_order ?? 9e9) - (b.watch_order ?? 9e9);
      })
      .map((d) => d.id);
  }, [dramas, id, location.state]);

  const currentNavIdx = drama ? navIds.indexOf(drama.id) : -1;
  const prevDrama: Drama | null =
    currentNavIdx > 0 ? dramas.find((d) => d.id === navIds[currentNavIdx - 1]) || null : null;
  const nextDrama: Drama | null =
    currentNavIdx >= 0 && currentNavIdx < navIds.length - 1
      ? dramas.find((d) => d.id === navIds[currentNavIdx + 1]) || null
      : null;

  const goToDrama = useCallback(
    (target: Drama | null) => {
      if (!target) return;
      navigate(`/drama/${target.id}`, {
        replace: true,
        state: { orderedIds: navIds },
      });
    },
    [navIds, navigate]
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (manageOptionsProp || addPropOpen) return;
      const target = e.target as HTMLElement | null;
      const inEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (inEditable) return;

      if (e.key === 'ArrowLeft' && prevDrama) {
        e.preventDefault();
        goToDrama(prevDrama);
      } else if (e.key === 'ArrowRight' && nextDrama) {
        e.preventDefault();
        goToDrama(nextDrama);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addPropOpen, goToDrama, manageOptionsProp, nextDrama, prevDrama]);

  function handleBack() {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) {
      navigate(-1);
    } else {
      navigate('/', { replace: true });
    }
  }

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    if (manageOptionsProp || addPropOpen || e.touches.length !== 1) return;
    if (shouldIgnoreSwipeTarget(e.target)) return;
    const t = e.touches[0];
    swipeStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  }

  function handleTouchEnd(e: TouchEvent<HTMLDivElement>) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || manageOptionsProp || addPropOpen || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dt = Date.now() - start.time;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (dt < 380 && Math.abs(dx) > 72 && Math.abs(dx) > Math.abs(dy) * 1.8) {
      if (dx < 0 && nextDrama) {
        goToDrama(nextDrama);
      } else if (dx > 0 && prevDrama) {
        goToDrama(prevDrama);
      }
    }
  }

  const showPager = Boolean(drama && navIds.length > 1 && (prevDrama || nextDrama));

  return (
    <div
      className="theme-canvas min-h-screen"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div
        style={{
          backgroundColor: 'var(--surface-solid)',
          borderColor: 'var(--divider)',
          paddingTop: 'calc(var(--safe-top) + 0.75rem)',
        }}
        className="sticky top-0 z-20 border-b px-4 pb-3 sm:px-8"
      >
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBack}
            style={{ color: 'var(--text-primary)' }}
            className="inline-flex min-h-[34px] items-center gap-2 text-xs font-semibold uppercase tracking-wider hover:opacity-80"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>Back to Drama Ranking</span>
          </button>

          {isOwner ? (
            <OwnerModeSwitch
              editorialMode={editorialMode}
              onChange={setEditorialMode}
              compact
            />
          ) : null}
        </div>
      </div>

      <main
        style={{
          paddingBottom: showPager
            ? 'calc(var(--safe-bottom) + 5.5rem)'
            : 'calc(var(--safe-bottom) + 2rem)',
        }}
        className="mx-auto max-w-4xl px-4 pt-5 sm:px-8 sm:pt-6"
      >
        {loading ? (
          <div style={{ backgroundColor: 'var(--surface-hover)' }} className="h-96 animate-pulse rounded-xl" />
        ) : !drama ? (
          <div className="py-20 text-center">
            <h1 className="font-display text-2xl font-bold">Drama not found</h1>
            <Link
              to="/"
              style={{ color: 'var(--accent)' }}
              className="mt-3 inline-block text-sm underline"
            >
              Return home
            </Link>
          </div>
        ) : (
          <div
            style={{
              backgroundColor: 'var(--surface-elevated)',
              borderColor: 'var(--divider)',
            }}
            className="overflow-hidden rounded-xl border shadow-xl"
          >
            <DramaDetailContent
              drama={drama}
              rankNumber={rankNumberMap.get(drama.id)}
              properties={properties}
              optionsMap={optionsMap}
              optionsByProperty={optionsByProperty}
              isOwner={canEdit}
              onUpdateDrama={updateDrama}
              onDeleteDrama={deleteDrama}
              onCreateOption={(property, name) => addOption({ property, name })}
              onOpenManageOptions={(key) => setManageOptionsProp(key)}
              onOpenAddProperty={() => setAddPropOpen(true)}
              onDeleted={() => navigate('/')}
            />
          </div>
        )}
      </main>

      {showPager ? (
        <nav
          aria-label="Drama sequence navigation"
          style={{
            backgroundColor: 'var(--surface-solid)',
            borderColor: 'var(--divider)',
            paddingBottom: 'calc(var(--safe-bottom) + 0.5rem)',
          }}
          className="fixed inset-x-0 bottom-0 z-20 border-t px-4 pt-2 sm:px-8"
        >
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-2">
            <button
              type="button"
              disabled={!prevDrama}
              onClick={() => goToDrama(prevDrama)}
              style={{
                borderColor: 'var(--divider-strong)',
                color: 'var(--text-primary)',
                backgroundColor: 'var(--surface-hover)',
              }}
              className="inline-flex min-h-[38px] max-w-[42%] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-35"
              title={prevDrama ? `Previous: ${prevDrama.title}` : undefined}
            >
              <ChevronLeft className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {prevDrama ? prevDrama.title : 'Previous'}
              </span>
            </button>

            <span
              style={{ color: 'var(--text-muted)' }}
              className="shrink-0 font-mono-num text-[11px] font-medium tabular-nums"
            >
              {String(currentNavIdx + 1).padStart(2, '0')} / {String(navIds.length).padStart(2, '0')}
            </span>

            <button
              type="button"
              disabled={!nextDrama}
              onClick={() => goToDrama(nextDrama)}
              style={{
                borderColor: 'var(--divider-strong)',
                color: 'var(--text-primary)',
                backgroundColor: 'var(--surface-hover)',
              }}
              className="inline-flex min-h-[38px] max-w-[42%] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-35"
              title={nextDrama ? `Next: ${nextDrama.title}` : undefined}
            >
              <span className="truncate">
                {nextDrama ? nextDrama.title : 'Next'}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0" />
            </button>
          </div>
        </nav>
      ) : null}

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

      {canEdit && addPropOpen ? (
        <AddPropertyModal
          properties={properties}
          onAddProperty={addProperty}
          onRenameProperty={renameProperty}
          onDeleteProperty={deleteProperty}
          onReorderProperties={reorderProperties}
          onClose={() => setAddPropOpen(false)}
        />
      ) : null}
    </div>
  );
}
