import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, ImagePlus, Link as LinkIcon, LogIn, LogOut, MoveVertical, Settings } from 'lucide-react';
import { uploadBannerImage } from '../lib/media';
import type { BannerSetting } from '../lib/types';
import { isTauriRuntime, platform } from '../platform';
import { OwnerModeSwitch } from './OwnerModeSwitch';

interface HeroBannerProps {
  banner: BannerSetting | null;
  isOwner: boolean;
  canEdit: boolean;
  editorialMode: boolean;
  onToggleEditorialMode: (editorial: boolean) => void;
  ownerEmail?: string | null;
  totalCount: number;
  finishedCount: number;
  watchlistCount: number;
  offlineFallback: boolean;
  pendingSyncCount?: number;
  syncingPending?: boolean;
  onSyncPending?: () => Promise<void>;
  onUpdateBanner: (banner: BannerSetting) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function HeroBanner({
  banner,
  isOwner,
  canEdit,
  editorialMode,
  onToggleEditorialMode,
  ownerEmail,
  totalCount,
  finishedCount,
  watchlistCount,
  offlineFallback,
  pendingSyncCount = 0,
  syncingPending = false,
  onSyncPending,
  onUpdateBanner,
  onSignOut,
}: HeroBannerProps) {
  const [editingUrl, setEditingUrl] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [repositioning, setRepositioning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  async function handleFileUpload() {
    setErrMsg(null);
    const file = await platform.pickFile('image/jpeg,image/png,image/webp,image/avif');
    if (!file) return;
    setSaving(true);
    try {
      const url = await uploadBannerImage(file);
      await onUpdateBanner({ url, positionY: banner?.positionY ?? 50 });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!urlDraft.trim()) return;
    setSaving(true);
    setErrMsg(null);
    try {
      await onUpdateBanner({ url: urlDraft.trim(), positionY: banner?.positionY ?? 50 });
      setEditingUrl(false);
      setUrlDraft('');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to save URL');
    } finally {
      setSaving(false);
    }
  }

  return (
    <header className="group relative w-full overflow-hidden">
      {/* Full-bleed edge-to-edge Hero Banner */}
      <div className="relative h-[220px] w-full sm:h-[320px] md:h-[420px] lg:h-[500px]">
        {banner?.url ? (
          <img
            src={banner.url}
            alt="Drama Ranking banner"
            className="h-full w-full object-cover transition-[object-position] duration-200"
            style={{ objectPosition: `50% ${banner.positionY ?? 36}%` }}
          />
        ) : null}

        {/* Subtle top scrim so status bar icons remain legible over bright photos */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-20"
          style={{
            background: 'linear-gradient(to bottom, rgba(6, 16, 18, 0.55) 0%, transparent 100%)',
          }}
        />

        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-32"
          style={{
            background: 'linear-gradient(to top, var(--hero-fade) 6%, transparent 100%)',
          }}
        />

        {canEdit ? (
          <div
            style={{
              top: 'calc(var(--safe-top) + 0.625rem)',
              right: 'calc(var(--safe-right) + 0.75rem)',
            }}
            className="absolute z-20 flex flex-wrap items-center justify-end gap-1.5 opacity-95 transition-opacity sm:gap-2 sm:opacity-0 sm:group-hover:opacity-100"
          >
            <button
              type="button"
              disabled={saving}
              onClick={handleFileUpload}
              style={{
                backgroundColor: 'var(--surface-solid)',
                color: 'var(--text-primary)',
                borderColor: 'var(--divider-strong)',
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md hover:opacity-90"
            >
              <ImagePlus style={{ color: 'var(--accent)' }} className="h-3.5 w-3.5" />
              <span>{saving ? 'Uploading...' : 'Change banner'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingUrl((v) => !v);
                setRepositioning(false);
              }}
              style={{
                backgroundColor: 'var(--surface-solid)',
                color: 'var(--text-primary)',
                borderColor: 'var(--divider-strong)',
              }}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs shadow-sm backdrop-blur-md hover:opacity-90"
            >
              <LinkIcon className="h-3.5 w-3.5" />
              <span>URL</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRepositioning((v) => !v);
                setEditingUrl(false);
              }}
              style={{
                backgroundColor: 'var(--surface-solid)',
                color: 'var(--text-primary)',
                borderColor: 'var(--divider-strong)',
              }}
              className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-full border p-1.5 text-xs shadow-sm backdrop-blur-md hover:opacity-90"
              title="Adjust vertical focal point"
              aria-label="Adjust vertical focal point"
            >
              <MoveVertical className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
      </div>

      {/* Clear, high-contrast Masthead Strip directly beneath the banner */}
      <div className="mx-auto max-w-[1440px] px-4 pb-4 pt-1 sm:px-8 md:px-12">
        <div className="flex flex-col gap-3.5 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <h1
              style={{ color: 'var(--text-primary)' }}
              className="font-display text-[28px] font-bold leading-tight tracking-tight sm:text-5xl"
            >
              Drama Ranking
            </h1>
            <div
              style={{ color: 'var(--text-muted)' }}
              className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono-num text-[11px] font-medium uppercase tracking-wider sm:gap-x-3 sm:text-xs"
            >
              <span>{finishedCount} Watched</span>
              <span style={{ color: 'var(--accent)' }}>/</span>
              <span>{watchlistCount} Watchlist</span>
              <span style={{ color: 'var(--accent)' }}>/</span>
              <span>{totalCount} Total</span>
              {offlineFallback ? (
                <span style={{ color: 'var(--accent)' }}>· Offline cache</span>
              ) : null}
              {pendingSyncCount > 0 ? (
                <button
                  type="button"
                  onClick={() => void onSyncPending?.()}
                  style={{ color: 'var(--accent)' }}
                  className="hover:underline"
                  title="Tap to sync queued offline edits"
                >
                  ·{' '}
                  {syncingPending
                    ? `Syncing ${pendingSyncCount}...`
                    : `${pendingSyncCount} offline ${pendingSyncCount === 1 ? 'edit' : 'edits'} queued`}
                </button>
              ) : null}
            </div>
            {isOwner && ownerEmail ? (
              <div
                style={{ color: 'var(--badge-ok-text)' }}
                className="mt-1.5 truncate font-mono-num text-[11px] font-medium sm:hidden"
              >
                Owner: {ownerEmail}
              </div>
            ) : null}
          </div>

          <div className="flex w-full flex-wrap items-center justify-between gap-2.5 sm:w-auto sm:justify-end sm:gap-3">
            <Link
              to="/journey"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
              className="inline-flex min-h-[36px] items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold shadow-sm transition hover:scale-[1.02] hover:opacity-90"
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Start Journey</span>
            </Link>

            {isOwner && ownerEmail ? (
              <div className="flex flex-wrap items-center gap-2 text-xs sm:gap-3">
                <OwnerModeSwitch
                  editorialMode={editorialMode}
                  onChange={onToggleEditorialMode}
                  compact
                />
                <span
                  style={{ color: 'var(--badge-ok-text)' }}
                  className="hidden font-mono-num font-medium sm:inline"
                >
                  Owner: {ownerEmail}
                </span>
                <Link
                  to="/settings"
                  style={{
                    color: 'var(--text-primary)',
                    borderColor: 'var(--divider-strong)',
                    backgroundColor: 'var(--surface-hover)',
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium hover:opacity-80 sm:min-h-0 sm:rounded-none sm:border-0 sm:border-b sm:bg-transparent sm:px-0 sm:py-0 sm:pb-0.5 sm:font-normal"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>Settings</span>
                </Link>
                <button
                  type="button"
                  onClick={onSignOut}
                  style={{
                    color: 'var(--text-primary)',
                    borderColor: 'var(--divider-strong)',
                    backgroundColor: 'var(--surface-hover)',
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium hover:opacity-80 sm:min-h-0 sm:rounded-none sm:border-0 sm:border-b sm:bg-transparent sm:px-0 sm:py-0 sm:pb-0.5 sm:font-normal"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign out</span>
                </button>
              </div>
            ) : isTauriRuntime() ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Link
                  to="/login"
                  style={{
                    borderColor: 'var(--divider-strong)',
                    backgroundColor: 'var(--surface-hover)',
                    color: 'var(--text-primary)',
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-medium hover:opacity-85 sm:min-h-0 sm:px-3 sm:py-1"
                >
                  <LogIn style={{ color: 'var(--accent)' }} className="h-3.5 w-3.5" />
                  <span>Sign in</span>
                </Link>
                <Link
                  to="/settings"
                  style={{
                    borderColor: 'var(--divider-strong)',
                    color: 'var(--text-secondary)',
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-medium hover:opacity-85 sm:min-h-0 sm:px-3 sm:py-1"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>Settings</span>
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {canEdit && (editingUrl || repositioning || errMsg) ? (
        <div className="mx-auto max-w-[1440px] px-4 py-2 sm:px-8 md:px-12">
          {editingUrl ? (
            <form
              onSubmit={handleSaveUrl}
              style={{ borderColor: 'var(--divider)' }}
              className="flex flex-wrap items-center gap-2 border-b py-2"
            >
              <input
                type="url"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="Paste banner image URL (https://...)"
                style={{ color: 'var(--text-primary)', borderColor: 'var(--divider-strong)' }}
                className="min-h-[36px] min-w-[200px] flex-1 border-b bg-transparent px-2 py-1 text-xs focus:outline-none"
              />
              <button
                type="submit"
                disabled={saving}
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                className="min-h-[34px] rounded-lg px-3.5 py-1.5 text-xs font-semibold"
              >
                Apply
              </button>
            </form>
          ) : null}
          {repositioning && banner ? (
            <div
              style={{ color: 'var(--text-secondary)' }}
              className="flex items-center gap-3 py-2 text-xs"
            >
              <span>Vertical focus: {banner.positionY ?? 50}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={banner.positionY ?? 50}
                onChange={(e) =>
                  onUpdateBanner({ ...banner, positionY: Number(e.target.value) })
                }
                className="flex-1"
              />
            </div>
          ) : null}
          {errMsg ? <p className="mt-1 text-xs text-rose-500">{errMsg}</p> : null}
        </div>
      ) : null}
    </header>
  );
}
