'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { energyFromTags } from '@/lib/curation/energy';
import { smoothTransitions } from '@/lib/curation/smoothTransitions';
import { keyNotesByPair } from '@/lib/curation/set/transitionNotes';
import { followPicks } from '@/lib/curation/set/picksGenres';
import { worthSmoothing } from '@/lib/curation/set/worthSmoothing';
import { clearSavedState, readSavedState, writeSavedState } from './savedState';
import type { Filters, Preset, Seed, SetTrack, SpotifyHit, TrackHit } from './types';
import { DEFAULT_FILTERS } from './types';

/*
 * Everything the curate page knows, in one place.
 *
 * The page used to keep this in CurateClient and hand slices to each panel.
 * The picker, the shape line and the set view all need to read and change
 * the same seeds and the same set, on a layout that rearranges itself by
 * screen size, so the state lives here and the layout stays a layout.
 */

export interface Undo {
  label: string;
  run: () => void;
}

export interface CurateState {
  seeds: Seed[];
  /** Track ids of every seed, plus `spotify:<id>` for each, so a Spotify result can tell it is picked. */
  seedKeys: Set<string>;
  pendingCount: number;
  /** Spotify track ids whose last import failed. */
  failedImports: Set<string>;
  addSeed: (t: TrackHit) => void;
  addSpotifySeed: (h: SpotifyHit) => Promise<void>;
  addSeedsByIds: (trackIds: string[]) => Promise<void>;
  removeSeed: (key: string) => void;

  filters: Filters;
  setFilters: (f: Filters) => void;
  preset: Preset;
  setPreset: (p: Preset) => void;

  set: SetTrack[];
  /** Transition notes, keyed by pairKey(fromId, toId). */
  notes: Record<string, string>;
  narrative: string;
  title: string;
  /** Changed by hand since the last build. */
  edited: boolean;
  generating: boolean;
  progressStage: string | null;
  error: string | null;
  fallbackNotice: string | null;
  dismissFallbackNotice: () => void;
  build: () => Promise<void>;
  move: (from: number, to: number) => void;
  remove: (index: number) => void;
  replace: (index: number, track: SetTrack) => void;
  insertAt: (index: number, track: SetTrack) => void;
  smooth: () => void;
  canSmooth: boolean;
  undo: Undo | null;
  startOver: () => void;
  /** What a search for fixes needs to know about the page: the picks, the set, what was removed, the shape. */
  fixContext: { seedTrackIds: string[]; setTrackIds: string[]; excludeTrackIds: string[]; filters: Filters };
}

export const spotifyKey = (spotifyTrackId: string) => `spotify:${spotifyTrackId}`;

function toLogin() {
  window.location.href = '/api/auth/login';
}

