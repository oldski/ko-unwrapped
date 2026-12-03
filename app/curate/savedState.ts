import { DEFAULT_FILTERS, type Filters, type Preset, type SetTrack, type TrackHit } from './types';

// One versioned key. Bump the number when the shape changes: old data is
// then ignored rather than half-read.
export const SAVED_STATE_KEY = 'curate:v1';

// Fields a newer page no longer keeps (the spare tracks an older build
// returned, for one) are left behind on read.
export interface SavedState {
  version: 1;
  seeds: TrackHit[];
  filters: Filters;
  preset: Preset;
  set: SetTrack[];
  excluded: string[];
  notes: Record<string, string>;
  narrative: string;
  title: string;
  edited: boolean;
}

const PRESETS: Preset[] = ['familiar', 'balanced', 'adventurous'];

const textList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function parseFilters(raw: unknown): Filters {
  const saved = typeof raw === 'object' && raw ? (raw as Partial<Filters>) : {};
  const genreAllow = textList(saved.genreAllow);
  return {
    ...DEFAULT_FILTERS,
    ...saved,
    genreAllow,
    genreDeny: textList(saved.genreDeny),
    // A state saved before the list could follow the picks has no flag. A
    // list someone typed is theirs to keep; an empty one was only ever the
    // old default, so it may start following.
    genreAllowAuto: typeof saved.genreAllowAuto === 'boolean' ? saved.genreAllowAuto : genreAllow.length === 0,
  };
}

export function parseSavedState(raw: string | null): SavedState | null {
  if (!raw) return null;
  let data: any;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || data.version !== 1) return null;
  if (!Array.isArray(data.seeds) || !Array.isArray(data.set)) return null;
  return {
    version: 1,
    seeds: data.seeds,
    set: data.set,
    filters: parseFilters(data.filters),
    preset: PRESETS.includes(data.preset) ? data.preset : 'balanced',
    excluded: Array.isArray(data.excluded) ? data.excluded : [],
    notes: data.notes && typeof data.notes === 'object' ? data.notes : {},
    narrative: typeof data.narrative === 'string' ? data.narrative : '',
    title: typeof data.title === 'string' ? data.title : '',
    edited: data.edited === true,
  };
}

// Storage can be missing (server render, private windows) or full. None of
// that may break the page: a failed read is an empty page, a failed write is
// a session that will not survive a reload.

export function readSavedState(): SavedState | null {
  try {
    return parseSavedState(localStorage.getItem(SAVED_STATE_KEY));
  } catch {
    return null;
  }
}

export function writeSavedState(state: Omit<SavedState, 'version'>): void {
  try {
    localStorage.setItem(SAVED_STATE_KEY, JSON.stringify({ ...state, version: 1 }));
  } catch {
    /* unavailable or over quota */
  }
}

export function clearSavedState(): void {
  try {
    localStorage.removeItem(SAVED_STATE_KEY);
  } catch {
    /* unavailable */
  }
}
