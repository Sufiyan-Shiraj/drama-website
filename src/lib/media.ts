import { supabase } from './supabase';
import { platform } from '../platform';

const VALID_IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'avif'];

export function isValidImageFile(file: File): boolean {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return (
    file.type.startsWith('image/') || VALID_IMAGE_EXTS.includes(ext)
  );
}

export async function uploadDramaCover(
  dramaId: string,
  file: File
): Promise<{ coverUrl: string; thumbUrl: string }> {
  if (!isValidImageFile(file)) {
    throw new Error('Unsupported image format. Please choose jpg, png, webp, or avif.');
  }

  const processed = await platform.processCoverImage(file);
  const stamp = Date.now();
  const coverPath = `covers/${dramaId}-${stamp}.${processed.fullExt}`;
  const thumbPath = `covers/thumbs/${dramaId}-${stamp}.${processed.thumbExt}`;

  const { error: fullErr } = await supabase.storage
    .from('media')
    .upload(coverPath, processed.fullBlob, {
      contentType: processed.fullMime,
      upsert: true,
    });
  if (fullErr) throw fullErr;

  const { error: thumbErr } = await supabase.storage
    .from('media')
    .upload(thumbPath, processed.thumbBlob, {
      contentType: processed.thumbMime,
      upsert: true,
    });
  if (thumbErr) throw thumbErr;

  const { data: coverData } = supabase.storage.from('media').getPublicUrl(coverPath);
  const { data: thumbData } = supabase.storage.from('media').getPublicUrl(thumbPath);

  return {
    coverUrl: coverData.publicUrl,
    thumbUrl: thumbData.publicUrl,
  };
}

export async function uploadBannerImage(file: File): Promise<string> {
  if (!isValidImageFile(file)) {
    throw new Error('Unsupported image format. Please choose jpg, png, webp, or avif.');
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const bannerPath = `banner/banner-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('media').upload(bannerPath, file, {
    contentType: file.type || 'image/jpeg',
    upsert: true,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('media').getPublicUrl(bannerPath);
  return data.publicUrl;
}
