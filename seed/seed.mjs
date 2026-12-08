import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const MIME_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

function toTipTapNote(text) {
  if (!text || typeof text !== 'string') return null;
  // Convert bare URLs into TipTap link marks
  const urlSplitRegex = /(https?:\/\/[^\s]+)/g;
  const isUrlRegex = /^https?:\/\/[^\s]+$/;
  const parts = text.split(urlSplitRegex);
  const content = parts
    .filter((p) => p.length > 0)
    .map((part) => {
      if (isUrlRegex.test(part)) {
        return {
          type: 'text',
          text: part,
          marks: [{ type: 'link', attrs: { href: part, target: '_blank' } }],
        };
      }
      return { type: 'text', text: part };
    });

  return {
    type: 'doc',
    content: [{ type: 'paragraph', content }],
  };
}

let sharpMod = null;
try {
  const mod = await import('sharp');
  sharpMod = mod.default;
} catch {
  console.warn('sharp not available; thumbnails will point to original cover.');
}

async function uploadBuffer(buffer, storagePath, contentType) {
  const { error } = await supabase.storage
    .from('media')
    .upload(storagePath, buffer, { contentType, upsert: true });

  if (error) {
    throw new Error(`Failed to upload ${storagePath}: ${error.message}`);
  }

  const { data } = supabase.storage.from('media').getPublicUrl(storagePath);
  return data.publicUrl;
}

