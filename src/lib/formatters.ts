import type { Drama, DramaOption, TipTapDoc, TipTapNode } from './types';

export function sortStringsAlpha(items: readonly string[]): string[] {
  return [...items].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );
}

export function sortOptionsAlpha(opts: readonly DramaOption[]): DramaOption[] {
  return [...opts].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatReleaseDate(isoDate?: string | null): string {
  if (!isoDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIdx < 0 || monthIdx > 11) return isoDate;
  return `${MONTHS[monthIdx]} ${day}, ${year}`;
}

export function formatCompactUrl(url?: string | null): { host: string; rest: string } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    const fullRest = `${parsed.pathname}${parsed.search}`;
    const rest = fullRest === '/' ? '' : fullRest;
    return { host, rest };
  } catch {
    return { host: url, rest: '' };
  }
}

function collectNodeText(node: TipTapNode): string {
  if (node.text) return node.text;
  if (!node.content) return '';
  return node.content.map(collectNodeText).join('');
}

export function extractNotePlainText(note: Drama['note']): string {
  if (!note) return '';
  if (typeof note === 'string') return note;
  const doc = note as TipTapDoc;
  if (!Array.isArray(doc.content)) return '';
  return doc.content.map(collectNodeText).join('\n').trim();
}

export function getDramaPropertyValue(drama: Drama, key: string): unknown {
  switch (key) {
    case 'title':
      return drama.title;
    case 'type':
      return drama.type;
    case 'rating':
      return drama.rating;
    case 'genres':
      return drama.genres;
    case 'tags':
      return drama.tags;
    case 'cast':
      return drama.cast;
    case 'director':
      return drama.director;
    case 'writer':
      return drama.writer;
    case 'releaseDate':
      return drama.release_date;
    case 'totalEpisodes':
      return drama.total_episodes;
    case 'whereToWatch':
      return drama.where_to_watch;
    case 'clickToWatch':
      return drama.click_to_watch;
    case 'releaseStatus':
      return drama.release_status;
    case 'watchStatus':
      return drama.watch_status;
    case 'availableInDramaKey':
      return drama.available_in_drama_key;
    case 'watchOrder':
      return drama.watch_order;
    case 'note':
      return extractNotePlainText(drama.note);
    case 'rank_position':
      return drama.rank_position;
    default:
      return drama.custom_fields?.[key] ?? null;
  }
}

export function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `drama-${Date.now()}`;
}

export function buildDramaUpdatePatch(
  drama: Drama,
  propertyKey: string,
  value: unknown
): Partial<Drama> {
  switch (propertyKey) {
    case 'title':
      return { title: String(value ?? '') };
    case 'type':
      return { type: value ? String(value) : null };
    case 'rating':
      return {
        rating:
          value === null || value === undefined || value === ''
            ? null
            : Math.round(Number(value) * 10) / 10,
      };
    case 'genres':
      return { genres: Array.isArray(value) ? value.map(String) : [] };
    case 'tags':
      return { tags: Array.isArray(value) ? value.map(String) : [] };
    case 'cast':
      return { cast: Array.isArray(value) ? value.map(String) : [] };
    case 'director':
      return { director: String(value ?? '') };
    case 'writer':
      return { writer: String(value ?? '') };
    case 'releaseDate':
      return { release_date: value ? String(value) : null };
    case 'totalEpisodes':
      return { total_episodes: String(value ?? '') };
    case 'whereToWatch':
      return { where_to_watch: Array.isArray(value) ? value.map(String) : [] };
    case 'clickToWatch':
      return { click_to_watch: String(value ?? '') };
    case 'releaseStatus':
      return { release_status: value ? String(value) : null };
    case 'watchStatus':
      return { watch_status: value ? String(value) : null };
    case 'availableInDramaKey':
      return { available_in_drama_key: Boolean(value) };
    case 'watchOrder':
      return {
        watch_order:
          value === null || value === undefined || value === ''
            ? null
            : Math.round(Number(value)),
      };
    case 'note':
      return { note: (value as Drama['note']) ?? null };
    case 'rank_position':
      return {
        rank_position:
          value === null || value === undefined || value === '' ? null : Number(value),
      };
    default:
      return {
        custom_fields: {
          ...(drama.custom_fields || {}),
          [propertyKey]: value,
        },
      };
  }
}

/**
 * Computes a new fractional rank_position after moving item from oldIndex to newIndex
 * within an ordered array of items that have numeric rank_position.
 */
export function computeFractionalRank(
  orderedItems: Drama[],
  oldIndex: number,
  newIndex: number
): { newRank: number; needsRebalance: boolean } {
  const withoutMoved = orderedItems.filter((_, idx) => idx !== oldIndex);
  const prev = newIndex > 0 ? withoutMoved[newIndex - 1] : null;
  const next = newIndex < withoutMoved.length ? withoutMoved[newIndex] : null;

  const prevRank = prev?.rank_position ?? null;
  const nextRank = next?.rank_position ?? null;

  if (prevRank !== null && nextRank !== null) {
    const gap = Math.abs(nextRank - prevRank);
    return {
      newRank: (prevRank + nextRank) / 2,
      needsRebalance: gap < 1e-6,
    };
  }
  if (prevRank === null && nextRank !== null) {
    return {
      newRank: nextRank > 1 ? nextRank / 2 : nextRank - 1000,
      needsRebalance: Math.abs(nextRank) < 1e-6,
    };
  }
  if (prevRank !== null && nextRank === null) {
    return {
      newRank: prevRank + 1000,
      needsRebalance: false,
    };
  }
  return { newRank: 1000, needsRebalance: false };
}
