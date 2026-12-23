import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { PropertyDef, PropertyType } from '../lib/types';

interface AddPropertyModalProps {
  properties: PropertyDef[];
  onAddProperty: (input: { label: string; type: PropertyType }) => Promise<PropertyDef>;
  onRenameProperty: (propertyId: string, label: string) => Promise<void>;
  onDeleteProperty: (propertyId: string, key: string) => Promise<void>;
  onReorderProperties: (orderedIds: string[]) => Promise<void>;
  onClose: () => void;
}

const PROPERTY_TYPES: Array<{ id: PropertyType; label: string }> = [
  { id: 'text', label: 'Text' },
  { id: 'number', label: 'Number' },
  { id: 'select', label: 'Select' },
  { id: 'multi-select', label: 'Multi-select' },
  { id: 'date', label: 'Date' },
  { id: 'checkbox', label: 'Checkbox' },
  { id: 'url', label: 'URL' },
  { id: 'status', label: 'Status' },
];

export function AddPropertyModal({
  properties,
  onAddProperty,
  onRenameProperty,
  onDeleteProperty,
  onReorderProperties,
  onClose,
}: AddPropertyModalProps) {
  const [label, setLabel] = useState('');
  const [type, setType] = useState<PropertyType>('text');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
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

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim() || busy) return;
    setBusy(true);
    try {
      await onAddProperty({ label: label.trim(), type });
      setLabel('');
      setType('text');
    } finally {
      setBusy(false);
    }
  }

  async function moveProp(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= properties.length) return;
    const ids = properties.map((p) => p.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    await onReorderProperties(ids);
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
        aria-label="Manage properties"
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderColor: 'var(--divider-strong)',
          color: 'var(--text-primary)',
        }}
        className="animate-modal-in flex max-h-[86vh] w-full max-w-lg flex-col rounded-2xl border shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{ borderColor: 'var(--divider)' }}
          className="flex items-center justify-between border-b px-5 py-3.5"
        >
          <h2 className="font-display text-lg font-bold">Properties</h2>
          <button type="button" onClick={onClose} style={{ color: 'var(--text-muted)' }}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleCreate}
          style={{ borderColor: 'var(--divider)' }}
          className="flex flex-wrap items-center gap-2 border-b px-5 py-3"
        >
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="New property name..."
            style={{
              borderColor: 'var(--divider-strong)',
              color: 'var(--text-primary)',
            }}
            className="min-w-[160px] flex-1 rounded border bg-transparent px-2.5 py-1.5 text-xs focus:outline-none"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as PropertyType)}
            style={{
              borderColor: 'var(--divider-strong)',
              backgroundColor: 'var(--surface-solid)',
              color: 'var(--text-primary)',
            }}
            className="rounded border px-2 py-1.5 text-xs"
          >
            {PROPERTY_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy || !label.trim()}
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            className="inline-flex items-center gap-1 rounded px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </form>

        <div className="flex-1 overflow-y-auto px-5 py-2.5">
          <div className="divide-y" style={{ borderColor: 'var(--divider)' }}>
            {properties.map((prop, idx) => (
              <div
                key={prop.id}
                style={{ borderColor: 'var(--divider)' }}
                className="flex items-center justify-between gap-2 py-2 text-xs"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  {editingId === prop.id ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (editDraft.trim()) {
                          await onRenameProperty(prop.id, editDraft.trim());
                        }
                        setEditingId(null);
                      }}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="text"
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        autoFocus
                        style={{ borderColor: 'var(--accent)' }}
                        className="rounded border bg-transparent px-1.5 py-0.5 text-xs focus:outline-none"
                      />
                      <button type="submit" style={{ color: 'var(--accent)' }}>
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <span className="truncate font-medium">{prop.label}</span>
                  )}

                  <span
                    style={{ color: 'var(--text-muted)', borderColor: 'var(--divider)' }}
                    className="rounded border px-1.5 py-0.5 font-mono-num text-[10px]"
                  >
                    {prop.type}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(prop.id);
                      setEditDraft(prop.label);
                    }}
                    style={{ color: 'var(--text-muted)' }}
                    className="p-1 hover:opacity-100"
                    title="Rename property"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveProp(idx, -1)}
                    style={{ color: 'var(--text-muted)' }}
                    className="p-1 disabled:opacity-25"
                    title="Move up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === properties.length - 1}
                    onClick={() => moveProp(idx, 1)}
                    style={{ color: 'var(--text-muted)' }}
                    className="p-1 disabled:opacity-25"
                    title="Move down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  {!prop.is_system ? (
                    <button
                      type="button"
                      onClick={() => onDeleteProperty(prop.id, prop.key)}
                      style={{ color: 'var(--danger-fg)' }}
                      className="p-1 hover:opacity-75"
                      title="Delete custom property"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
