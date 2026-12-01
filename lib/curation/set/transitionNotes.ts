// The director writes a note for each transition in the order it chose. The
// set is reordered straight afterwards (smoothing, then by hand), so a note
// stored by position ends up describing two tracks that are no longer next
// to each other. Keyed by the pair instead, a note shows only while that
// pair is still adjacent.

export function pairKey(fromId: string, toId: string): string {
  return `${fromId}>${toId}`;
}

export function keyNotesByPair(
  orderedIds: string[],
  transitions: { fromIndex: number; note: string }[]
): Record<string, string> {
  const notes: Record<string, string> = {};
  for (const { fromIndex, note } of transitions) {
    const from = orderedIds[fromIndex];
    const to = orderedIds[fromIndex + 1];
    if (fromIndex < 0 || !from || !to || !note) continue;
    notes[pairKey(from, to)] = note;
  }
  return notes;
}
