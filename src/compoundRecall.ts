/** Toggle reveal state for a single related Kanji compound word without mutating input. */
export function toggleCompoundReveal(revealedIds: Set<string>, id: string): Set<string> {
  const next = new Set(revealedIds);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** Check whether all currently listed companion compound words are revealed. */
export function areAllCompoundsRevealed(revealedIds: Set<string>, compoundIds: string[]): boolean {
  if (compoundIds.length === 0) return false;
  return compoundIds.every((id) => revealedIds.has(id));
}

/** Reveal all companion compounds if any are hidden; otherwise hide all back to recall mode. */
export function toggleAllCompounds(revealedIds: Set<string>, compoundIds: string[]): Set<string> {
  if (areAllCompoundsRevealed(revealedIds, compoundIds)) {
    return new Set();
  }
  return new Set(compoundIds);
}
