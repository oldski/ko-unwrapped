'use client';

import { useEffect, useRef, useState } from 'react';
import type { CurateState } from './useCurateState';
import { spotifyKey } from './useCurateState';
import type { SpotifyHit, TrackHit } from './types';
import SessionsTab from './SessionsTab';
import TrackRow from './TrackRow';
import { FOCUS, chip } from './ui';

type Browse = 'most-played' | 'recent' | 'sessions';
type SpotifyState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ok'; library: TrackHit[]; spotify: SpotifyHit[] };

interface TagCount {
  tag: string;
  count: number;
}

const BROWSE: { id: Browse; label: string }[] = [
  { id: 'most-played', label: 'Most played' },
  { id: 'recent', label: 'Recent' },
  { id: 'sessions', label: 'Sessions' },
];

async function getJson(url: string, signal: AbortSignal) {
  const res = await fetch(url, { signal });
  if (res.status === 401) {
    window.location.href = '/api/auth/login';
    return null;
  }
  return res.json();
}

function GroupHeading({ label, note }: { label: string; note?: string | number }) {
  return (
    <div className="mb-1 mt-4 flex items-baseline justify-between gap-3 text-xs text-[var(--ink-muted)] first:mt-0">
      <h3>{label}</h3>
      {note !== undefined && <span>{note}</span>}
    </div>
  );
}

/*
 * One place to find tracks.
 *
 * There is a single box. What you type is looked for in the library and on
 * Spotify at once and shown as two groups, so there is never a decision
 * about where to search. Vibes narrow the library group. With the box empty
 * the same space shows three ways to browse instead.
 *
 * It draws no frame and no footer: the page puts it in a column on a wide
 * screen and in a full-screen dialog on a narrow one.
 */
