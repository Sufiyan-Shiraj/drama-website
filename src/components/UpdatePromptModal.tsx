import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowUpCircle, ExternalLink, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { isTauriRuntime } from '../platform';
import { getAppPlatformInfo } from '../platform/tauri';
import {
  checkForUpdate,
  dismissUpdateOffer,
  formatBytes,
  installUpdate,
  retryAndroidInstall,
  useUpdate,
} from '../state/updates';

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const SNOOZE_MS = 24 * 60 * 60 * 1000;
const SNOOZE_KEY = 'drama-ranking-update-snoozed';

function isSnoozed(version: string): boolean {
  try {
    const raw = localStorage.getItem(SNOOZE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw) as { version?: string; until?: number } | null;
    return Boolean(saved?.version === version && saved.until && Date.now() < saved.until);
  } catch {
    return false;
  }
}

function saveSnooze(version: string) {
  try {
    localStorage.setItem(
      SNOOZE_KEY,
      JSON.stringify({ version, until: Date.now() + SNOOZE_MS })
    );
  } catch {
    // Ignore storage failures
  }
}

export function UpdatePromptModal() {
  const isTauri = isTauriRuntime();
  const location = useLocation();
  const update = useUpdate();
  const [snoozedBump, setSnoozedBump] = useState(0);
  const [isAndroid, setIsAndroid] = useState(
    () => typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
  );

  useEffect(() => {
    if (!isTauri) return;
    getAppPlatformInfo()
      .then((info) => setIsAndroid(info.os === 'android'))
      .catch(() => {});

    const initial = window.setTimeout(() => void checkForUpdate({ automatic: true }), 8000);
    const interval = window.setInterval(
      () => void checkForUpdate({ automatic: true }),
      CHECK_INTERVAL_MS
    );
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [isTauri]);

  const onSettingsPage = location.pathname === '/settings';
  const show =
    isTauri &&
    !onSettingsPage &&
    (update.phase === 'downloading' ||
      update.phase === 'restarting' ||
      update.phase === 'needs-permission' ||
      update.phase === 'installing' ||
      (update.phase === 'available' && !update.later && !isSnoozed(update.version)));

  const busy = update.phase === 'downloading' || update.phase === 'restarting';
  const version = 'version' in update && update.version ? update.version : '';

  const handleLater = useCallback(() => {
    if (busy) return;
    if (update.phase === 'available' && update.version) {
      saveSnooze(update.version);
      setSnoozedBump((n) => n + 1);
    }
    dismissUpdateOffer();
  }, [busy, update]);

  useEffect(() => {
    if (!show || busy) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleLater();
      }
    }
    function onCloseOverlay(e: Event) {
      e.preventDefault();
      e.stopPropagation();
      handleLater();
    }
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('drama-close-overlay', onCloseOverlay, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('drama-close-overlay', onCloseOverlay, true);
    };
  }, [show, busy, handleLater]);

  if (!show || !('version' in update)) return null;
  void snoozedBump;

  const progress =
    update.phase === 'downloading' && update.total && update.total > 0
      ? Math.min(1, update.done / update.total)
      : update.phase === 'restarting'
        ? 1
        : null;

  const hasDirectApk = update.phase === 'available' ? Boolean(update.downloadUrl) : true;

  return (
    <div
      style={{
        backgroundColor: 'rgba(6, 15, 16, 0.65)',
        paddingTop: 'calc(var(--safe-top) + 1rem)',
        paddingBottom: 'calc(var(--safe-bottom) + 1rem)',
      }}
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-dialog-title"
    >
      <div
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderColor: 'var(--divider-strong)',
          color: 'var(--text-primary)',
        }}
        className="animate-modal-in w-full max-w-md rounded-2xl border p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            >
              {update.phase === 'needs-permission' ? (
                <ShieldAlert className="h-5 w-5" />
              ) : (
                <ArrowUpCircle className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 id="update-dialog-title" className="font-display text-lg font-bold">
                {update.phase === 'restarting'
                  ? 'Launching installer...'
                  : update.phase === 'installing'
                    ? `Install Drama Ranking v${version}`
                    : update.phase === 'needs-permission'
                      ? 'Permission required to install'
                      : `Drama Ranking v${version} is ready`}
              </h2>
              <p style={{ color: 'var(--text-muted)' }} className="text-xs">
                {update.phase === 'restarting'
                  ? 'Drama Ranking will close briefly and reopen on the new version.'
                  : busy
                    ? update.phase === 'downloading' && update.connecting
                      ? update.done > 0
                        ? 'Switching to a faster connection...'
                        : 'Finding fastest download server...'
                      : isAndroid
                        ? 'Downloading Android update package...'
                        : 'Downloading verified update package.'
                    : update.phase === 'needs-permission'
                      ? 'Enable "Install unknown apps" for Drama Ranking.'
                      : update.phase === 'installing'
                        ? 'Confirm the update in Android’s package installer.'
                        : isAndroid
                          ? 'A newer Android release is available.'
                          : 'A newer desktop build is available.'}
              </p>
            </div>
          </div>
          {!busy ? (
            <button
              type="button"
              onClick={handleLater}
              style={{ color: 'var(--text-muted)' }}
              className="rounded-lg p-1.5 hover:opacity-80"
              aria-label="Remind me later"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {update.phase === 'available' && update.notes ? (
          <div
            style={{
              borderColor: 'var(--divider)',
              backgroundColor: 'var(--surface-hover)',
              color: 'var(--text-secondary)',
            }}
            className="mt-4 max-h-44 overflow-y-auto whitespace-pre-wrap rounded-xl border p-3 text-xs leading-relaxed"
          >
            {update.notes}
          </div>
        ) : null}

        {update.phase === 'needs-permission' ? (
          <div
            style={{
              borderColor: 'var(--divider)',
              backgroundColor: 'var(--surface-hover)',
              color: 'var(--text-secondary)',
            }}
            className="mt-4 rounded-xl border p-3 text-xs leading-relaxed"
          >
            {update.message}
          </div>
        ) : null}

        {busy ? (
          <div className="mt-5 space-y-2">
            <div
              style={{ backgroundColor: 'var(--divider)' }}
              className="h-2 w-full overflow-hidden rounded-full"
            >
              <div
                style={{
                  backgroundColor: 'var(--accent)',
                  width: progress !== null ? `${Math.round(progress * 100)}%` : '35%',
                }}
                className={`h-full rounded-full transition-[width] duration-200 ${
                  progress === null ? 'animate-pulse' : ''
                }`}
              />
            </div>
            <p style={{ color: 'var(--text-muted)' }} className="font-mono-num text-xs">
              {update.phase === 'restarting'
                ? 'Verified. Closing to run installer and relaunch...'
                : update.phase === 'downloading' && update.connecting
                  ? update.done > 0
                    ? `Switching to a faster connection (resuming from ${formatBytes(update.done)})...`
                    : 'Connecting to fastest download server...'
                  : update.total
                    ? `${formatBytes(update.done)} of ${formatBytes(update.total)}`
                    : `${formatBytes(update.done)} downloaded...`}
            </p>
          </div>
        ) : update.phase === 'needs-permission' || update.phase === 'installing' ? (
          <div className="mt-5 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleLater}
              style={{ borderColor: 'var(--divider-strong)', color: 'var(--text-secondary)' }}
              className="rounded-full border px-4 py-1.5 text-xs font-medium hover:opacity-85"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => void retryAndroidInstall()}
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold shadow-sm hover:opacity-90"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {update.phase === 'needs-permission' ? 'Grant & install' : 'Open installer'}
            </button>
          </div>
        ) : (
          <div className="mt-5 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleLater}
              style={{ borderColor: 'var(--divider-strong)', color: 'var(--text-secondary)' }}
              className="rounded-full border px-4 py-1.5 text-xs font-medium hover:opacity-85"
            >
              Later
            </button>
            <button
              type="button"
              onClick={() => void installUpdate()}
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold shadow-sm hover:opacity-90"
            >
              {isAndroid ? (
                hasDirectApk ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Download &amp; install
                  </>
                ) : (
                  <>
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open release
                  </>
                )
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Update and restart
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
