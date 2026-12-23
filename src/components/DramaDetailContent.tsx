import { Suspense, lazy, useEffect, useState } from 'react';
import {
  AlignLeft,
  Calendar,
  Check,
  CheckSquare,
  ExternalLink,
  Hash,
  ImagePlus,
  Link2,
  List,
  MoveVertical,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Type as TypeIcon,
  Users,
} from 'lucide-react';
import { buildDramaUpdatePatch, formatReleaseDate, getDramaPropertyValue } from '../lib/formatters';
import { uploadDramaCover } from '../lib/media';
import type {
  Drama,
  DramaOption,
  PropertyDef,
  PropertyType,
  TipTapDoc,
} from '../lib/types';
import { platform } from '../platform';
import { CachedImg } from './CachedImg';
import { OptionPicker } from './OptionPicker';
import { PropertyCellValue } from './PropertyCellValue';
import { RatingRing } from './RatingRing';
import { RichNotePreview } from './RichNotePreview';

const TipTapNoteEditor = lazy(() =>
  import('./TipTapNoteEditor').then((m) => ({ default: m.TipTapNoteEditor }))
);

interface DramaDetailContentProps {
  drama: Drama;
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
  onDeleted?: () => void;
}

function getPropertyIcon(key: string, type: PropertyType) {
  if (key === 'cast') return <Users className="h-3.5 w-3.5" />;
  switch (type) {
    case 'number':
      return <Hash className="h-3.5 w-3.5" />;
    case 'select':
    case 'multi-select':
      return <List className="h-3.5 w-3.5" />;
    case 'status':
      return <Sparkles className="h-3.5 w-3.5" />;
    case 'date':
      return <Calendar className="h-3.5 w-3.5" />;
    case 'checkbox':
      return <CheckSquare className="h-3.5 w-3.5" />;
    case 'url':
      return <Link2 className="h-3.5 w-3.5" />;
    default:
      return key === 'note' ? <AlignLeft className="h-3.5 w-3.5" /> : <TypeIcon className="h-3.5 w-3.5" />;
  }
}

function InlineTextCell({
  value,
  placeholder,
  inputType = 'text',
  step,
  min,
  max,
  onSave,
}: {
  value: string;
  placeholder?: string;
  inputType?: 'text' | 'number' | 'date' | 'url';
  step?: string;
  min?: string;
  max?: string;
  onSave: (val: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  async function commit() {
    setEditing(false);
    if (draft !== value) {
      await onSave(draft);
    }
  }

  if (!editing) {
    const display =
      inputType === 'date' && value ? formatReleaseDate(value) : value;
    return (
      <div
        onClick={() => setEditing(true)}
        className="row-hover-tint flex min-h-[30px] cursor-text items-center justify-between gap-2 rounded px-1.5 py-1 text-xs"
      >
        {display ? (
          <span
            style={{ color: 'var(--text-primary)' }}
            className={`break-all ${inputType === 'number' ? 'font-mono-num' : ''}`}
          >
            {display}
          </span>
        ) : (
          <span style={{ color: 'var(--text-muted)' }} className="italic opacity-75">
            {placeholder || 'Empty'}
          </span>
        )}
        {inputType === 'url' && value ? (
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.stopPropagation();
              if (platform.kind === 'tauri') {
                e.preventDefault();
                platform.openExternalUrl(value);
              }
            }}
            style={{ color: 'var(--link)' }}
            className="shrink-0 p-0.5 hover:opacity-80"
            title="Open URL"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : null}
      </div>
    );
  }

  return (
    <input
      type={inputType}
      step={step}
      min={min}
      max={max}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setDraft(value);
          setEditing(false);
        }
      }}
      autoFocus
      style={{
        borderColor: 'var(--accent)',
        color: 'var(--text-primary)',
        backgroundColor: 'var(--surface-solid)',
      }}
      className="w-full rounded border px-2 py-1 text-xs focus:outline-none"
    />
  );
}