export default function TrackPicker({
  state,
  autoFocus = false,
}: {
  state: CurateState;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState('');
  const [vibes, setVibes] = useState<string[]>([]);
  const [vibeListOpen, setVibeListOpen] = useState(false);
  const [tagOptions, setTagOptions] = useState<TagCount[] | null>(null);
  const [browse, setBrowse] = useState<Browse>('most-played');

  // Rows are stored with the request they answer. Anything that answers an
  // older request is never drawn, so a slow or failed search cannot leave the
  // previous query's rows on screen looking like matches.
  const [library, setLibrary] = useState<{ url: string; tracks: TrackHit[]; failed: boolean } | null>(null);
  const [spotify, setSpotify] = useState<SpotifyState>({ status: 'idle' });

  const inputRef = useRef<HTMLInputElement>(null);

  const query = q.trim();
  const vibeKey = vibes.join(',');
  const searching = query !== '' || vibes.length > 0;

  /*
   * Library rows: search results while searching, a shelf otherwise.
   *
   * Each run owns an AbortController that its cleanup aborts, and a response
   * is only applied if its run is still the current one. A slow answer to an
   * old query can therefore never overwrite a newer one.
   */
  const libraryUrl = searching
    ? `/api/curation/tracks?${new URLSearchParams({
        ...(query ? { q: query } : {}),
        ...(vibeKey ? { tags: vibeKey } : {}),
      })}`
    : `/api/curation/tracks?shelf=${browse}`;
  const wantsLibrary = searching || browse !== 'sessions';

  useEffect(() => {
    if (!wantsLibrary) return;
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          const data = await getJson(libraryUrl, controller.signal);
          if (controller.signal.aborted || !data) return;
          setLibrary({ url: libraryUrl, tracks: data.success ? data.tracks : [], failed: !data.success });
        } catch {
          if (!controller.signal.aborted) setLibrary({ url: libraryUrl, tracks: [], failed: true });
        }
      },
      searching ? 250 : 0
    );
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [wantsLibrary, searching, libraryUrl]);

  const current = library?.url === libraryUrl ? library : null;
  const libraryLoading = current === null;
  const libraryFailed = current?.failed ?? false;
  const libraryHits = current?.tracks ?? [];

  /*
   * Spotify rows load on their own clock so the library never waits on them.
   * Old results are dropped the moment the query changes, not when the next
   * answer arrives.
   */
  const spotifyWanted = query.length >= 2 && vibes.length === 0;
  useEffect(() => {
    if (!spotifyWanted) {
      setSpotify({ status: 'idle' });
      return;
    }
    const controller = new AbortController();
    setSpotify({ status: 'loading' });
    const timer = setTimeout(async () => {
      try {
        const data = await getJson(
          `/api/curation/spotify-search?q=${encodeURIComponent(query)}`,
          controller.signal
        );
        if (controller.signal.aborted || !data) return;
        setSpotify(
          data.success
            ? { status: 'ok', library: data.library, spotify: data.spotify }
            : { status: 'error' }
        );
      } catch {
        if (!controller.signal.aborted) setSpotify({ status: 'error' });
      }
    }, 350);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [spotifyWanted, query]);

  const openVibeList = () => {
    setVibeListOpen((open) => !open);
    if (tagOptions) return;
    fetch('/api/curation/vibes')
      .then((r) => r.json())
      .then((d) => setTagOptions(d.success ? d.tags : []))
      .catch(() => setTagOptions([]));
  };

  // Library tracks Spotify recognised from a query the library search missed.
  const folded =
    spotify.status === 'ok'
      ? spotify.library.filter((t) => !libraryHits.some((h) => h.trackId === t.trackId))
      : [];
  const libraryRows = searching ? [...libraryHits, ...folded] : libraryHits;

  const libraryRow = (t: TrackHit) => {
    const added = state.seedKeys.has(t.trackId);
    return (
      <TrackRow
        key={t.trackId}
        art={t.albumImageUrl}
        title={t.trackName}
        subtitle={`${t.artistNames.join(', ')}, ${t.plays} ${t.plays === 1 ? 'play' : 'plays'}`}
        genres={t.genres}
        bpm={t.bpm}
        camelotKey={t.camelotKey}
        status={added ? 'added' : 'add'}
        onToggle={() => (added ? state.removeSeed(t.trackId) : state.addSeed(t))}
      />
    );
  };

  const spotifyRow = (h: SpotifyHit) => {
    const key = spotifyKey(h.spotifyTrackId);
    const pending = state.seeds.some((s) => s.trackId === key && s.pending);
    const added = !pending && state.seedKeys.has(key);
    return (
      <TrackRow
        key={h.spotifyTrackId}
        art={h.albumImageUrl}
        title={h.trackName}
        subtitle={h.artistNames.join(', ')}
        status={pending ? 'pending' : added ? 'added' : 'add'}
        error={
          state.failedImports.has(h.spotifyTrackId)
            ? "Couldn't add that track. Try again."
            : undefined
        }
        onToggle={() => (added ? state.removeSeed(key) : state.addSpotifySeed(h))}
      />
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0">
        <div className="relative">
          <input
            ref={inputRef}
            type="search"
            data-autofocus={autoFocus || undefined}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tracks and artists"
            aria-label="Search tracks and artists"
            enterKeyHint="search"
            autoComplete="off"
            className="h-11 w-full rounded-lg border border-[var(--line)] bg-[var(--surface-raised)] pl-4 pr-11 text-sm outline-none placeholder:text-[var(--ink-muted)] focus:border-[var(--ink-signal)] [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button
              type="button"
              onClick={() => {
                setQ('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className={`${FOCUS} absolute right-0.5 top-0.5 grid h-10 w-10 place-items-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)]`}
            >
              <span aria-hidden>✕</span>
            </button>
          )}
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {vibes.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVibes((prev) => prev.filter((x) => x !== v))}
              aria-label={`Remove vibe ${v}`}
              className={chip(true)}
            >
              {v} <span aria-hidden>✕</span>
            </button>
          ))}
          <button
            type="button"
            onClick={openVibeList}
            aria-expanded={vibeListOpen}
            className={chip(false)}
          >
            <span aria-hidden>+</span> Vibe
          </button>
        </div>

        {vibeListOpen && (
          <div className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-[var(--line)] p-2">
            {tagOptions === null && <p className="text-xs text-[var(--ink-muted)]">Loading vibes…</p>}
            {tagOptions?.length === 0 && (
              <p className="text-xs text-[var(--ink-muted)]">No vibes have been tagged yet.</p>
            )}
            {tagOptions
              ?.filter(({ tag }) => !vibes.includes(tag))
              .map(({ tag, count }) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setVibes((prev) => [...prev, tag]);
                    setVibeListOpen(false);
                  }}
                  className={chip(false)}
                >
                  {tag} <span className="opacity-60">{count}</span>
                </button>
              ))}
          </div>
        )}

        {!searching && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {BROWSE.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBrowse(b.id)}
                aria-pressed={browse === b.id}
                className={chip(browse === b.id)}
              >
                {b.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {!searching && browse === 'sessions' ? (
          <SessionsTab onSeedFromSession={state.addSeedsByIds} />
        ) : !searching ? (
          <>
            {libraryLoading && <p className="text-sm text-[var(--ink-muted)]">Loading…</p>}
            {libraryFailed && (
              <p className="text-sm text-[var(--ink-muted)]">
                Your library didn&apos;t load. Check the connection and try again.
              </p>
            )}
            <ul>{libraryHits.map(libraryRow)}</ul>
          </>
        ) : (
          <>
            <GroupHeading
              label="In your library"
              note={libraryLoading ? undefined : libraryRows.length}
            />
            {libraryLoading && libraryRows.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">Searching…</p>
            ) : libraryFailed && libraryRows.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">
                Library search didn&apos;t respond. Try again.
              </p>
            ) : libraryRows.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">Nothing in your library matches.</p>
            ) : (
              <ul>{libraryRows.map(libraryRow)}</ul>
            )}

            {vibes.length > 0 ? (
              <p className="mt-4 text-xs text-[var(--ink-muted)]">
                Vibe filters only cover your library.
              </p>
            ) : (
              query.length >= 2 && (
                <>
                  <GroupHeading label="On Spotify" note="not in your library yet" />
                  {spotify.status === 'loading' || spotify.status === 'idle' ? (
                    <p className="text-sm text-[var(--ink-muted)]">Searching Spotify…</p>
                  ) : spotify.status === 'error' ? (
                    <p className="text-sm text-[var(--ink-muted)]">
                      Spotify search didn&apos;t respond. Library results are unaffected.
                    </p>
                  ) : spotify.spotify.length === 0 ? (
                    <p className="text-sm text-[var(--ink-muted)]">
                      Nothing else on Spotify matches.
                    </p>
                  ) : (
                    <ul>{spotify.spotify.map(spotifyRow)}</ul>
                  )}
                </>
              )
            )}
          </>
        )}
      </div>
    </div>
  );
}
