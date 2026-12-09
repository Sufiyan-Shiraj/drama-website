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
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
      }}
      className="sticky top-0 z-30 border-y"
    >
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 sm:px-8 md:px-12">
        {/* View Tabs + Owner View CRUD */}
        <div className="flex flex-wrap items-center gap-4">
          {views.map((view) => {
            const active = view.id === activeView?.id;
            return (
              <div key={view.id} className="relative flex items-center gap-1">
                {isOwner && active && renamingView ? (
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
                    className="border-b-2 py-3 text-xs font-semibold uppercase tracking-[0.14em] transition-colors sm:text-[13px]"
                  >
                    {view.name}
                  </button>
                )}

                {isOwner && active && !renamingView ? (
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenu((m) => (m === 'viewActions' ? null : 'viewActions'))
                    }
                    style={{ color: 'var(--text-muted)' }}
                    className="rounded p-1 hover:opacity-100"
                    title="View actions"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                ) : null}

                {isOwner && active && openMenu === 'viewActions' ? (
                  <div
                    style={{
                      backgroundColor: 'var(--surface-elevated)',
                      borderColor: 'var(--divider-strong)',
                      color: 'var(--text-primary)',
                    }}
                    className="animate-popover absolute left-0 top-full z-40 mt-1 w-44 rounded-xl border p-1.5 shadow-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setRenameDraft(view.name);
                        setRenamingView(true);
                        setOpenMenu(null);
                      }}
                      className="row-hover-tint flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs"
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
                      className="row-hover-tint flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs"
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
                        className="row-hover-tint flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-rose-400"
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

          {isOwner ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'newView' ? null : 'newView'))}
                style={{ color: 'var(--text-muted)' }}
                className="rounded-full p-1 hover:opacity-100"
                title="Add new view"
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
                  className="animate-popover absolute left-0 z-40 mt-2 w-60 space-y-2.5 rounded-2xl border p-3.5 shadow-2xl"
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
                    className="w-full rounded-lg border bg-transparent px-2.5 py-1.5 text-xs focus:outline-none"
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
                        className="rounded-lg py-1 text-xs font-medium capitalize"
                      >
                        {lay}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    className="w-full rounded-full py-1.5 text-xs font-semibold"
                  >
                    Create view
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}

          <span style={{ color: 'var(--divider-strong)' }} className="select-none text-xs">
            |
          </span>

          <Link
            to="/journey"
            style={{ color: 'var(--accent)' }}
            className="inline-flex items-center gap-1.5 py-3 text-xs font-semibold uppercase tracking-[0.14em] transition hover:opacity-80 sm:text-[13px]"
            title="Switch to 2.5D Journey View"
          >
            <Compass className="h-3.5 w-3.5" />
            <span>Journey</span>
          </Link>
        </div>

        {/* Right Controls: Theme + Search + Filter/Sort/Group + Owner-only Tools */}
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2 py-2">
          {/* Jade / Matcha switcher */}
          <div
            style={{ borderColor: 'var(--divider)' }}
            className="flex items-center gap-0.5 rounded-full border p-0.5"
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
                  className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium"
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
              className="inline-flex items-center gap-1 rounded-full border p-1.5 text-xs font-medium hover:opacity-80"
              title="Settings & Updates (Ctrl+,)"
              aria-label="Settings"
            >
              <Settings className="h-3.5 w-3.5" />
            </Link>
          ) : null}

          <div className="relative flex w-full items-center sm:w-48 md:w-56">
            <Search
              style={{ color: 'var(--text-muted)' }}
              className="pointer-events-none absolute left-3 h-3.5 w-3.5"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search..."
              style={{
                color: 'var(--text-primary)',
                borderColor: 'var(--divider)',
                backgroundColor: 'var(--surface-hover)',
              }}
              className="w-full rounded-full border py-1.5 pl-8 pr-7 text-xs placeholder:opacity-60 focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                style={{ color: 'var(--text-muted)' }}
                className="absolute right-2.5 hover:opacity-80"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd
                style={{ color: 'var(--text-muted)' }}
                className="pointer-events-none absolute right-2.5 hidden font-mono-num text-[10px] sm:inline"
              >
                /
              </kbd>
            )}
          </div>

          {/* Filter */}
          <div className="relative">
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
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium"
            >
              <Filter className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Filter</span>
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
          <div className="relative">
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
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sort</span>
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
          <div className="relative">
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
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium"
            >
              <Layers className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Group</span>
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

          {/* Owner-only Controls (Properties, Options, Display, Import/Export, New) */}
          {isOwner ? (
            <>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'properties' ? null : 'properties'))}
                  style={{
                    color: openMenu === 'properties' ? 'var(--accent)' : 'var(--text-secondary)',
                    borderColor: openMenu === 'properties' ? 'var(--accent)' : 'var(--divider)',
                    backgroundColor: openMenu === 'properties' ? 'var(--surface-hover)' : 'transparent',
                  }}
                  className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Properties</span>
                </button>

                {openMenu === 'properties' ? (
                  <div
                    style={{
                      backgroundColor: 'var(--surface-elevated)',
                      borderColor: 'var(--divider-strong)',
                      color: 'var(--text-primary)',
                    }}
                    className="animate-popover absolute right-0 z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border p-3.5 shadow-2xl"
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
                    <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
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
                                  className="p-1 opacity-70 hover:opacity-100 disabled:opacity-25"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === -1 || idx >= visibleKeys.length - 1 || locked}
                                  onClick={() => moveProperty(prop.key, 1)}
                                  className="p-1 opacity-70 hover:opacity-100 disabled:opacity-25"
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
                onClick={onOpenManageOptions}
                style={{
                  color: 'var(--text-secondary)',
                  borderColor: 'var(--divider)',
                }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium hover:opacity-80"
                title="Manage options"
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Options</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'settings' ? null : 'settings'))}
                  style={{
                    color: openMenu === 'settings' ? 'var(--accent)' : 'var(--text-secondary)',
                    borderColor: openMenu === 'settings' ? 'var(--accent)' : 'var(--divider)',
                    backgroundColor: openMenu === 'settings' ? 'var(--surface-hover)' : 'transparent',
                  }}
                  className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">Display</span>
                </button>

                {openMenu === 'settings' ? (
                  <div
                    style={{
                      backgroundColor: 'var(--surface-elevated)',
                      borderColor: 'var(--divider-strong)',
                      color: 'var(--text-primary)',
                    }}
                    className="animate-popover absolute right-0 z-40 mt-2 w-64 max-w-[calc(100vw-2rem)] space-y-3 rounded-2xl border p-3.5 shadow-2xl"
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
                            Editorial mode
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
                                  className="rounded-lg py-1 text-xs font-medium"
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
                                  className="rounded-lg py-1 text-xs font-medium"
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
                onClick={onOpenDataModal}
                style={{
                  color: 'var(--text-secondary)',
                  borderColor: 'var(--divider)',
                }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium hover:opacity-80"
                title="Import & Export CSV / JSON / Notion"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Data</span>
              </button>

              <button
                type="button"
                onClick={onCreateDrama}
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
                className="inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-sm transition hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                New
              </button>
            </>
          ) : null}
        </div>
      </div>
    </nav>
  );
}
