import { Link } from 'react-router-dom';
import { Maximize2, X } from 'lucide-react';
import type { Drama, DramaOption, PropertyDef } from '../lib/types';
import { DramaDetailContent } from './DramaDetailContent';

interface DramaPreviewDrawerProps {
  drama: Drama | null;
  rankNumber?: number;
  properties: PropertyDef[];
  optionsMap: Map<string, DramaOption>;
  optionsByProperty: Map<string, DramaOption[]>;
  isOwner: boolean;
  onUpdateDrama: (dramaId: string, patch: Partial<Drama>) => Promise<void>;
  onDeleteDrama: (dramaId: string) => Promise<void>;
  onCreateOption: (property: string, name: string) => Promise<DramaOption>;
  onOpenManageOptions: (propertyKey: string) => void;
  onOpenAddProperty: () => void;
  onClose: () => void;
}

export function DramaPreviewDrawer({
  drama,
  rankNumber,
  properties,
  optionsMap,
  optionsByProperty,
  isOwner,
  onUpdateDrama,
  onDeleteDrama,
  onCreateOption,
  onOpenManageOptions,
  onOpenAddProperty,
  onClose,
}: DramaPreviewDrawerProps) {
  if (!drama) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/50"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={drama.title}
        style={{
          backgroundColor: 'var(--surface-elevated)',
          color: 'var(--text-primary)',
          borderColor: 'var(--divider-strong)',
          paddingBottom: 'var(--safe-bottom)',
        }}
        className="animate-drawer-in relative flex h-full w-full max-w-2xl flex-col overflow-y-auto shadow-2xl sm:rounded-l-2xl sm:border-l"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            backgroundColor: 'var(--surface-solid)',
            borderColor: 'var(--divider)',
            paddingTop: 'calc(var(--safe-top) + 0.625rem)',
          }}
          className="sticky top-0 z-20 flex items-center justify-between border-b px-4 pb-2.5 sm:pt-2.5"
        >
          <Link
            to={`/drama/${drama.id}`}
            style={{ color: 'var(--text-secondary)' }}
            className="inline-flex min-h-[34px] items-center gap-1.5 text-xs font-medium hover:opacity-80"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>Open as full page</span>
          </Link>

          <button
            type="button"
            onClick={onClose}
            style={{ color: 'var(--text-primary)' }}
            className="rounded-lg p-2 hover:opacity-75 sm:p-1"
            aria-label="Close panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <DramaDetailContent
          drama={drama}
          rankNumber={rankNumber}
          properties={properties}
          optionsMap={optionsMap}
          optionsByProperty={optionsByProperty}
          isOwner={isOwner}
          onUpdateDrama={onUpdateDrama}
          onDeleteDrama={onDeleteDrama}
          onCreateOption={onCreateOption}
          onOpenManageOptions={onOpenManageOptions}
          onOpenAddProperty={onOpenAddProperty}
          onDeleted={onClose}
        />
      </aside>
    </div>
  );
}
