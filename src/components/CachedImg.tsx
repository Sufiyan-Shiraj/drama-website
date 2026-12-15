import type { ImgHTMLAttributes } from 'react';
import { useCachedMediaSrc } from '../lib/offlineMedia';

export function CachedImg({ src, ...rest }: ImgHTMLAttributes<HTMLImageElement>) {
  const resolvedSrc = useCachedMediaSrc(src);
  return <img src={resolvedSrc} {...rest} />;
}
