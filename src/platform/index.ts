import { tauriPlatform } from './tauri';
import type { PlatformAdapter } from './types';
import { webPlatform } from './web';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export const platform: PlatformAdapter = isTauriRuntime() ? tauriPlatform : webPlatform;
export type { CachedDataset, PlatformAdapter, ProcessedImage } from './types';
