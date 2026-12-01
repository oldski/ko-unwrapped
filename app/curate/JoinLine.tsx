'use client';

import { joinLabel, rateJoin, type JoinRating } from '@/lib/curation/mix/rateJoin';
import type { SetTrack } from './types';
import { RATING_TEXT } from './FixPanel';
import { FOCUS } from './ui';

const RULE: Record<JoinRating, string> = {
  clean: 'border-emerald-300',
  lift: 'border-amber-300',
  clash: 'border-red-300',
  unknown: 'border-dotted border-[var(--line)]',
};

/*
 * The transition between two tracks, drawn as the line that joins their
 * rows. This is what the page is for: how well each track runs into the
 * next is readable down the whole set without opening anything.
 *
 * Colour repeats what the words say. It never carries the rating alone.
 */
export default function JoinLine({
  from,
  to,
  note,
  noteOpen,
  fixOpen,
  onToggleNote,
  onToggleFix,
}: {
  from: SetTrack;
  to: SetTrack;
  note?: string;
  noteOpen: boolean;
  fixOpen: boolean;
  onToggleNote: () => void;
  onToggleFix: () => void;
}) {
  const result = rateJoin(from, to);
  const label = joinLabel(from, to, result);
  const textColour = result.rating === 'clash' ? RATING_TEXT.clash : 'text-[var(--ink-muted)]';

  return (
    // The rule sits under the centre of the album art in the rows it joins.
    <div className={`ml-[49px] border-l-2 pl-4 ${RULE[result.rating]}`}>
      <div className={`flex min-h-7 flex-wrap items-center gap-x-3 text-xs ${textColour}`}>
        {note ? (
          <button
            type="button"
            onClick={onToggleNote}
            aria-expanded={noteOpen}
            className={`${FOCUS} flex min-h-10 flex-1 items-center gap-2 rounded text-left`}
          >
            <span>{label}</span>
            <span className="text-[var(--ink-signal)] underline underline-offset-2">
              {noteOpen ? 'Hide note' : 'Note'}
            </span>
          </button>
        ) : (
          <span className="flex-1 py-1">{label}</span>
        )}
        {result.rating === 'clash' && (
          <button
            type="button"
            onClick={onToggleFix}
            aria-expanded={fixOpen}
            className={`${FOCUS} min-h-10 shrink-0 rounded-lg border border-current px-3`}
          >
            {fixOpen ? 'Close' : 'Fix'}
          </button>
        )}
      </div>
      {note && noteOpen && (
        <p className="max-w-[60ch] pb-2 text-xs text-[var(--ink-muted)]">
          <span className="text-[var(--ink-primary)]">Director&apos;s note:</span> {note}
        </p>
      )}
    </div>
  );
}
