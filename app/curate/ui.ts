// Class strings shared by the curate components, so a chip or a focus ring
// is the same thing wherever it appears.

// No `outline-none` here: in Tailwind 4 it also switches the outline *style*
// off, and `focus-visible:outline-2` then draws nothing.
export const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink-signal)]';

export const chip = (on: boolean) =>
  `${FOCUS} inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs transition-colors ${
    on
      ? 'bg-[var(--surface-signal)] text-[var(--ink-on-signal)]'
      : 'bg-[var(--surface-raised)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
  }`;

export const BUTTON_PRIMARY = `${FOCUS} inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--surface-signal)] px-5 text-sm font-semibold text-[var(--ink-on-signal)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40`;

export const BUTTON_QUIET = `${FOCUS} inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--surface-raised)] px-4 text-sm text-[var(--ink-primary)] transition-colors hover:bg-[var(--line)] disabled:cursor-not-allowed disabled:opacity-40`;
