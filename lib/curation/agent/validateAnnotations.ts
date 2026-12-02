// The notes and title an LLM wrote for a set whose tracks and order are
// already decided. It cannot change the set: anything that does not point at
// a track or a pair in the given order is dropped, and a reply in the wrong
// shape becomes "no notes" rather than an error.

import { cleanSetTitle } from '../setTitle';

export interface SetAnnotations {
  placementNotes: Record<string, string>; // trackId -> note
  transitions: { fromIndex: number; note: string }[];
  narrative: string;
  title: string; // '' when none
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

export function validateAnnotations(raw: unknown, orderedIds: string[]): SetAnnotations {
  const data = isRecord(raw) ? raw : {};
  const inSet = new Set(orderedIds);

  const placementNotes: Record<string, string> = {};
  for (const n of Array.isArray(data.placement_notes) ? data.placement_notes : []) {
    if (!isRecord(n) || typeof n.track_id !== 'string' || typeof n.note !== 'string') continue;
    if (inSet.has(n.track_id)) placementNotes[n.track_id] = n.note;
  }

  const transitions: SetAnnotations['transitions'] = [];
  for (const t of Array.isArray(data.transitions) ? data.transitions : []) {
    if (!isRecord(t) || typeof t.note !== 'string') continue;
    const i = t.from_index;
    if (typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= orderedIds.length - 1) continue;
    transitions.push({ fromIndex: i, note: t.note });
  }

  return {
    placementNotes,
    transitions,
    narrative: typeof data.narrative === 'string' ? data.narrative : '',
    title: cleanSetTitle(data.title),
  };
}
