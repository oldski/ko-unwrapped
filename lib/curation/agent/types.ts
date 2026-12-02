import type { CandidateTrack } from '@/lib/curation/candidateScorer';

export type Preset = 'familiar' | 'balanced' | 'adventurous';

export const DISCOVERY_RATIO: Record<Preset, number> = {
  familiar: 0,
  balanced: 0.3,
  adventurous: 0.6,
};

export interface PoolTrack {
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
  energy: number;
  score: number | null;           // null for discovered tracks (no play-history signals)
  source: 'library' | 'seed' | 'discovery';
  discoveryReason?: string;       // proposer/Last.fm justification
}

export interface DirectorSet {
  trackIds: string[];             // ordered
  placementNotes: Record<string, string>; // trackId -> note
  transitions: { fromIndex: number; note: string }[];
  narrative: string;
  title: string;                  // playlist name, '' when none
}

export interface AgentTrack extends Omit<PoolTrack, 'source'> {
  source: 'library' | 'discovery'; // discovery: never played, "new to you"
  placementNote: string;
  reasons: string[];
  genres: string[];
  /** Chosen from outside "only these genres" because nothing inside them mixed here. */
  outsideGenres: boolean;
}

export interface AgentGenerateResult {
  /** 'fallback': the notes and title could not be written. The set itself is the same either way. */
  mode: 'agent' | 'fallback';
  tracks: AgentTrack[];
  transitions: { fromIndex: number; note: string }[];
  narrative: string;
  title: string;
  totalDurationMs: number;
  meta: {
    poolSize: number;
    discoveredCount: number;
    /** Transitions in the built order that still clash. */
    clashes: number;
    fallbackReason?: string;
  };
}
