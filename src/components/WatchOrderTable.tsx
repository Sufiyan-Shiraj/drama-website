import { Fragment, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from 'lucide-react';
import { getNotionPillVars } from '../lib/colors';
import type { Drama, DramaOption, PropertyDef, SortRule, ViewConfig } from '../lib/types';
import { groupDramas } from '../lib/viewEngine';
import { CachedImg } from './CachedImg';
import { PropertyCellValue } from './PropertyCellValue';

interface WatchOrderTableProps {
  dramas: Drama[];
  config: ViewConfig;
  propertyMap: Map<string, PropertyDef>;
  optionsMap: Map<string, DramaOption>;
  optionsByProperty: Map<string, DramaOption[]>;
  isOwner: boolean;
  onUpdateConfig: (patch: Partial<ViewConfig>) => void;
  onSelectDrama: (drama: Drama) => void;
}

const DEFAULT_TABLE_COLS = [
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
];

const DEFAULT_WIDTHS: Record<string, number> = {
  title: 245,
  genres: 205,
  rating: 88,
  releaseDate: 136,
  totalEpisodes: 112,
  whereToWatch: 125,
  director: 155,
  writer: 145,
  clickToWatch: 135,
  tags: 220,
  cast: 195,
  note: 240,
};

export function WatchOrderTable({
  dramas,
  config,
  propertyMap,
  optionsMap,
  optionsByProperty,
  isOwner,
  onUpdateConfig,
  onSelectDrama,
}: WatchOrderTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [liveWidths, setLiveWidths] = useState<Record<string, number>>({});
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const colsRaw =
    config.visibleProperties && config.visibleProperties.length > 0
      ? config.visibleProperties
      : DEFAULT_TABLE_COLS;
  const columns = ['title', ...colsRaw.filter((c) => c !== 'title')];
  const wrapCells = config.wrapCells !== false;
  const activeSort = config.sorts?.[0] || null;
  const savedWidths = config.columnWidths || {};
  const groupByKey = config.groupBy || null;

  function getColWidth(key: string): number {
    if (liveWidths[key]) return liveWidths[key];
    if (savedWidths[key]) return savedWidths[key];
    if (key === 'title' && typeof window !== 'undefined' && window.innerWidth < 640) {
      return 185;
    }
    return DEFAULT_WIDTHS[key] || 150;
  }

  function handleHeaderSort(key: string) {
    let nextSorts: SortRule[];
    if (activeSort?.property === key) {
      nextSorts = [
        { property: key, direction: activeSort.direction === 'asc' ? 'desc' : 'asc' },
      ];
    } else {
      nextSorts = [{ property: key, direction: 'asc' }];
    }
    onUpdateConfig({ sorts: nextSorts });
  }

  function startResize(key: string, startX: number) {
    const startW = getColWidth(key);
    let latestW = startW;

    function onMove(ev: PointerEvent) {
      latestW = Math.max(84, Math.min(480, startW + (ev.clientX - startX)));
      setLiveWidths((prev) => ({ ...prev, [key]: latestW }));
    }

    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onUpdateConfig({ columnWidths: { ...savedWidths, [key]: latestW } });
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  const useVirtual = !groupByKey && dramas.length > 60;
  const rowVirtualizer = useVirtualizer({
    count: dramas.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => (wrapCells ? 62 : 46),
    overscan: 12,
    enabled: useVirtual,
  });

  if (dramas.length === 0) {
    return (
      <div style={{ borderColor: 'var(--divider)' }} className="mt-10 border-b py-16 text-center">
        <p style={{ color: 'var(--text-primary)' }} className="font-display text-xl font-semibold">
          No dramas match this filter
        </p>
        <p style={{ color: 'var(--text-muted)' }} className="mt-1 text-xs">
          Try clearing your search or adjusting filters.
        </p>
      </div>
    );
  }

  const totalWidth = columns.reduce((sum, key) => sum + getColWidth(key), 0);
  const groups = groupDramas(
    dramas,
    groupByKey,
    optionsByProperty,
    groupByKey ? propertyMap.get(groupByKey) : undefined
  );

  function renderRow(drama: Drama) {
    const thumb = drama.cover_thumb_path || drama.cover_path;
    return (
      <tr
        key={drama.id}
        onClick={() => onSelectDrama(drama)}
        style={{ borderColor: 'var(--divider)' }}
        className="row-hover-tint group cursor-pointer border-b transition-colors"
      >
        {columns.map((key, idx) => {
          const width = getColWidth(key);
          const isSticky = idx === 0;
          const propDef = propertyMap.get(key);

          return (
            <td
              key={key}
              style={{
                width,
                minWidth: width,
                maxWidth: width,
                borderColor: 'var(--divider)',
                backgroundColor: isSticky ? 'var(--surface-solid)' : undefined,
                color: isSticky ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
              className={`border-r px-2.5 py-2.5 align-middle text-xs sm:px-3 sm:py-3 ${
                isSticky
                  ? 'sticky left-0 z-10 font-medium shadow-[6px_0_14px_-6px_rgba(0,0,0,0.18)]'
                  : ''
              } ${!wrapCells ? 'truncate whitespace-nowrap' : ''}`}
            >
              {key === 'title' ? (
                <div className="flex items-center gap-2 sm:gap-2.5">
                  {drama.watch_order ? (
                    <span
                      style={{ color: 'var(--text-muted)' }}
                      className="font-mono-num w-5 shrink-0 text-[11px] sm:w-6"
                    >
                      {String(drama.watch_order).padStart(2, '0')}
                    </span>
                  ) : (
                    <span
                      style={{ color: 'var(--text-muted)' }}
                      className="font-mono-num w-5 shrink-0 text-[11px] opacity-50 sm:w-6"
                    >
                      —
                    </span>
                  )}
                  {thumb ? (
                    <CachedImg
                      src={thumb}
                      alt=""
                      loading="lazy"
                      className="h-6 w-10 shrink-0 rounded-md object-cover sm:h-7 sm:w-12"
                    />
                  ) : null}
                  <span className={wrapCells ? 'line-clamp-2 font-medium' : 'truncate font-medium'}>
                    {drama.title}
                  </span>
                </div>
              ) : (
                <PropertyCellValue
                  drama={drama}
                  propertyKey={key}
                  propertyDef={propDef}
                  optionsMap={optionsMap}
                  mode="table"
                  wrapCells={wrapCells}
                />
              )}
            </td>
          );
        })}
      </tr>
    );
  }

  return (
    <div
      style={{ borderColor: 'var(--divider-strong)', backgroundColor: 'var(--surface-table)' }}
      className="mt-6 overflow-hidden rounded-2xl border shadow-sm"
    >
      <div
        ref={scrollRef}
        className={`overflow-x-auto ${useVirtual ? 'max-h-[75vh] overflow-y-auto' : ''}`}
      >
        <table
          className="border-collapse text-left"
          style={{ width: Math.max(totalWidth, 940), tableLayout: 'fixed' }}
        >
          <thead
            style={{ backgroundColor: 'var(--surface-solid)', borderColor: 'var(--divider-strong)' }}
            className="sticky top-0 z-20 border-b-2"
          >
            <tr>
              {columns.map((key, idx) => {
                const width = getColWidth(key);
                const isSticky = idx === 0;
                const propDef = propertyMap.get(key);
                const label = propDef?.label || key;
                const isSorted = activeSort?.property === key;

                return (
                  <th
                    key={key}
                    style={{
                      width,
                      minWidth: width,
                      maxWidth: width,
                      borderColor: 'var(--divider)',
                      color: 'var(--text-secondary)',
                      backgroundColor: isSticky ? 'var(--surface-solid)' : undefined,
                    }}
                    className={`relative select-none border-r px-3 py-3 text-[11px] font-semibold uppercase tracking-wider ${
                      isSticky
                        ? 'sticky left-0 z-30 shadow-[6px_0_14px_-6px_rgba(0,0,0,0.2)]'
                        : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleHeaderSort(key)}
                      className="flex w-full items-center justify-between gap-1 text-left hover:opacity-80"
                    >
                      <span className="truncate">{label}</span>
                      {isSorted ? (
                        activeSort.direction === 'asc' ? (
                          <ArrowUp style={{ color: 'var(--accent)' }} className="h-3 w-3 shrink-0" />
                        ) : (
                          <ArrowDown style={{ color: 'var(--accent)' }} className="h-3 w-3 shrink-0" />
                        )
                      ) : null}
                    </button>

                    {isOwner ? (
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          startResize(key, e.clientX);
                        }}
                        className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:opacity-100"
                        title="Drag to resize column"
                      />
                    ) : null}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {groupByKey ? (
              groups.map((grp) => {
                const isCol = Boolean(collapsed[grp.key]);
                const dotColor = grp.option ? getNotionPillVars(grp.option.color).dot : null;
                return (
                  <Fragment key={grp.key}>
                    <tr
                      key={`hdr-${grp.key}`}
                      style={{ backgroundColor: 'var(--surface-solid)', borderColor: 'var(--divider)' }}
                      className="border-b"
                    >
                      <td colSpan={columns.length} className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsed((p) => ({ ...p, [grp.key]: !p[grp.key] }))
                          }
                          className="inline-flex items-center gap-2 text-xs font-semibold"
                        >
                          {isCol ? (
                            <ChevronRight style={{ color: 'var(--accent)' }} className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown style={{ color: 'var(--accent)' }} className="h-3.5 w-3.5" />
                          )}
                          {dotColor ? (
                            <span
                              style={{ backgroundColor: dotColor }}
                              className="h-2 w-2 rounded-full"
                            />
                          ) : null}
                          <span>{grp.label}</span>
                          <span style={{ color: 'var(--text-muted)' }} className="font-mono-num">
                            {grp.items.length}
                          </span>
                        </button>
                      </td>
                    </tr>
                    {!isCol ? grp.items.map((drama) => renderRow(drama)) : null}
                  </Fragment>
                );
              })
            ) : useVirtual ? (
              <>
                {rowVirtualizer.getVirtualItems().length > 0 &&
                rowVirtualizer.getVirtualItems()[0].start > 0 ? (
                  <tr>
                    <td
                      colSpan={columns.length}
                      style={{ height: rowVirtualizer.getVirtualItems()[0].start }}
                    />
                  </tr>
                ) : null}
                {rowVirtualizer.getVirtualItems().map((vRow) => renderRow(dramas[vRow.index]))}
                {rowVirtualizer.getVirtualItems().length > 0 ? (
                  <tr>
                    <td
                      colSpan={columns.length}
                      style={{
                        height:
                          rowVirtualizer.getTotalSize() -
                          rowVirtualizer.getVirtualItems()[
                            rowVirtualizer.getVirtualItems().length - 1
                          ].end,
                      }}
                    />
                  </tr>
                ) : null}
              </>
            ) : (
              dramas.map((drama) => renderRow(drama))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
