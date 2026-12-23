import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  ExternalLink,
  HardDriveDownload,
  LogOut,
  Monitor,
  Palette,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useDramaStore } from '../hooks/useDramaStore';
import { useTheme, type PaletteId } from '../hooks/useTheme';
import {
  clearOfflineMediaCache,
  collectUniqueMediaUrls,
  getOfflineMediaStats,
  prefetchOfflineMedia,
  type OfflineMediaStats,
} from '../lib/offlineMedia';
import { isTauriRuntime, platform } from '../platform';
import { getAppPlatformInfo } from '../platform/tauri';
import { OwnerModeSwitch } from '../components/OwnerModeSwitch';
import { UpdateHistoryPanel } from '../components/UpdateHistoryPanel';
import {
  checkForUpdate,
  dismissUpdateOffer,
  formatBytes,
  installUpdate,
  recordInstalledAppVersion,
  refreshUpdaterAvailability,
  retryAndroidInstall,
  useUpdate,
} from '../state/updates';

const THEME_CARDS: Array<{
  id: PaletteId;
  name: string;
  subtitle: string;
  bg: string;
  surface: string;
  accent: string;
  text: string;
}> = [
  {
    id: 'jade',
    name: 'Jade',
    subtitle: 'Deep twilight emerald for evening viewing',
    bg: 'linear-gradient(155deg, #113133 0%, #1e473c 100%)',
    surface: '#194245',
    accent: '#f0bc6e',
    text: '#faf8f2',
  },
  {
    id: 'matcha',
    name: 'Matcha',
    subtitle: 'Warm sage cream for daylight reading',
    bg: 'linear-gradient(160deg, #dfebe2 0%, #f9f6ee 100%)',
    surface: '#faf8f2',
    accent: '#b8442a',
    text: '#13221a',
  },
];

