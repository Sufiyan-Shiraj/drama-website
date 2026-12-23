import { useEffect, useRef, useState } from 'react';
import { Check, Plus, Settings2, X } from 'lucide-react';
import { sortOptionsAlpha, sortStringsAlpha } from '../lib/formatters';
import type { DramaOption } from '../lib/types';
import { OptionPill } from './OptionPill';

interface OptionPickerProps {
  propertyKey: string;
  mode: 'select' | 'multi-select' | 'status';
  value: string | string[] | null;
  options: DramaOption[];
  onChange: (nextValue: string | string[] | null) => Promise<void>;
  onCreateOption: (name: string) => Promise<DramaOption>;
  onOpenManageOptions: (propertyKey: string) => void;
}

const STATUS_GROUPS: Array<{ id: 'to-do' | 'in-progress' | 'complete'; label: string }> = [
  { id: 'to-do', label: 'To-do' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'complete', label: 'Complete' },
];

export function OptionPicker({
  propertyKey,
  mode,
  value,
  options,
  onChange,
  onCreateOption,
  onOpenManageOptions,
}: OptionPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onOutside(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    }
    function onCloseOverlay(e: Event) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('drama-close-overlay', onCloseOverlay, true);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('drama-close-overlay', onCloseOverlay, true);
    };
  }, [open]);

  const selectedArray = Array.isArray(value) ? value : value ? [value] : [];
  const orderedSelected = mode === 'status' ? selectedArray : sortStringsAlpha(selectedArray);
  const optionByName = new Map(options.map((o) => [o.name, o]));

  const trimmed = query.trim();
  const baseFiltered = trimmed
    ? options.filter((o) => o.name.toLowerCase().includes(trimmed.toLowerCase()))
    : options;
  const filtered = mode === 'status' ? baseFiltered : sortOptionsAlpha(baseFiltered);

  const exactMatch = options.some(
    (o) => o.name.toLowerCase() === trimmed.toLowerCase()
  );

  async function toggleChoice(name: string) {
    if (mode === 'multi-select') {
      const exists = selectedArray.includes(name);
      const next = exists
        ? selectedArray.filter((v) => v !== name)
        : sortStringsAlpha([...selectedArray, name]);
      await onChange(next);
    } else {
      const next = value === name ? null : name;
      await onChange(next);
      setOpen(false);
    }
  }

  async function handleCreate() {
    if (!trimmed || creating) return;
    setCreating(true);
    try {
      const created = await onCreateOption(trimmed);
      setQuery('');
      if (mode === 'multi-select') {
        await onChange(sortStringsAlpha([...selectedArray, created.name]));
      } else {
        await onChange(created.name);
        setOpen(false);
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <div
        onClick={() => setOpen((o) => !o)}
        style={{ borderColor: open ? 'var(--accent)' : 'transparent' }}
        className="row-hover-tint flex min-h-[32px] cursor-pointer flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1"
      >
        {orderedSelected.length > 0 ? (
          orderedSelected.map((item) => (
            <span key={item} className="inline-flex items-center gap-0.5">
              <OptionPill
                label={item}
                option={optionByName.get(item)}
                isStatus={mode === 'status'}
              />
              {mode === 'multi-select' && open ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleChoice(item);
                  }}
                  style={{ color: 'var(--text-muted)' }}
                  className="ml-0.5 rounded hover:opacity-80"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </span>
          ))
        ) : (
          <span style={{ color: 'var(--text-muted)' }} className="text-xs italic opacity-75">
            Empty
          </span>
        )}
      </div>

      {open ? (
        <div
          style={{
            backgroundColor: 'var(--surface-elevated)',
            borderColor: 'var(--divider-strong)',
            color: 'var(--text-primary)',
          }}
          className="animate-popover absolute left-0 z-50 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border shadow-2xl"
        >
          <div style={{ borderColor: 'var(--divider)' }} className="border-b p-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && trimmed && !exactMatch) {
                  e.preventDefault();
                  handleCreate();
                }
              }}
              placeholder="Search or create option..."
              autoFocus
              style={{ color: 'var(--text-primary)' }}
              className="w-full bg-transparent px-1.5 py-1 text-xs focus:outline-none"
            />
          </div>

          <div className="max-h-60 overflow-y-auto p-1.5">
            {mode === 'status' ? (
              STATUS_GROUPS.map((grp) => {
                const grpItems = filtered.filter(
                  (o) => (o.group_name || 'to-do') === grp.id
                );
                if (grpItems.length === 0) return null;
                return (
                  <div key={grp.id} className="mb-2 last:mb-0">
                    <div
                      style={{ color: 'var(--text-muted)' }}
                      className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider"
                    >
                      {grp.label}
                    </div>
                    {grpItems.map((opt) => {
                      const picked = selectedArray.includes(opt.name);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => toggleChoice(opt.name)}
                          className="row-hover-tint flex w-full items-center justify-between rounded px-2 py-1.5 text-left"
                        >
                          <OptionPill label={opt.name} option={opt} isStatus />
                          {picked ? (
                            <Check style={{ color: 'var(--accent)' }} className="h-3.5 w-3.5" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                );
              })
            ) : (
              filtered.map((opt) => {
                const picked = selectedArray.includes(opt.name);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleChoice(opt.name)}
                    className="row-hover-tint flex w-full items-center justify-between rounded px-2 py-1.5 text-left"
                  >
                    <OptionPill label={opt.name} option={opt} />
                    {picked ? (
                      <Check style={{ color: 'var(--accent)' }} className="h-3.5 w-3.5" />
                    ) : null}
                  </button>
                );
              })
            )}

            {trimmed && !exactMatch ? (
              <button
                type="button"
                disabled={creating}
                onClick={handleCreate}
                style={{ color: 'var(--accent)' }}
                className="row-hover-tint mt-1 flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-xs font-medium"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create &ldquo;{trimmed}&rdquo;</span>
              </button>
            ) : null}

            {filtered.length === 0 && !trimmed ? (
              <p style={{ color: 'var(--text-muted)' }} className="px-2 py-3 text-xs">
                No options yet. Type above to create one.
              </p>
            ) : null}
          </div>

          <div style={{ borderColor: 'var(--divider)' }} className="border-t p-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenManageOptions(propertyKey);
              }}
              style={{ color: 'var(--text-muted)' }}
              className="row-hover-tint flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-xs hover:opacity-100"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Manage options...</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
