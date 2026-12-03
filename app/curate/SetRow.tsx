'use client';

import type { FixSuggestions } from './useFixSuggestions';
import type { SetTrack } from './types';
import { SuggestionList } from './FixPanel';
import { FOCUS, chip } from './ui';

function Tag({ children }: { children: string }) {
  return (
    <span className="ml-2 rounded border border-[var(--line)] px-1 align-middle text-[10px] text-[var(--ink-signal)]">
      {children}
    </span>
  );
}

/*
 * One track in the set. Tapping it opens why it is there and what can be
 * done with it. Moving is by buttons so it works under a thumb; on a wide
 * screen a grip also allows dragging.
 */
export default function SetRow({
  track,
  index,
  count,
  isSeed,
  open,
  onToggle,
  onMove,
  onRemove,
  swapping,
  onToggleSwap,
  swapState,
  onSwap,
  drag,
  rowRef,
}: {
  track: SetTrack;
  index: number;
  count: number;
  isSeed: boolean;
  open: boolean;
  onToggle: () => void;
  onMove: (to: number) => void;
  onRemove: () => void;
  swapping: boolean;
  onToggleSwap: () => void;
  /** Library tracks that could take this one's place, with how each would mix. */
  swapState: FixSuggestions;
  onSwap: (t: SetTrack) => void;
  /** Present on wide screens only. */
  drag?: { onStart: () => void; onDrop: () => void; active: boolean };
  rowRef: (el: HTMLLIElement | null) => void;
}) {
  return (
    <li
      ref={rowRef}
      onDragOver={drag ? (e) => e.preventDefault() : undefined}
      onDrop={drag?.onDrop}
      className={`scroll-mt-24 rounded-lg ${open ? 'bg-[var(--surface-panel)]' : ''} ${drag?.active ? 'opacity-50' : ''}`}
    >
      <div className="flex items-center">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className={`${FOCUS} flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-1.5 text-left hover:bg-[var(--surface-panel)]`}
        >
          <span className="font-data w-5 shrink-0 text-right text-xs text-[var(--ink-muted)]">
            {index + 1}
          </span>
          {track.albumImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={track.albumImageUrl} alt="" className="h-9 w-9 shrink-0 rounded object-cover" />
          ) : (
            <span className="h-9 w-9 shrink-0 rounded bg-[var(--surface-raised)]" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">
              {track.trackName}
              {isSeed && <Tag>seed</Tag>}
              {track.source === 'discovery' && <Tag>new</Tag>}
              {track.outsideGenres && <Tag>outside your genres</Tag>}
            </span>
            <span className="block truncate text-xs text-[var(--ink-muted)]">
              {track.artistNames.join(', ')}
            </span>
          </span>
          <span className="font-data shrink-0 text-right text-xs leading-tight text-[var(--ink-muted)]">
            <span className="block">{track.bpm != null ? `${Math.round(track.bpm)} bpm` : '—'}</span>
            <span className="block text-[var(--ink-signal)]">{track.camelotKey ?? '—'}</span>
          </span>
        </button>
        {drag && (
          <span
            draggable
            onDragStart={drag.onStart}
            title="Drag to reorder"
            aria-hidden
            className="grid h-10 w-8 shrink-0 cursor-grab place-items-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          >
            ⠿
          </span>
        )}
      </div>

      {open && (
        <div className="px-3 pb-3 pl-[49px]">
          <p className="mb-2 max-w-[60ch] text-xs text-[var(--ink-muted)]">
            {track.placementNote || track.reasons.join('; ') || 'Picked for sitting close to your seeds.'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => onMove(index - 1)} disabled={index === 0} className={`${chip(false)} disabled:opacity-40`}>
              Move up
            </button>
            <button type="button" onClick={() => onMove(index + 1)} disabled={index === count - 1} className={`${chip(false)} disabled:opacity-40`}>
              Move down
            </button>
            <button type="button" onClick={onToggleSwap} aria-expanded={swapping} className={chip(swapping)}>
              Swap
            </button>
            <button type="button" onClick={onRemove} className={chip(false)}>
              Remove
            </button>
          </div>
          {swapping && (
            <div className="mt-2 border-t border-[var(--line)] pt-2">
              <SuggestionList
                source={swapState}
                onChoose={onSwap}
                emptyText="Nothing else in your library fits the shape you set."
              />
            </div>
          )}
        </div>
      )}
    </li>
  );
}
