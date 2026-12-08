interface RatingRingProps {
  rating: number | null | undefined;
  size?: 'sm' | 'md';
}

export function RatingRing({ rating, size = 'sm' }: RatingRingProps) {
  if (rating === null || rating === undefined || Number.isNaN(rating)) {
    return null;
  }

  const clamped = Math.max(0, Math.min(10, rating));
  const pct = clamped / 10;
  const dim = size === 'sm' ? 18 : 22;
  const radius = size === 'sm' ? 6.5 : 8;
  const stroke = size === 'sm' ? 2.2 : 2.5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct);

  return (
    <span
      style={{ color: 'var(--text-primary)' }}
      className="inline-flex shrink-0 items-center gap-1.5 font-mono-num text-xs font-semibold"
    >
      <span>{clamped.toFixed(1)}</span>
      <svg
        width={dim}
        height={dim}
        viewBox={`0 0 ${dim} ${dim}`}
        className="shrink-0 -rotate-90"
        aria-label={`Rating ${clamped.toFixed(1)} out of 10`}
      >
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={radius}
          fill="none"
          stroke="var(--ring-track)"
          strokeWidth={stroke}
        />
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={radius}
          fill="none"
          stroke="var(--ring-fill)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
    </span>
  );
}
