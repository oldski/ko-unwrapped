'use client';

import { useEffect, useMemo, useState } from 'react';
import type { JoinRating } from '@/lib/curation/mix/rateJoin';
import { latestOnly } from '@/lib/curation/mix/latestOnly';
import type { CurateState } from './useCurateState';
import type { SetTrack } from './types';

export interface FixSuggestion {
  track: SetTrack;
  into: JoinRating | null;
  outOf: JoinRating | null;
  result: JoinRating;
  /** From outside "only these genres", offered because nothing inside them fits. */
  outsideGenres: boolean;
}

export interface FixSuggestions {
  status: 'idle' | 'loading' | 'ready' | 'error';
  items: FixSuggestion[];
  retry: () => void;
}

async function fetchSuggestions(body: string): Promise<FixSuggestion[]> {
  const res = await fetch('/api/curation/fix', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  if (res.status === 401) {
    window.location.href = '/api/auth/login';
    return [];
  }
  const data = await res.json();
  if (!data.success) throw new Error(data.error ?? 'fix search failed');
  return data.suggestions as FixSuggestion[];
}

/*
 * Library tracks that would sit well between `prevId` and `nextId` (either
 * may be null at the ends of the set), within the page's current shape.
 *
 * A failed request is an error, never an empty list: "nothing fits" and
 * "could not look" lead to different next moves. An answer to a question
 * that has since changed is dropped.
 */
export function useFixSuggestions(
  args: { prevId: string | null; nextId: string | null; strict: boolean; enabled: boolean },
  state: CurateState
): FixSuggestions {
  const { prevId, nextId, strict, enabled } = args;
  const { seedTrackIds, setTrackIds, excludeTrackIds, filters } = state.fixContext;

  const body = useMemo(
    () =>
      JSON.stringify({
        prevId,
        nextId,
        strict,
        seedTrackIds,
        setTrackIds,
        excludeTrackIds,
        genreAllow: filters.genreAllow,
        genreDeny: filters.genreDeny,
        popularityRange: [filters.popularityMin, filters.popularityMax],
      }),
    [prevId, nextId, strict, seedTrackIds, setTrackIds, excludeTrackIds, filters]
  );

  const [answer, setAnswer] = useState<{ body: string; status: 'ready' | 'error'; items: FixSuggestion[] } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const load = useMemo(() => latestOnly(fetchSuggestions), []);

  useEffect(() => {
    if (!enabled) return;
    let gone = false;
    load(body)
      .then((items) => {
        if (!gone && items !== null) setAnswer({ body, status: 'ready', items });
      })
      .catch(() => {
        if (!gone) setAnswer({ body, status: 'error', items: [] });
      });
    return () => {
      gone = true;
    };
  }, [enabled, body, attempt, load]);

  const retry = () => {
    setAnswer(null);
    setAttempt((n) => n + 1);
  };

  if (!enabled) return { status: 'idle', items: [], retry };
  // An answer for an earlier question is not shown while the new one loads.
  if (!answer || answer.body !== body) return { status: 'loading', items: [], retry };
  return { status: answer.status, items: answer.items, retry };
}
