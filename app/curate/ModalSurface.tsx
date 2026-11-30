'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/*
 * A native <dialog>, opened modally.
 *
 * The browser then does the parts that are easy to get wrong by hand: focus
 * is held inside, Escape closes, focus returns to whatever opened it, and it
 * sits above the fixed navigation without a z-index contest.
 *
 * `full` covers the screen (the mobile track picker). `sheet` rises from the
 * bottom on a narrow screen and sits centred on a wide one.
 */
export default function ModalSurface({
  open,
  onClose,
  label,
  variant,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  variant: 'full' | 'sheet';
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // showModal focuses the first control, which is the close button. A
      // surface can name a better starting point.
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // The page behind must not scroll while a surface is up.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const shape =
    variant === 'full'
      ? 'm-0 h-dvh max-h-none w-screen max-w-none'
      : 'mx-auto mb-0 mt-auto w-full max-w-none rounded-t-2xl border-t lg:my-auto lg:max-w-md lg:rounded-2xl lg:border';

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        // Only a click on the dimmed area lands on the dialog element itself.
        if (variant === 'sheet' && e.target === ref.current) onClose();
      }}
      className={`${shape} flex-col border-[var(--line)] bg-[var(--surface-panel)] p-0 text-[var(--ink-primary)] backdrop:bg-black/60 open:flex`}
    >
      {open && (
        <div className={`flex min-h-0 flex-1 flex-col ${variant === 'sheet' ? 'p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]' : ''}`}>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** The title row every surface starts with. */
export function SurfaceHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
      <h2 className="font-display text-xl">{title}</h2>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="-mr-2 grid h-10 w-10 place-items-center rounded-lg text-[var(--ink-muted)] outline-none hover:text-[var(--ink-primary)] focus-visible:outline-2 focus-visible:outline-[var(--ink-signal)]"
      >
        <span aria-hidden>✕</span>
      </button>
    </div>
  );
}
