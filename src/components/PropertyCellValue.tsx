import { Check, ExternalLink, Square } from 'lucide-react';
import {
  formatCompactUrl,
  formatReleaseDate,
  getDramaPropertyValue,
  sortStringsAlpha,
} from '../lib/formatters';
import type { Drama, DramaOption, PropertyDef } from '../lib/types';
import { platform } from '../platform';
import { OptionPill } from './OptionPill';
import { RatingRing } from './RatingRing';
import { RichNotePreview } from './RichNotePreview';

interface PropertyCellValueProps {
  drama: Drama;
  propertyKey: string;
  propertyDef?: PropertyDef;
  optionsMap: Map<string, DramaOption>;
  mode: 'card' | 'table';
  wrapCells?: boolean;
}

export function PropertyCellValue({
  drama,
  propertyKey,
  propertyDef,
  optionsMap,
  mode,
  wrapCells = true,
}: PropertyCellValueProps) {
  const val = getDramaPropertyValue(drama, propertyKey);

  if (propertyKey === 'rating') {
    if (val === null || val === undefined) return null;
    return <RatingRing rating={Number(val)} />;
  }

  if (propertyKey === 'note') {
    return (
      <RichNotePreview
        note={drama.note}
        clampLines={mode === 'card' ? 2 : undefined}
        className={mode === 'table' && !wrapCells ? 'truncate' : ''}
      />
    );
  }

  if (propertyKey === 'availableInDramaKey' || propertyDef?.type === 'checkbox') {
    const checked = Boolean(val);
    if (mode === 'card') {
      return (
        <span
          style={
            checked
              ? {
                  backgroundColor: 'var(--badge-ok-bg)',
                  color: 'var(--badge-ok-text)',
                  borderColor: 'var(--badge-ok-border)',
                }
              : {
                  backgroundColor: 'transparent',
                  color: 'var(--text-muted)',
                  borderColor: 'var(--divider)',
                }
          }
          className="inline-flex items-center gap-1 rounded border px-1.5 py-[2px] text-[10.5px] font-medium"
        >
          {checked ? <Check className="h-3 w-3" /> : <Square className="h-3 w-3" />}
          <span>{propertyDef?.label === 'Available in DramaKey' ? 'DramaKey' : propertyDef?.label}</span>
        </span>
      );
    }
    return checked ? (
      <span
        style={{
          backgroundColor: 'var(--badge-ok-bg)',
          color: 'var(--badge-ok-text)',
          borderColor: 'var(--badge-ok-border)',
        }}
        className="inline-flex h-4 w-4 items-center justify-center rounded border"
      >
        <Check className="h-3 w-3 stroke-[2.5]" />
      </span>
    ) : (
      <Square style={{ color: 'var(--text-muted)' }} className="h-4 w-4 opacity-50" />
    );
  }

  if (propertyKey === 'clickToWatch' || propertyDef?.type === 'url') {
    const url = typeof val === 'string' ? val : '';
    const compact = formatCompactUrl(url);
    if (!compact) return null;
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          e.stopPropagation();
          if (platform.kind === 'tauri') {
            e.preventDefault();
            platform.openExternalUrl(url);
          }
        }}
        style={{
          borderColor: 'var(--divider-strong)',
          color: 'var(--text-primary)',
        }}
        className="inline-flex max-w-full items-center gap-1 rounded border px-2 py-0.5 text-[11px] transition hover:opacity-80"
        title={url}
      >
        <span className="truncate font-medium">{compact.host}</span>
        <ExternalLink className="h-3 w-3 shrink-0 opacity-65" />
      </a>
    );
  }

  if (propertyKey === 'releaseDate' || propertyDef?.type === 'date') {
    const formatted = formatReleaseDate(typeof val === 'string' ? val : null);
    if (!formatted) return null;
    return (
      <span style={{ color: 'var(--text-secondary)' }} className="text-xs">
        {formatted}
      </span>
    );
  }

  if (propertyDef?.type === 'status' || propertyKey === 'releaseStatus') {
    if (!val) return null;
    const str = String(val);
    return (
      <OptionPill
        label={str}
        option={optionsMap.get(`${propertyKey}:${str}`)}
        isStatus
      />
    );
  }

  if (propertyDef?.type === 'select' || propertyKey === 'type' || propertyKey === 'watchStatus') {
    if (!val) return null;
    const str = String(val);
    return <OptionPill label={str} option={optionsMap.get(`${propertyKey}:${str}`)} />;
  }

  if (propertyDef?.type === 'multi-select' || Array.isArray(val)) {
    const arr = Array.isArray(val) ? sortStringsAlpha(val.map(String)) : [];
    if (arr.length === 0) return null;
    return (
      <div
        className={`flex flex-wrap gap-1 ${
          mode === 'table' && !wrapCells ? 'max-h-6 overflow-hidden' : ''
        }`}
      >
        {arr.map((item) => (
          <OptionPill
            key={item}
            label={item}
            option={optionsMap.get(`${propertyKey}:${item}`)}
          />
        ))}
      </div>
    );
  }

  if (val === null || val === undefined || val === '') return null;

  return (
    <span
      style={{ color: 'var(--text-secondary)' }}
      className={`text-xs ${
        propertyKey === 'totalEpisodes' || propertyKey === 'watchOrder' || propertyDef?.type === 'number'
          ? 'font-mono-num'
          : ''
      } ${mode === 'table' && !wrapCells ? 'block truncate' : ''}`}
    >
      {String(val)}
    </span>
  );
}