export function useCurateState(): CurateState {
  const [seeds, setSeeds] = useState<Seed[]>([]);
  const [failedImports, setFailedImports] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [preset, setPreset] = useState<Preset>('balanced');

  const [set, setSet] = useState<SetTrack[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [narrative, setNarrative] = useState('');
  const [title, setTitle] = useState('');
  const [edited, setEdited] = useState(false);
  const [undo, setUndo] = useState<Undo | null>(null);

  const [generating, setGenerating] = useState(false);
  const [progressStage, setProgressStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  /*
   * Saved state is read after mount, not during render: the server has no
   * storage, so reading it in the initial state would make the first client
   * render disagree with the server's.
   */
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const saved = readSavedState();
    if (saved) {
      setSeeds(saved.seeds);
      setFilters(saved.filters);
      setPreset(saved.preset);
      setSet(saved.set);
      setExcluded(saved.excluded);
      setNotes(saved.notes);
      setNarrative(saved.narrative);
      setTitle(saved.title);
      setEdited(saved.edited);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    writeSavedState({
      // A pick that is still importing has no real id yet; it is not saved.
      seeds: seeds.filter((s) => !s.pending).map(({ pending: _pending, ...seed }) => seed),
      filters,
      preset,
      set,
      excluded,
      notes,
      narrative,
      title,
      edited,
    });
  }, [hydrated, seeds, filters, preset, set, excluded, notes, narrative, title, edited]);

  /*
   * "Only these genres" follows the picks until it is edited by hand:
   * adding a pick adds its genres, removing one removes the genres no other
   * pick has.
   */
  useEffect(() => {
    if (!hydrated) return;
    setFilters((f) => followPicks(f, seeds));
  }, [hydrated, seeds, filters.genreAllowAuto]);

  // Picks saved before genres reached the page are looked up once, so the
  // genre list can follow them too.
  useEffect(() => {
    if (!hydrated) return;
    const missing = seeds.filter((s) => !s.pending && s.genres === undefined).map((s) => s.trackId);
    if (missing.length === 0) return;
    let gone = false;
    fetch(`/api/curation/tracks?ids=${encodeURIComponent(missing.join(','))}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (gone || !data?.success) return;
        const found = new Map<string, string[]>(
          (data.tracks as TrackHit[]).map((t) => [t.trackId, t.genres ?? []])
        );
        // Every pick asked about gets an answer, so this never asks twice.
        setSeeds((prev) =>
          prev.map((s) =>
            missing.includes(s.trackId) && s.genres === undefined
              ? { ...s, genres: found.get(s.trackId) ?? [] }
              : s
          )
        );
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [hydrated, seeds]);

  /* ---------------------------------------------------------------- seeds */

  const seedKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const s of seeds) {
      keys.add(s.trackId);
      if (s.spotifyTrackId) keys.add(spotifyKey(s.spotifyTrackId));
    }
    return keys;
  }, [seeds]);

  const pendingCount = seeds.filter((s) => s.pending).length;

  const addSeed = useCallback((t: TrackHit) => {
    setSeeds((prev) => (prev.some((s) => s.trackId === t.trackId) ? prev : [...prev, t]));
  }, []);

  /*
   * Bumped by "Start over". A build or an import that began before it and
   * answers after it is ignored: once the page has been cleared, nothing
   * from the old session may land on it.
   */
  const generation = useRef(0);

  // Read synchronously by addSpotifySeed, so two taps in the same frame
  // cannot both pass the "already picked" check.
  const inFlight = useRef<Set<string>>(new Set());
  const seedKeysRef = useRef(seedKeys);
  seedKeysRef.current = seedKeys;

  const addSpotifySeed = useCallback(async (h: SpotifyHit) => {
    const key = spotifyKey(h.spotifyTrackId);
    if (inFlight.current.has(h.spotifyTrackId) || seedKeysRef.current.has(key)) return;
    inFlight.current.add(h.spotifyTrackId);
    const startedIn = generation.current;

    setFailedImports((prev) => {
      if (!prev.has(h.spotifyTrackId)) return prev;
      const next = new Set(prev);
      next.delete(h.spotifyTrackId);
      return next;
    });
    setSeeds((prev) => [
      ...prev,
      {
        trackId: key,
        spotifyTrackId: h.spotifyTrackId,
        trackName: h.trackName,
        artistNames: h.artistNames,
        durationMs: h.durationMs,
        albumImageUrl: h.albumImageUrl,
        popularity: null,
        plays: 0,
        bpm: null,
        camelotKey: null,
        tags: [],
        pending: true,
      },
    ]);

    try {
      const res = await fetch('/api/curation/tracks/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spotifyTrackId: h.spotifyTrackId }),
      });
      if (res.status === 401) return toLogin();
      const data = await res.json();
      if (!data.success) throw new Error(data.error ?? 'import failed');
      if (generation.current !== startedIn) return;
      const track = data.track as TrackHit;
      setSeeds((prev) =>
        prev.some((s) => s.trackId === track.trackId)
          ? prev.filter((s) => s.trackId !== key)
          : prev.map((s) => (s.trackId === key ? track : s))
      );
    } catch {
      if (generation.current !== startedIn) return;
      setSeeds((prev) => prev.filter((s) => s.trackId !== key));
      setFailedImports((prev) => new Set(prev).add(h.spotifyTrackId));
    } finally {
      inFlight.current.delete(h.spotifyTrackId);
    }
  }, []);

  const addSeedsByIds = useCallback(async (trackIds: string[]) => {
    if (trackIds.length === 0) return;
    try {
      const res = await fetch(`/api/curation/tracks?ids=${encodeURIComponent(trackIds.join(','))}`);
      if (res.status === 401) return toLogin();
      const data = await res.json();
      if (!data.success) return;
      const byId = new Map<string, TrackHit>((data.tracks as TrackHit[]).map((t) => [t.trackId, t]));
      setSeeds((prev) => {
        const next = [...prev];
        for (const id of trackIds) {
          const hit = byId.get(id);
          if (hit && !next.some((s) => s.trackId === id)) next.push(hit);
        }
        return next;
      });
    } catch {
      /* network error: nothing is added, the session card stays tappable */
    }
  }, []);

  const removeSeed = useCallback((key: string) => {
    setSeeds((prev) =>
      prev.filter(
        (s) => s.pending || (s.trackId !== key && spotifyKey(s.spotifyTrackId) !== key)
      )
    );
  }, []);

  /* -------------------------------------------------------------- the set */

  /** Every change to the set goes through here so undo and "edited" stay honest. */
  const changeSet = useCallback((next: SetTrack[], nextUndo: Undo | null = null) => {
    setSet(next);
    setEdited(true);
    setUndo(nextUndo);
  }, []);

  const build = useCallback(async () => {
    const ready = seeds.filter((s) => !s.pending);
    if (ready.length === 0 || seeds.some((s) => s.pending) || generating) return;
    const startedIn = generation.current;
    const stale = () => generation.current !== startedIn;
    setGenerating(true);
    setError(null);
    setFallbackNotice(null);
    setProgressStage('Finding candidates…');
    const stages = ['Discovering new music…', 'Building a run that mixes…'];
    const timers = stages.map((s, i) =>
      setTimeout(() => !stale() && setProgressStage(s), 4000 * (i + 1))
    );
    try {
      const res = await fetch('/api/curation/agent/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seedTrackIds: ready.map((s) => s.trackId),
          preset,
          durationTargetMs: [
            filters.durationMinMinutes * 60_000,
            filters.durationMaxMinutes * 60_000,
          ],
          popularityRange: [filters.popularityMin, filters.popularityMax],
          ...(filters.genreAllow.length ? { genreAllow: filters.genreAllow } : {}),
          ...(filters.genreDeny.length ? { genreDeny: filters.genreDeny } : {}),
          excludeTrackIds: excluded,
        }),
      });
      if (res.status === 401) return toLogin();
      const data = await res.json();
      if (stale()) return;
      if (!data.success) throw new Error(data.error ?? 'The set could not be built. Try again.');
      const withEnergy = (t: Omit<SetTrack, 'energy'>): SetTrack => ({
        ...t,
        energy: energyFromTags(t.tags),
      });
      /*
       * The order arrives already built for mixing: the tracks were chosen
       * so each runs into the next. It is shown as it came. Reordering it
       * here could only break transitions the build made on purpose.
       */
      const built: SetTrack[] = data.tracks.map(withEnergy);
      // Notes are keyed by pair, so a note only ever shows between the two
      // tracks it was written about, however the set is edited later.
      setNotes(keyNotesByPair(built.map((t) => t.trackId), data.transitions ?? []));
      setSet(built);
      setNarrative(data.narrative ?? '');
      setTitle(data.title ?? '');
      setEdited(false);
      setUndo(null);
      if (data.mode === 'fallback') {
        setFallbackNotice('The notes and title could not be written. The set itself is not affected.');
      }
    } catch (e: any) {
      if (!stale()) setError(e.message);
    } finally {
      timers.forEach(clearTimeout);
      if (!stale()) {
        setProgressStage(null);
        setGenerating(false);
      }
    }
  }, [seeds, filters, excluded, preset, generating]);

  const move = useCallback(
    (from: number, to: number) => {
      if (from < 0 || from >= set.length) return;
      const target = Math.max(0, Math.min(set.length - 1, to));
      if (target === from) return;
      const next = [...set];
      const [moved] = next.splice(from, 1);
      next.splice(target, 0, moved);
      changeSet(next);
    },
    [set, changeSet]
  );

  const remove = useCallback(
    (index: number) => {
      const removed = set[index];
      if (!removed) return;
      const before = set;
      const wasEdited = edited;
      // A removed track is kept out of the next build too, until undone.
      setExcluded((ex) => (ex.includes(removed.trackId) ? ex : [...ex, removed.trackId]));
      changeSet(
        set.filter((_, i) => i !== index),
        {
          label: `Removed ${removed.trackName}.`,
          run: () => {
            setSet(before);
            setExcluded((ex) => ex.filter((id) => id !== removed.trackId));
            setEdited(wasEdited);
            setUndo(null);
          },
        }
      );
    },
    [set, edited, changeSet]
  );

  const replace = useCallback(
    (index: number, track: SetTrack) => {
      const outgoing = set[index];
      if (!outgoing) return;
      const before = set;
      const wasEdited = edited;
      changeSet(
        set.map((t, i) => (i === index ? track : t)),
        {
          label: `Replaced ${outgoing.trackName} with ${track.trackName}.`,
          run: () => {
            setSet(before);
            setEdited(wasEdited);
            setUndo(null);
          },
        }
      );
    },
    [set, edited, changeSet]
  );

  const insertAt = useCallback(
    (index: number, track: SetTrack) => {
      if (set.some((t) => t.trackId === track.trackId)) return;
      const at = Math.max(0, Math.min(set.length, index));
      const before = set;
      const wasEdited = edited;
      changeSet([...set.slice(0, at), track, ...set.slice(at)], {
        label: `Added ${track.trackName}.`,
        run: () => {
          setSet(before);
          setEdited(wasEdited);
          setUndo(null);
        },
      });
    },
    [set, edited, changeSet]
  );

  const smoothed = useMemo(() => smoothTransitions(set), [set]);
  // Offered only when it would leave fewer clashes: on a set built to mix,
  // smoothing for energy would undo transitions the build made on purpose.
  const canSmooth = set.length > 3 && worthSmoothing(set, smoothed);

  const smooth = useCallback(() => {
    if (!canSmooth) return;
    const before = set;
    const wasEdited = edited;
    changeSet(smoothed, {
      label: 'Order smoothed.',
      run: () => {
        setSet(before);
        setEdited(wasEdited);
        setUndo(null);
      },
    });
  }, [canSmooth, set, smoothed, edited, changeSet]);

  const fixContext = useMemo(
    () => ({
      seedTrackIds: seeds.filter((s) => !s.pending).map((s) => s.trackId),
      setTrackIds: set.map((t) => t.trackId),
      excludeTrackIds: excluded,
      filters,
    }),
    [seeds, set, excluded, filters]
  );

  const startOver = useCallback(() => {
    generation.current += 1;
    setSeeds([]);
    setGenerating(false);
    setProgressStage(null);
    setFailedImports(new Set());
    setFilters(DEFAULT_FILTERS);
    setPreset('balanced');
    setSet([]);
    setExcluded([]);
    setNotes({});
    setNarrative('');
    setTitle('');
    setEdited(false);
    setUndo(null);
    setError(null);
    setFallbackNotice(null);
    clearSavedState();
  }, []);

  return {
    seeds,
    seedKeys,
    pendingCount,
    failedImports,
    addSeed,
    addSpotifySeed,
    addSeedsByIds,
    removeSeed,
    filters,
    setFilters,
    preset,
    setPreset,
    set,
    notes,
    narrative,
    title,
    edited,
    generating,
    progressStage,
    error,
    fallbackNotice,
    dismissFallbackNotice: () => setFallbackNotice(null),
    build,
    move,
    remove,
    replace,
    insertAt,
    smooth,
    canSmooth,
    undo,
    startOver,
    fixContext,
  };
}
