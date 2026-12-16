import type { NotionColor } from './types';

export const NOTION_COLOR_ORDER: NotionColor[] = [
  'default',
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'red',
];

export interface PillThemeTokens {
  bgVar: string;
  fgVar: string;
  bdVar: string;
  dotVar: string;
  swatch: string;
  label: string;
}

export const NOTION_COLOR_LABELS: Record<NotionColor, string> = {
  default: 'Default',
  gray: 'Gray',
  brown: 'Brown',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  purple: 'Purple',
  pink: 'Pink',
  red: 'Red',
};

export function getNotionPillVars(color?: string | null): {
  bg: string;
  fg: string;
  bd: string;
  dot: string;
} {
  const safe =
    color && NOTION_COLOR_ORDER.includes(color as NotionColor)
      ? (color as NotionColor)
      : 'default';
  return {
    bg: `var(--pill-${safe}-bg)`,
    fg: `var(--pill-${safe}-fg)`,
    bd: `var(--pill-${safe}-bd)`,
    dot: `var(--pill-${safe}-dot)`,
  };
}

export function pickAutoColor(index: number): NotionColor {
  const palette = NOTION_COLOR_ORDER.filter((c) => c !== 'default');
  return palette[Math.abs(index) % palette.length];
}

export function pickRandomColor(exclude?: NotionColor): NotionColor {
  const palette = NOTION_COLOR_ORDER.filter((c) => c !== 'default');
  const pool = exclude ? palette.filter((c) => c !== exclude) : palette;
  const source = pool.length > 0 ? pool : palette;
  return source[Math.floor(Math.random() * source.length)];
}
