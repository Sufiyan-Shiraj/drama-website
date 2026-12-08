import { useSyncExternalStore } from 'react';
import type { Update } from '@tauri-apps/plugin-updater';
import { isTauriRuntime } from '../platform';

export type UpdateState =
  | { phase: 'off' }
  | { phase: 'idle'; checkedAt: number | null }
  | { phase: 'checking' }
  | { phase: 'available'; version: string; notes: string; later: boolean }
  | { phase: 'downloading'; version: string; done: number; total: number | null }
  | { phase: 'restarting'; version: string }
  | { phase: 'failed'; message: string; version: string | null };

let state: UpdateState = { phase: 'idle', checkedAt: null };
let pending: Update | null = null;
const listeners = new Set<() => void>();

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

let enabledPromise: Promise<boolean> | null = null;

export async function isUpdaterEnabled(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  enabledPromise ??= (async () => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<boolean>('updates_on');
    } catch {
      return false;
    }
  })();
  return enabledPromise;
}

export async function refreshUpdaterAvailability(): Promise<boolean> {
  const on = await isUpdaterEnabled();
  if (!on) {
    set({ phase: 'off' });
  }
  return on;
}

const failureMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function checkForUpdate(): Promise<Update | null> {
  if (!(await isUpdaterEnabled())) {
    set({ phase: 'off' });
    return null;
  }
  if (
    state.phase === 'checking' ||
    state.phase === 'downloading' ||
    state.phase === 'restarting'
  ) {
    return null;
  }

  set({ phase: 'checking' });
  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check();
    pending = update;
    if (update) {
      set({
        phase: 'available',
        version: update.version,
        notes: update.body?.trim() ?? '',
        later: false,
      });
    } else {
      set({ phase: 'idle', checkedAt: Date.now() });
    }
    return update;
  } catch (err) {
    set({ phase: 'failed', message: failureMessage(err), version: null });
    return null;
  }
}

export async function installUpdate(): Promise<void> {
  const update = pending;
  if (!update) return;

  const version = update.version;
  let done = 0;
  let total: number | null = null;
  set({ phase: 'downloading', version, done, total });

  try {
    await update.downloadAndInstall((event) => {
      if (event.event === 'Started') {
        total = event.data.contentLength ?? null;
      } else if (event.event === 'Progress') {
        done += event.data.chunkLength;
      }
      set({ phase: 'downloading', version, done, total });
    });

    set({ phase: 'restarting', version });
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  } catch (err) {
    set({ phase: 'failed', message: failureMessage(err), version });
  }
}

export function dismissUpdateOffer() {
  if (state.phase === 'available') {
    set({ ...state, later: true });
  } else if (state.phase === 'failed') {
    set({ phase: 'idle', checkedAt: null });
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
