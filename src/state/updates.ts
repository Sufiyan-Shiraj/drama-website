import { useSyncExternalStore } from 'react';
import { Channel, invoke } from '@tauri-apps/api/core';
import { isTauriRuntime, platform } from '../platform';
import { getAndroidBridge, getAppPlatformInfo } from '../platform/tauri';

const REPO_SLUG = 'Sufiyan-Shiraj/drama-website';
const GITHUB_RELEASES_LATEST_API = `https://api.github.com/repos/${REPO_SLUG}/releases/latest`;
const UPDATER_LATEST_JSON_URL = `https://github.com/${REPO_SLUG}/releases/download/updater/latest.json`;
const ANDROID_LATEST_JSON_URL = `https://github.com/${REPO_SLUG}/releases/download/updater/android-latest.json`;
const ANDROID_CHECK_CACHE_KEY = 'drama-ranking-android-update-checked-at';
const UPDATE_LOGS_STORAGE_KEY = 'drama-ranking-update-logs-v1';
const LAST_SEEN_VERSION_KEY = 'drama-ranking-last-seen-version';
const MAX_UPDATE_LOGS = 100;
const AUTO_CHECK_COOLDOWN_MS = 15 * 60 * 1000;

export type UpdateMode = 'desktop' | 'android' | 'off';
export type UpdateLogLevel = 'info' | 'ok' | 'warn' | 'error';

export interface UpdateLogEntry {
  id: string;
  ts: number;
  level: UpdateLogLevel;
  message: string;
  version?: string | null;
}

export type UpdateState =
  | { phase: 'off' }
  | { phase: 'idle'; checkedAt: number | null }
  | { phase: 'checking' }
  | {
      phase: 'available';
      version: string;
      notes: string;
      later: boolean;
      returned?: boolean;
      downloadUrl?: string | null;
      releaseUrl?: string | null;
      assetName?: string | null;
      sha256?: string | null;
    }
  | { phase: 'downloading'; version: string; done: number; total: number | null; connecting?: boolean }
  | { phase: 'installing'; version: string; releaseUrl?: string | null }
  | { phase: 'needs-permission'; version: string; message: string }
  | { phase: 'restarting'; version: string }
  | { phase: 'failed'; message: string; version: string | null };

interface AndroidReleaseCandidate {
  version: string;
  notes: string;
  downloadUrl: string | null;
  releaseUrl: string | null;
  assetName: string | null;
  sha256?: string | null;
}

interface PendingCheckHandlers {
  resolve: (candidate: AndroidReleaseCandidate | null) => void;
  reject: (err: Error) => void;
  currentVersion: string;
  timer: number;
}

let state: UpdateState = { phase: 'idle', checkedAt: getSavedAndroidCheckTime() };
let updateLogs: UpdateLogEntry[] = loadUpdateLogs();
let pendingDesktopVersion: string | null = null;
let pendingAndroidCandidate: AndroidReleaseCandidate | null = null;
let pendingAndroidCheck: PendingCheckHandlers | null = null;
let androidListenerAttached = false;
let bootVersionRecorded = false;
const listeners = new Set<() => void>();
const logListeners = new Set<() => void>();

function loadUpdateLogs(): UpdateLogEntry[] {
  try {
    const raw = localStorage.getItem(UPDATE_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UpdateLogEntry[]).slice(0, MAX_UPDATE_LOGS) : [];
  } catch {
    return [];
  }
}

function saveUpdateLogs(entries: UpdateLogEntry[]) {
  try {
    localStorage.setItem(UPDATE_LOGS_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_UPDATE_LOGS)));
  } catch {
    // Ignore storage quota errors
  }
}

export function appendUpdateLog(
  level: UpdateLogLevel,
  message: string,
  version?: string | null
) {
  const entry: UpdateLogEntry = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    ts: Date.now(),
    level,
    message,
    version: version ?? null,
  };
  updateLogs = [entry, ...updateLogs].slice(0, MAX_UPDATE_LOGS);
  saveUpdateLogs(updateLogs);
  for (const listener of logListeners) listener();
}

