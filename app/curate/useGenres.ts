'use client';

import { useEffect, useState } from 'react';
import type { GenreCount } from '@/lib/curation/set/picksGenres';

// Asked for once per page load and shared: the list of genres does not
// change while a set is being shaped.
let cached: Promise<GenreCount[]> | null = null;

function loadGenres(): Promise<GenreCount[]> {
  if (!cached) {
    cached = fetch('/api/curation/genres')
      .then(async (res) => {
        const data = res.ok ? await res.json() : null;
        if (!data?.success) throw new Error('genres unavailable');
        return data.genres as GenreCount[];
      })
      .catch((e) => {
        cached = null; // a failed load is retried the next time the editor opens
        throw e;
      });
  }
  return cached;
}

/** The genres in the library with their track counts. Null until loaded, and if loading failed. */
export function useGenres(): GenreCount[] | null {
  const [genres, setGenres] = useState<GenreCount[] | null>(null);
  useEffect(() => {
    let gone = false;
    loadGenres()
      .then((g) => !gone && setGenres(g))
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, []);
  return genres;
}
