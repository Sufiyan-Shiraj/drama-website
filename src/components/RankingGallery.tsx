import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Film,
  GripVertical,
  Tag,
  Users,
} from 'lucide-react';
import { getNotionPillVars } from '../lib/colors';
import { formatReleaseDate, sortStringsAlpha } from '../lib/formatters';
import type { Drama, DramaOption, PropertyDef, ViewConfig } from '../lib/types';
import { groupDramas } from '../lib/viewEngine';
import { platform } from '../platform';
import { CachedImg } from './CachedImg';
import { OptionPill } from './OptionPill';
import { PropertyCellValue } from './PropertyCellValue';
import { RatingRing } from './RatingRing';
import { RichNotePreview } from './RichNotePreview';

interface RankingGalleryProps {
  dramas: Drama[];
  config: ViewConfig;
  optionsMap: Map<string, DramaOption>;
  optionsByProperty: Map<string, DramaOption[]>;
  propertyMap: Map<string, PropertyDef>;
  rankNumberMap: Map<string, number>;
  isOwner: boolean;
  canDragRank: boolean;
  onReorderRank: (groupItems: Drama[], oldIndex: number, newIndex: number) => Promise<void>;
  onSelectDrama: (drama: Drama) => void;
}

const DEFAULT_CARD_PROPS = [
  'rating',
  'type',
  'cast',
  'genres',
  'totalEpisodes',
  'tags',
  'availableInDramaKey',
  'note',
];

function OpenPillLine({
  items,
  propertyKey,
  optionsMap,
  compact,
  expanded,
  onToggleExpand,
  icon,
}: {
  items: string[];
  propertyKey: string;
  optionsMap: Map<string, DramaOption>;
  compact: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  icon?: 'cast' | 'genres' | 'tags';
}) {
  if (!items || items.length === 0) return null;
  const sortedItems = sortStringsAlpha(items);
  const limit = compact && !expanded && sortedItems.length > 5 ? 4 : sortedItems.length;
  const shown = sortedItems.slice(0, limit);
  const hiddenCount = sortedItems.length - shown.length;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {icon === 'cast' ? (
        <Users style={{ color: 'var(--text-muted)' }} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : icon === 'genres' ? (
        <Film style={{ color: 'var(--text-muted)' }} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : icon === 'tags' ? (
        <Tag style={{ color: 'var(--text-muted)' }} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : null}
      {shown.map((item) => (
        <OptionPill
          key={item}
          label={item}
          option={optionsMap.get(`${propertyKey}:${item}`)}
        />
      ))}
      {hiddenCount > 0 ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand();
          }}
          style={{ color: 'var(--text-secondary)', borderColor: 'var(--divider-strong)' }}
          className="rounded border px-1.5 py-[1px] font-mono-num text-[10.5px] font-medium hover:opacity-80"
        >
          +{hiddenCount}
        </button>
      ) : null}
    </div>
  );
}

