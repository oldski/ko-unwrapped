'use client';

import { useState } from 'react';
import type { JoinRating } from '@/lib/curation/mix/rateJoin';
import type { CurateState } from './useCurateState';
import { useFixSuggestions, type FixSuggestion, type FixSuggestions } from './useFixSuggestions';
import type { SetTrack } from './types';
import { BUTTON_QUIET, FOCUS, chip } from './ui';

type FixMode = 'insert-between' | 'replace-incoming' | 'replace-outgoing';

/** Each rating's colour. Always paired with the word, never used alone. */
export const RATING_TEXT: Record<JoinRating, string> = {
  clean: 'text-emerald-300',
  lift: 'text-amber-300',
  clash: 'text-red-300',
  unknown: 'text-[var(--ink-muted)]',
};

const RATING_WORD: Record<JoinRating, string> = {
  clean: 'clean',
  lift: 'lift',
  clash: 'clash',
  unknown: "can't be judged",
};

/*
 * Candidate tracks for a spot in the set, looked up in the library. Each
 * says what it would do to the transition into it and out of it, in the
 * same words the tracklist uses, so what is promised here is what shows
 * once it is chosen.
 *
 * Looking, failing and finding nothing are three different things and read
 * as three different things.
 */
export function SuggestionList({
  source,
  onChoose,
  emptyText,
}: {
  source: FixSuggestions;
  onChoose: (t: SetTrack) => void;
  emptyText: string;
}) {
  const { status, items, retry } = source;
  if (status === 'idle' || status === 'loading') {
    return (
      <p className="text-sm text-[var(--ink-muted)]" role="status">
        Looking through your library…
      </p>
    );
  }
  if (status === 'error') {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm" role="alert">
        Could not look for tracks.
        <button type="button" onClick={retry} className={BUTTON_QUIET}>
          Try again
        </button>
      </p>
    );
  }
  if (items.length === 0) {
    return <p className="text-sm text-[var(--ink-muted)]">{emptyText}</p>;
  }
  return (
    <>
      {items.every((s) => s.outsideGenres) && (
        <p className="mb-1 text-xs text-[var(--ink-muted)]">
          Nothing inside your genres fits. These are from outside them.
        </p>
      )}
      <ul>
        {items.map(({ track, into, outOf, outsideGenres }: FixSuggestion) => (
          <li key={track.trackId}>
            <button
              type="button"
              onClick={() => onChoose(track)}
              className={`${FOCUS} flex min-h-12 w-full items-center gap-3 rounded-lg px-1.5 py-1 text-left hover:bg-[var(--surface-raised)]`}
            >
              {track.albumImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={track.albumImageUrl} alt="" className="h-9 w-9 shrink-0 rounded object-cover" />
              ) : (
                <span className="h-9 w-9 shrink-0 rounded bg-[var(--surface-raised)]" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">
                  {track.trackName}
                  {track.source === 'discovery' && (
                    <span className="ml-2 rounded border border-[var(--line)] px-1 text-[10px] text-[var(--ink-signal)]">
                      new
                    </span>
                  )}
                  {outsideGenres && (
                    <span className="ml-2 rounded border border-[var(--line)] px-1 text-[10px] text-[var(--ink-muted)]">
                      outside your genres
                    </span>
                  )}
                </span>
                <span className="block truncate text-xs text-[var(--ink-muted)]">
                  {[
                    track.artistNames.join(', '),
                    track.bpm != null ? `${Math.round(track.bpm)} bpm` : null,
                    track.camelotKey,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </span>
              <span className="shrink-0 text-right text-xs leading-tight">
                {into && <span className={`block ${RATING_TEXT[into]}`}>{RATING_WORD[into]} in</span>}
                {outOf && <span className={`block ${RATING_TEXT[outOf]}`}>{RATING_WORD[outOf]} out</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/*
 * Ways to repair one rough transition. Adding a track between the two is
 * the default because it takes nothing away. The two replace options say,
 * before anything is chosen, which track would leave.
 *
 * Candidates come from the whole library, and only ones that end clean or
 * as a lift on both sides are offered.
 */
export default function FixPanel({
  set,
  joinIndex,
  state,
  onReplace,
  onInsert,
}: {
  set: SetTrack[];
  joinIndex: number;
  state: CurateState;
  onReplace: (index: number, track: SetTrack) => void;
  onInsert: (index: number, track: SetTrack) => void;
}) {
  const [mode, setMode] = useState<FixMode>('insert-between');
  const outgoing = set[joinIndex];
  const incoming = set[joinIndex + 1];

  // The two tracks a candidate would end up between.
  const [prev, next] =
    mode === 'replace-incoming'
      ? [outgoing, set[joinIndex + 2] ?? null]
      : mode === 'replace-outgoing'
        ? [set[joinIndex - 1] ?? null, incoming]
        : [outgoing, incoming];

  const source = useFixSuggestions(
    {
      prevId: prev?.trackId ?? null,
      nextId: next?.trackId ?? null,
      strict: true,
      enabled: !!outgoing && !!incoming,
    },
    state
  );
  if (!outgoing || !incoming) return null;

  const modes: { id: FixMode; label: string }[] = [
    { id: 'insert-between', label: 'Add a track between' },
    { id: 'replace-incoming', label: `Replace ${incoming.trackName}` },
    { id: 'replace-outgoing', label: `Replace ${outgoing.trackName}` },
  ];
  const consequence =
    mode === 'insert-between'
      ? `Add one of these between ${outgoing.trackName} and ${incoming.trackName}. Nothing is removed.`
      : mode === 'replace-incoming'
        ? `Replace ${incoming.trackName} with one of these. ${incoming.trackName} leaves the set.`
        : `Replace ${outgoing.trackName} with one of these. ${outgoing.trackName} leaves the set.`;

  return (
    <div className="mb-2 mt-1 rounded-lg border border-[var(--line)] bg-[var(--surface-panel)] p-3">
      <p className="mb-2 text-sm">
        Fix the move from {outgoing.trackName} into {incoming.trackName}
      </p>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            aria-pressed={mode === m.id}
            className={`${chip(mode === m.id)} max-w-full`}
          >
            <span className="truncate">{m.label}</span>
          </button>
        ))}
      </div>
      <p className="mb-2 text-xs text-[var(--ink-muted)]">{consequence}</p>
      <SuggestionList
        source={source}
        emptyText="Nothing in your library mixes here. Move one of these two tracks, or remove one."
        onChoose={(t) =>
          mode === 'replace-incoming'
            ? onReplace(joinIndex + 1, t)
            : mode === 'replace-outgoing'
              ? onReplace(joinIndex, t)
              : onInsert(joinIndex + 1, t)
        }
      />
    </div>
  );
}