export function clearUpdateLogs() {
  updateLogs = [];
  try {
    localStorage.removeItem(UPDATE_LOGS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  for (const listener of logListeners) listener();
}

export function formatUpdateLogsText(): string {
  return updateLogs
    .map((entry) => {
      const iso = new Date(entry.ts).toISOString();
      const ver = entry.version ? ` [v${normalizeVersion(entry.version)}]` : '';
      return `${iso} [${entry.level.toUpperCase()}]${ver} ${entry.message}`;
    })
    .join('\n');
}

export function useUpdateLogs(): UpdateLogEntry[] {
  return useSyncExternalStore(
    (listener) => {
      logListeners.add(listener);
      return () => logListeners.delete(listener);
    },
    () => updateLogs
  );
}

export async function recordInstalledAppVersion(currentVersion: string) {
  if (bootVersionRecorded || !currentVersion) return;
  bootVersionRecorded = true;
  const clean = normalizeVersion(currentVersion);
  try {
    const prev = localStorage.getItem(LAST_SEEN_VERSION_KEY);
    if (!prev) {
      appendUpdateLog('info', `Initialized updater log on v${clean}`, clean);
    } else if (normalizeVersion(prev) !== clean) {
      appendUpdateLog('ok', `App updated from v${normalizeVersion(prev)} to v${clean}`, clean);
    }
    localStorage.setItem(LAST_SEEN_VERSION_KEY, clean);
  } catch {
    // Ignore storage errors
  }
}

function getSavedAndroidCheckTime(): number | null {
  try {
    const raw = localStorage.getItem(ANDROID_CHECK_CACHE_KEY);
    if (!raw) return null;
    const ts = Number(raw);
    return Number.isFinite(ts) && ts > 0 ? ts : null;
  } catch {
    return null;
  }
}

function saveAndroidCheckTime(ts: number) {
  try {
    localStorage.setItem(ANDROID_CHECK_CACHE_KEY, String(ts));
  } catch {
    // Ignore storage errors
  }
}

function set(next: UpdateState) {
  state = next;
  for (const listener of listeners) listener();
}

export function useUpdate(): UpdateState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}

const failureMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

function compareSemver(aRaw: string, bRaw: string): number {
  const aClean = normalizeVersion(aRaw).split(/[+-]/)[0];
  const bClean = normalizeVersion(bRaw).split(/[+-]/)[0];
  const aParts = aClean.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const bParts = bClean.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const len = Math.max(aParts.length, bParts.length, 3);
  for (let i = 0; i < len; i += 1) {
    const av = aParts[i] ?? 0;
    const bv = bParts[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}

function deriveApkDownload(version: string): { downloadUrl: string; assetName: string } {
  const clean = normalizeVersion(version);
  const assetName = `Drama-Ranking-${clean}-arm64.apk`;
  return {
    downloadUrl: `https://github.com/${REPO_SLUG}/releases/download/v${clean}/${assetName}`,
    assetName,
  };
}

function ensureAndroidEventListener() {
  if (typeof window === 'undefined' || androidListenerAttached) return;
  const win = window as unknown as {
    __onAndroidUpdateEvent?: (
      event: string,
      done: number,
      total: number,
      message: string
    ) => void;
  };
  androidListenerAttached = true;

  win.__onAndroidUpdateEvent = (event, done, total, message) => {
    if (event === 'check-result') {
      const pending = pendingAndroidCheck;
      pendingAndroidCheck = null;
      if (!pending) return;
      window.clearTimeout(pending.timer);
      try {
        const parsed = JSON.parse(message || '{}') as {
          source?: string;
          version?: string;
          notes?: string;
          downloadUrl?: string;
          assetName?: string;
          releaseUrl?: string;
          sha256?: string;
          elapsedMs?: number;
        };
        const latestVer = normalizeVersion(parsed.version || '');
        const sourceLabel = parsed.source || 'native';
        const took = typeof parsed.elapsedMs === 'number' ? ` (${parsed.elapsedMs} ms)` : '';
        if (!latestVer || compareSemver(latestVer, pending.currentVersion) <= 0) {
          appendUpdateLog(
            'ok',
            `Checked via ${sourceLabel}${took}: up to date on v${normalizeVersion(pending.currentVersion)}`,
            pending.currentVersion
          );
          pending.resolve(null);
          return;
        }
        appendUpdateLog(
          'ok',
          `Found v${latestVer} via ${sourceLabel}${took}${parsed.sha256 ? ' (SHA-256 available)' : ''}`,
          latestVer
        );
        const derived = deriveApkDownload(latestVer);
        pending.resolve({
          version: latestVer,
          notes: (parsed.notes || '').trim(),
          downloadUrl: parsed.downloadUrl?.startsWith('https://')
            ? parsed.downloadUrl
            : derived.downloadUrl,
          assetName: parsed.assetName || derived.assetName,
          releaseUrl:
            parsed.releaseUrl || `https://github.com/${REPO_SLUG}/releases/tag/v${latestVer}`,
          sha256: parsed.sha256?.trim() || null,
        });
      } catch (err) {
        pending.reject(err instanceof Error ? err : new Error('Malformed update response'));
      }
      return;
    }

    if (event === 'check-error') {
      const pending = pendingAndroidCheck;
      pendingAndroidCheck = null;
      if (!pending) return;
      window.clearTimeout(pending.timer);
      const msg = message || 'Could not check for Android updates';
      appendUpdateLog('error', `Android update check failed: ${msg}`);
      pending.reject(new Error(msg));
      return;
    }

    const activeVersion =
      pendingAndroidCandidate?.version ||
      ('version' in state && state.version ? state.version : '');

    if (event === 'connecting') {
      const numDone = Number(done) || 0;
      const numTotal = total > 0 ? Number(total) : null;
      appendUpdateLog(
        'info',
        numDone > 0
          ? `Switching to a faster connection (resuming from ${formatBytes(numDone)})...`
          : 'Connecting to fastest download server...',
        activeVersion
      );
      set({
        phase: 'downloading',
        version: activeVersion,
        done: numDone,
        total: numTotal,
        connecting: true,
      });
    } else if (event === 'progress') {
      const numDone = Number(done) || 0;
      const numTotal = total > 0 ? Number(total) : null;
      const startedReceiving =
        state.phase !== 'downloading' || Boolean(state.connecting && numDone === 0);
      if (startedReceiving && numDone === 0) {
        appendUpdateLog(
          'info',
          `Downloading APK${numTotal ? ` (${formatBytes(numTotal)})` : ''}...`,
          activeVersion
        );
      } else if (numTotal && numDone >= numTotal && state.phase === 'downloading' && state.done < numTotal) {
        appendUpdateLog(
          'ok',
          `APK download complete (${formatBytes(numDone)}) — verifying package...`,
          activeVersion
        );
      }
      set({
        phase: 'downloading',
        version: activeVersion,
        done: numDone,
        total: numTotal,
        connecting: false,
      });
    } else if (event === 'needs-permission') {
      appendUpdateLog(
        'warn',
        'Permission required: waiting for "Install unknown apps" toggle',
        activeVersion
      );
      set({
        phase: 'needs-permission',
        version: activeVersion,
        message:
          message ||
          'Allow "Install unknown apps" for Drama Ranking, then return here to install.',
      });
    } else if (event === 'installer-launched') {
      const ver = message || activeVersion;
      appendUpdateLog('ok', `Android package installer launched for v${ver}`, ver);
      set({
        phase: 'installing',
        version: ver,
        releaseUrl: pendingAndroidCandidate?.releaseUrl,
      });
    } else if (event === 'installer-returned') {
      const ver = message || activeVersion;
      appendUpdateLog('warn', `Returned from Android installer without updating to v${ver}`, ver);
      if (ver) {
        set({
          phase: 'available',
          version: ver,
          notes: pendingAndroidCandidate?.notes || '',
          later: true,
          returned: true,
          downloadUrl: pendingAndroidCandidate?.downloadUrl ?? deriveApkDownload(ver).downloadUrl,
          releaseUrl:
            pendingAndroidCandidate?.releaseUrl ??
            `https://github.com/${REPO_SLUG}/releases/tag/v${ver}`,
          assetName: pendingAndroidCandidate?.assetName ?? deriveApkDownload(ver).assetName,
          sha256: pendingAndroidCandidate?.sha256 ?? null,
        });
      } else {
        set({ phase: 'idle', checkedAt: getSavedAndroidCheckTime() });
      }
    } else if (event === 'error') {
      const msg = message || 'Could not download Android APK';
      appendUpdateLog('error', `Android install error: ${msg}`, activeVersion || null);
      set({
        phase: 'failed',
        message: msg,
        version: activeVersion || null,
      });
    }
  };
}

if (typeof window !== 'undefined' && isTauriRuntime()) {
  ensureAndroidEventListener();
}

export async function getUpdateMode(): Promise<UpdateMode> {
  if (!isTauriRuntime()) return 'off';
  const info = await getAppPlatformInfo();
  if (info.os === 'android') return 'android';
  if (info.desktopUpdaterOn) return 'desktop';
  return 'off';
}

export async function isUpdaterEnabled(): Promise<boolean> {
  return (await getUpdateMode()) !== 'off';
}

export async function refreshUpdaterAvailability(): Promise<boolean> {
  const mode = await getUpdateMode();
  if (mode === 'off') {
    set({ phase: 'off' });
    return false;
  }
  if (mode === 'android') {
    ensureAndroidEventListener();
    const bridge = getAndroidBridge();
    const pendingRaw = bridge?.getPendingApkInfo?.();
    if (pendingRaw && state.phase === 'idle') {
      try {
        const pending = JSON.parse(pendingRaw) as {
          version?: string;
          fileName?: string;
          sha256?: string;
          awaitingPermission?: boolean;
        };
        if (pending.version) {
          const derived = deriveApkDownload(pending.version);
          pendingAndroidCandidate = {
            version: pending.version,
            notes: '',
            downloadUrl: derived.downloadUrl,
            releaseUrl: `https://github.com/${REPO_SLUG}/releases/tag/v${pending.version}`,
            assetName: pending.fileName || derived.assetName,
            sha256: pending.sha256 || null,
          };
          if (pending.awaitingPermission) {
            set({
              phase: 'needs-permission',
              version: pending.version,
              message:
                'Allow "Install unknown apps" for Drama Ranking, then return here to install.',
            });
          } else {
            set({
              phase: 'available',
              version: pending.version,
              notes: 'Update package is already downloaded and ready to install.',
              later: true,
              downloadUrl: derived.downloadUrl,
              releaseUrl: `https://github.com/${REPO_SLUG}/releases/tag/v${pending.version}`,
              assetName: pending.fileName || derived.assetName,
              sha256: pending.sha256 || null,
            });
          }
          return true;
        }
      } catch {
        // Ignore malformed pending info
      }
    }
  }
  if (state.phase === 'off') {
    set({ phase: 'idle', checkedAt: mode === 'android' ? getSavedAndroidCheckTime() : null });
  }
  return true;
}

interface GitHubAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  assets?: GitHubAsset[];
}

function pickBestApkAsset(assets: GitHubAsset[] | undefined, deviceAbi: string): GitHubAsset | null {
  const apks = (assets ?? []).filter(
    (a) =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      typeof a.browser_download_url === 'string' &&
      a.browser_download_url.startsWith('https://')
  );
  if (apks.length === 0) return null;

  const signed = apks.filter((a) => !a.name!.toLowerCase().includes('unsigned'));
  const pool = signed.length > 0 ? signed : apks;
  const abi = deviceAbi.toLowerCase();

  if (abi.includes('arm64') || abi.includes('aarch64')) {
    const match = pool.find((a) => /arm64|aarch64/i.test(a.name!));
    if (match) return match;
  } else if (abi.includes('armeabi')) {
    const match = pool.find((a) => /armv7|armeabi/i.test(a.name!));
    if (match) return match;
  } else if (abi.includes('x86_64')) {
    const match = pool.find((a) => /x86_64|x64/i.test(a.name!));
    if (match) return match;
  }

  return pool.find((a) => /universal/i.test(a.name!)) ?? pool[0];
}

async function fetchLatestAndroidRelease(currentVersion: string): Promise<AndroidReleaseCandidate | null> {
  ensureAndroidEventListener();
  const bridge = getAndroidBridge();

  // Primary path: native Kotlin HTTP check (zero CORS, no API rate limit via android-latest.json, SHA-256)
  if (bridge?.checkLatestAndroidUpdate) {
    return await new Promise<AndroidReleaseCandidate | null>((resolve, reject) => {
      if (pendingAndroidCheck) {
        window.clearTimeout(pendingAndroidCheck.timer);
      }
      const timer = window.setTimeout(() => {
        if (pendingAndroidCheck?.timer === timer) {
          pendingAndroidCheck = null;
          reject(new Error('Update check timed out. Check your connection and retry.'));
        }
      }, 15000);
      pendingAndroidCheck = { resolve, reject, currentVersion, timer };
      bridge.checkLatestAndroidUpdate!(
        ANDROID_LATEST_JSON_URL,
        UPDATER_LATEST_JSON_URL,
        GITHUB_RELEASES_LATEST_API,
        REPO_SLUG
      );
    });
  }

  // Fallback path for older APK shells without checkLatestAndroidUpdate
  const abi = bridge?.getDeviceAbi?.() ?? '';
  let apiError: Error | null = null;

  try {
    const res = await fetch(GITHUB_RELEASES_LATEST_API, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });

    if (res.ok) {
      const data = (await res.json()) as GitHubReleaseResponse;
      const latestVer = normalizeVersion(data.tag_name || data.name || '');
      if (!latestVer) {
        throw new Error('Latest release tag is missing');
      }
      if (compareSemver(latestVer, currentVersion) <= 0) {
        return null;
      }
      const apk = pickBestApkAsset(data.assets, abi);
      const derived = deriveApkDownload(latestVer);
      return {
        version: latestVer,
        notes: (data.body || '').trim(),
        downloadUrl: apk?.browser_download_url ?? derived.downloadUrl,
        releaseUrl: data.html_url || `https://github.com/${REPO_SLUG}/releases/tag/v${latestVer}`,
        assetName: apk?.name ?? derived.assetName,
        sha256: null,
      };
    }

    if (res.status === 404) {
      return null;
    }
    apiError = new Error(
      res.status === 403
        ? 'GitHub API rate limit reached (HTTP 403). Please update manually once from GitHub Releases to enable rate-limit-free checks.'
        : `GitHub Releases responded with HTTP ${res.status}`
    );
  } catch (err) {
    apiError = err instanceof Error ? err : new Error(String(err));
  }

  throw apiError ?? new Error('Could not check GitHub Releases');
}

export interface DesktopUpdateOffer {
  version: string;
  notes: string;
  elapsedMs?: number;
}

export async function checkForUpdate(
  options: { automatic?: boolean } = {}
): Promise<DesktopUpdateOffer | null> {
  const mode = await getUpdateMode();
  if (mode === 'off') {
    set({ phase: 'off' });
    return null;
  }

  if (
    state.phase === 'checking' ||
    state.phase === 'downloading' ||
    state.phase === 'installing' ||
    state.phase === 'restarting'
  ) {
    return null;
  }

  if (mode === 'android' && options.automatic) {
    const lastChecked = getSavedAndroidCheckTime();
    if (lastChecked && Date.now() - lastChecked < AUTO_CHECK_COOLDOWN_MS) {
      return null;
    }
  }

  set({ phase: 'checking' });
  appendUpdateLog(
    'info',
    `Starting ${options.automatic ? 'automatic' : 'manual'} ${mode} update check...`
  );

  if (mode === 'android') {
    try {
      const { getVersion } = await import('@tauri-apps/api/app');
      const currentVersion = await getVersion().catch(() => '0.1.0');
      await recordInstalledAppVersion(currentVersion);
      const candidate = await fetchLatestAndroidRelease(currentVersion);
      const now = Date.now();
      saveAndroidCheckTime(now);
      pendingAndroidCandidate = candidate;
      if (candidate) {
        set({
          phase: 'available',
          version: candidate.version,
          notes: candidate.notes,
          later: false,
          returned: false,
          downloadUrl: candidate.downloadUrl,
          releaseUrl: candidate.releaseUrl,
          assetName: candidate.assetName,
          sha256: candidate.sha256 ?? null,
        });
      } else {
        set({ phase: 'idle', checkedAt: now });
      }
    } catch (err) {
      const msg = failureMessage(err);
      appendUpdateLog('error', `Update check failed: ${msg}`);
      set({ phase: 'failed', message: msg, version: null });
    }
    return null;
  }

  try {
    const { getVersion } = await import('@tauri-apps/api/app');
    const currentVersion = await getVersion().catch(() => '');
    if (currentVersion) await recordInstalledAppVersion(currentVersion);
    const found = await invoke<DesktopUpdateOffer | null>('check_for_update');
    pendingDesktopVersion = found?.version ?? null;
    if (found) {
      const took = typeof found.elapsedMs === 'number' ? ` (${found.elapsedMs} ms)` : '';
      appendUpdateLog('ok', `Found desktop update v${found.version}${took}`, found.version);
      set({
        phase: 'available',
        version: found.version,
        notes: found.notes?.trim() ?? '',
        later: false,
      });
    } else {
      appendUpdateLog(
        'ok',
        `Up to date on desktop${currentVersion ? ` v${currentVersion}` : ''}`,
        currentVersion || null
      );
      set({ phase: 'idle', checkedAt: Date.now() });
    }
    return found;
  } catch (err) {
    const msg = failureMessage(err);
    appendUpdateLog('error', `Desktop update check failed: ${msg}`);
    set({ phase: 'failed', message: msg, version: null });
    return null;
  }
}

export async function installUpdate(): Promise<void> {
  const mode = await getUpdateMode();

  if (mode === 'android') {
    ensureAndroidEventListener();
    const candidate = pendingAndroidCandidate;
    if (!candidate) return;

    const bridge = getAndroidBridge();
    if (bridge?.installPendingApk) {
      const pendingRaw = bridge.getPendingApkInfo?.();
      if (pendingRaw) {
        try {
          const pending = JSON.parse(pendingRaw) as { version?: string };
          if (pending.version === candidate.version && bridge.installPendingApk()) {
            return;
          }
        } catch {
          // Proceed with fresh download
        }
      }
    }

    if (!candidate.downloadUrl) {
      if (candidate.releaseUrl) {
        await platform.openExternalUrl(candidate.releaseUrl);
      }
      return;
    }

    if (!bridge?.downloadAndInstallApkVerified && !bridge?.downloadAndInstallApk) {
      await platform.openExternalUrl(candidate.downloadUrl);
      return;
    }

    set({ phase: 'downloading', version: candidate.version, done: 0, total: null, connecting: true });
    appendUpdateLog('info', `Starting Android APK download for v${candidate.version}`, candidate.version);
    const fileName = candidate.assetName || `Drama-Ranking-${candidate.version}-arm64.apk`;
    if (bridge.downloadAndInstallApkVerified) {
      bridge.downloadAndInstallApkVerified(
        candidate.downloadUrl,
        fileName,
        candidate.sha256 || '',
        candidate.version
      );
    } else if (bridge.downloadAndInstallApk) {
      bridge.downloadAndInstallApk(candidate.downloadUrl, fileName);
    }
    return;
  }

  const version = pendingDesktopVersion;
  if (!version) return;

  let startedLogged = false;
  let downloadedLogged = false;
  set({ phase: 'downloading', version, done: 0, total: null, connecting: true });
  appendUpdateLog('info', `Starting desktop update download for v${version}`, version);

  try {
    const onProgress = new Channel<{
      done: number;
      total: number | null;
      connecting: boolean;
    }>();
    onProgress.onmessage = (msg) => {
      if (msg.connecting) {
        appendUpdateLog(
          'info',
          msg.done > 0
            ? `Switching to a faster connection (resuming from ${formatBytes(msg.done)})...`
            : 'Connecting to fastest download server...',
          version
        );
      } else if (!startedLogged) {
        startedLogged = true;
        appendUpdateLog(
          'info',
          `Desktop package started${msg.total ? ` (${formatBytes(msg.total)})` : ''}`,
          version
        );
      }
      if (!msg.connecting && msg.total && msg.done >= msg.total && !downloadedLogged) {
        downloadedLogged = true;
        appendUpdateLog(
          'ok',
          `Desktop package downloaded (${formatBytes(msg.done)}) — verifying signature...`,
          version
        );
      }
      set({
        phase: 'downloading',
        version,
        done: msg.done,
        total: msg.total,
        connecting: msg.connecting,
      });
    };

    await invoke('install_update', { onProgress });
    appendUpdateLog('ok', `Desktop package verified — launching installer for v${version}`, version);
    set({ phase: 'restarting', version });
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  } catch (err) {
    const msg = failureMessage(err);
    appendUpdateLog('error', `Desktop update install failed: ${msg}`, version);
    set({ phase: 'failed', message: msg, version });
  }
}

export async function retryAndroidInstall(): Promise<void> {
  ensureAndroidEventListener();
  const bridge = getAndroidBridge();
  if (bridge?.installPendingApk?.()) {
    return;
  }
  await installUpdate();
}

export function dismissUpdateOffer() {
  if (state.phase === 'available') {
    appendUpdateLog('info', `Snoozed update prompt for v${state.version}`, state.version);
    set({ ...state, later: true });
  } else if (
    state.phase === 'failed' ||
    state.phase === 'needs-permission' ||
    state.phase === 'installing'
  ) {
    appendUpdateLog('info', `Dismissed ${state.phase} update state`, state.version ?? null);
    if (state.phase === 'installing' || state.phase === 'needs-permission') {
      getAndroidBridge()?.clearPendingApk?.();
    }
    set({ phase: 'idle', checkedAt: getSavedAndroidCheckTime() });
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
}
