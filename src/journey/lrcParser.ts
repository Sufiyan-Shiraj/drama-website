import type { LrcLine } from './types';

const TIMESTAMP_RE = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;

export function parseLrc(raw: string | null | undefined): LrcLine[] {
  if (!raw || !raw.trim()) return [];
  const out: LrcLine[] = [];

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const match = TIMESTAMP_RE.exec(trimmed);
    if (!match) continue;

    const min = Number(match[1]);
    const sec = Number(match[2]);
    const fracRaw = match[3] || '0';
    const frac = Number(fracRaw.padEnd(3, '0')) / 1000;
    const timeSec = min * 60 + sec + frac;

    const body = (match[4] || '').trim();
    if (!body) continue;

    const sepIdx = body.includes('|')
      ? body.indexOf('|')
      : body.includes('//')
        ? body.indexOf('//')
        : -1;

    if (sepIdx >= 0) {
      const sepLen = body.startsWith('//', sepIdx) ? 2 : 1;
      const zh = body.slice(0, sepIdx).trim();
      const en = body.slice(sepIdx + sepLen).trim();
      out.push({ timeSec, zh: zh || en, en });
    } else {
      out.push({ timeSec, zh: body, en: '' });
    }
  }

  return out.sort((a, b) => a.timeSec - b.timeSec);
}

export function getLrcLoopDuration(lines: LrcLine[]): number {
  if (lines.length === 0) return 24;
  const maxTime = lines[lines.length - 1].timeSec;
  return Math.max(maxTime + 5, 24);
}

export function getActiveLrcIndex(lines: LrcLine[], currentSec: number): number {
  if (lines.length === 0) return -1;
  const loopDuration = getLrcLoopDuration(lines);
  const effectiveSec = currentSec % loopDuration;

  let active = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].timeSec <= effectiveSec) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}
