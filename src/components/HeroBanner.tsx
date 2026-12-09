import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, ImagePlus, Link as LinkIcon, LogIn, LogOut, MoveVertical, Settings } from 'lucide-react';
import { uploadBannerImage } from '../lib/media';
import type { BannerSetting } from '../lib/types';
import { isTauriRuntime, platform } from '../platform';

interface HeroBannerProps {
  banner: BannerSetting | null;
  isOwner: boolean;
  ownerEmail?: string | null;
  totalCount: number;
  finishedCount: number;
  watchlistCount: number;
  offlineFallback: boolean;
  onUpdateBanner: (banner: BannerSetting) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function HeroBanner({
  banner,
  isOwner,
  ownerEmail,
  totalCount,
  finishedCount,
  watchlistCount,
  offlineFallback,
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

        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-32"
          style={{
            background: 'linear-gradient(to top, var(--hero-fade) 6%, transparent 100%)',
          }}
        />

        {isOwner ? (
          <div className="absolute right-4 top-4 z-20 flex flex-wrap items-center gap-2 opacity-95 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
            <button
              type="button"
              disabled={saving}
              onClick={handleFileUpload}
              style={{
                backgroundColor: 'var(--surface-solid)',
                color: 'var(--text-primary)',
                borderColor: 'var(--divider-strong)',
              }}
              className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium shadow-sm hover:opacity-90"
            >
              <ImagePlus style={{ color: 'var(--accent)' }} className="h-3.5 w-3.5" />
              {saving ? 'Uploading...' : 'Change banner'}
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
              className="inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs shadow-sm hover:opacity-90"
            >
              <LinkIcon className="h-3.5 w-3.5" />
              URL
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
              className="inline-flex items-center gap-1 rounded-full border p-1.5 text-xs shadow-sm hover:opacity-90"
              title="Adjust vertical focal point"
            >
              <MoveVertical className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
      </div>

      {/* Clear, high-contrast Masthead Strip directly beneath the banner */}
      <div className="mx-auto max-w-[1440px] px-4 pb-4 pt-1 sm:px-8 md:px-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1
              style={{ color: 'var(--text-primary)' }}
              className="font-display text-3xl font-bold tracking-tight sm:text-5xl"
            >
              Drama Ranking
            </h1>
            <div
              style={{ color: 'var(--text-muted)' }}
              className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-num text-xs font-medium uppercase tracking-wider"
            >
              <span>{finishedCount} Watched</span>
              <span style={{ color: 'var(--accent)' }}>/</span>
              <span>{watchlistCount} Watchlist</span>
              <span style={{ color: 'var(--accent)' }}>/</span>
              <span>{totalCount} Total</span>
              {offlineFallback ? (
                <span style={{ color: 'var(--accent)' }}>· Offline cache</span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/journey"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
              className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold shadow-sm transition hover:scale-[1.02] hover:opacity-90"
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Start Journey</span>
            </Link>

            {isOwner && ownerEmail ? (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span
                  style={{ color: 'var(--badge-ok-text)' }}
                  className="font-mono-num font-medium"
                >
                  Owner: {ownerEmail}
                </span>
                <Link
                  to="/settings"
                  style={{
                    color: 'var(--text-primary)',
                    borderColor: 'var(--divider-strong)',
                  }}
                  className="inline-flex items-center gap-1 border-b pb-0.5 hover:opacity-80"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Settings
                </Link>
                <button
                  type="button"
                  onClick={onSignOut}
                  style={{
                    color: 'var(--text-primary)',
                    borderColor: 'var(--divider-strong)',
                  }}
                  className="inline-flex items-center gap-1 border-b pb-0.5 hover:opacity-80"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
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
                  className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium hover:opacity-85"
                >
                  <LogIn style={{ color: 'var(--accent)' }} className="h-3.5 w-3.5" />
                  Sign in
                </Link>
                <Link
                  to="/settings"
                  style={{
                    borderColor: 'var(--divider-strong)',
                    color: 'var(--text-secondary)',
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium hover:opacity-85"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Settings
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {isOwner && (editingUrl || repositioning || errMsg) ? (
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
                className="min-w-[220px] flex-1 border-b bg-transparent px-2 py-1 text-xs focus:outline-none"
              />
              <button
                type="submit"
                disabled={saving}
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold"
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
