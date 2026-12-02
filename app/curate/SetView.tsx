'use client';

import { Fragment, useRef, useState } from 'react';
import { countJoins, rateJoin } from '@/lib/curation/mix/rateJoin';
import { pairKey } from '@/lib/curation/set/transitionNotes';
import { useSequentialRamp } from '@/hooks/useChartPalette';
import type { CurateState } from './useCurateState';
import { useFixSuggestions } from './useFixSuggestions';
import { useIsDesktop } from './useIsDesktop';
import FixPanel, { RATING_TEXT } from './FixPanel';
import JoinLine from './JoinLine';
import SetRow from './SetRow';
import { BUTTON_PRIMARY, BUTTON_QUIET, FOCUS } from './ui';

/*
 * The set, read as a tracklist.
 *
 * The page exists to produce a set whose tracks run into each other well,
 * so the list is built around the joins: every pair of rows is connected by
 * a line that says how that transition will go, a verdict at the top counts
 * them, and a rough one can be repaired where it sits. The energy bars the
 * set used to be are kept as a strip, for the shape of the whole.
 */
export default function SetView({ state, onPush }: { state: CurateState; onPush: () => void }) {
  const { set, notes } = state;
  const isDesktop = useIsDesktop();
  const ramp = useSequentialRamp(5);

  // Open things are remembered by track, not position, so they follow a
  // track when it moves.
  const [openId, setOpenId] = useState<string | null>(null);
  const [swappingId, setSwappingId] = useState<string | null>(null);
  const [openNote, setOpenNote] = useState<string | null>(null);
  const [openFix, setOpenFix] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const rows = useRef(new Map<string, HTMLLIElement>());

  // Replacements for the one row being swapped, from the whole library.
  const swapIndex = swappingId ? set.findIndex((t) => t.trackId === swappingId) : -1;
  const swapState = useFixSuggestions(
    {
      prevId: set[swapIndex - 1]?.trackId ?? null,
      nextId: set[swapIndex + 1]?.trackId ?? null,
      strict: false,
      enabled: swapIndex >= 0,
    },
    state
  );

  if (set.length === 0) {
    return (
      <p className="text-sm text-[var(--ink-muted)]">
        Pick a few tracks, then build. The set lands here as an energy arc you can reorder.
      </p>
    );
  }

  const totalMinutes = Math.floor(set.reduce((s, t) => s + t.durationMs, 0) / 60000);
  const verdict = countJoins(set.slice(1).map((t, i) => rateJoin(set[i], t).rating));

  const openRow = (trackId: string) => {
    setOpenId(trackId);
    setSwappingId(null);
    rows.current.get(trackId)?.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-end gap-x-5 gap-y-3">
        <p className="font-figure text-3xl leading-none">
          {totalMinutes} min
          <span className="ml-2 text-sm text-[var(--ink-muted)]">
            over {set.length} {set.length === 1 ? 'track' : 'tracks'}
          </span>
        </p>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" onClick={state.smooth} disabled={!state.canSmooth} className={BUTTON_QUIET}>
            Smooth the order
          </button>
          <button type="button" onClick={onPush} className={BUTTON_PRIMARY}>
            Push to Spotify
          </button>
        </div>
      </div>

      {verdict.length > 0 && (
        <p className="mt-3 text-sm">
          {verdict.map((v, i) => (
            <Fragment key={v.rating}>
              {i > 0 && ', '}
              <span className={RATING_TEXT[v.rating]}>
                {v.count} {v.label}
              </span>
            </Fragment>
          ))}
        </p>
      )}

      {!state.edited && verdict.some((v) => v.rating === 'clash') && (
        <p className="mt-1 text-xs text-[var(--ink-muted)]">No cleaner run was found through these picks.</p>
      )}

      {state.narrative && (
        <p className="mt-2 max-w-[68ch] text-xs italic text-[var(--ink-muted)]">{state.narrative}</p>
      )}

      {state.undo && (
        <p className="mt-3 flex items-center gap-2 text-sm" role="status">
          {state.undo.label}
          <button
            type="button"
            onClick={state.undo.run}
            className={`${FOCUS} min-h-10 rounded-lg px-2 text-[var(--ink-signal)] underline underline-offset-2`}
          >
            Undo
          </button>
        </p>
      )}

      {/* Energy across the set: taller and brighter is louder. */}
      <div className="mt-4 flex h-11 items-end gap-0.5">
        {set.map((t, i) => (
          <button
            key={t.trackId}
            type="button"
            onClick={() => openRow(t.trackId)}
            aria-label={`${i + 1}. ${t.trackName}`}
            className={`${FOCUS} min-w-0 flex-1 rounded-t-[3px] ${
              openId === t.trackId ? 'outline-2 outline-[var(--ink-signal)]' : ''
            }`}
            style={{
              height: `${25 + t.energy * 75}%`,
              backgroundColor: ramp[Math.min(ramp.length - 1, Math.floor(t.energy * ramp.length))],
            }}
          />
        ))}
      </div>
      <p className="mb-4 mt-1 text-xs text-[var(--ink-muted)]">
        Energy across the set. Taller is louder.
      </p>

      <ol>
        {set.map((t, i) => {
          const next = set[i + 1];
          const joinKey = next ? pairKey(t.trackId, next.trackId) : null;
          return (
            <Fragment key={t.trackId}>
              <SetRow
                track={t}
                index={i}
                count={set.length}
                isSeed={state.seedKeys.has(t.trackId)}
                open={openId === t.trackId}
                onToggle={() => {
                  setOpenId(openId === t.trackId ? null : t.trackId);
                  setSwappingId(null);
                }}
                onMove={(to) => state.move(i, to)}
                onRemove={() => {
                  state.remove(i);
                  setOpenId(null);
                }}
                swapping={swappingId === t.trackId}
                onToggleSwap={() => setSwappingId(swappingId === t.trackId ? null : t.trackId)}
                swapState={swapState}
                onSwap={(replacement) => {
                  state.replace(i, replacement);
                  setOpenId(replacement.trackId);
                  setSwappingId(null);
                }}
                drag={
                  isDesktop
                    ? {
                        active: dragIndex === i,
                        onStart: () => setDragIndex(i),
                        onDrop: () => {
                          if (dragIndex !== null && dragIndex !== i) state.move(dragIndex, i);
                          setDragIndex(null);
                        },
                      }
                    : undefined
                }
                rowRef={(el) => {
                  if (el) rows.current.set(t.trackId, el);
                  else rows.current.delete(t.trackId);
                }}
              />
              {next && joinKey && (
                <li>
                  <JoinLine
                    from={t}
                    to={next}
                    note={notes[joinKey]}
                    noteOpen={openNote === joinKey}
                    fixOpen={openFix === joinKey}
                    onToggleNote={() => setOpenNote(openNote === joinKey ? null : joinKey)}
                    onToggleFix={() => setOpenFix(openFix === joinKey ? null : joinKey)}
                  />
                  {openFix === joinKey && (
                    <div className="ml-[49px]">
                      <FixPanel
                        set={set}
                        joinIndex={i}
                        state={state}
                        onReplace={(index, track) => {
                          state.replace(index, track);
                          setOpenFix(null);
                        }}
                        onInsert={(index, track) => {
                          state.insertAt(index, track);
                          setOpenFix(null);
                        }}
                      />
                    </div>
                  )}
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}
