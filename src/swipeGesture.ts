export type SwipeOutcome = 'good' | 'again';

export interface SwipeInput {
  dx: number;
  dy: number;
  revealed: boolean;
  threshold?: number;
}

/** Resolve 1-hand swipe on a revealed flashcard while ignoring vertical scrolling. */
export function resolveCardSwipe({
  dx,
  dy,
  revealed,
  threshold = 76,
}: SwipeInput): SwipeOutcome | null {
  if (!revealed) return null;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < threshold || absY > absX * 0.75) return null;
  return dx > 0 ? 'good' : 'again';
}

/** Compute live drag pill indicator while swiping horizontally on a revealed card. */
export function computeSwipeHint({
  dx,
  dy,
  revealed,
  threshold = 76,
}: SwipeInput): { dir: SwipeOutcome; progress: number } | null {
  if (!revealed) return null;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < 18 || absY > absX * 0.75) return null;
  return {
    dir: dx > 0 ? 'good' : 'again',
    progress: Math.min(1, absX / threshold),
  };
}
