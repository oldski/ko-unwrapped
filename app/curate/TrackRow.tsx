'use client';

import { FOCUS } from './ui';

export type AddStatus = 'add' | 'pending' | 'added';

/*
 * One search result.
 *
 * The row is not a button: only the control at its end adds the track. That
 * control is always drawn, so on a touch screen a row never has to be poked
 * to find out whether it does anything, and its tick is the proof the pick
 * registered.
 */
export default function TrackRow({
  art,
  title,
  subtitle,
  genres,
  bpm,
  camelotKey,
  status,
  error,
  onToggle,
}: {
  art: string | null;
  title: string;
  subtitle: string;
  /** The artists' genres. The first two are shown, so a pick's genre can be read before it is picked. */
  genres?: string[];
  bpm?: number | null;
  camelotKey?: string | null;
  status: AddStatus;
  error?: string;
  onToggle: () => void;
}) {
  const hasMix = bpm != null || !!camelotKey;
  return (
    <li>
      <div className="flex items-center gap-3 rounded-lg px-1 py-1.5">
        {art ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={art} alt="" className="h-10 w-10 shrink-0 rounded object-cover" />
        ) : (
          <div className="h-10 w-10 shrink-0 rounded bg-[var(--surface-raised)]" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{title}</span>
          <span className="block truncate text-xs text-[var(--ink-muted)]">{subtitle}</span>
          {genres && genres.length > 0 && (
            <span className="block truncate text-[11px] text-[var(--ink-muted)] opacity-80">
              {genres.slice(0, 2).join(', ')}
            </span>
          )}
        </span>
        {hasMix && (
          <span className="font-data shrink-0 text-right text-xs leading-tight text-[var(--ink-muted)]">
            <span className="block">{bpm != null ? `${Math.round(bpm)} bpm` : '—'}</span>
            <span className="block text-[var(--ink-signal)]">{camelotKey ?? '—'}</span>
          </span>
        )}
        <button
          type="button"
          onClick={onToggle}
          disabled={status === 'pending'}
          aria-pressed={status === 'added'}
          aria-label={
            status === 'pending'
              ? `Adding ${title}`
              : status === 'added'
                ? `Remove ${title}`
                : `Add ${title}`
          }
          className={`${FOCUS} grid h-10 w-10 shrink-0 place-items-center rounded-lg border text-base transition-colors ${
            status === 'added'
              ? 'border-[var(--surface-signal)] bg-[var(--surface-signal)] text-[var(--ink-on-signal)]'
              : 'border-[var(--line)] text-[var(--ink-signal)] hover:border-[var(--ink-signal)]'
          }`}
        >
          {status === 'pending' ? (
            <span
              aria-hidden
              className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--ink-muted)] border-t-[var(--ink-signal)] motion-reduce:animate-none"
            />
          ) : status === 'added' ? (
            <span aria-hidden>✓</span>
          ) : (
            <span aria-hidden>+</span>
          )}
        </button>
      </div>
      {error && (
        <p role="alert" className="pb-1 pl-14 text-xs text-rose-300">
          {error}
        </p>
      )}
    </li>
  );
}
