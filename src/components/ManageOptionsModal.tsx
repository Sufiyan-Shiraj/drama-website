import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Shuffle, Trash2, X } from 'lucide-react';
import {
  NOTION_COLOR_LABELS,
  NOTION_COLOR_ORDER,
  getNotionPillVars,
  pickRandomColor,
} from '../lib/colors';
import type { Drama, DramaOption, NotionColor, PropertyDef } from '../lib/types';
import { getDramaPropertyValue } from '../lib/formatters';
import { OptionPill } from './OptionPill';

interface ManageOptionsModalProps {
  initialPropertyKey?: string | null;
  properties: PropertyDef[];
  optionsByProperty: Map<string, DramaOption[]>;
  dramas: Drama[];
  onAddOption: (input: {
    property: string;
    name: string;
    color?: NotionColor;
    group_name?: 'to-do' | 'in-progress' | 'complete' | null;
  }) => Promise<DramaOption>;
  onRenameOption: (
    optionId: string,
    property: string,
    oldName: string,
    newName: string
  ) => Promise<void>;
  onRecolorOption: (
    optionId: string,
    color: NotionColor,
    group_name?: 'to-do' | 'in-progress' | 'complete' | null
  ) => Promise<void>;
  onReorderOptions: (property: string, orderedIds: string[]) => Promise<void>;
  onDeleteOption: (optionId: string, property: string, optionName: string) => Promise<void>;
  onClose: () => void;
}