export function SettingsPage() {
  const { palette, setPalette } = useTheme();
  const {
    user,
    isOwner,
    editorialMode,
    setEditorialMode,
    loading: authLoading,
    authError,
    signInWithGoogle,
    signOut,
    completeOAuthUrl,
  } = useAuth();
  const {
    dramas,
    views,
    options,
    properties,
    banner,
    offlineFallback,
    pendingSyncCount,
    syncingPending,
    syncError,
    refresh,
    syncPendingEdits,
  } = useDramaStore();
  const update = useUpdate();

  const isTauri = isTauriRuntime();
  const [platformOs, setPlatformOs] = useState<string>(() => {
    if (!isTauri) return 'web';
    return typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
      ? 'android'
      : 'desktop';
  });
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [showManualAuth, setShowManualAuth] = useState(false);
  const [callbackDraft, setCallbackDraft] = useState('');
  const [manualAuthBusy, setManualAuthBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [mediaStats, setMediaStats] = useState<OfflineMediaStats | null>(null);
  const [cachingMedia, setCachingMedia] = useState(false);
  const [mediaProgress, setMediaProgress] = useState<{ done: number; total: number } | null>(null);
  const [mediaMessage, setMediaMessage] = useState<string | null>(null);

  const mediaUrls = useMemo(() => collectUniqueMediaUrls(dramas, banner), [dramas, banner]);

  useEffect(() => {
    let active = true;
    getOfflineMediaStats(mediaUrls)
      .then((stats) => {
        if (active) setMediaStats(stats);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mediaUrls]);

  useEffect(() => {
    if (!isTauri) return;
    getAppPlatformInfo()
      .then((info) => setPlatformOs(info.os))
      .catch(() => {});
    void refreshUpdaterAvailability();
    import('@tauri-apps/api/app')
      .then(({ getVersion }) => getVersion())
      .then((v) => {
        setAppVersion(v);
        void recordInstalledAppVersion(v);
      })
      .catch(() => {});
  }, [isTauri]);

  const isAndroid = platformOs === 'android';
  const isMobileApp = isAndroid || platformOs === 'ios';

  async function handleGoogleLogin() {
    setLocalError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to start Google sign-in');
      setSigningIn(false);
    }
  }

  async function handleManualCallback(e: React.FormEvent) {
    e.preventDefault();
    if (!callbackDraft.trim()) return;
    setLocalError(null);
    setManualAuthBusy(true);
    try {
      await completeOAuthUrl(callbackDraft.trim());
      setCallbackDraft('');
      setShowManualAuth(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not complete sign-in from URL');
    } finally {
      setManualAuthBusy(false);
    }
  }

  async function handleSyncNow() {
    setSyncing(true);
    try {
      if (pendingSyncCount > 0) {
        await syncPendingEdits();
      } else {
        await refresh();
      }
      setSyncedAt(new Date().toLocaleTimeString());
    } finally {
      setSyncing(false);
    }
  }

  async function handleCacheMedia() {
    if (cachingMedia || mediaUrls.length === 0) return;
    setCachingMedia(true);
    setMediaMessage(null);
    setMediaProgress({ done: 0, total: mediaUrls.length });
    try {
      const result = await prefetchOfflineMedia(mediaUrls, (progress) => {
        setMediaProgress({ done: progress.done, total: progress.total });
      });
      const stats = await getOfflineMediaStats(mediaUrls);
      setMediaStats(stats);
      if (result.failed > 0) {
        setMediaMessage(
          `Cached ${result.cachedCount} images offline (${result.failed} skipped or offline).`
        );
      } else {
        setMediaMessage(`All ${stats.cachedCount} covers & banners ready for offline viewing.`);
      }
    } finally {
      setCachingMedia(false);
    }
  }

  async function handleClearMedia() {
    if (cachingMedia) return;
    await clearOfflineMediaCache();
    const stats = await getOfflineMediaStats(mediaUrls);
    setMediaStats(stats);
    setMediaProgress(null);
    setMediaMessage('Cleared offline image cache.');
  }

  const updateBusy =
    update.phase === 'checking' ||
    update.phase === 'downloading' ||
    update.phase === 'restarting';

  const downloadPct =
    update.phase === 'downloading' && update.total && update.total > 0
      ? Math.min(100, Math.round((update.done / update.total) * 100))
      : update.phase === 'restarting'
        ? 100
        : null;

  const displayAuthError = isOwner && user ? localError : localError || authError;

  const versionLabel = appVersion ? `v${appVersion}` : '...';
  const versionBadge = !isTauri
    ? 'Web / PWA'
    : isAndroid
      ? `Android ${versionLabel}`
      : platformOs === 'ios'
        ? `iOS ${versionLabel}`
        : `Desktop ${versionLabel}`;

  return (
    <div className="theme-canvas min-h-screen">
      <div
        style={{
          backgroundColor: 'var(--surface-solid)',
          borderColor: 'var(--divider)',
          paddingTop: 'calc(var(--safe-top) + 0.75rem)',
        }}
        className="sticky top-0 z-20 border-b px-4 pb-3 sm:px-8"
      >
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <Link
            to="/"
            style={{ color: 'var(--text-primary)' }}
            className="inline-flex min-h-[36px] items-center gap-2 text-xs font-semibold uppercase tracking-wider hover:opacity-80"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>Back to Drama Ranking</span>
          </Link>
          <span
            style={{ color: 'var(--text-muted)' }}
            className="shrink-0 font-mono-num text-[11px] uppercase tracking-wider"
          >
            {versionBadge}
          </span>
        </div>
      </div>

      <main
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 2.5rem)' }}
        className="mx-auto max-w-3xl space-y-5 px-4 pt-6 sm:space-y-6 sm:px-8 sm:pt-8"
      >
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Settings</h1>
          <p style={{ color: 'var(--text-muted)' }} className="mt-1 text-xs sm:text-sm">
            {!isTauri
              ? 'Account access, appearance, and offline cache.'
              : isMobileApp
                ? 'Account access, appearance, offline cache, and app updates.'
                : 'Account access, appearance, offline cache, and desktop updates.'}
          </p>
        </div>

        {/* Account / Owner Login */}
        <section
          style={{
            backgroundColor: 'var(--surface-elevated)',
            borderColor: 'var(--divider-strong)',
          }}
          className="rounded-2xl border p-4 shadow-lg sm:p-5"
        >
          <div className="flex items-center gap-2.5">
            <ShieldCheck style={{ color: 'var(--accent)' }} className="h-5 w-5 shrink-0" />
            <h2 className="font-display text-lg font-semibold">Owner Account</h2>
          </div>

          {displayAuthError ? (
            <div
              style={{
                borderColor: 'var(--danger-border)',
                backgroundColor: 'var(--danger-bg)',
                color: 'var(--danger-fg)',
              }}
              className="mt-3 rounded-xl border-l-2 px-3 py-2 text-xs"
            >
              {displayAuthError}
            </div>
          ) : null}

          {authLoading ? (
            <div
              style={{ backgroundColor: 'var(--surface-hover)' }}
              className="mt-4 h-12 animate-pulse rounded-xl"
            />
          ) : isOwner && user ? (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      style={{
                        backgroundColor: 'var(--badge-ok-bg)',
                        borderColor: 'var(--badge-ok-border)',
                        color: 'var(--badge-ok-text)',
                      }}
                      className="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                    >
                      Signed in as Owner
                    </span>
                    <span className="break-all font-mono-num text-xs font-medium">{user.email}</span>
                  </div>
                  <p style={{ color: 'var(--text-muted)' }} className="mt-1.5 text-xs leading-relaxed">
                    {editorialMode
                      ? 'Editorial mode active: editing, drag-ranking, banner uploads, and import/export are visible.'
                      : 'View mode active (default): browse cleanly without editing controls.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={signOut}
                  style={{ borderColor: 'var(--divider-strong)', color: 'var(--text-primary)' }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-medium hover:opacity-80"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>

              <div
                style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
              >
                <div>
                  <div className="text-xs font-semibold">Workspace Mode</div>
                  <div style={{ color: 'var(--text-muted)' }} className="text-[11px]">
                    Switch between clean reading and full editorial tools
                  </div>
                </div>
                <OwnerModeSwitch editorialMode={editorialMode} onChange={setEditorialMode} />
              </div>
            </div>
          ) : !isTauri ? (
            <div className="mt-4">
              <p style={{ color: 'var(--text-secondary)' }} className="text-xs leading-relaxed">
                Viewing in public read-only mode.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p style={{ color: 'var(--text-secondary)' }} className="max-w-md text-xs leading-relaxed">
                  Currently viewing in read-only mode. Sign in with the owner Google account to
                  edit dramas, rank order, tags, and banners.
                </p>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={handleGoogleLogin}
                  className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-black/15 bg-white px-4 py-2 text-xs font-semibold text-[#111827] shadow-sm transition hover:bg-gray-50 disabled:opacity-60"
                >
                  {signingIn ? 'Opening browser...' : 'Continue with Google'}
                </button>
              </div>

              {isTauri ? (
                <div
                  style={{
                    borderColor: 'var(--divider)',
                    backgroundColor: 'var(--surface-hover)',
                  }}
                  className="rounded-xl border p-3 text-xs"
                >
                  <p style={{ color: 'var(--text-muted)' }} className="leading-relaxed">
                    Google sign-in opens your default browser and returns via{' '}
                    <code className="font-mono-num">dramaranking://auth/callback</code>. Make sure
                    that URL is added to Supabase Auth Redirect URLs.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowManualAuth((v) => !v)}
                    style={{ color: 'var(--text-primary)' }}
                    className="mt-2 inline-flex min-h-[32px] items-center gap-1 text-[11px] font-semibold hover:opacity-80"
                  >
                    {showManualAuth ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                    Didn’t bounce back? Paste redirect URL
                  </button>
                  {showManualAuth ? (
                    <form onSubmit={handleManualCallback} className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="url"
                        value={callbackDraft}
                        onChange={(e) => setCallbackDraft(e.target.value)}
                        placeholder="dramaranking://auth/callback?code=... or http://..."
                        style={{
                          borderColor: 'var(--divider-strong)',
                          backgroundColor: 'var(--surface-solid)',
                          color: 'var(--text-primary)',
                        }}
                        className="min-h-[36px] min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={manualAuthBusy || !callbackDraft.trim()}
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-contrast)',
                        }}
                        className="min-h-[36px] rounded-lg px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
                      >
                        {manualAuthBusy ? '...' : 'Apply'}
                      </button>
                    </form>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </section>

        {/* Appearance / Theme */}
        <section
          style={{
            backgroundColor: 'var(--surface-elevated)',
            borderColor: 'var(--divider-strong)',
          }}
          className="rounded-2xl border p-4 shadow-lg sm:p-5"
        >
          <div className="flex items-center gap-2.5">
            <Palette style={{ color: 'var(--accent)' }} className="h-5 w-5 shrink-0" />
            <h2 className="font-display text-lg font-semibold">Appearance</h2>
          </div>
          <p style={{ color: 'var(--text-muted)' }} className="mt-1 text-xs">
            Choose between Jade and Matcha—transitions softly across the entire view.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {THEME_CARDS.map((card) => {
              const active = palette === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setPalette(card.id)}
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--divider)',
                    backgroundColor: active ? 'var(--surface-hover)' : 'transparent',
                  }}
                  className="flex items-center gap-3.5 rounded-xl border p-3.5 text-left transition hover:opacity-95"
                >
                  <div
                    style={{ background: card.bg, borderColor: 'var(--divider-strong)' }}
                    className="relative flex h-12 w-16 shrink-0 items-center justify-center rounded-lg border shadow-inner"
                  >
                    <span
                      style={{ backgroundColor: card.surface }}
                      className="h-6 w-10 rounded border border-black/10"
                    />
                    <span
                      style={{ backgroundColor: card.accent }}
                      className="absolute bottom-1.5 right-1.5 h-2.5 w-2.5 rounded-full"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-semibold">{card.name}</span>
                      {active ? (
                        <Check style={{ color: 'var(--accent)' }} className="h-4 w-4 shrink-0" />
                      ) : null}
                    </div>
                    <p style={{ color: 'var(--text-muted)' }} className="mt-0.5 text-xs">
                      {card.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Self-Updater (Desktop & Android) */}
        <section
          style={{
            backgroundColor: 'var(--surface-elevated)',
            borderColor: 'var(--divider-strong)',
          }}
          className="rounded-2xl border p-4 shadow-lg sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {isMobileApp ? (
                <Smartphone style={{ color: 'var(--accent)' }} className="h-5 w-5 shrink-0" />
              ) : (
                <Monitor style={{ color: 'var(--accent)' }} className="h-5 w-5 shrink-0" />
              )}
              <div>
                <h2 className="font-display text-lg font-semibold">
                  {isMobileApp ? 'App Updates' : 'Desktop Updates'}
                </h2>
                <p style={{ color: 'var(--text-muted)' }} className="text-xs">
                  {isTauri
                    ? `Installed version ${versionLabel}`
                    : 'Only available inside the installed app'}
                </p>
              </div>
            </div>

            {isTauri ? (
              update.phase === 'available' ? (
                update.downloadUrl === null && update.releaseUrl ? (
                  <button
                    type="button"
                    onClick={() => void platform.openExternalUrl(update.releaseUrl!)}
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-sm hover:opacity-90"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open v{update.version} release
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void installUpdate()}
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-sm hover:opacity-90"
                  >
                    <ArrowUpCircle className="h-4 w-4" />
                    {isAndroid
                      ? `Download & install v${update.version}`
                      : `Update to v${update.version} & restart`}
                  </button>
                )
              ) : update.phase === 'needs-permission' ? (
                <button
                  type="button"
                  onClick={() => void retryAndroidInstall()}
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-sm hover:opacity-90"
                >
                  <ShieldAlert className="h-4 w-4" />
                  Grant &amp; install
                </button>
              ) : update.phase === 'installing' ? (
                <button
                  type="button"
                  onClick={() => void retryAndroidInstall()}
                  style={{
                    borderColor: 'var(--divider-strong)',
                    color: 'var(--text-primary)',
                    backgroundColor: 'var(--surface-hover)',
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold hover:opacity-85"
                >
                  <ArrowUpCircle className="h-4 w-4" />
                  Open installer again
                </button>
              ) : (
                <button
                  type="button"
                  disabled={update.phase === 'off' || updateBusy}
                  onClick={() => void checkForUpdate()}
                  style={{
                    borderColor: 'var(--divider-strong)',
                    color: 'var(--text-primary)',
                    backgroundColor: 'var(--surface-hover)',
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${update.phase === 'checking' ? 'animate-spin' : ''}`} />
                  {update.phase === 'checking'
                    ? 'Checking...'
                    : update.phase === 'downloading'
                      ? 'Downloading...'
                      : update.phase === 'restarting'
                        ? 'Restarting...'
                        : 'Check for updates'}
                </button>
              )
            ) : null}
          </div>

          <div className="mt-4">
            {!isTauri ? (
              <p style={{ color: 'var(--text-muted)' }} className="text-xs leading-relaxed">
                The web/PWA version updates automatically in your browser. Open the desktop or
                Android app to check for release builds.
              </p>
            ) : update.phase === 'off' ? (
              <div
                style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
                className="rounded-xl border p-3 text-xs leading-relaxed"
              >
                <span className="font-semibold">Local / unsigned desktop build:</span> self-updates
                turn on automatically in signed release builds when{' '}
                <code className="font-mono-num">DRAMA_UPDATER_PUBKEY</code> is configured (matching{' '}
                <code className="font-mono-num">.github/workflows/release.yml</code>).
              </div>
            ) : update.phase === 'failed' ? (
              <div
                style={{
                  borderColor: 'var(--danger-border)',
                  backgroundColor: 'var(--danger-bg)',
                  color: 'var(--danger-fg)',
                }}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-l-2 px-3 py-2.5 text-xs"
              >
                <span className="min-w-0 flex-1">Update check failed: {update.message}</span>
                <button
                  type="button"
                  onClick={() => void (update.version ? installUpdate() : checkForUpdate())}
                  style={{ borderColor: 'var(--danger-border)', color: 'var(--danger-fg)' }}
                  className="shrink-0 rounded-full border px-3 py-1 font-semibold hover:opacity-85"
                >
                  Retry
                </button>
              </div>
            ) : update.phase === 'needs-permission' ? (
              <div
                style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
                className="space-y-2 rounded-xl border p-3 text-xs leading-relaxed"
              >
                <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--accent)' }}>
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>Install permission needed for v{update.version}</span>
                </div>
                <p style={{ color: 'var(--text-secondary)' }}>{update.message}</p>
              </div>
            ) : update.phase === 'installing' ? (
              <div
                style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs"
              >
                <span style={{ color: 'var(--text-secondary)' }}>
                  Android installer opened for v{update.version}.
                </span>
                <button
                  type="button"
                  onClick={() => dismissUpdateOffer()}
                  style={{ color: 'var(--accent)' }}
                  className="font-semibold hover:underline"
                >
                  Dismiss
                </button>
              </div>
            ) : update.phase === 'available' ? (
              <div
                style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
                className="space-y-2 rounded-xl border p-3.5"
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Download style={{ color: 'var(--accent)' }} className="h-4 w-4 shrink-0" />
                  <span>
                    Drama Ranking v{update.version}{' '}
                    {isAndroid && update.downloadUrl === null
                      ? 'is out on GitHub Releases'
                      : update.returned
                        ? 'was not installed yet — tap Download & install to try again'
                        : 'is ready to install'}
                  </span>
                </div>
                {isAndroid && update.downloadUrl === null ? (
                  <p style={{ color: 'var(--text-muted)' }} className="text-xs leading-relaxed">
                    Tap &ldquo;Open v{update.version} release&rdquo; to view and download the APK
                    from GitHub Releases.
                  </p>
                ) : null}
                {update.notes ? (
                  <pre
                    style={{ color: 'var(--text-secondary)' }}
                    className="max-h-36 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed"
                  >
                    {update.notes}
                  </pre>
                ) : null}
              </div>
            ) : update.phase === 'downloading' || update.phase === 'restarting' ? (
              <div className="space-y-2">
                <div
                  style={{ backgroundColor: 'var(--divider)' }}
                  className="h-2 w-full overflow-hidden rounded-full"
                >
                  <div
                    style={{
                      backgroundColor: 'var(--accent)',
                      width: downloadPct !== null ? `${downloadPct}%` : '40%',
                    }}
                    className={`h-full rounded-full transition-[width] duration-200 ${
                      downloadPct === null ? 'animate-pulse' : ''
                    }`}
                  />
                </div>
                <p style={{ color: 'var(--text-muted)' }} className="font-mono-num text-xs">
                  {update.phase === 'restarting'
                    ? `Verified v${update.version}. Launching installer — app will close and reopen automatically...`
                    : update.total
                      ? `Downloading v${update.version}: ${formatBytes(update.done)} of ${formatBytes(update.total)} (${downloadPct}%)`
                      : `Downloading v${update.version}: ${formatBytes(update.done)}`}
                </p>
              </div>
            ) : update.phase === 'checking' ? (
              <p style={{ color: 'var(--text-muted)' }} className="text-xs">
                {isAndroid
                  ? 'Checking GitHub Releases for a newer Android release...'
                  : 'Checking GitHub Releases for a newer desktop build...'}
              </p>
            ) : (
              <p style={{ color: 'var(--text-muted)' }} className="text-xs leading-relaxed">
                {update.checkedAt
                  ? `You're up to date on ${versionLabel} (checked ${new Date(update.checkedAt).toLocaleTimeString()}).`
                  : isAndroid
                    ? 'Tap "Check for updates" to check GitHub Releases for a newer Android APK.'
                    : 'Click "Check for updates" to download and install new releases in place.'}
              </p>
            )}
          </div>

          <UpdateHistoryPanel installedVersion={appVersion} updateState={update} />
        </section>

        {/* Local Cache & Sync */}
        <section
          style={{
            backgroundColor: 'var(--surface-elevated)',
            borderColor: 'var(--divider-strong)',
          }}
          className="rounded-2xl border p-4 shadow-lg sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Database style={{ color: 'var(--accent)' }} className="h-5 w-5 shrink-0" />
              <div>
                <h2 className="font-display text-lg font-semibold">Local Cache &amp; Sync</h2>
                <p style={{ color: 'var(--text-muted)' }} className="text-xs">
                  {isTauri
                    ? 'Stored in SQLite (drama_cache.db) + IndexedDB fallback'
                    : 'Stored in IndexedDB + PWA service worker cache'}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={syncing || syncingPending}
              onClick={handleSyncNow}
              style={{
                borderColor: 'var(--divider-strong)',
                color: 'var(--text-primary)',
                backgroundColor: 'var(--surface-hover)',
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-semibold hover:opacity-85 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing || syncingPending ? 'animate-spin' : ''}`} />
              {syncing || syncingPending
                ? 'Syncing...'
                : pendingSyncCount > 0
                  ? `Sync ${pendingSyncCount} queued ${pendingSyncCount === 1 ? 'edit' : 'edits'}`
                  : 'Refresh from Supabase'}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: 'Dramas', value: dramas.length },
              { label: 'Views', value: views.length },
              { label: 'Properties', value: properties.length },
              { label: 'Tag Options', value: options.length },
            ].map((stat) => (
              <div
                key={stat.label}
                style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
                className="rounded-xl border px-3 py-2.5"
              >
                <div style={{ color: 'var(--text-muted)' }} className="text-[11px]">
                  {stat.label}
                </div>
                <div className="mt-0.5 font-mono-num text-lg font-semibold">{stat.value}</div>
              </div>
            ))}
          </div>

          {syncError ? (
            <div
              style={{
                borderColor: 'var(--danger-border)',
                backgroundColor: 'var(--danger-bg)',
                color: 'var(--danger-fg)',
              }}
              className="mt-3 rounded-xl border-l-2 px-3 py-2 text-xs"
            >
              Sync error: {syncError}
            </div>
          ) : null}

          <p style={{ color: 'var(--text-muted)' }} className="mt-3 text-xs">
            Status: {offlineFallback ? 'Offline snapshot active' : 'Online'}
            {pendingSyncCount > 0
              ? ` · ${pendingSyncCount} offline ${pendingSyncCount === 1 ? 'edit' : 'edits'} waiting to sync`
              : ''}
            {syncedAt ? ` · Last refreshed at ${syncedAt}` : ''}
          </p>

          <div
            style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
            className="mt-4 rounded-xl border p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold">Offline Covers &amp; Banners</div>
                <div style={{ color: 'var(--text-muted)' }} className="mt-0.5 text-[11px]">
                  {mediaStats
                    ? `${mediaStats.cachedCount} of ${mediaUrls.length} unique images cached${
                        mediaStats.totalBytes > 0 ? ` (${formatBytes(mediaStats.totalBytes)})` : ''
                      }`
                    : `${mediaUrls.length} unique images ready to cache`}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {mediaStats && mediaStats.cachedCount > 0 ? (
                  <button
                    type="button"
                    disabled={cachingMedia}
                    onClick={handleClearMedia}
                    style={{ borderColor: 'var(--divider-strong)', color: 'var(--text-secondary)' }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium hover:opacity-85 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={cachingMedia || mediaUrls.length === 0}
                  onClick={handleCacheMedia}
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  <HardDriveDownload className="h-3.5 w-3.5" />
                  {cachingMedia && mediaProgress
                    ? `Caching ${mediaProgress.done}/${mediaProgress.total}...`
                    : mediaStats &&
                        mediaUrls.length > 0 &&
                        mediaStats.cachedCount >= mediaUrls.length
                      ? 'Re-verify offline images'
                      : 'Download all offline'}
                </button>
              </div>
            </div>

            {cachingMedia && mediaProgress && mediaProgress.total > 0 ? (
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-black/25">
                <div
                  style={{
                    width: `${Math.round((mediaProgress.done / mediaProgress.total) * 100)}%`,
                    backgroundColor: 'var(--accent)',
                  }}
                  className="h-full rounded-full transition-all duration-200"
                />
              </div>
            ) : null}

            {mediaMessage ? (
              <p style={{ color: 'var(--text-secondary)' }} className="mt-2 text-[11px]">
                {mediaMessage}
              </p>
            ) : null}
          </div>
        </section>
      </main>
    </div>
  );
}
