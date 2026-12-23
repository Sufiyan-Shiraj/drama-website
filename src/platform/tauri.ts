import { supabase } from '../lib/supabase';
import type { CachedDataset, PlatformAdapter, ProcessedImage } from './types';
import { webPlatform } from './web';

interface TauriInternals {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

export interface AppPlatformInfo {
  os: string;
  isMobile: boolean;
  desktopUpdaterOn: boolean;
}

export interface DramaAndroidBridgeApi {
  getSafeAreaInsets?: () => string;
  setSystemBarLight?: (isLight: boolean) => void;
  getDeviceAbi?: () => string;
  canInstallPackages?: () => boolean;
  openInstallPermissionSettings?: () => void;
  getPendingApkInfo?: () => string;
  clearPendingApk?: () => void;
  installPendingApk?: () => boolean;
  checkLatestAndroidUpdate?: (
    androidManifestUrl: string,
    desktopLatestJsonUrl: string,
    githubApiUrl: string,
    repoSlug: string
  ) => void;
  downloadAndInstallApk?: (url: string, fileName: string) => void;
  downloadAndInstallApkVerified?: (
    url: string,
    fileName: string,
    expectedSha256: string,
    targetVersion: string
  ) => void;
}

export function getAndroidBridge(): DramaAndroidBridgeApi | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { DramaAndroidBridge?: DramaAndroidBridgeApi };
  return win.DramaAndroidBridge ?? null;
}

function getTauriInvoke(): TauriInternals['invoke'] | null {
  const win = window as unknown as { __TAURI_INTERNALS__?: TauriInternals };
  return win.__TAURI_INTERNALS__?.invoke ?? null;
}

let cachedPlatformInfo: Promise<AppPlatformInfo> | null = null;

export function getAppPlatformInfo(): Promise<AppPlatformInfo> {
  cachedPlatformInfo ??= (async () => {
    const invoke = getTauriInvoke();
    if (!invoke) {
      return { os: 'web', isMobile: false, desktopUpdaterOn: false };
    }
    try {
      return await invoke<AppPlatformInfo>('app_platform_info');
    } catch {
      const isAndroid = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
      let desktopUpdaterOn = false;
      try {
        desktopUpdaterOn = !isAndroid && (await invoke<boolean>('updates_on'));
      } catch {
        desktopUpdaterOn = false;
      }
      return {
        os: isAndroid ? 'android' : 'desktop',
        isMobile: isAndroid,
        desktopUpdaterOn,
      };
    }
  })();
  return cachedPlatformInfo;
}

function parseExtensionsFromAccept(accept: string): string[] {
  const exts = new Set<string>();
  for (const raw of accept.split(',')) {
    const token = raw.trim().toLowerCase();
    if (token.startsWith('.')) {
      exts.add(token.slice(1));
    } else if (token.startsWith('image/')) {
      const sub = token.slice('image/'.length);
      if (sub === 'jpeg') {
        exts.add('jpg');
        exts.add('jpeg');
      } else if (sub && sub !== '*') {
        exts.add(sub);
      }
    } else if (token === 'text/csv') {
      exts.add('csv');
    } else if (token === 'application/json') {
      exts.add('json');
    } else if (token === 'application/zip') {
      exts.add('zip');
    }
  }
  return Array.from(exts);
}

export async function takePendingTauriDeepLink(): Promise<string | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    return await invoke<string | null>('take_pending_deep_link');
  } catch {
    return null;
  }
}

export async function subscribeTauriAuthDeepLink(
  onUrl: (url: string) => Promise<void>
): Promise<() => void> {
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const unlisten = await listen<string>('auth-deep-link', (event) => {
      if (typeof event.payload === 'string') {
        onUrl(event.payload).catch((err) => {
          console.error('Deep-link auth handling failed:', err);
        });
      }
    });
    return unlisten;
  } catch {
    return () => {};
  }
}

export const tauriPlatform: PlatformAdapter = {
  kind: 'tauri',

  async signInWithGoogle() {
    const invoke = getTauriInvoke();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: 'dramaranking://auth/callback',
        skipBrowserRedirect: true,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) throw error;
    if (data?.url && invoke) {
      await invoke('open_external_url', { url: data.url });
    } else if (data?.url) {
      window.open(data.url, '_blank', 'noopener,noreferrer');
    }
  },

  async openExternalUrl(url: string) {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        await invoke('open_external_url', { url });
        return;
      } catch {
        // Fallback below
      }
    }
    await webPlatform.openExternalUrl(url);
  },

  async saveFile(filename: string, content: Blob | string, mimeType?: string) {
    const invoke = getTauriInvoke();
    if (invoke) {
      const bytes =
        content instanceof Blob
          ? Array.from(new Uint8Array(await content.arrayBuffer()))
          : Array.from(new TextEncoder().encode(content));
      await invoke<boolean>('save_file_dialog', { filename, bytes });
      return;
    }
    await webPlatform.saveFile(filename, content, mimeType);
  },

  async pickFile(accept: string): Promise<File | null> {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        const extensions = parseExtensionsFromAccept(accept);
        const picked = await invoke<{ name: string; bytes: number[] } | null>(
          'open_file_dialog',
          { extensions }
        );
        if (!picked) return null;
        return new File([new Uint8Array(picked.bytes)], picked.name);
      } catch {
        // Fallback to standard file input
      }
    }
    return webPlatform.pickFile(accept);
  },

  async processCoverImage(file: File): Promise<ProcessedImage> {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
        const result = await invoke<{ thumbBytes: number[]; thumbMime: string }>(
          'process_cover_thumbnail',
          { bytes }
        );
        const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
        const fullMime = file.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`;
        return {
          fullBlob: file,
          fullExt: ext,
          fullMime,
          thumbBlob: new Blob([new Uint8Array(result.thumbBytes)], { type: result.thumbMime }),
          thumbExt: 'webp',
          thumbMime: result.thumbMime,
        };
      } catch {
        // Fallback (e.g. AVIF decoded natively by WebView Canvas)
      }
    }
    return webPlatform.processCoverImage(file);
  },

  async loadCachedDataset(): Promise<CachedDataset | null> {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        const cached = await invoke<CachedDataset | null>('load_cached_dataset');
        if (cached) return cached;
      } catch {
        // Fallback to IndexedDB cache
      }
    }
    return webPlatform.loadCachedDataset();
  },

  async saveCachedDataset(data: CachedDataset): Promise<void> {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        await invoke('save_cached_dataset', { dataset: data });
      } catch {
        // Fallback to IndexedDB cache
      }
    }
    await webPlatform.saveCachedDataset(data);
  },
};