async function uploadFile(localPath, storagePath) {
  const ext = path.extname(localPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const fileBuffer = fs.readFileSync(localPath);
  return uploadBuffer(fileBuffer, storagePath, contentType);
}

async function uploadCoverAndThumb(localPath, dramaId) {
  const ext = path.extname(localPath).toLowerCase();
  const coverUrl = await uploadFile(localPath, `covers/${dramaId}${ext}`);
  let thumbUrl = coverUrl;

  if (sharpMod) {
    try {
      const thumbBuffer = await sharpMod(localPath)
        .resize({ width: 640, withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      thumbUrl = await uploadBuffer(thumbBuffer, `covers/thumbs/${dramaId}.webp`, 'image/webp');
    } catch (err) {
      console.warn(`   Thumbnail failed for ${dramaId} (${err.message}), using original.`);
    }
  }

  return { coverUrl, thumbUrl };
}

async function main() {
  const seedPath = path.join(__dirname, 'dramas.json');
  const raw = JSON.parse(fs.readFileSync(seedPath, 'utf-8'));

  console.log('1. Seeding options...');
  const optionRows = [];
  for (const [property, list] of Object.entries(raw.options || {})) {
    list.forEach((opt, idx) => {
      optionRows.push({
        property,
        name: opt.name,
        color: opt.color || 'default',
        group_name: opt.group || null,
        sort_order: idx,
      });
    });
  }
  const { error: optErr } = await supabase
    .from('options')
    .upsert(optionRows, { onConflict: 'property,name' });
  if (optErr) throw optErr;
  console.log(`   Upserted ${optionRows.length} options.`);

  console.log('2. Seeding system properties...');
  const systemProperties = [
    { key: 'title', label: 'Name', type: 'text', is_system: true, sort_order: 0 },
    { key: 'type', label: 'Type', type: 'select', is_system: true, sort_order: 1 },
    { key: 'rating', label: 'Rating', type: 'number', is_system: true, sort_order: 2 },
    { key: 'genres', label: 'Genres', type: 'multi-select', is_system: true, sort_order: 3 },
    { key: 'tags', label: 'Tags', type: 'multi-select', is_system: true, sort_order: 4 },
    { key: 'cast', label: 'Cast', type: 'multi-select', is_system: true, sort_order: 5 },
    { key: 'director', label: 'Director', type: 'text', is_system: true, sort_order: 6 },
    { key: 'writer', label: 'Writer', type: 'text', is_system: true, sort_order: 7 },
    { key: 'releaseDate', label: 'Release Date', type: 'date', is_system: true, sort_order: 8 },
    { key: 'totalEpisodes', label: 'Total Episodes', type: 'text', is_system: true, sort_order: 9 },
    { key: 'whereToWatch', label: 'Where to Watch', type: 'multi-select', is_system: true, sort_order: 10 },
    { key: 'clickToWatch', label: 'Click to Watch', type: 'url', is_system: true, sort_order: 11 },
    { key: 'releaseStatus', label: 'Release Status', type: 'status', is_system: true, sort_order: 12 },
    { key: 'watchStatus', label: 'Watch Status', type: 'select', is_system: true, sort_order: 13 },
    { key: 'availableInDramaKey', label: 'Available in DramaKey', type: 'checkbox', is_system: true, sort_order: 14 },
    { key: 'watchOrder', label: 'Watch Order', type: 'number', is_system: true, sort_order: 15 },
    { key: 'note', label: 'Note', type: 'text', is_system: true, sort_order: 16 },
  ];
  const { error: propErr } = await supabase
    .from('properties')
    .upsert(systemProperties, { onConflict: 'key' });
  if (propErr) throw propErr;
  console.log(`   Upserted ${systemProperties.length} properties.`);

  console.log('3. Uploading banner...');
  const bannerV2 = path.join(rootDir, 'assets', 'banner-v2.jpg');
  const bannerLocal = fs.existsSync(bannerV2)
    ? bannerV2
    : path.join(rootDir, 'assets', 'banner.jpg');
  if (fs.existsSync(bannerLocal)) {
    const bannerUrl = await uploadFile(bannerLocal, 'banner/banner-16x9.jpg');
    const { error: setErr } = await supabase
      .from('settings')
      .upsert({ key: 'banner', value: { url: bannerUrl, positionY: 36 } }, { onConflict: 'key' });
    if (setErr) throw setErr;
    console.log('   Uploaded banner:', path.basename(bannerLocal));
  }

  console.log('4. Uploading covers and seeding dramas...');
  const rankOrder = raw.rankOrder || [];
  const rankMap = new Map(rankOrder.map((id, idx) => [id, (idx + 1) * 1000]));

  const dramaRows = [];
  for (const d of raw.dramas || []) {
    let coverUrl = null;
    let thumbUrl = null;
    if (d.cover) {
      const localCover = path.join(__dirname, d.cover);
      if (fs.existsSync(localCover)) {
        const uploaded = await uploadCoverAndThumb(localCover, d.id);
        coverUrl = uploaded.coverUrl;
        thumbUrl = uploaded.thumbUrl;
      }
    }

    dramaRows.push({
      id: d.id,
      title: d.title,
      type: d.type || null,
      rating: d.rating ?? null,
      genres: d.genres || [],
      tags: d.tags || [],
      cast: d.cast || [],
      director: d.director || '',
      writer: d.writer || '',
      release_date: d.releaseDate || null,
      total_episodes: d.totalEpisodes != null ? String(d.totalEpisodes) : '',
      where_to_watch: d.whereToWatch || [],
      click_to_watch: d.clickToWatch || '',
      release_status: d.releaseStatus || null,
      watch_status: d.watchStatus || null,
      available_in_drama_key: Boolean(d.availableInDramaKey),
      watch_order: d.watchOrder ?? null,
      note: toTipTapNote(d.note),
      cover_path: coverUrl,
      cover_thumb_path: thumbUrl,
      rank_position: rankMap.get(d.id) ?? null,
    });
  }

  const { error: dramaErr } = await supabase
    .from('dramas')
    .upsert(dramaRows, { onConflict: 'id' });
  if (dramaErr) throw dramaErr;
  console.log(`   Upserted ${dramaRows.length} dramas.`);

  console.log('5. Seeding default views (Ranking & Watch Order)...');
  const { data: existingViews } = await supabase.from('views').select('id');
  if (!existingViews || existingViews.length === 0) {
    const defaultViews = [
      {
        name: 'Ranking',
        layout: 'gallery',
        sort_order: 0,
        is_default: true,
        config: {
          groupBy: 'watchStatus',
          sorts: [{ property: 'rank_position', direction: 'asc' }],
          filters: { operator: 'AND', rules: [] },
          cardSize: 'medium',
          imageFit: 'cover',
          showRankBadge: true,
          visibleProperties: [
            'rating',
            'type',
            'cast',
            'genres',
            'totalEpisodes',
            'tags',
            'availableInDramaKey',
            'note',
          ],
        },
      },
      {
        name: 'Watch Order',
        layout: 'table',
        sort_order: 1,
        is_default: false,
        config: {
          groupBy: null,
          sorts: [{ property: 'watchOrder', direction: 'asc' }],
          filters: { operator: 'AND', rules: [] },
          wrapCells: true,
          visibleProperties: [
            'title',
            'genres',
            'tags',
            'rating',
            'releaseDate',
            'totalEpisodes',
            'whereToWatch',
            'director',
            'writer',
            'clickToWatch',
          ],
          columnWidths: {},
        },
      },
    ];
    const { error: viewErr } = await supabase.from('views').insert(defaultViews);
    if (viewErr) throw viewErr;
    console.log('   Inserted default Ranking and Watch Order views.');
  }

  console.log('Seed complete!');
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
