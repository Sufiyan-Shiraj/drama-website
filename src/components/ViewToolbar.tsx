import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpDown,
  Compass,
  Copy,
  Eye,
  Filter,
  Layers,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Settings,
  Settings2,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { PaletteId } from '../hooks/useTheme';
import type { DramaOption, FilterGroup, PropertyDef, SavedView, SortRule, ViewConfig } from '../lib/types';
import { countActiveFilterRules } from '../lib/viewEngine';
import { isTauriRuntime } from '../platform';
import { FilterPopover, GroupPopover, SortPopover } from './FilterSortGroupMenus';

const PALETTES: Array<{ id: PaletteId; label: string; swatch: string }> = [
  { id: 'jade', label: 'Jade', swatch: '#174042' },
  { id: 'matcha', label: 'Matcha', swatch: '#d5e4d6' },
];

interface ViewToolbarProps {
  views: SavedView[];
  activeView: SavedView | null;
  onSelectView: (viewId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  properties: PropertyDef[];
  optionsByProperty: Map<string, DramaOption[]>;
  isOwner: boolean;
  canEdit: boolean;
  palette: PaletteId;
  onPaletteChange: (p: PaletteId) => void;
  onUpdateConfig: (patch: Partial<ViewConfig>) => void;
  onCreateDrama: () => void;
  onCreateView: (name: string, layout: 'gallery' | 'table') => Promise<void>;
  onRenameView: (viewId: string, name: string) => Promise<void>;
  onDuplicateView: (viewId: string) => Promise<void>;
  onDeleteView: (viewId: string) => Promise<void>;
  onOpenManageOptions: () => void;
  onOpenManageProperties: () => void;
  onOpenDataModal: () => void;
}

export function ViewToolbar({
  views,
  activeView,
  onSelectView,
  searchQuery,
  onSearchChange,
  properties,
  optionsByProperty,
  isOwner,
  canEdit,
  palette,
  onPaletteChange,
  onUpdateConfig,
  onCreateDrama,
  onCreateView,
  onRenameView,
  onDuplicateView,
  onDeleteView,
  onOpenManageOptions,
  onOpenManageProperties,
  onOpenDataModal,
}: ViewToolbarProps) {
  const [openMenu, setOpenMenu] = useState<
    'filter' | 'sort' | 'group' | 'settings' | 'properties' | 'newView' | 'viewActions' | null
  >(null);
  const [newViewName, setNewViewName] = useState('');
  const [newViewLayout, setNewViewLayout] = useState<'gallery' | 'table'>('gallery');
  const [renamingView, setRenamingView] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        return;
      }
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    function onCloseOverlay(e: Event) {
      if (openMenu !== null) {
        e.preventDefault();
        setOpenMenu(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('drama-close-overlay', onCloseOverlay);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('drama-close-overlay', onCloseOverlay);
    };
  }, [openMenu]);

  const config = activeView?.config || {};
  const activeFilterCount = countActiveFilterRules(config.filters);
  const activeSortCount = config.sorts?.length || 0;
  const activeGroupBy = config.groupBy;
  const visibleKeys =
    config.visibleProperties ||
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

  function togglePropertyVisibility(key: string) {
    if (key === 'title' && activeView?.layout === 'table') return;
    const exists = visibleKeys.includes(key);
    const next = exists ? visibleKeys.filter((k) => k !== key) : [...visibleKeys, key];
    onUpdateConfig({ visibleProperties: next });
  }

