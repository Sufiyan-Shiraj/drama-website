import JSZip from 'jszip';
import Papa from 'papaparse';
import {
  extractNotePlainText,
  formatReleaseDate,
  getDramaPropertyValue,
  slugifyTitle,
} from './formatters';
import type {
  BannerSetting,
  Drama,
  DramaOption,
  PropertyDef,
  SavedView,
  TipTapDoc,
} from './types';

export interface FullBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  dramas: Drama[];
  options: DramaOption[];
  properties: PropertyDef[];
  views: SavedView[];
  settings: {
    banner: BannerSetting | null;
  };
}

export interface NotionImportChange {
  existingId: string;
  title: string;
  changedFields: string[];
  patch: Partial<Drama>;
}

export interface NotionImportPreview {
  toAdd: Array<Omit<Drama, 'created_at' | 'updated_at'>>;
  toUpdate: NotionImportChange[];
  unchangedCount: number;
  newOptions: Array<{ property: string; name: string }>;
}

const NOTION_HEADER_TO_KEY: Record<string, string> = {
  name: 'title',
  title: 'title',
  type: 'type',
  rating: 'rating',
  genres: 'genres',
  tags: 'tags',
  cast: 'cast',
  director: 'director',
  writer: 'writer',
  'release date': 'releaseDate',
  'total episodes': 'totalEpisodes',
  'where to watch': 'whereToWatch',
  'click to watch': 'clickToWatch',
  'release status': 'releaseStatus',
  'watch status': 'watchStatus',
  'available in dramakey': 'availableInDramaKey',
  'watch order': 'watchOrder',
  note: 'note',
};

const SYSTEM_KEY_TO_HEADER: Record<string, string> = {
  title: 'Name',
  type: 'Type',
  rating: 'Rating',
  genres: 'Genres',
  tags: 'Tags',
  cast: 'Cast',
  director: 'Director',
  writer: 'Writer',
  releaseDate: 'Release Date',
  totalEpisodes: 'Total Episodes',
  whereToWatch: 'Where to Watch',
  clickToWatch: 'Click to Watch',
  releaseStatus: 'Release Status',
  watchStatus: 'Watch Status',
  availableInDramaKey: 'Available in DramaKey',
  watchOrder: 'Watch Order',
  note: 'Note',
};

export function textToTipTapDoc(text: string): TipTapDoc | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const urlSplitRegex = /(https?:\/\/[^\s]+)/g;
  const isUrlRegex = /^https?:\/\/[^\s]+$/;
  const parts = trimmed.split(urlSplitRegex);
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

export function parseNotionDate(raw: string | undefined): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

function parseBool(raw: string | undefined): boolean {
  const v = (raw || '').trim().toLowerCase();
  return v === 'yes' || v === 'true' || v === '1' || v === 'checked' || v === '✓';
}