export function ManageOptionsModal({
  initialPropertyKey,
  properties,
  optionsByProperty,
  dramas,
  onAddOption,
  onRenameOption,
  onRecolorOption,
  onReorderOptions,
  onDeleteOption,
  onClose,
}: ManageOptionsModalProps) {
  const optionProperties = properties.filter(
    (p) => p.type === 'select' || p.type === 'multi-select' || p.type === 'status'
  );
  const [selectedPropKey, setSelectedPropKey] = useState<string>(
    initialPropertyKey && optionProperties.some((p) => p.key === initialPropertyKey)
      ? initialPropertyKey
      : optionProperties[0]?.key || 'genres'
  );

  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<NotionColor | 'random'>('random');
  const [newGroup, setNewGroup] = useState<'to-do' | 'in-progress' | 'complete'>('to-do');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [colorPickerId, setColorPickerId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    }
    function onCloseOverlay(e: Event) {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('drama-close-overlay', onCloseOverlay, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('drama-close-overlay', onCloseOverlay, true);
    };
  }, [onClose]);

  const activeProp = optionProperties.find((p) => p.key === selectedPropKey);
  const currentOptions = optionsByProperty.get(selectedPropKey) || [];
  const isStatus = activeProp?.type === 'status';

  function countUsage(optionName: string): number {
    return dramas.filter((d) => {
      const val = getDramaPropertyValue(d, selectedPropKey);
      return Array.isArray(val) ? val.includes(optionName) : val === optionName;
    }).length;
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || busy) return;
    setBusy(true);
    try {
      await onAddOption({
        property: selectedPropKey,
        name: newName.trim(),
        color: newColor === 'random' ? pickRandomColor() : newColor,
        group_name: isStatus ? newGroup : null,
      });
      setNewName('');
    } finally {
      setBusy(false);
    }
  }

  async function handleRenameSubmit(opt: DramaOption) {
    if (!editDraft.trim() || editDraft.trim() === opt.name) {
      setEditingId(null);
      return;
    }
    setBusy(true);
    try {
      await onRenameOption(opt.id, selectedPropKey, opt.name, editDraft.trim());
      setEditingId(null);
    } finally {
      setBusy(false);
    }
  }

  async function moveOption(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= currentOptions.length) return;
    const ids = currentOptions.map((o) => o.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    await onReorderOptions(selectedPropKey, ids);
  }

  return (
    <div
      style={{
        paddingTop: 'calc(var(--safe-top) + 1rem)',
        paddingBottom: 'calc(var(--safe-bottom) + 1rem)',
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Manage options"
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderColor: 'var(--divider-strong)',
          color: 'var(--text-primary)',
        }}
        className="animate-modal-in flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{ borderColor: 'var(--divider)' }}
          className="flex items-center justify-between border-b px-5 py-3.5"
        >
          <h2 className="font-display text-lg font-bold">Manage Options</h2>
          <button type="button" onClick={onClose} style={{ color: 'var(--text-muted)' }}>
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Property tabs */}
        <div
          style={{ borderColor: 'var(--divider)' }}
          className="flex flex-wrap gap-1.5 border-b px-5 py-2.5"
        >
          {optionProperties.map((p) => {
            const active = p.key === selectedPropKey;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => {
                  setSelectedPropKey(p.key);
                  setEditingId(null);
                  setColorPickerId(null);
                  setConfirmDeleteId(null);
                }}
                style={
                  active
                    ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                    : { color: 'var(--text-secondary)', borderColor: 'var(--divider)' }
                }
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  active ? 'border-transparent' : ''
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Add new option row */}
        <form
          onSubmit={handleAdd}
          style={{ borderColor: 'var(--divider)' }}
          className="flex flex-wrap items-center gap-2 border-b px-5 py-3"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={`Add ${activeProp?.label || 'option'}...`}
            style={{
              borderColor: 'var(--divider-strong)',
              color: 'var(--text-primary)',
            }}
            className="min-w-[160px] flex-1 rounded border bg-transparent px-2.5 py-1.5 text-xs focus:outline-none"
          />

          <select
            value={newColor}
            onChange={(e) => setNewColor(e.target.value as NotionColor | 'random')}
            style={{
              borderColor: 'var(--divider-strong)',
              backgroundColor: 'var(--surface-solid)',
              color: 'var(--text-primary)',
            }}
            className="rounded border px-2 py-1.5 text-xs"
          >
            <option value="random">Random color</option>
            {NOTION_COLOR_ORDER.map((c) => (
              <option key={c} value={c}>
                {NOTION_COLOR_LABELS[c]}
              </option>
            ))}
          </select>

          {isStatus ? (
            <select
              value={newGroup}
              onChange={(e) =>
                setNewGroup(e.target.value as 'to-do' | 'in-progress' | 'complete')
              }
              style={{
                borderColor: 'var(--divider-strong)',
                backgroundColor: 'var(--surface-solid)',
                color: 'var(--text-primary)',
              }}
              className="rounded border px-2 py-1.5 text-xs"
            >
              <option value="to-do">To-do</option>
              <option value="in-progress">In progress</option>
              <option value="complete">Complete</option>
            </select>
          ) : null}

          <button
            type="submit"
            disabled={busy || !newName.trim()}
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            className="inline-flex items-center gap-1 rounded px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </form>

        {/* Option list */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          <div className="divide-y" style={{ borderColor: 'var(--divider)' }}>
            {currentOptions.map((opt, idx) => {
              const usage = countUsage(opt.name);
              const isEditing = editingId === opt.id;
              const isColorOpen = colorPickerId === opt.id;
              const isDeleting = confirmDeleteId === opt.id;

              return (
                <div
                  key={opt.id}
                  style={{ borderColor: 'var(--divider)' }}
                  className="py-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleRenameSubmit(opt);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            autoFocus
                            style={{
                              borderColor: 'var(--accent)',
                              color: 'var(--text-primary)',
                            }}
                            className="rounded border bg-transparent px-2 py-0.5 text-xs focus:outline-none"
                          />
                          <button
                            type="submit"
                            style={{ color: 'var(--accent)' }}
                            className="p-1"
                            title="Save rename"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            style={{ color: 'var(--text-muted)' }}
                            className="p-1"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <OptionPill label={opt.name} option={opt} isStatus={isStatus} size="sm" />
                      )}

                      <span style={{ color: 'var(--text-muted)' }} className="font-mono-num text-[11px]">
                        {usage} {usage === 1 ? 'drama' : 'dramas'}
                      </span>

                      {isStatus ? (
                        <select
                          value={opt.group_name || 'to-do'}
                          onChange={(e) =>
                            onRecolorOption(
                              opt.id,
                              opt.color,
                              e.target.value as 'to-do' | 'in-progress' | 'complete'
                            )
                          }
                          style={{
                            borderColor: 'var(--divider)',
                            backgroundColor: 'var(--surface-solid)',
                            color: 'var(--text-secondary)',
                          }}
                          className="rounded border px-1.5 py-0.5 text-[11px]"
                        >
                          <option value="to-do">To-do</option>
                          <option value="in-progress">In progress</option>
                          <option value="complete">Complete</option>
                        </select>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setColorPickerId(isColorOpen ? null : opt.id)}
                        style={{
                          backgroundColor: getNotionPillVars(opt.color).bg,
                          borderColor: getNotionPillVars(opt.color).bd,
                        }}
                        className="h-5 w-5 rounded border"
                        title="Change color"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(opt.id);
                          setEditDraft(opt.name);
                        }}
                        style={{ color: 'var(--text-muted)' }}
                        className="p-1 hover:opacity-100"
                        title="Rename across all dramas"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {isStatus ? (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveOption(idx, -1)}
                            style={{ color: 'var(--text-muted)' }}
                            className="p-1 disabled:opacity-25"
                            title="Move up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === currentOptions.length - 1}
                            onClick={() => moveOption(idx, 1)}
                            style={{ color: 'var(--text-muted)' }}
                            className="p-1 disabled:opacity-25"
                            title="Move down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(isDeleting ? null : opt.id)}
                        style={{ color: 'var(--danger-fg)' }}
                        className="p-1 hover:opacity-75"
                        title="Delete option"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isColorOpen ? (
                    <div className="mt-2 flex flex-wrap gap-1.5 pl-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await onRecolorOption(opt.id, pickRandomColor(opt.color));
                        }}
                        style={{
                          borderColor: 'var(--divider-strong)',
                          backgroundColor: 'var(--surface-hover)',
                          color: 'var(--text-primary)',
                        }}
                        className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium hover:opacity-85"
                        title="Pick a random color"
                      >
                        <Shuffle className="h-3 w-3" />
                        <span>Random</span>
                      </button>
                      {NOTION_COLOR_ORDER.map((c) => {
                        const v = getNotionPillVars(c);
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={async () => {
                              await onRecolorOption(opt.id, c);
                              setColorPickerId(null);
                            }}
                            style={{ backgroundColor: v.bg, color: v.fg, borderColor: v.bd }}
                            className="rounded border px-2 py-0.5 text-[11px] font-medium"
                          >
                            {NOTION_COLOR_LABELS[c]}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  {isDeleting ? (
                    <div
                      style={{
                        backgroundColor: 'var(--danger-bg)',
                        color: 'var(--danger-fg)',
                        borderColor: 'var(--danger-border)',
                      }}
                      className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded border-l-2 px-3 py-2 text-xs"
                    >
                      <span>
                        Remove &ldquo;{opt.name}&rdquo; from options and {usage}{' '}
                        {usage === 1 ? 'drama' : 'dramas'}?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="underline opacity-80 hover:opacity-100"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await onDeleteOption(opt.id, selectedPropKey, opt.name);
                              setConfirmDeleteId(null);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="rounded bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-500"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
