import { useEffect, useState } from 'react';
import type { BannerSetting, Drama } from './types';

const MEDIA_DB_NAME = 'drama-ranking-media-v1';
const MEDIA_STORE_NAME = 'blobs';
const SW_CACHE_NAME = 'supabase-media-cache';

interface StoredBlobEntry {
  url: string;
  blob: Blob;
  bytes: number;
  updatedAt: number;
}

export interface OfflineMediaStats {
  cachedCount: number;
  totalBytes: number;
}

export interface OfflinePrefetchProgress {
  done: number;
  total: number;
  cachedCount: number;
  totalBytes: number;
  failed: number;
}

const objectUrlMap = new Map<string, string>();
const missSet = new Set<string>();
const pendingLookups = new Map<string, Promise<string | null>>();
const listeners = new Set<() => void>();

function notifyMediaListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function isRemoteHttpUrl(url: string | undefined | null): url is string {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(MEDIA_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
        db.createObjectStore(MEDIA_STORE_NAME, { keyPath: 'url' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readStoredBlob(url: string): Promise<StoredBlobEntry | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
      const req = tx.objectStore(MEDIA_STORE_NAME).get(url);
      req.onsuccess = () => resolve((req.result as StoredBlobEntry | undefined) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeStoredBlob(url: string, blob: Blob): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openMediaDb();
    const entry: StoredBlobEntry = {
      url,
      blob,
      bytes: blob.size,
      updatedAt: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
      tx.objectStore(MEDIA_STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage quota or private-browsing IndexedDB failures
  }
}

async function listStoredEntries(): Promise<StoredBlobEntry[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const db = await openMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
      const req = tx.objectStore(MEDIA_STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredBlobEntry[] | undefined) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

function setObjectUrl(url: string, blob: Blob): string {
  const existing = objectUrlMap.get(url);
  if (existing) {
    URL.revokeObjectURL(existing);
  }
  const objUrl = URL.createObjectURL(blob);
  objectUrlMap.set(url, objUrl);
  missSet.delete(url);
  return objUrl;
}

async function resolveCachedBlobUrl(url: string): Promise<string | null> {
  const cached = objectUrlMap.get(url);
  if (cached) return cached;
  if (missSet.has(url)) return null;

  const inflight = pendingLookups.get(url);
  if (inflight) return inflight;

  const task = (async () => {
    const stored = await readStoredBlob(url);
    if (stored?.blob) {
      const objUrl = setObjectUrl(url, stored.blob);
      notifyMediaListeners();
      return objUrl;
    }
    missSet.add(url);
    return null;
  })();

  pendingLookups.set(url, task);
  try {
    return await task;
  } finally {
    pendingLookups.delete(url);
  }
}

export function useCachedMediaSrc(url: string | undefined | null): string | undefined {
  const normalized = url?.trim() || undefined;
  const [, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    listeners.add(bump);
    return () => {
      listeners.delete(bump);
    };
  }, []);

  useEffect(() => {
    if (!isRemoteHttpUrl(normalized)) return;
    if (objectUrlMap.has(normalized) || missSet.has(normalized)) return;
    void resolveCachedBlobUrl(normalized);
  }, [normalized]);

  if (!normalized) return undefined;
  if (!isRemoteHttpUrl(normalized)) return normalized;
  return objectUrlMap.get(normalized) ?? normalized;
}

export function collectUniqueMediaUrls(
  dramas: Drama[],
  banner: BannerSetting | null
): string[] {
  const seen = new Set<string>();
  if (isRemoteHttpUrl(banner?.url)) {
    seen.add(banner.url.trim());
  }
  for (const d of dramas) {
    if (isRemoteHttpUrl(d.cover_thumb_path)) {
      seen.add(d.cover_thumb_path.trim());
    }
    if (isRemoteHttpUrl(d.cover_path)) {
      seen.add(d.cover_path.trim());
    }
  }
  return Array.from(seen);
}

export async function getOfflineMediaStats(targetUrls?: string[]): Promise<OfflineMediaStats> {
  const entries = await listStoredEntries();
  if (!targetUrls || targetUrls.length === 0) {
    return {
      cachedCount: entries.length,
      totalBytes: entries.reduce((sum, entry) => sum + (entry.bytes || entry.blob?.size || 0), 0),
    };
  }
  const targetSet = new Set(targetUrls);
  let cachedCount = 0;
  let totalBytes = 0;
  for (const entry of entries) {
    if (targetSet.has(entry.url)) {
      cachedCount += 1;
      totalBytes += entry.bytes || entry.blob?.size || 0;
    }
  }
  return { cachedCount, totalBytes };
}

export async function prefetchOfflineMedia(
  urls: string[],
  onProgress?: (progress: OfflinePrefetchProgress) => void,
  signal?: AbortSignal
): Promise<OfflinePrefetchProgress> {
  const uniqueUrls = Array.from(new Set(urls.filter(isRemoteHttpUrl)));
  const existingEntries = await listStoredEntries();
  const existingMap = new Map(existingEntries.map((entry) => [entry.url, entry]));

  let cachedCount = 0;
  let totalBytes = 0;
  const toFetch: string[] = [];

  for (const url of uniqueUrls) {
    const existing = existingMap.get(url);
    if (existing?.blob) {
      cachedCount += 1;
      totalBytes += existing.bytes || existing.blob.size;
      if (!objectUrlMap.has(url)) {
        setObjectUrl(url, existing.blob);
      }
    } else {
      toFetch.push(url);
    }
  }

  let done = cachedCount;
  let failed = 0;
  const total = uniqueUrls.length;
  onProgress?.({ done, total, cachedCount, totalBytes, failed });

  if (toFetch.length === 0) {
    return { done, total, cachedCount, totalBytes, failed };
  }

  const swCache =
    typeof caches !== 'undefined' ? await caches.open(SW_CACHE_NAME).catch(() => null) : null;

  let cursor = 0;
  const workerCount = Math.min(4, toFetch.length);

  async function worker() {
    while (cursor < toFetch.length) {
      if (signal?.aborted) return;
      const idx = cursor;
      cursor += 1;
      const url = toFetch[idx];
      try {
        const res = await fetch(url, { mode: 'cors', signal });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const blob = await res.blob();
        if (blob.size === 0) {
          throw new Error('Empty image payload');
        }
        await writeStoredBlob(url, blob);
        setObjectUrl(url, blob);
        if (swCache) {
          await swCache
            .put(url, new Response(blob, { headers: { 'Content-Type': blob.type || 'image/webp' } }))
            .catch(() => {});
        }
        cachedCount += 1;
        totalBytes += blob.size;
      } catch {
        failed += 1;
      } finally {
        done += 1;
        onProgress?.({ done, total, cachedCount, totalBytes, failed });
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  notifyMediaListeners();
  return { done, total, cachedCount, totalBytes, failed };
}

export async function clearOfflineMediaCache(): Promise<void> {
  for (const objUrl of objectUrlMap.values()) {
    URL.revokeObjectURL(objUrl);
  }
  objectUrlMap.clear();
  missSet.clear();

  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openMediaDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
        tx.objectStore(MEDIA_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Ignore clear errors
    }
  }

  if (typeof caches !== 'undefined') {
    await caches.delete(SW_CACHE_NAME).catch(() => false);
  }
  notifyMediaListeners();
}