function EditorialIndexRow({
  drama,
  rankNum,
  isFocused,
  density,
  visibleProps,
  propertyMap,
  optionsMap,
  imageFit,
  showRankBadge,
  compactTags,
  canDrag,
  onHover,
  onSelect,
}: {
  drama: Drama;
  rankNum?: number;
  isFocused: boolean;
  density: 'small' | 'medium' | 'large';
  visibleProps: string[];
  propertyMap: Map<string, PropertyDef>;
  optionsMap: Map<string, DramaOption>;
  imageFit: 'cover' | 'contain';
  showRankBadge: boolean;
  compactTags: boolean;
  canDrag: boolean;
  onHover: () => void;
  onSelect: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: drama.id,
    disabled: !canDrag,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    borderColor: 'var(--divider)',
    backgroundColor: isDragging ? 'var(--surface-elevated)' : undefined,
  };

  const imgSrc = drama.cover_thumb_path || drama.cover_path;
  const showRating = visibleProps.includes('rating') && drama.rating !== null;
  const showType = visibleProps.includes('type') && Boolean(drama.type);
  const showEps = visibleProps.includes('totalEpisodes') && Boolean(drama.total_episodes);
  const showDK = visibleProps.includes('availableInDramaKey') && drama.available_in_drama_key;
  const showNote = visibleProps.includes('note');

  const bodyKeys = visibleProps.filter(
    (k) =>
      k !== 'title' &&
      k !== 'rating' &&
      k !== 'type' &&
      k !== 'totalEpisodes' &&
      k !== 'availableInDramaKey' &&
      k !== 'note'
  );

  const inlineStillClass =
    density === 'large'
      ? 'block w-full sm:w-60 md:w-72'
      : density === 'medium'
        ? 'block w-full lg:hidden'
        : 'hidden';

  return (
    <article
      ref={setNodeRef}
      style={style}
      onMouseEnter={onHover}
      onFocus={onHover}
      onClick={onSelect}
      className={`row-hover-tint group relative cursor-pointer rounded-xl border-b px-1.5 py-4 transition-all duration-200 sm:px-3 ${
        isDragging ? 'z-30 shadow-xl' : ''
      }`}
    >
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start sm:gap-4">
        {(showRankBadge && rankNum) || canDrag ? (
          <div className="flex shrink-0 items-center justify-between gap-2 sm:w-12 sm:flex-col sm:items-start sm:pt-0.5">
            {showRankBadge && rankNum ? (
              <span
                style={{
                  color:
                    rankNum <= 3
                      ? 'var(--accent)'
                      : isFocused
                        ? 'var(--text-primary)'
                        : 'var(--text-muted)',
                }}
                className="font-mono-num text-xl font-bold tabular-nums sm:text-2xl"
              >
                {String(rankNum).padStart(2, '0')}
              </span>
            ) : null}
            {canDrag ? (
              <button
                type="button"
                {...attributes}
                {...listeners}
                onClick={(e) => e.stopPropagation()}
                style={{ color: 'var(--text-muted)' }}
                className="touch-none cursor-grab rounded-lg p-2 -mr-1.5 hover:opacity-100 active:cursor-grabbing sm:mr-0 sm:p-1"
                title="Drag to reorder rank"
                aria-label="Drag to reorder rank"
              >
                <GripVertical className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        ) : null}

        {imgSrc ? (
          <div className={`poster-soft-edge aspect-video shrink-0 overflow-hidden ${inlineStillClass}`}>
            <CachedImg
              src={imgSrc}
              alt={drama.title}
              loading="lazy"
              decoding="async"
              className={`h-full w-full ${
                imageFit === 'contain' ? 'object-contain' : 'object-cover'
              }`}
            />
          </div>
        ) : null}

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              style={{
                color: isFocused ? 'var(--accent)' : 'var(--text-primary)',
              }}
              className="font-display text-xl font-semibold leading-snug tracking-tight transition-colors sm:text-[22px]"
            >
              {drama.title}
            </h3>

            <div className="flex flex-wrap items-center gap-2.5">
              {showType && drama.type ? (
                <OptionPill
                  label={drama.type}
                  option={optionsMap.get(`type:${drama.type}`)}
                />
              ) : null}
              {showEps ? (
                <span
                  style={{ color: 'var(--text-muted)' }}
                  className="font-mono-num text-xs font-medium"
                >
                  {drama.total_episodes} eps
                </span>
              ) : null}
              {showDK ? (
                <span
                  style={{ color: 'var(--badge-ok-text)' }}
                  className="inline-flex items-center gap-1 font-mono-num text-[11px] font-medium"
                >
                  <Check className="h-3 w-3" />
                  DramaKey
                </span>
              ) : null}
              {showRating ? <RatingRing rating={drama.rating} size="sm" /> : null}
            </div>
          </div>

          {density !== 'small' ? (
            <>
              <div className="flex flex-col gap-1.5 pt-0.5">
                {bodyKeys.map((key) => {
                  if (key === 'cast') {
                    return (
                      <OpenPillLine
                        key={key}
                        items={drama.cast}
                        propertyKey="cast"
                        optionsMap={optionsMap}
                        compact={compactTags}
                        expanded={expanded}
                        onToggleExpand={() => setExpanded((v) => !v)}
                        icon="cast"
                      />
                    );
                  }
                  if (key === 'genres' || key === 'tags' || key === 'whereToWatch') {
                    const arr =
                      key === 'genres'
                        ? drama.genres
                        : key === 'tags'
                          ? drama.tags
                          : drama.where_to_watch;
                    return (
                      <OpenPillLine
                        key={key}
                        items={arr}
                        propertyKey={key}
                        optionsMap={optionsMap}
                        compact={compactTags}
                        expanded={expanded}
                        onToggleExpand={() => setExpanded((v) => !v)}
                        icon={key === 'genres' ? 'genres' : key === 'tags' ? 'tags' : undefined}
                      />
                    );
                  }
                  return (
                    <div key={key} className="empty:hidden">
                      <PropertyCellValue
                        drama={drama}
                        propertyKey={key}
                        propertyDef={propertyMap.get(key)}
                        optionsMap={optionsMap}
                        mode="card"
                      />
                    </div>
                  );
                })}
              </div>

              {showNote ? (
                <div
                  style={{ borderColor: 'var(--accent)' }}
                  className="border-l-2 pl-3 pt-0.5 empty:hidden"
                >
                  <RichNotePreview
                    note={drama.note}
                    clampLines={2}
                    className="text-xs leading-relaxed"
                  />
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function StickyCinemaStage({
  drama,
  rankNum,
  imageFit,
  optionsMap,
  onOpenDetail,
}: {
  drama: Drama;
  rankNum?: number;
  imageFit: 'cover' | 'contain';
  optionsMap: Map<string, DramaOption>;
  onOpenDetail: () => void;
}) {
  const imgSrc = drama.cover_path || drama.cover_thumb_path || '';
  const [activeSrc, setActiveSrc] = useState<string>(imgSrc);
  const [prevSrc, setPrevSrc] = useState<string | null>(null);
  const [fadingIn, setFadingIn] = useState(false);
  const currentSrcRef = useRef(imgSrc);

  useEffect(() => {
    if (!imgSrc || imgSrc === currentSrcRef.current) return;
    const old = currentSrcRef.current;
    currentSrcRef.current = imgSrc;
    setPrevSrc(old);
    setActiveSrc(imgSrc);
    setFadingIn(false);

    const frame = requestAnimationFrame(() => {
      setFadingIn(true);
    });
    const timer = window.setTimeout(() => {
      setPrevSrc(null);
      setFadingIn(false);
    }, 360);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [imgSrc]);

  return (
    <aside className="hidden lg:sticky lg:top-20 lg:block">
      <div className="space-y-4">
        <div
          onClick={onOpenDetail}
          className="poster-soft-edge group relative aspect-video w-full cursor-pointer overflow-hidden shadow-[0_18px_48px_-20px_rgba(0,0,0,0.42)]"
        >
          {prevSrc ? (
            <CachedImg
              src={prevSrc}
              alt=""
              aria-hidden="true"
              className={`absolute inset-0 h-full w-full ${
                imageFit === 'contain' ? 'object-contain' : 'object-cover'
              }`}
            />
          ) : null}
          {activeSrc ? (
            <CachedImg
              key={activeSrc}
              src={activeSrc}
              alt={drama.title}
              className={`relative h-full w-full transition-all duration-300 ease-out group-hover:scale-[1.02] ${
                prevSrc ? (fadingIn ? 'opacity-100' : 'opacity-0') : 'opacity-100'
              } ${imageFit === 'contain' ? 'object-contain' : 'object-cover'}`}
            />
          ) : null}
          {rankNum ? (
            <>
              <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/50 to-transparent" />
              <span className="font-mono-num absolute left-4 top-3 text-2xl font-bold text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
                #{String(rankNum).padStart(2, '0')}
              </span>
            </>
          ) : null}
        </div>

        <div style={{ borderColor: 'var(--divider)' }} className="space-y-3 border-b pb-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                style={{ color: 'var(--text-primary)' }}
                className="font-display text-2xl font-bold leading-tight"
              >
                {drama.title}
              </h2>
              <p
                style={{ color: 'var(--text-muted)' }}
                className="mt-1 font-mono-num text-xs font-medium uppercase tracking-wider"
              >
                {[
                  drama.type,
                  drama.total_episodes ? `${drama.total_episodes} Episodes` : null,
                  drama.release_date ? formatReleaseDate(drama.release_date) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            {drama.rating !== null ? <RatingRing rating={drama.rating} size="md" /> : null}
          </div>

          {drama.cast.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Users style={{ color: 'var(--text-muted)' }} className="h-3.5 w-3.5" />
              {sortStringsAlpha(drama.cast).map((actor) => (
                <OptionPill
                  key={actor}
                  label={actor}
                  option={optionsMap.get(`cast:${actor}`)}
                />
              ))}
            </div>
          ) : null}

          {drama.genres.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Film style={{ color: 'var(--text-muted)' }} className="h-3.5 w-3.5" />
              {sortStringsAlpha(drama.genres).map((g) => (
                <OptionPill
                  key={g}
                  label={g}
                  option={optionsMap.get(`genres:${g}`)}
                />
              ))}
            </div>
          ) : null}

          {drama.tags.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Tag style={{ color: 'var(--text-muted)' }} className="h-3.5 w-3.5" />
              {sortStringsAlpha(drama.tags).map((t) => (
                <OptionPill
                  key={t}
                  label={t}
                  option={optionsMap.get(`tags:${t}`)}
                />
              ))}
            </div>
          ) : null}

          {drama.note ? (
            <blockquote
              style={{ borderColor: 'var(--accent)' }}
              className="border-l-2 pl-3.5 empty:hidden"
            >
              <RichNotePreview note={drama.note} className="text-sm leading-relaxed" />
            </blockquote>
          ) : null}

          <div className="flex flex-wrap items-center gap-5 pt-1 text-xs font-semibold uppercase tracking-wider">
            <button
              type="button"
              onClick={onOpenDetail}
              style={{ color: 'var(--accent)', borderColor: 'var(--accent)' }}
              className="inline-flex items-center gap-1 border-b pb-0.5 hover:opacity-80"
            >
              <span>Full details</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>

            {drama.click_to_watch ? (
              <a
                href={drama.click_to_watch}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (platform.kind === 'tauri') {
                    e.preventDefault();
                    platform.openExternalUrl(drama.click_to_watch);
                  }
                }}
                style={{ color: 'var(--text-secondary)', borderColor: 'var(--divider-strong)' }}
                className="inline-flex items-center gap-1 border-b pb-0.5 hover:opacity-80"
              >
                <span>Watch now</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </aside>
  );
}

export function RankingGallery({
  dramas,
  config,
  optionsMap,
  optionsByProperty,
  propertyMap,
  rankNumberMap,
  isOwner,
  canDragRank,
  onReorderRank,
  onSelectDrama,
}: RankingGalleryProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } })
  );

  const groupByKey = config.groupBy === undefined ? 'watchStatus' : config.groupBy;
  const groups = groupDramas(
    dramas,
    groupByKey,
    optionsByProperty,
    groupByKey ? propertyMap.get(groupByKey) : undefined
  );

  const density = config.cardSize || 'medium';
  const visibleProps =
    config.visibleProperties && config.visibleProperties.length > 0
      ? config.visibleProperties
      : DEFAULT_CARD_PROPS;
  const imageFit = config.imageFit || 'cover';
  const showRankBadge = config.showRankBadge !== false;
  const compactTags = config.compactTags !== false;

  const activeStageDrama = useMemo(
    () => dramas.find((d) => d.id === hoveredId) || dramas[0] || null,
    [dramas, hoveredId]
  );

  async function handleDragEnd(groupItems: Drama[], event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = groupItems.findIndex((d) => d.id === active.id);
    const newIndex = groupItems.findIndex((d) => d.id === over.id);
    if (oldIndex !== -1 && newIndex !== -1) {
      await onReorderRank(groupItems, oldIndex, newIndex);
    }
  }

  if (dramas.length === 0) {
    return (
      <div style={{ borderColor: 'var(--divider)' }} className="border-b py-16 text-center">
        <p style={{ color: 'var(--text-primary)' }} className="font-display text-xl font-semibold">
          No dramas match this search
        </p>
        <p style={{ color: 'var(--text-muted)' }} className="mt-1 text-xs">
          Clear the search input or switch views to see the full archive.
        </p>
      </div>
    );
  }

  const showStickyStage = density !== 'large' && activeStageDrama !== null;

  return (
    <div
      className={`mt-4 sm:mt-6 ${
        showStickyStage ? 'grid grid-cols-1 gap-12 lg:grid-cols-[1.28fr_0.92fr] lg:items-start' : ''
      }`}
    >
      <div className="space-y-10">
        {groups.map((group) => {
          const isCollapsed = Boolean(collapsed[group.key]);
          const rankedGroupItems = group.items.filter(
            (d) => d.rank_position !== null && d.rank_position !== undefined
          );
          const groupAllowsDrag = isOwner && canDragRank && rankedGroupItems.length > 1;
          const dotColor = group.option ? getNotionPillVars(group.option.color).dot : null;

          return (
            <section key={group.key}>
              {groupByKey ? (
                <div
                  style={{ borderColor: 'var(--divider-strong)' }}
                  className="flex items-center justify-between border-b-2 pb-2.5"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsed((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                    }
                    className="inline-flex items-center gap-2.5 text-left"
                  >
                    {isCollapsed ? (
                      <ChevronRight style={{ color: 'var(--accent)' }} className="h-4 w-4" />
                    ) : (
                      <ChevronDown style={{ color: 'var(--accent)' }} className="h-4 w-4" />
                    )}
                    <span
                      style={{ color: 'var(--text-primary)' }}
                      className="font-display text-xl font-bold tracking-tight"
                    >
                      {group.label}
                    </span>
                    {dotColor ? (
                      <span
                        style={{ backgroundColor: dotColor }}
                        className="h-2.5 w-2.5 rounded-full"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                  <span
                    style={{ color: 'var(--text-muted)' }}
                    className="font-mono-num text-xs font-medium uppercase tracking-widest"
                  >
                    {group.items.length} entries
                  </span>
                </div>
              ) : null}

              {!isCollapsed ? (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(e) => handleDragEnd(group.items, e)}
                >
                  <SortableContext
                    items={group.items.map((d) => d.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div>
                      {group.items.map((drama) => (
                        <EditorialIndexRow
                          key={drama.id}
                          drama={drama}
                          rankNum={rankNumberMap.get(drama.id)}
                          isFocused={activeStageDrama?.id === drama.id}
                          density={density}
                          visibleProps={visibleProps}
                          propertyMap={propertyMap}
                          optionsMap={optionsMap}
                          imageFit={imageFit}
                          showRankBadge={showRankBadge}
                          compactTags={compactTags}
                          canDrag={groupAllowsDrag && drama.rank_position !== null}
                          onHover={() => setHoveredId(drama.id)}
                          onSelect={() => onSelectDrama(drama)}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              ) : null}
            </section>
          );
        })}
      </div>

      {showStickyStage && activeStageDrama ? (
        <StickyCinemaStage
          drama={activeStageDrama}
          rankNum={rankNumberMap.get(activeStageDrama.id)}
          imageFit={imageFit}
          optionsMap={optionsMap}
          onOpenDetail={() => onSelectDrama(activeStageDrama)}
        />
      ) : null}
    </div>
  );
}