  function moveProperty(key: string, dir: -1 | 1) {
    const idx = visibleKeys.indexOf(key);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= visibleKeys.length) return;
    const next = [...visibleKeys];
    [next[idx], next[target]] = [next[target], next[idx]];
    onUpdateConfig({ visibleProperties: next });
  }

  const orderedPropertyDefs = [
    ...visibleKeys
      .map((k) => properties.find((p) => p.key === k))
      .filter((p): p is PropertyDef => Boolean(p)),
    ...properties.filter((p) => !visibleKeys.includes(p.key)),
  ];

  async function handleCreateViewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newViewName.trim()) return;
    await onCreateView(newViewName.trim(), newViewLayout);
    setNewViewName('');
    setOpenMenu(null);
  }

  return (
    <nav
      style={{
        backgroundColor: 'var(--surface-solid)',
        borderColor: 'var(--divider)',
        top: 'var(--safe-top)',
      }}
      className={`sticky border-y ${openMenu !== null ? 'z-50' : 'z-30'}`}
    >
      {openMenu !== null ? (
        <div
          className="fixed inset-0 z-40 bg-black/45 md:hidden"
          onClick={() => setOpenMenu(null)}
          aria-hidden="true"
        />
      ) : null}

      <div className="mx-auto flex max-w-[1440px] flex-col md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-3 md:px-8 lg:px-12">
        {/* View Tabs + Owner View CRUD */}
        <div
          style={{ borderColor: 'var(--divider)' }}
          className="no-scrollbar flex w-full items-center gap-3.5 overflow-x-auto border-b px-4 md:w-auto md:gap-4 md:overflow-visible md:border-b-0 md:px-0"
        >
          {views.map((view) => {
            const active = view.id === activeView?.id;
            return (
              <div key={view.id} className="relative flex shrink-0 items-center gap-1">
                {canEdit && active && renamingView ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (renameDraft.trim()) {
                        await onRenameView(view.id, renameDraft.trim());
                      }
                      setRenamingView(false);
                    }}
                    className="py-2"
                  >
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={() => setRenamingView(false)}
                      autoFocus
                      style={{ borderColor: 'var(--accent)', color: 'var(--text-primary)' }}
                      className="w-28 rounded border bg-transparent px-1.5 py-0.5 text-xs font-semibold focus:outline-none"
                    />
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onSelectView(view.id);
                    }}
                    style={{
                      borderColor: active ? 'var(--accent)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                    className="whitespace-nowrap border-b-2 py-3 text-xs font-semibold uppercase tracking-[0.14em] transition-colors sm:text-[13px]"
                  >
                    {view.name}
                  </button>
                )}

                {canEdit && active && !renamingView ? (
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenu((m) => (m === 'viewActions' ? null : 'viewActions'))
                    }
                    style={{ color: 'var(--text-muted)' }}
                    className="rounded p-1.5 hover:opacity-100 md:p-1"
                    title="View actions"
                    aria-label="View actions"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                ) : null}

                {canEdit && active && openMenu === 'viewActions' ? (
                  <div
                    style={{
                      backgroundColor: 'var(--surface-elevated)',
                      borderColor: 'var(--divider-strong)',
                      color: 'var(--text-primary)',
                    }}
                    className="animate-popover fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.75rem)] z-50 rounded-2xl border p-2 shadow-2xl md:absolute md:inset-x-auto md:bottom-auto md:left-0 md:top-full md:mt-1 md:w-44 md:rounded-xl md:p-1.5"
                  >
                    <div className="mb-1 flex items-center justify-between px-2 py-1 md:hidden">
                      <span
                        style={{ color: 'var(--accent)' }}
                        className="font-mono-num text-[11px] font-semibold uppercase tracking-wider"
                      >
                        {view.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setOpenMenu(null)}
                        style={{ color: 'var(--text-muted)' }}
                        className="p-1"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameDraft(view.name);
                        setRenamingView(true);
                        setOpenMenu(null);
                      }}
                      className="row-hover-tint flex min-h-[38px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs md:min-h-0"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Rename view</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setOpenMenu(null);
                        await onDuplicateView(view.id);
                      }}
                      className="row-hover-tint flex min-h-[38px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs md:min-h-0"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Duplicate view</span>
                    </button>
                    {views.length > 1 ? (
                      <button
                        type="button"
                        onClick={async () => {
                          setOpenMenu(null);
                          await onDeleteView(view.id);
                        }}
                        className="row-hover-tint flex min-h-[38px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-rose-400 md:min-h-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete view</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}

          {canEdit ? (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'newView' ? null : 'newView'))}
                style={{ color: 'var(--text-muted)' }}
                className="rounded-full p-1.5 hover:opacity-100 md:p-1"
                title="Add new view"
                aria-label="Add new view"
              >
                <Plus className="h-4 w-4" />
              </button>

              {openMenu === 'newView' ? (
                <form
                  onSubmit={handleCreateViewSubmit}
                  style={{
                    backgroundColor: 'var(--surface-elevated)',
                    borderColor: 'var(--divider-strong)',
                    color: 'var(--text-primary)',
                  }}
                  className="animate-popover fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.75rem)] z-50 space-y-2.5 rounded-2xl border p-4 shadow-2xl md:absolute md:inset-x-auto md:bottom-auto md:left-0 md:top-full md:mt-2 md:w-60 md:p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span
                      style={{ color: 'var(--accent)' }}
                      className="font-mono-num text-[11px] font-semibold uppercase"
                    >
                      New saved view
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenMenu(null)}
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={newViewName}
                    onChange={(e) => setNewViewName(e.target.value)}
                    placeholder="View name..."
                    autoFocus
                    style={{ borderColor: 'var(--divider-strong)' }}
                    className="min-h-[36px] w-full rounded-lg border bg-transparent px-2.5 py-1.5 text-xs focus:outline-none"
                  />
                  <div
                    style={{ borderColor: 'var(--divider)' }}
                    className="grid grid-cols-2 gap-1 rounded-xl border p-1"
                  >
                    {(['gallery', 'table'] as const).map((lay) => (
                      <button
                        key={lay}
                        type="button"
                        onClick={() => setNewViewLayout(lay)}
                        style={
                          newViewLayout === lay
                            ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                            : { color: 'var(--text-secondary)' }
                        }
                        className="rounded-lg py-1.5 text-xs font-medium capitalize"
                      >
                        {lay}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    className="min-h-[36px] w-full rounded-full py-1.5 text-xs font-semibold"
                  >
                    Create view
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}

          <span style={{ color: 'var(--divider-strong)' }} className="shrink-0 select-none text-xs">
            |
          </span>

          <Link
            to="/journey"
            style={{ color: 'var(--accent)' }}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap py-3 text-xs font-semibold uppercase tracking-[0.14em] transition hover:opacity-80 sm:text-[13px]"
            title="Switch to 2.5D Journey View"
          >
            <Compass className="h-3.5 w-3.5" />
            <span>Journey</span>
          </Link>
        </div>

        {/* Controls: Mobile 2-row (Search+CTA, then labeled chip strip); Desktop single flex row */}
        <div className="flex w-full flex-col gap-2 px-4 py-2.5 md:w-auto md:flex-1 md:flex-row md:flex-wrap md:items-center md:justify-end md:px-0 md:py-2">
          {/* Mobile Row A: Search + Theme + Primary New CTA */}
          <div className="flex w-full items-center gap-2 md:contents">
            {/* Search */}
            <div className="relative order-1 flex min-w-0 flex-1 items-center md:order-3 md:w-48 md:flex-none lg:w-56">
              <Search
                style={{ color: 'var(--text-muted)' }}
                className="pointer-events-none absolute left-3 h-3.5 w-3.5"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search dramas..."
                style={{
                  color: 'var(--text-primary)',
                  borderColor: 'var(--divider)',
                  backgroundColor: 'var(--surface-hover)',
                }}
                className="min-h-[36px] w-full rounded-full border py-1.5 pl-8 pr-7 text-xs placeholder:opacity-60 focus:outline-none md:min-h-0"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  style={{ color: 'var(--text-muted)' }}
                  className="absolute right-2.5 p-0.5 hover:opacity-80"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd
                  style={{ color: 'var(--text-muted)' }}
                  className="pointer-events-none absolute right-2.5 hidden font-mono-num text-[10px] md:inline"
                >
                  /
                </kbd>
              )}
            </div>

            {/* Jade / Matcha switcher */}
            <div
              style={{ borderColor: 'var(--divider)' }}
              className="order-2 flex shrink-0 items-center gap-0.5 rounded-full border p-0.5 md:order-1"
              title="Switch theme"
            >
              {PALETTES.map((p) => {
                const active = palette === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onPaletteChange(p.id)}
                    style={{
                      color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                      backgroundColor: active ? 'var(--surface-hover)' : 'transparent',
                    }}
                    className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium md:min-h-0"
                    aria-label={`Switch to ${p.label} theme`}
                  >
                    <span
                      style={{ backgroundColor: p.swatch, borderColor: 'var(--divider-strong)' }}
                      className="h-2.5 w-2.5 rounded-full border"
                    />
                    <span className="hidden lg:inline">{p.label}</span>
                  </button>
                );
              })}
            </div>

            {isTauriRuntime() || isOwner ? (
              <Link
                to="/settings"
                style={{ borderColor: 'var(--divider)', color: 'var(--text-secondary)' }}
                className="hidden items-center gap-1 rounded-full border p-1.5 text-xs font-medium hover:opacity-80 md:order-2 md:inline-flex"
                title="Settings & Updates (Ctrl+,)"
                aria-label="Settings"
              >
                <Settings className="h-3.5 w-3.5" />
              </Link>
            ) : null}

            {canEdit ? (
              <button
                type="button"
                onClick={onCreateDrama}
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
                className="order-3 inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-sm transition hover:opacity-90 md:order-last md:min-h-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New</span>
              </button>
            ) : null}
          </div>

          {/* Mobile Row B: Scrollable Labeled Chip Strip */}
          <div className="no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto pb-0.5 md:contents">
            {/* Filter */}
            <div className="relative shrink-0 md:order-4">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'filter' ? null : 'filter'))}
                style={{
                  color:
                    openMenu === 'filter' || activeFilterCount > 0
                      ? 'var(--accent)'
                      : 'var(--text-secondary)',
                  borderColor:
                    openMenu === 'filter' || activeFilterCount > 0
                      ? 'var(--accent)'
                      : 'var(--divider)',
                  backgroundColor: openMenu === 'filter' ? 'var(--surface-hover)' : 'transparent',
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium md:min-h-0 md:px-2.5"
              >
                <Filter className="h-3.5 w-3.5 shrink-0" />
                <span>Filter</span>
                {activeFilterCount > 0 ? (
                  <span className="font-mono-num text-[10px]">({activeFilterCount})</span>
                ) : null}
              </button>
              {openMenu === 'filter' ? (
                <FilterPopover
                  filters={config.filters || { operator: 'AND', rules: [] }}
                  properties={properties}
                  optionsByProperty={optionsByProperty}
                  onChange={(next: FilterGroup) => onUpdateConfig({ filters: next })}
                  onClose={() => setOpenMenu(null)}
                />
              ) : null}
            </div>

            {/* Sort */}
            <div className="relative shrink-0 md:order-5">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'sort' ? null : 'sort'))}
                style={{
                  color:
                    openMenu === 'sort' || activeSortCount > 0
                      ? 'var(--accent)'
                      : 'var(--text-secondary)',
                  borderColor:
                    openMenu === 'sort' || activeSortCount > 0
                      ? 'var(--accent)'
                      : 'var(--divider)',
                  backgroundColor: openMenu === 'sort' ? 'var(--surface-hover)' : 'transparent',
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium md:min-h-0 md:px-2.5"
              >
                <ArrowUpDown className="h-3.5 w-3.5 shrink-0" />
                <span>Sort</span>
                {activeSortCount > 0 ? (
                  <span className="font-mono-num text-[10px]">({activeSortCount})</span>
                ) : null}
              </button>
              {openMenu === 'sort' ? (
                <SortPopover
                  sorts={config.sorts || []}
                  properties={properties}
                  onChange={(next: SortRule[]) => onUpdateConfig({ sorts: next })}
                  onClose={() => setOpenMenu(null)}
                />
              ) : null}
            </div>

            {/* Group by */}
            <div className="relative shrink-0 md:order-6">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'group' ? null : 'group'))}
                style={{
                  color:
                    openMenu === 'group' || activeGroupBy
                      ? 'var(--accent)'
                      : 'var(--text-secondary)',
                  borderColor:
                    openMenu === 'group' || activeGroupBy
                      ? 'var(--accent)'
                      : 'var(--divider)',
                  backgroundColor: openMenu === 'group' ? 'var(--surface-hover)' : 'transparent',
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium md:min-h-0 md:px-2.5"
              >
                <Layers className="h-3.5 w-3.5 shrink-0" />
                <span>Group</span>
              </button>
              {openMenu === 'group' ? (
                <GroupPopover
                  groupBy={activeGroupBy}
                  properties={properties}
                  onChange={(next) => onUpdateConfig({ groupBy: next })}
                  onClose={() => setOpenMenu(null)}
                />
              ) : null}
            </div>

            {/* Editorial-only Controls (Properties, Options, Display, Import/Export) */}
            {canEdit ? (
              <>
                <div className="relative shrink-0 md:order-7">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'properties' ? null : 'properties'))}
                    style={{
                      color: openMenu === 'properties' ? 'var(--accent)' : 'var(--text-secondary)',
                      borderColor: openMenu === 'properties' ? 'var(--accent)' : 'var(--divider)',
                      backgroundColor: openMenu === 'properties' ? 'var(--surface-hover)' : 'transparent',
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium md:min-h-0 md:px-2.5"
                  >
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                    <span className="md:hidden">Fields</span>
                    <span className="hidden md:inline">Properties</span>
                  </button>

                  {openMenu === 'properties' ? (
                    <div
                      style={{
                        backgroundColor: 'var(--surface-elevated)',
                        borderColor: 'var(--divider-strong)',
                        color: 'var(--text-primary)',
                      }}
                      className="animate-popover fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.75rem)] z-50 rounded-2xl border p-4 shadow-2xl md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:top-full md:mt-2 md:w-72 md:max-w-[calc(100vw-2rem)] md:p-3.5"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span
                          style={{ color: 'var(--accent)' }}
                          className="font-mono-num text-[11px] font-semibold uppercase tracking-wider"
                        >
                          {activeView?.layout === 'table' ? 'Table columns' : 'Visible fields'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setOpenMenu(null)}
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="max-h-[48dvh] space-y-1 overflow-y-auto pr-1 md:max-h-72">
                        {orderedPropertyDefs.map((prop) => {
                          const visible = visibleKeys.includes(prop.key);
                          const idx = visibleKeys.indexOf(prop.key);
                          const locked = prop.key === 'title' && activeView?.layout === 'table';
                          return (
                            <div
                              key={prop.key}
                              className="row-hover-tint flex items-center justify-between rounded-lg px-1.5 py-1.5 text-xs"
                            >
                              <label className="flex flex-1 cursor-pointer items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={visible}
                                  disabled={locked}
                                  onChange={() => togglePropertyVisibility(prop.key)}
                                />
                                <span style={{ color: visible ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                                  {prop.label}
                                </span>
                              </label>
                              {visible ? (
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    disabled={idx <= 0 || (activeView?.layout === 'table' && idx <= 1)}
                                    onClick={() => moveProperty(prop.key, -1)}
                                    className="p-1.5 opacity-70 hover:opacity-100 disabled:opacity-25 md:p-1"
                                  >
                                    <ArrowUp className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === -1 || idx >= visibleKeys.length - 1 || locked}
                                    onClick={() => moveProperty(prop.key, 1)}
                                    className="p-1.5 opacity-70 hover:opacity-100 disabled:opacity-25 md:p-1"
                                  >
                                    <ArrowDown className="h-3 w-3" />
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                      <div
                        style={{ borderColor: 'var(--divider)' }}
                        className="mt-2 flex items-center justify-between border-t pt-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            onOpenManageProperties();
                          }}
                          style={{ color: 'var(--accent)' }}
                          className="text-xs font-medium hover:underline"
                        >
                          Add / edit properties...
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenManageOptions();
                  }}
                  style={{
                    color: 'var(--text-secondary)',
                    borderColor: 'var(--divider)',
                  }}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium hover:opacity-80 md:order-8 md:min-h-0 md:px-2.5"
                  title="Manage options"
                >
                  <Settings2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="md:hidden lg:inline">Options</span>
                </button>

                <div className="relative shrink-0 md:order-9">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'settings' ? null : 'settings'))}
                    style={{
                      color: openMenu === 'settings' ? 'var(--accent)' : 'var(--text-secondary)',
                      borderColor: openMenu === 'settings' ? 'var(--accent)' : 'var(--divider)',
                      backgroundColor: openMenu === 'settings' ? 'var(--surface-hover)' : 'transparent',
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium md:min-h-0 md:px-2.5"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                    <span className="md:hidden lg:inline">Display</span>
                  </button>

                  {openMenu === 'settings' ? (
                    <div
                      style={{
                        backgroundColor: 'var(--surface-elevated)',
                        borderColor: 'var(--divider-strong)',
                        color: 'var(--text-primary)',
                      }}
                      className="animate-popover fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.75rem)] z-50 space-y-3 rounded-2xl border p-4 shadow-2xl md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:top-full md:mt-2 md:w-64 md:max-w-[calc(100vw-2rem)] md:p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span
                          style={{ color: 'var(--accent)' }}
                          className="font-mono-num text-[11px] font-semibold uppercase tracking-wider"
                        >
                          Layout settings
                        </span>
                        <button
                          type="button"
                          onClick={() => setOpenMenu(null)}
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {activeView?.layout === 'gallery' ? (
                        <>
                          <div>
                            <div
                              style={{ color: 'var(--text-muted)' }}
                              className="mb-1.5 text-[11px] font-medium"
                            >
                              Card density
                            </div>
                            <div
                              style={{ borderColor: 'var(--divider)' }}
                              className="grid grid-cols-3 gap-1 rounded-xl border p-1"
                            >
                              {(
                                [
                                  { id: 'small', label: 'Compact' },
                                  { id: 'medium', label: 'Stage' },
                                  { id: 'large', label: 'Spread' },
                                ] as const
                              ).map((sz) => {
                                const active = (config.cardSize || 'medium') === sz.id;
                                return (
                                  <button
                                    key={sz.id}
                                    type="button"
                                    onClick={() => onUpdateConfig({ cardSize: sz.id })}
                                    style={
                                      active
                                        ? {
                                            backgroundColor: 'var(--accent)',
                                            color: 'var(--accent-contrast)',
                                          }
                                        : { color: 'var(--text-secondary)' }
                                    }
                                    className="rounded-lg py-1.5 text-xs font-medium md:py-1"
                                  >
                                    {sz.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div>
                            <div
                              style={{ color: 'var(--text-muted)' }}
                              className="mb-1.5 text-[11px] font-medium"
                            >
                              Still fit
                            </div>
                            <div
                              style={{ borderColor: 'var(--divider)' }}
                              className="grid grid-cols-2 gap-1 rounded-xl border p-1"
                            >
                              {(
                                [
                                  { id: 'cover', label: 'Fill (16:9)' },
                                  { id: 'contain', label: 'Contain' },
                                ] as const
                              ).map((fit) => {
                                const active = (config.imageFit || 'cover') === fit.id;
                                return (
                                  <button
                                    key={fit.id}
                                    type="button"
                                    onClick={() => onUpdateConfig({ imageFit: fit.id })}
                                    style={
                                      active
                                        ? {
                                            backgroundColor: 'var(--accent)',
                                            color: 'var(--accent-contrast)',
                                          }
                                        : { color: 'var(--text-secondary)' }
                                    }
                                    className="rounded-lg py-1.5 text-xs font-medium md:py-1"
                                  >
                                    {fit.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <label className="flex cursor-pointer items-center justify-between pt-1 text-xs">
                            <span>Show rank numbers</span>
                            <input
                              type="checkbox"
                              checked={config.showRankBadge !== false}
                              onChange={(e) => onUpdateConfig({ showRankBadge: e.target.checked })}
                            />
                          </label>

                          <label className="flex cursor-pointer items-center justify-between text-xs">
                            <span>Compact tag rows</span>
                            <input
                              type="checkbox"
                              checked={config.compactTags !== false}
                              onChange={(e) => onUpdateConfig({ compactTags: e.target.checked })}
                            />
                          </label>
                        </>
                      ) : (
                        <label className="flex cursor-pointer items-center justify-between text-xs">
                          <span>Wrap long table cells</span>
                          <input
                            type="checkbox"
                            checked={config.wrapCells !== false}
                            onChange={(e) => onUpdateConfig({ wrapCells: e.target.checked })}
                          />
                        </label>
                      )}
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenDataModal();
                  }}
                  style={{
                    color: 'var(--text-secondary)',
                    borderColor: 'var(--divider)',
                  }}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium hover:opacity-80 md:order-10 md:min-h-0 md:px-2.5"
                  title="Import & Export CSV / JSON / Notion"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                  <span className="md:hidden lg:inline">Data</span>
                </button>
              </>
            ) : null}

            {isTauriRuntime() || isOwner ? (
              <Link
                to="/settings"
                style={{ borderColor: 'var(--divider)', color: 'var(--text-secondary)' }}
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium hover:opacity-80 md:hidden"
              >
                <Settings className="h-3.5 w-3.5 shrink-0" />
                <span>Settings</span>
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </nav>
  );
}
