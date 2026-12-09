import { memo } from 'react';
import type { CharacterCutout } from './types';

interface CharacterCutoutsProps {
  characters: CharacterCutout[];
  frameProgress: number; // 0..1 within active frame
}

export const CharacterCutouts = memo(function CharacterCutouts({
  characters,
  frameProgress,
}: CharacterCutoutsProps) {
  if (!characters || characters.length === 0) return null;

  const eased =
    frameProgress < 0.5
      ? 2 * frameProgress * frameProgress
      : 1 - Math.pow(-2 * frameProgress + 2, 2) / 2;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {characters.map((ch) => {
        if (!ch.imageSrc) return null;
        const x = ch.startX + (ch.endX - ch.startX) * eased;
        const bottomPct = ch.y ?? 0;
        const scale = ch.scale ?? 1;

        return (
          <div
            key={ch.id}
            style={{
              left: `${x}%`,
              bottom: `${bottomPct}%`,
              height: `${Math.round(52 * scale)}vh`,
              minHeight: '240px',
              maxHeight: '560px',
              transform: 'translate3d(-50%, 0, 0)',
            }}
            className="absolute flex items-end justify-center will-change-transform"
          >
            <img
              src={ch.imageSrc}
              alt={ch.label || ''}
              className="h-full w-auto object-contain drop-shadow-[0_18px_40px_rgba(0,0,0,0.7)]"
            />
          </div>
        );
      })}
    </div>
  );
});
