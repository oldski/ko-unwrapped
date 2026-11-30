'use client';

import { useState } from 'react';
import { titleFromTags } from '@/lib/curation/setTitle';
import SectionRule from '@/components/Interface/SectionRule';
import { useCurateState } from './useCurateState';
import { useIsDesktop } from './useIsDesktop';
import BuildControls, { BuildButton } from './BuildControls';
import ModalSurface, { SurfaceHeader } from './ModalSurface';
import PushDialog from './PushDialog';
import SetTimeline from './SetTimeline';
import ShapeLine from './ShapeLine';
import TrackPicker from './TrackPicker';
import { BUTTON_PRIMARY, BUTTON_QUIET, FOCUS } from './ui';

export default function CurateClient({ displayName }: { displayName: string }) {
  const state = useCurateState();
  const isDesktop = useIsDesktop();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pushOpen, setPushOpen] = useState(false);
  const [confirmStartOver, setConfirmStartOver] = useState(false);

  const { seeds, set } = state;
  const hasSet = set.length > 0;
  const picked = seeds.length;

  const setSection = (
    <section key="set" className="min-w-0">
      <SectionRule label="The set" note={hasSet ? state.title || `${set.length} tracks` : 'nothing yet'} />
      <SetTimeline
        set={set}
        alternates={state.alternates}
        onReorder={state.move}
        onRemove={state.remove}
        onSwap={state.replace}
        onPush={() => setPushOpen(true)}
        pushDisabled={!hasSet}
        notes={state.notes}
        narrative={state.narrative}
      />
      {state.error && (
        <p role="alert" className="mt-3 text-sm text-rose-300">
          {state.error}
        </p>
      )}
      {state.fallbackNotice && (
        <div className="mt-4 flex items-start gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface-raised)] px-3 py-2 text-xs text-[var(--ink-muted)]">
          <span className="flex-1 py-2">{state.fallbackNotice}</span>
          <button
            type="button"
            onClick={state.dismissFallbackNotice}
            aria-label="Dismiss"
            className={`${FOCUS} grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:text-[var(--ink-primary)]`}
          >
            <span aria-hidden>✕</span>
          </button>
        </div>
      )}
    </section>
  );

  const controlsSection = (
    <section key="controls" className="min-w-0">
      <SectionRule
        label="Seeds"
        note={picked > 0 ? `${picked} picked` : 'what the set is built around'}
      />
      <BuildControls
        state={state}
        shapeSlot={<ShapeLine filters={state.filters} onChange={state.setFilters} />}
        showBuildButton={isDesktop}
        onAddTracks={isDesktop ? undefined : () => setPickerOpen(true)}
      />
    </section>
  );

  return (
    // On a narrow screen the build button is pinned to the bottom edge, so
    // the page keeps enough room below its last line to scroll clear of it.
    <div className="min-h-screen p-4 pb-28 text-[var(--ink-primary)] sm:p-6 sm:pb-28 md:p-8 lg:pb-8">
      <div className="max-w-7xl">
        <header className="masthead mb-8 pt-14 md:pr-82 md:pt-0">
          <h1 className="font-display text-4xl text-[var(--ink-primary)] sm:text-5xl">Build a set</h1>
          <p className="mt-2 max-w-[52ch] text-[var(--ink-muted)]">
            Pick a few tracks to anchor it, then let the rest fall in around them, mixed in key
            and in tempo.
          </p>
          {(picked > 0 || hasSet) && (
            <button
              type="button"
              onClick={() => setConfirmStartOver(true)}
              className={`${FOCUS} -ml-2 mt-1 min-h-10 rounded-lg px-2 text-sm text-[var(--ink-signal)] hover:bg-[var(--surface-raised)]`}
            >
              Start over
            </button>
          )}
        </header>

        {isDesktop ? (
          /*
            Two columns. The page does two jobs, judging the set and feeding
            it, and the set is the one you judge, so it takes the wider side.
          */
          <div className="grid grid-cols-12 gap-10">
            <div className="col-span-7 flex min-w-0 flex-col gap-8">
              {setSection}
              {controlsSection}
            </div>
            <div className="col-span-5 min-w-0">
              <div className="sticky top-6">
                <SectionRule label="Add tracks" />
                <div className="flex h-[calc(100vh-8rem)] max-h-[52rem] flex-col rounded-xl border border-[var(--line)] bg-[var(--surface-panel)] p-4">
                  <TrackPicker state={state} />
                </div>
              </div>
            </div>
          </div>
        ) : (
          /*
            One column. Before there is a set, what builds it comes first;
            once there is one, it is the thing to look at.
          */
          <div className="flex flex-col gap-8">
            {hasSet ? [setSection, controlsSection] : [controlsSection, setSection]}
          </div>
        )}

        <footer className="mt-12 flex items-baseline justify-between gap-4 border-t border-[var(--line)] pt-6">
          <p className="text-xs text-[var(--ink-muted)]">
            Tempo and key data by{' '}
            <a
              href="https://getsongbpm.com"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-[var(--ink-primary)]"
            >
              GetSongBPM
            </a>
          </p>
          <span className="text-xs text-[var(--ink-muted)]">{displayName}</span>
        </footer>
      </div>

      {!isDesktop && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--surface-panel)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <BuildButton state={state} className="w-full" />
        </div>
      )}

      {/*
        The narrow-screen picker covers everything, so finding tracks gets
        the whole screen, and keeps the picks in a strip along the bottom so
        what has been chosen is never out of sight.
      */}
      <ModalSurface
        open={pickerOpen && !isDesktop}
        onClose={() => setPickerOpen(false)}
        label="Add tracks"
        variant="full"
      >
        <div className="flex min-h-0 flex-1 flex-col px-4 pt-3">
          <SurfaceHeader title="Add tracks" onClose={() => setPickerOpen(false)} />
          <TrackPicker state={state} autoFocus />
        </div>
        <div className="flex shrink-0 items-center gap-3 border-t border-[var(--line)] bg-[var(--surface-raised)] px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <div className="flex min-w-0 flex-1 items-center overflow-x-auto">
            {seeds.map((s) => (
              <button
                key={s.trackId}
                type="button"
                onClick={() => state.removeSeed(s.trackId)}
                disabled={s.pending}
                aria-label={s.pending ? `Analysing ${s.trackName}` : `Remove ${s.trackName}`}
                className={`${FOCUS} grid h-10 w-9 shrink-0 place-items-center rounded disabled:opacity-50`}
              >
                {s.albumImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.albumImageUrl} alt="" className="h-[30px] w-[30px] rounded object-cover" />
                ) : (
                  <span className="h-[30px] w-[30px] rounded bg-[var(--line)]" />
                )}
              </button>
            ))}
          </div>
          <span className="shrink-0 text-xs text-[var(--ink-muted)]" aria-live="polite">
            {picked === 0 ? 'None picked' : `${picked} picked`}
          </span>
          <button type="button" onClick={() => setPickerOpen(false)} className={BUTTON_PRIMARY}>
            Done
          </button>
        </div>
      </ModalSurface>

      <ModalSurface
        open={confirmStartOver}
        onClose={() => setConfirmStartOver(false)}
        label="Start over"
        variant="sheet"
      >
        <p className="mb-4 text-sm">Clear the seeds, the set and the shape?</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setConfirmStartOver(false)} className={BUTTON_QUIET}>
            Keep everything
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmStartOver(false);
              state.startOver();
            }}
            className={BUTTON_PRIMARY}
          >
            Start over
          </button>
        </div>
      </ModalSurface>

      {pushOpen && (
        <PushDialog
          set={set}
          defaultName={state.title || titleFromTags(set)}
          defaultDescription={state.narrative || 'Curated with oldski unwrapped'}
          onClose={() => setPushOpen(false)}
        />
      )}
    </div>
  );
}