function splitMulti(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function exportDramasToCsv(
  dramas: Drama[],
  properties: PropertyDef[],
  columnKeys: string[]
): string {
  const orderedKeys = [
    'title',
    ...columnKeys.filter((k) => k !== 'title'),
  ];

  const headers = orderedKeys.map(
    (k) => SYSTEM_KEY_TO_HEADER[k] || properties.find((p) => p.key === k)?.label || k
  );

  const rows = dramas.map((drama) =>
    orderedKeys.map((key) => {
      const prop = properties.find((p) => p.key === key);
      const val = getDramaPropertyValue(drama, key);
      if (val === null || val === undefined) return '';
      if (key === 'note') return extractNotePlainText(drama.note);
      if (key === 'releaseDate' || prop?.type === 'date') {
        return formatReleaseDate(String(val));
      }
      if (key === 'availableInDramaKey' || prop?.type === 'checkbox') {
        return val ? 'Yes' : 'No';
      }
      if (Array.isArray(val)) return val.join(', ');
      return String(val);
    })
  );

  return Papa.unparse({ fields: headers, data: rows });
}

export async function exportFullBackupZip(payload: FullBackupPayload): Promise<Blob> {
  const zip = new JSZip();
  zip.file('backup.json', JSON.stringify(payload, null, 2));

  const imgFolder = zip.folder('images');
  if (imgFolder) {
    // Download banner
    if (payload.settings.banner?.url) {
      try {
        const res = await fetch(payload.settings.banner.url);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          const ext = payload.settings.banner.url.split('.').pop()?.split('?')[0] || 'jpg';
          imgFolder.file(`banner.${ext}`, buf);
        }
      } catch {
        // Skip failed remote image without breaking backup
      }
    }

    // Download covers in small concurrent batches
    const withCovers = payload.dramas.filter((d) => Boolean(d.cover_path));
    for (let i = 0; i < withCovers.length; i += 6) {
      const batch = withCovers.slice(i, i + 6);
      await Promise.all(
        batch.map(async (d) => {
          if (!d.cover_path) return;
          try {
            const res = await fetch(d.cover_path);
            if (res.ok) {
              const buf = await res.arrayBuffer();
              const ext = d.cover_path.split('.').pop()?.split('?')[0] || 'jpg';
              imgFolder.file(`${d.id}.${ext}`, buf);
            }
          } catch {
            // Skip unreachable cover
          }
        })
      );
    }
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function readBackupFile(file: File): Promise<{
  payload: FullBackupPayload;
  imageFiles: Map<string, Blob>;
}> {
  const imageFiles = new Map<string, Blob>();

  if (file.name.toLowerCase().endsWith('.zip')) {
    const zip = await JSZip.loadAsync(file);
    const jsonEntry = zip.file('backup.json');
    if (!jsonEntry) {
      throw new Error('ZIP file does not contain backup.json.');
    }
    const jsonText = await jsonEntry.async('string');
    const payload = JSON.parse(jsonText) as FullBackupPayload;

    for (const [entryPath, zipObj] of Object.entries(zip.files)) {
      if (!zipObj.dir && entryPath.startsWith('images/')) {
        const blob = await zipObj.async('blob');
        const basename = entryPath.slice('images/'.length);
        imageFiles.set(basename, blob);
      }
    }
    return { payload, imageFiles };
  }

  const text = await file.text();
  const payload = JSON.parse(text) as FullBackupPayload;
  return { payload, imageFiles };
}

export async function parseNotionImportFile(file: File): Promise<Record<string, string>[]> {
  let csvText = '';
  if (file.name.toLowerCase().endsWith('.zip')) {
    const zip = await JSZip.loadAsync(file);
    const csvEntry = Object.values(zip.files).find(
      (f) => !f.dir && f.name.toLowerCase().endsWith('.csv')
    );
    if (!csvEntry) {
      throw new Error('No CSV file found inside the Notion export ZIP.');
    }
    csvText = await csvEntry.async('string');
  } else {
    csvText = await file.text();
  }

  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    throw new Error(parsed.errors[0].message);
  }

  return parsed.data;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => v === b[i]);
  }
  return (a ?? null) === (b ?? null);
}

