import { getNotionPillVars } from '../lib/colors';
import type { DramaOption } from '../lib/types';

interface OptionPillProps {
  label: string;
  option?: DramaOption;
  isStatus?: boolean;
  size?: 'xs' | 'sm';
}

export function OptionPill({ label, option, isStatus = false, size = 'xs' }: OptionPillProps) {
  const vars = getNotionPillVars(option?.color);
  const pad =
    size === 'xs'
      ? 'px-2 py-[2px] text-[11px] leading-4 rounded'
      : 'px-2.5 py-0.5 text-xs leading-5 rounded-md';

  return (
    <span
      style={{
        backgroundColor: vars.bg,
        color: vars.fg,
        borderColor: vars.bd,
      }}
      className={`inline-flex max-w-full items-center gap-1.5 border font-medium ${pad}`}
    >
      {isStatus ? (
        <span
          style={{ backgroundColor: vars.dot }}
          className="h-1.5 w-1.5 shrink-0 rounded-full"
        />
      ) : null}
      <span className="truncate">{label}</span>
    </span>
  );
}