export function DramaDetailContent({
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
  onDeleted,
}: DramaDetailContentProps) {
  const [titleDraft, setTitleDraft] = useState(drama.title);
  const [editingCoverUrl, setEditingCoverUrl] = useState(false);
  const [coverUrlDraft, setCoverUrlDraft] = useState('');
  const [repositioning, setRepositioning] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setTitleDraft(drama.title);
    setEditingCoverUrl(false);
    setRepositioning(false);
    setConfirmDelete(false);
    setErrorMsg(null);
  }, [drama.id, drama.title]);

  const coverPosY =
    typeof drama.custom_fields?.__coverPositionY === 'number'
      ? drama.custom_fields.__coverPositionY
      : 50;

  async function saveTitle() {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(drama.title);
      return;
    }
    if (trimmed !== drama.title) {
      await onUpdateDrama(drama.id, { title: trimmed });
    }
  }

  async function handleCoverUpload() {
    setErrorMsg(null);
    const file = await platform.pickFile('image/jpeg,image/png,image/webp,image/avif');
    if (!file) return;
    setUploadingCover(true);
    try {
      const { coverUrl, thumbUrl } = await uploadDramaCover(drama.id, file);
      await onUpdateDrama(drama.id, {
        cover_path: coverUrl,
        cover_thumb_path: thumbUrl,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cover upload failed');
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleCoverUrlSave(e: React.FormEvent) {
    e.preventDefault();
    const url = coverUrlDraft.trim();
    if (!url) return;
    setErrorMsg(null);
    try {
      await onUpdateDrama(drama.id, { cover_path: url, cover_thumb_path: url });
      setEditingCoverUrl(false);
      setCoverUrlDraft('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save cover URL');
    }
  }

  async function handleFieldSave(propKey: string, nextValue: unknown) {
    setErrorMsg(null);
    try {
      const patch = buildDramaUpdatePatch(drama, propKey, nextValue);
      await onUpdateDrama(drama.id, patch);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update field');
    }
  }

  return (
    <div>
      {/* Cover Header with soft blended edges */}
      <div className="group relative overflow-hidden">
        <div className="poster-soft-edge relative aspect-video w-full overflow-hidden bg-black/20">
          {drama.cover_path ? (
            <CachedImg
              src={drama.cover_path}
              alt={drama.title}
              className="h-full w-full object-cover transition-all duration-300"
              style={{ objectPosition: `50% ${coverPosY}%` }}
            />
          ) : (
            <div
              style={{ color: 'var(--text-muted)' }}
              className="flex h-full w-full items-center justify-center text-xs"
            >
              No cover image yet
            </div>
          )}

          {/* Soft vignette feathering bottom of cover */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20"
            style={{
              background: 'linear-gradient(to top, var(--surface-elevated), transparent)',
            }}
          />

          {rankNumber ? (
            <span
              style={{
                backgroundColor: 'var(--surface-solid)',
                color: 'var(--accent)',
                borderColor: 'var(--divider-strong)',
              }}
              className="font-mono-num absolute left-4 top-4 rounded-md border px-2.5 py-0.5 text-xs font-bold shadow"
            >
              Rank #{rankNumber}
            </span>
          ) : null}

          {isOwner ? (
            <div className="absolute bottom-3 right-4 z-10 flex flex-wrap items-center gap-1.5 opacity-95 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 [@media(hover:none)]:opacity-95">
              <button
                type="button"
                disabled={uploadingCover}
                onClick={handleCoverUpload}
                style={{
                  backgroundColor: 'var(--surface-solid)',
                  color: 'var(--text-primary)',
                  borderColor: 'var(--divider-strong)',
                }}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium shadow"
              >
                <ImagePlus style={{ color: 'var(--accent)' }} className="h-3.5 w-3.5" />
                {uploadingCover ? 'Uploading...' : 'Change cover'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingCoverUrl((v) => !v);
                  setRepositioning(false);
                }}
                style={{
                  backgroundColor: 'var(--surface-solid)',
                  color: 'var(--text-primary)',
                  borderColor: 'var(--divider-strong)',
                }}
                className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs shadow"
              >
                <Link2 className="h-3.5 w-3.5" />
                URL
              </button>
              <button
                type="button"
                onClick={() => {
                  setRepositioning((v) => !v);
                  setEditingCoverUrl(false);
                }}
                style={{
                  backgroundColor: 'var(--surface-solid)',
                  color: 'var(--text-primary)',
                  borderColor: 'var(--divider-strong)',
                }}
                className="inline-flex items-center gap-1 rounded-full border p-1.5 text-xs shadow"
                title="Reposition cover"
              >
                <MoveVertical className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </div>

        {isOwner && editingCoverUrl ? (
          <form
            onSubmit={handleCoverUrlSave}
            style={{ borderColor: 'var(--divider)' }}
            className="flex items-center gap-2 border-b px-6 py-2.5"
          >
            <input
              type="url"
              value={coverUrlDraft}
              onChange={(e) => setCoverUrlDraft(e.target.value)}
              placeholder="Paste cover image URL (https://...)"
              style={{ borderColor: 'var(--divider-strong)', color: 'var(--text-primary)' }}
              className="flex-1 rounded border bg-transparent px-2.5 py-1 text-xs focus:outline-none"
            />
            <button
              type="submit"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              className="rounded px-3 py-1 text-xs font-semibold"
            >
              Save
            </button>
          </form>
        ) : null}

        {isOwner && repositioning ? (
          <div
            style={{ borderColor: 'var(--divider)', color: 'var(--text-secondary)' }}
            className="flex items-center gap-3 border-b px-6 py-2 text-xs"
          >
            <span>Cover vertical focus: {coverPosY}%</span>
            <input
              type="range"
              min={0}
              max={100}
              value={coverPosY}
              onChange={(e) =>
                onUpdateDrama(drama.id, {
                  custom_fields: {
                    ...(drama.custom_fields || {}),
                    __coverPositionY: Number(e.target.value),
                  },
                })
              }
              className="flex-1"
            />
          </div>
        ) : null}
      </div>

      <div className="px-4 pb-12 pt-3 sm:px-8">
        {errorMsg ? (
          <div
            style={{
              borderColor: 'var(--danger-border)',
              backgroundColor: 'var(--danger-bg)',
              color: 'var(--danger-fg)',
            }}
            className="mb-4 border-l-2 px-3 py-2 text-xs"
          >
            {errorMsg}
          </div>
        ) : null}

        {/* Title (inline editable for owner) */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          {isOwner ? (
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              style={{ color: 'var(--text-primary)' }}
              className="font-display min-w-[200px] flex-1 bg-transparent text-2xl font-bold tracking-tight focus:outline-none sm:text-3xl"
            />
          ) : (
            <h1
              style={{ color: 'var(--text-primary)' }}
              className="font-display flex-1 text-2xl font-bold tracking-tight sm:text-3xl"
            >
              {drama.title}
            </h1>
          )}

          {drama.rating !== null ? <RatingRing rating={drama.rating} size="md" /> : null}
        </div>

        {/* Properties List (Notion-style icon + label + inline editable value) */}
        <div className="mt-6 space-y-1">
          {properties
            .filter((p) => p.key !== 'title' && p.key !== 'note' && (isOwner || p.key !== 'rating'))
            .map((prop) => {
              const val = getDramaPropertyValue(drama, prop.key);
              const strVal = val === null || val === undefined ? '' : String(val);

              return (
                <div
                  key={prop.key}
                  className="grid grid-cols-1 gap-1 py-1 sm:grid-cols-[175px_1fr] sm:items-center"
                >
                  <div
                    style={{ color: 'var(--text-muted)' }}
                    className="flex items-center gap-2 text-xs font-medium"
                  >
                    {getPropertyIcon(prop.key, prop.type)}
                    <span className="truncate">{prop.label}</span>
                  </div>

                  <div className="min-w-0">
                    {!isOwner ? (
                      <div className="px-1.5 py-1">
                        <PropertyCellValue
                          drama={drama}
                          propertyKey={prop.key}
                          propertyDef={prop}
                          optionsMap={optionsMap}
                          mode="table"
                          wrapCells
                        />
                      </div>
                    ) : prop.type === 'select' ||
                      prop.type === 'multi-select' ||
                      prop.type === 'status' ? (
                      <OptionPicker
                        propertyKey={prop.key}
                        mode={prop.type}
                        value={
                          prop.type === 'multi-select'
                            ? Array.isArray(val)
                              ? val.map(String)
                              : []
                            : strVal || null
                        }
                        options={optionsByProperty.get(prop.key) || []}
                        onChange={(nextVal) => handleFieldSave(prop.key, nextVal)}
                        onCreateOption={(name) => onCreateOption(prop.key, name)}
                        onOpenManageOptions={onOpenManageOptions}
                      />
                    ) : prop.type === 'checkbox' ? (
                      <button
                        type="button"
                        onClick={() => handleFieldSave(prop.key, !Boolean(val))}
                        className="row-hover-tint inline-flex items-center gap-2 rounded px-1.5 py-1"
                      >
                        {Boolean(val) ? (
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
                          <Square
                            style={{ color: 'var(--text-muted)' }}
                            className="h-4 w-4"
                          />
                        )}
                      </button>
                    ) : prop.type === 'number' ? (
                      <InlineTextCell
                        value={strVal}
                        inputType="number"
                        step={prop.key === 'rating' ? '0.1' : '1'}
                        min={prop.key === 'rating' ? '0' : undefined}
                        max={prop.key === 'rating' ? '10' : undefined}
                        placeholder={prop.key === 'rating' ? '0.0 – 10.0' : 'Empty'}
                        onSave={(next) =>
                          handleFieldSave(
                            prop.key,
                            next.trim() === '' ? null : Number(next)
                          )
                        }
                      />
                    ) : prop.type === 'date' ? (
                      <InlineTextCell
                        value={strVal}
                        inputType="date"
                        onSave={(next) => handleFieldSave(prop.key, next || null)}
                      />
                    ) : prop.type === 'url' ? (
                      <InlineTextCell
                        value={strVal}
                        inputType="url"
                        placeholder="https://..."
                        onSave={(next) => handleFieldSave(prop.key, next)}
                      />
                    ) : (
                      <InlineTextCell
                        value={strVal}
                        inputType="text"
                        placeholder="Empty"
                        onSave={(next) => handleFieldSave(prop.key, next)}
                      />
                    )}
                  </div>
                </div>
              );
            })}
        </div>

        {isOwner ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenAddProperty}
              style={{ color: 'var(--text-muted)' }}
              className="row-hover-tint inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium hover:opacity-100"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add a property</span>
            </button>
          </div>
        ) : null}

        {/* Rich Text Notes */}
        <div style={{ borderColor: 'var(--divider)' }} className="mt-6 border-t pt-5">
          <div
            style={{ color: 'var(--text-muted)' }}
            className="mb-2 flex items-center gap-2 text-xs font-medium"
          >
            <AlignLeft className="h-3.5 w-3.5" />
            <span>Note</span>
          </div>
          {isOwner ? (
            <Suspense
              fallback={
                <div
                  style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
                  className="h-24 animate-pulse rounded-lg border"
                />
              }
            >
              <TipTapNoteEditor
                note={drama.note}
                isOwner={isOwner}
                onSave={(nextNote: TipTapDoc | null) => handleFieldSave('note', nextNote)}
              />
            </Suspense>
          ) : (
            <RichNotePreview note={drama.note} className="text-sm leading-relaxed" />
          )}
        </div>

        {/* Owner Delete Drama */}
        {isOwner ? (
          <div
            style={{ borderColor: 'var(--divider)' }}
            className="mt-8 flex items-center justify-between border-t pt-5"
          >
            {confirmDelete ? (
              <div
                style={{
                  backgroundColor: 'var(--danger-bg)',
                  color: 'var(--danger-fg)',
                  borderColor: 'var(--danger-border)',
                }}
                className="flex w-full flex-wrap items-center justify-between gap-2 rounded border-l-2 px-3 py-2 text-xs"
              >
                <span>Permanently delete &ldquo;{drama.title}&rdquo;?</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="underline"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteDrama(drama.id);
                      onDeleted?.();
                    }}
                    className="rounded bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-500"
                  >
                    Confirm delete
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                style={{ color: 'var(--danger-fg)' }}
                className="inline-flex items-center gap-1.5 text-xs hover:opacity-75"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete drama</span>
              </button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
