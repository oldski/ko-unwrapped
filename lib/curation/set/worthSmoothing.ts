import { rateJoin } from '@/lib/curation/mix/rateJoin';
import type { MixInfo } from '@/lib/curation/mix/types';

type Track = MixInfo & { trackId: string };

function clashes(order: Track[]): number {
  let n = 0;
  for (let i = 0; i < order.length - 1; i++) {
    if (rateJoin(order[i], order[i + 1]).rating === 'clash') n++;
  }
  return n;
}

/**
 * Whether "Smooth the order" would help. Smoothing weighs energy as well as
 * tempo and key, so on a set that was built to mix it can make transitions
 * worse. It is only worth offering when it leaves fewer clashes.
 */
export function worthSmoothing(current: Track[], smoothed: Track[]): boolean {
  const moved = current.length !== smoothed.length || current.some((t, i) => t.trackId !== smoothed[i].trackId);
  return moved && clashes(smoothed) < clashes(current);
}
