'use client';

import { useState } from 'react';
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
export default function ShapeLine({
  filters,
  onChange,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
}) {
  const [open, setOpen] = useState(false);
  const isDesktop = useIsDesktop();

  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-panel)]">
      <div className="flex items-center gap-3 py-1 pl-3 pr-1">
        <p className="min-w-0 flex-1 py-1.5 text-sm">
          <span className="mr-2 text-[var(--ink-muted)]">Shape</span>
          {shapeSummary(filters)}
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
            <ShapeEditor filters={filters} onChange={onChange} onDone={() => setOpen(false)} />
          </div>
        )
      ) : (
        <ModalSurface open={open} onClose={() => setOpen(false)} label="Shape the set" variant="sheet">
          <SurfaceHeader title="Shape the set" onClose={() => setOpen(false)} />
          <ShapeEditor filters={filters} onChange={onChange} onDone={() => setOpen(false)} />
        </ModalSurface>
      )}
    </div>
  );
}