export function buildNotionImportPreview(
  rows: Record<string, string>[],
  existingDramas: Drama[],
  properties: PropertyDef[],
  existingOptions: DramaOption[]
): NotionImportPreview {
  const byTitle = new Map(
    existingDramas.map((d) => [d.title.trim().toLowerCase(), d])
  );
  const usedIds = new Set(existingDramas.map((d) => d.id));
  const labelToProp = new Map(
    properties.map((p) => [p.label.trim().toLowerCase(), p])
  );
  const existingOptSet = new Set(
    existingOptions.map((o) => `${o.property}:${o.name.toLowerCase()}`)
  );

  const toAdd: NotionImportPreview['toAdd'] = [];
  const toUpdate: NotionImportChange[] = [];
  let unchangedCount = 0;
  const newOptionsMap = new Map<string, { property: string; name: string }>();

  const trackOption = (property: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const key = `${property}:${trimmed.toLowerCase()}`;
    if (!existingOptSet.has(key) && !newOptionsMap.has(key)) {
      newOptionsMap.set(key, { property, name: trimmed });
    }
  };

  for (const row of rows) {
    // Normalize header lookup
    const mapped: Record<string, string> = {};
    for (const [col, val] of Object.entries(row)) {
      const cleanCol = col.replace(/^\uFEFF/, '').trim().toLowerCase();
      const propKey =
        NOTION_HEADER_TO_KEY[cleanCol] || labelToProp.get(cleanCol)?.key;
      if (propKey) {
        mapped[propKey] = val ?? '';
      }
    }

    const title = (mapped.title || '').trim();
    if (!title) continue; // Skip blank template rows

    const ratingRaw = mapped.rating?.trim();
    const ratingParsed =
      ratingRaw && !Number.isNaN(Number(ratingRaw))
        ? Math.round(Number(ratingRaw) * 10) / 10
        : null;
    const watchOrderRaw = mapped.watchOrder?.trim();
    const watchOrderParsed =
      watchOrderRaw && !Number.isNaN(Number(watchOrderRaw))
        ? Math.round(Number(watchOrderRaw))
        : null;

    const genres = splitMulti(mapped.genres);
    const tags = splitMulti(mapped.tags);
    const cast = splitMulti(mapped.cast);
    const whereToWatch = splitMulti(mapped.whereToWatch);
    const typeVal = mapped.type?.trim() || null;
    const releaseStatus = mapped.releaseStatus?.trim() || null;
    const watchStatus = mapped.watchStatus?.trim() || null;

    if (typeVal) trackOption('type', typeVal);
    if (releaseStatus) trackOption('releaseStatus', releaseStatus);
    if (watchStatus) trackOption('watchStatus', watchStatus);
    genres.forEach((g) => trackOption('genres', g));
    tags.forEach((t) => trackOption('tags', t));
    cast.forEach((c) => trackOption('cast', c));
    whereToWatch.forEach((w) => trackOption('whereToWatch', w));

    const customFields: Record<string, unknown> = {};
    for (const prop of properties) {
      if (prop.is_system || !(prop.key in mapped)) continue;
      const rawVal = mapped[prop.key]?.trim() ?? '';
      if (prop.type === 'multi-select') {
        const vals = splitMulti(rawVal);
        vals.forEach((v) => trackOption(prop.key, v));
        customFields[prop.key] = vals;
      } else if (prop.type === 'select' || prop.type === 'status') {
        if (rawVal) trackOption(prop.key, rawVal);
        customFields[prop.key] = rawVal || null;
      } else if (prop.type === 'checkbox') {
        customFields[prop.key] = parseBool(rawVal);
      } else if (prop.type === 'number') {
        customFields[prop.key] = rawVal && !Number.isNaN(Number(rawVal)) ? Number(rawVal) : null;
      } else if (prop.type === 'date') {
        customFields[prop.key] = parseNotionDate(rawVal);
      } else {
        customFields[prop.key] = rawVal;
      }
    }

    const existing = byTitle.get(title.toLowerCase());
    if (!existing) {
      let id = slugifyTitle(title);
      while (usedIds.has(id)) {
        id = `${id}-${Math.random().toString(36).slice(2, 5)}`;
      }
      usedIds.add(id);

      toAdd.push({
        id,
        title,
        type: typeVal,
        rating: ratingParsed,
        genres,
        tags,
        cast,
        director: mapped.director?.trim() || '',
        writer: mapped.writer?.trim() || '',
        release_date: parseNotionDate(mapped.releaseDate),
        total_episodes: mapped.totalEpisodes?.trim() || '',
        where_to_watch: whereToWatch,
        click_to_watch: mapped.clickToWatch?.trim() || '',
        release_status: releaseStatus,
        watch_status: watchStatus || 'Not Started',
        available_in_drama_key: parseBool(mapped.availableInDramaKey),
        watch_order: watchOrderParsed,
        note: textToTipTapDoc(mapped.note || ''),
        cover_path: null,
        cover_thumb_path: null,
        rank_position: null,
        custom_fields: customFields,
      });
      continue;
    }

    // Merge differences into existing drama
    const patch: Partial<Drama> = {};
    const changedFields: string[] = [];

    if ('type' in mapped && !sameValue(existing.type, typeVal)) {
      patch.type = typeVal;
      changedFields.push('Type');
    }
    if ('rating' in mapped && !sameValue(existing.rating, ratingParsed)) {
      patch.rating = ratingParsed;
      changedFields.push('Rating');
    }
    if ('genres' in mapped && !sameValue(existing.genres, genres)) {
      patch.genres = genres;
      changedFields.push('Genres');
    }
    if ('tags' in mapped && !sameValue(existing.tags, tags)) {
      patch.tags = tags;
      changedFields.push('Tags');
    }
    if ('cast' in mapped && !sameValue(existing.cast, cast)) {
      patch.cast = cast;
      changedFields.push('Cast');
    }
    if ('director' in mapped && existing.director !== (mapped.director?.trim() || '')) {
      patch.director = mapped.director?.trim() || '';
      changedFields.push('Director');
    }
    if ('writer' in mapped && existing.writer !== (mapped.writer?.trim() || '')) {
      patch.writer = mapped.writer?.trim() || '';
      changedFields.push('Writer');
    }
    if ('releaseDate' in mapped) {
      const nextDate = parseNotionDate(mapped.releaseDate);
      if (!sameValue(existing.release_date, nextDate)) {
        patch.release_date = nextDate;
        changedFields.push('Release Date');
      }
    }
    if ('totalEpisodes' in mapped && existing.total_episodes !== (mapped.totalEpisodes?.trim() || '')) {
      patch.total_episodes = mapped.totalEpisodes?.trim() || '';
      changedFields.push('Total Episodes');
    }
    if ('whereToWatch' in mapped && !sameValue(existing.where_to_watch, whereToWatch)) {
      patch.where_to_watch = whereToWatch;
      changedFields.push('Where to Watch');
    }
    if ('clickToWatch' in mapped && existing.click_to_watch !== (mapped.clickToWatch?.trim() || '')) {
      patch.click_to_watch = mapped.clickToWatch?.trim() || '';
      changedFields.push('Click to Watch');
    }
    if ('releaseStatus' in mapped && !sameValue(existing.release_status, releaseStatus)) {
      patch.release_status = releaseStatus;
      changedFields.push('Release Status');
    }
    if ('watchStatus' in mapped && !sameValue(existing.watch_status, watchStatus)) {
      patch.watch_status = watchStatus;
      changedFields.push('Watch Status');
    }
    if ('availableInDramaKey' in mapped) {
      const nextBool = parseBool(mapped.availableInDramaKey);
      if (existing.available_in_drama_key !== nextBool) {
        patch.available_in_drama_key = nextBool;
        changedFields.push('Available in DramaKey');
      }
    }
    if ('watchOrder' in mapped && !sameValue(existing.watch_order, watchOrderParsed)) {
      patch.watch_order = watchOrderParsed;
      changedFields.push('Watch Order');
    }
    if ('note' in mapped) {
      const existingNoteText = extractNotePlainText(existing.note);
      const nextNoteText = (mapped.note || '').trim();
      if (existingNoteText !== nextNoteText) {
        patch.note = textToTipTapDoc(nextNoteText);
        changedFields.push('Note');
      }
    }
    if (Object.keys(customFields).length > 0) {
      const mergedCustom = { ...(existing.custom_fields || {}), ...customFields };
      const anyChanged = Object.keys(customFields).some(
        (k) => !sameValue(existing.custom_fields?.[k], customFields[k])
      );
      if (anyChanged) {
        patch.custom_fields = mergedCustom;
        changedFields.push('Custom fields');
      }
    }

    if (changedFields.length > 0) {
      toUpdate.push({
        existingId: existing.id,
        title: existing.title,
        changedFields,
        patch,
      });
    } else {
      unchangedCount += 1;
    }
  }

  return {
    toAdd,
    toUpdate,
    unchangedCount,
    newOptions: Array.from(newOptionsMap.values()),
  };
}
