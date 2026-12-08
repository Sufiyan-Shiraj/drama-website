import { supabase } from '../lib/supabase';
import type { CachedDataset, PlatformAdapter, ProcessedImage } from './types';
import { readWebCache, writeWebCache } from './webCache';

function getFileExtension(file: File): string {
  const fromName = file.name.split('.').pop()?.toLowerCase();
  if (fromName && ['jpg', 'jpeg', 'png', 'webp', 'avif'].includes(fromName)) {
    return fromName;
  }
  const mimeMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/avif': 'avif',
  };
  return mimeMap[file.type] || 'jpg';
}

async function createThumbnailWebp(file: File, maxWidth = 640): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return null;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/webp', 0.82);
    });
  } catch {
    return null;
  }
}

export const webPlatform: PlatformAdapter = {
  kind: 'web',

  async signInWithGoogle() {
    const redirectTo = `${window.location.origin}/login`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) throw error;
  },

  async openExternalUrl(url: string) {
    window.open(url, '_blank', 'noopener,noreferrer');
  },

  async saveFile(filename: string, content: Blob | string, mimeType = 'application/octet-stream') {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  async pickFile(accept: string): Promise<File | null> {
    return await new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.onchange = () => {
        resolve(input.files?.[0] || null);
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  },

  async processCoverImage(file: File): Promise<ProcessedImage> {
    const ext = getFileExtension(file);
    const fullMime = file.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`;
    const thumbBlob = await createThumbnailWebp(file, 640);

    if (thumbBlob) {
      return {
        fullBlob: file,
        fullExt: ext,
        fullMime,
        thumbBlob,
        thumbExt: 'webp',
        thumbMime: 'image/webp',
      };
    }

    return {
      fullBlob: file,
      fullExt: ext,
      fullMime,
      thumbBlob: file,
      thumbExt: ext,
      thumbMime: fullMime,
    };
  },

  async loadCachedDataset(): Promise<CachedDataset | null> {
    return readWebCache();
  },

  async saveCachedDataset(data: CachedDataset): Promise<void> {
    return writeWebCache(data);
  },
};
