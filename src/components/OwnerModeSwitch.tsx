import { Eye, PenLine } from 'lucide-react';

interface OwnerModeSwitchProps {
  editorialMode: boolean;
  onChange: (editorial: boolean) => void;
  compact?: boolean;
}

export function OwnerModeSwitch({
  editorialMode,
  onChange,
  compact = false,
}: OwnerModeSwitchProps) {
  return (
    <div
      role="group"
      aria-label="Reading mode"
      style={{
        borderColor: 'var(--divider-strong)',
        backgroundColor: 'var(--surface-hover)',
      }}
      className="inline-flex shrink-0 items-center rounded-full border p-0.5"
    >
      <button
        type="button"
        onClick={() => onChange(false)}
        aria-pressed={!editorialMode}
        style={
          !editorialMode
            ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
            : { color: 'var(--text-secondary)' }
        }
        className={`inline-flex items-center gap-1 rounded-full font-semibold transition ${
          compact ? 'min-h-[28px] px-2.5 py-1 text-[11px]' : 'min-h-[32px] px-3 py-1 text-xs'
        }`}
      >
        <Eye className="h-3 w-3 shrink-0" />
        <span>View</span>
      </button>
      <button
        type="button"
        onClick={() => onChange(true)}
        aria-pressed={editorialMode}
        style={
          editorialMode
            ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
            : { color: 'var(--text-secondary)' }
        }
        className={`inline-flex items-center gap-1 rounded-full font-semibold transition ${
          compact ? 'min-h-[28px] px-2.5 py-1 text-[11px]' : 'min-h-[32px] px-3 py-1 text-xs'
        }`}
      >
        <PenLine className="h-3 w-3 shrink-0" />
        <span>Editorial</span>
      </button>
    </div>
  );
}
