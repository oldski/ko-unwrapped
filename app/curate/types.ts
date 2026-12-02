export interface TrackHit {
  trackId: string;
  spotifyTrackId: string;
  trackName: string;
  artistNames: string[];
  durationMs: number;
  albumImageUrl: string | null;
  popularity: number | null;
  plays: number;
  bpm: number | null;
  camelotKey: string | null;
  tags: string[];
  /** Genres of the track's artists. Missing on picks saved before genres reached the page. */
  genres?: string[];
}

/** A picked track. `pending` while a Spotify pick is still being imported. */
export interface Seed extends TrackHit {
  pending?: boolean;
}

/** A search result that is on Spotify but not in the library yet. */
export interface SpotifyHit {
  spotifyTrackId: string;
  trackName: string;
  artistNames: string[];
  durationMs: number;
  albumImageUrl: string | null;
}

export interface SetTrack {
  trackId: string;
  spotifyTrackId: string;
  trackName: string;
  artistNames: string[];
  durationMs: number;
  popularity: number | null;
  albumImageUrl: string | null;
  bpm: number | null;
  camelotKey: string | null;
  tags: string[];
  score: number | null;
  reasons: string[];
  energy: number;
  source: 'library' | 'discovery';
  placementNote: string;
  /** Genres of the track's artists. Missing on sets saved before genres reached the page. */
  genres?: string[];
  /** Chosen from outside "only these genres" because nothing inside them mixed here. */
  outsideGenres?: boolean;
}

export interface Transition {
  fromIndex: number;
  note: string;
}

export type Preset = 'familiar' | 'balanced' | 'adventurous';

export interface Filters {
  durationMinMinutes: number;
  durationMaxMinutes: number;
  popularityMin: number;
  popularityMax: number;
  genreAllow: string[];
  genreDeny: string[];
  /** "Only these genres" follows the picks. Off once the list is edited by hand. */
  genreAllowAuto: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  durationMinMinutes: 45,
  durationMaxMinutes: 60,
  popularityMin: 0,
  popularityMax: 100,
  genreAllow: [],
  genreDeny: [],
  genreAllowAuto: true,
};
