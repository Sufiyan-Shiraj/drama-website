import type { BannerSetting, Drama, DramaOption, PropertyDef, SavedView } from '../lib/types';

export interface CachedDataset {
  dramas: Drama[];
  options: DramaOption[];
  properties: PropertyDef[];
  views: SavedView[];
  banner: BannerSetting | null;
  cachedAt: string;
}

export interface ProcessedImage {
  fullBlob: Blob;
  fullExt: string;
  fullMime: string;
  thumbBlob: Blob;
  thumbExt: string;
  thumbMime: string;
}

export interface PlatformAdapter {
  readonly kind: 'web' | 'tauri';
  signInWithGoogle(): Promise<void>;
  openExternalUrl(url: string): Promise<void>;
  saveFile(filename: string, content: Blob | string, mimeType?: string): Promise<void>;
  pickFile(accept: string): Promise<File | null>;
  processCoverImage(file: File): Promise<ProcessedImage>;
  loadCachedDataset(): Promise<CachedDataset | null>;
  saveCachedDataset(data: CachedDataset): Promise<void>;
}
