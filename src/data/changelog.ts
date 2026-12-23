import rawChangelog from './changelog.json';

export type ChangeKind = 'added' | 'fixed' | 'changed';

export interface ChangelogItem {
  kind: ChangeKind;
  text: string;
}

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  changes: ChangelogItem[];
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = rawChangelog as ChangelogEntry[];

export function normalizeReleaseVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

export function getChangelogForVersion(version: string): ChangelogEntry | undefined {
  const clean = normalizeReleaseVersion(version);
  return CHANGELOG_ENTRIES.find((entry) => normalizeReleaseVersion(entry.version) === clean);
}

export function parseReleaseNotesBullets(notes: string): ChangelogItem[] {
  const lines = notes
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[-*]\s+/.test(l));
  if (lines.length === 0) {
    const plain = notes.trim();
    return plain ? [{ kind: 'changed', text: plain }] : [];
  }
  return lines.map((line) => {
    const text = line.replace(/^[-*]\s+/, '').trim();
    if (/^(fix|bugfix)\b|fixed\b/i.test(text)) {
      return { kind: 'fixed', text };
    }
    if (/^(feat|add)\b|added\b/i.test(text)) {
      return { kind: 'added', text };
    }
    return { kind: 'changed', text };
  });
}
