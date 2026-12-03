'use client';

import { useEffect, useMemo, useState } from 'react';
import { latestOnly } from '@/lib/curation/mix/latestOnly';
import type { Filters } from './types';
import { shapeSummary } from './shapeSummary';
import { useIsDesktop } from './useIsDesktop';
import ModalSurface, { SurfaceHeader } from './ModalSurface';
import ShapeEditor from './ShapeEditor';
import { FOCUS } from './ui';

/*
 * The build settings, always in view.
 *
 * They used to sit behind a tab and were easy to forget. Here they are a
 * sentence beside the build button, so the length and limits are read every
 * time a set is built, and changing them is one tap away.
 */
type ShapeCount = { inside: number; total: number };

async function fetchCount(body: string): Promise<ShapeCount> {
  const res = await fetch('/api/curation/shape/count', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  const data = res.ok ? await res.json() : null;
  if (!data?.success) throw new Error('count unavailable');
  return { inside: data.inside, total: data.total };
}

/** How many tracks the shape leaves to build from. Null while unknown; the line then just leaves it out. */
function useShapeCount(filters: Filters): ShapeCount | null {
  const body = useMemo(
    () =>
      JSON.stringify({
        genreAllow: filters.genreAllow,
        genreDeny: filters.genreDeny,
        popularityRange: [filters.popularityMin, filters.popularityMax],
      }),
    [filters.genreAllow, filters.genreDeny, filters.popularityMin, filters.popularityMax]
  );
  const [answer, setAnswer] = useState<{ body: string; count: ShapeCount } | null>(null);
  const load = useMemo(() => latestOnly(fetchCount), []);

  useEffect(() => {
    let gone = false;
    // Wait for typing to settle before asking.
    const timer = setTimeout(() => {
      load(body)
        .then((count) => {
          if (!gone && count) setAnswer({ body, count });
        })
        .catch(() => undefined);
    }, 400);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [body, load]);

  return answer && answer.body === body ? answer.count : null;
}

export default function ShapeLine({
  filters,
  onChange,
  picksCount,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  /** Picks that have finished importing. */
  picksCount: number;
}) {
  const [open, setOpen] = useState(false);
  const isDesktop = useIsDesktop();
  const count = useShapeCount(filters);

  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-panel)]">
      <div className="flex items-center gap-3 py-1 pl-3 pr-1">
        <p className="min-w-0 flex-1 py-1.5 text-sm">
          <span className="mr-2 text-[var(--ink-muted)]">Shape</span>
          {shapeSummary(filters, count)}
        </p>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className={`${FOCUS} min-h-10 shrink-0 rounded-lg px-3 text-sm text-[var(--ink-signal)] hover:bg-[var(--surface-raised)]`}
        >
          {open && isDesktop ? 'Close' : 'Change'}
        </button>
      </div>

      {isDesktop ? (
        open && (
          <div className="border-t border-[var(--line)] p-3">
            <ShapeEditor filters={filters} onChange={onChange} picksCount={picksCount} onDone={() => setOpen(false)} />
          </div>
        )
      ) : (
        <ModalSurface open={open} onClose={() => setOpen(false)} label="Shape the set" variant="sheet">
          <SurfaceHeader title="Shape the set" onClose={() => setOpen(false)} />
          <ShapeEditor filters={filters} onChange={onChange} picksCount={picksCount} onDone={() => setOpen(false)} />
        </ModalSurface>
      )}
    </div>
  );
}
