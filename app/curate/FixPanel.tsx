'use client';

import { useState } from 'react';
import type { JoinRating } from '@/lib/curation/mix/rateJoin';
import { suggestFixes, type FixMode, type Suggestion } from '@/lib/curation/mix/suggestFixes';
import type { SetTrack } from './types';
import { FOCUS, chip } from './ui';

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
 * Candidate tracks for a spot in the set. Each says what it would do to the
 * transition into it and out of it, in the same words the tracklist uses,
 * so what is promised here is what shows once it is chosen.
 */
export function SuggestionList({
  items,
  onChoose,
  emptyText,
}: {
  items: Suggestion<SetTrack>[];
  onChoose: (t: SetTrack) => void;
  emptyText: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-[var(--ink-muted)]">{emptyText}</p>;
  }
  return (
    <ul>
      {items.map(({ track, into, outOf }) => (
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
  );
}

/*
 * Ways to repair one rough transition: change the track coming in, change
 * the one going out, or put something between them. Only spares that end
 * clean or as a lift are offered.
 */
export default function FixPanel({
  set,
  joinIndex,
  spares,
  onReplace,
  onInsert,
}: {
  set: SetTrack[];
  joinIndex: number;
  spares: SetTrack[];
  onReplace: (index: number, track: SetTrack) => void;
  onInsert: (index: number, track: SetTrack) => void;
}) {
  const [mode, setMode] = useState<FixMode>('replace-incoming');
  const outgoing = set[joinIndex];
  const incoming = set[joinIndex + 1];
  if (!outgoing || !incoming) return null;

  const modes: { id: FixMode; label: string }[] = [
    { id: 'replace-incoming', label: `Replace ${incoming.trackName}` },
    { id: 'replace-outgoing', label: `Replace ${outgoing.trackName}` },
    { id: 'insert-between', label: 'Put a track between' },
  ];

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
      <SuggestionList
        items={suggestFixes(set, joinIndex, mode, spares)}
        emptyText="No spare track mixes better here. Rebuild the set, or change the order."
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
