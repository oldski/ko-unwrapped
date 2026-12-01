'use client';

import { useState, type ReactNode } from 'react';
import type { CurateState } from './useCurateState';
import ModalSurface from './ModalSurface';
import { BUTTON_PRIMARY, BUTTON_QUIET, FOCUS, chip } from './ui';

const PRESETS = [
  { id: 'familiar', hint: 'Only tracks already in your library' },
  { id: 'balanced', hint: 'About a third new to you' },
  { id: 'adventurous', hint: 'About two thirds new to you' },
] as const;

/** What the build button says, most pressing reason first. */
export function buildLabel(state: CurateState): string {
  if (state.generating) return state.progressStage ?? 'Building the set…';
  if (state.pendingCount === 1) return 'Analysing 1 new track…';
  if (state.pendingCount > 1) return `Analysing ${state.pendingCount} new tracks…`;
  return state.set.length > 0 ? 'Rebuild the set' : 'Build the set';
}

/*
 * The build button, wherever it is drawn (beside the controls on a wide
 * screen, pinned to the bottom on a narrow one).
 *
 * A rebuild replaces the whole set. That is fine for a set nobody has
 * touched and a loss for one that has been reordered and fixed by hand, so
 * only the second case asks first.
 */
export function BuildButton({ state, className = '' }: { state: CurateState; className?: string }) {
  const [confirming, setConfirming] = useState(false);
  const hasSeeds = state.seeds.some((s) => !s.pending);
  const disabled = state.generating || state.pendingCount > 0 || !hasSeeds;

  return (
    <>
      <button
        type="button"
        onClick={() => (state.edited && state.set.length > 0 ? setConfirming(true) : state.build())}
        disabled={disabled}
        title={!hasSeeds && state.pendingCount === 0 ? 'Add at least one track first' : undefined}
        className={`${BUTTON_PRIMARY} ${className}`}
      >
        {buildLabel(state)}
      </button>
      <ModalSurface
        open={confirming}
        onClose={() => setConfirming(false)}
        label="Rebuild the set"
        variant="sheet"
      >
        <p className="mb-4 text-sm">Rebuild replaces this set, including your changes.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setConfirming(false)} className={BUTTON_QUIET}>
            Keep this set
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              state.build();
            }}
            className={BUTTON_PRIMARY}
          >
            Rebuild
          </button>
        </div>
      </ModalSurface>
    </>
  );
}

/*
 * What the set is built from and how: the picked tracks, the shape line and
 * how far from the library the set may wander.
 */
export default function BuildControls({
  state,
  shapeSlot,
  showBuildButton,
  onAddTracks,
}: {
  state: CurateState;
  shapeSlot: ReactNode;
  showBuildButton: boolean;
  onAddTracks?: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {/*
        Seeds read as a row of records you have pulled. The whole chip
        removes on click, so the cross is a marker, not a second control.
      */}
      <div className="flex flex-wrap items-center gap-2">
        {state.seeds.length === 0 ? (
          <p className="text-sm text-[var(--ink-muted)]">
            Nothing yet. Add tracks to anchor the set.
          </p>
        ) : (
          state.seeds.map((s) => (
            <button
              key={s.trackId}
              type="button"
              onClick={() => state.removeSeed(s.trackId)}
              disabled={s.pending}
              aria-label={s.pending ? `Analysing ${s.trackName}` : `Remove ${s.trackName}`}
              className={`${FOCUS} group flex min-h-10 max-w-full items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-panel)] py-1 pl-1 pr-2.5 text-sm transition-colors enabled:hover:border-[var(--ink-signal)]`}
            >
              {s.albumImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.albumImageUrl} alt="" className="h-7 w-7 shrink-0 rounded object-cover" />
              ) : (
                <span className="h-7 w-7 shrink-0 rounded bg-[var(--surface-raised)]" />
              )}
              <span className="min-w-0 max-w-44 truncate">{s.trackName}</span>
              {s.pending ? (
                <span className="shrink-0 text-xs text-[var(--ink-muted)]">Analysing</span>
              ) : (
                <span
                  aria-hidden
                  className="shrink-0 text-[var(--ink-muted)] transition-colors group-hover:text-[var(--ink-primary)]"
                >
                  ✕
                </span>
              )}
            </button>
          ))
        )}
      </div>

      {onAddTracks && (
        <button type="button" onClick={onAddTracks} className={`${BUTTON_QUIET} w-full`}>
          Add tracks
        </button>
      )}

      {shapeSlot}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/*
          How far from the library the set may wander, named for what it does
          to the result: "familiar" is the library only, "adventurous"
          reaches well outside it.
        */}
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => state.setPreset(p.id)}
              aria-pressed={state.preset === p.id}
              title={p.hint}
              className={`${chip(state.preset === p.id)} capitalize`}
            >
              {p.id}
            </button>
          ))}
        </div>
        {showBuildButton && <BuildButton state={state} className="ml-auto" />}
      </div>
    </div>
  );
}
