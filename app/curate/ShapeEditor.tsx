'use client';

import { useEffect, useId, useState } from 'react';
import type { Filters } from './types';
import { BUTTON_PRIMARY, FOCUS } from './ui';

const FIELD =
  'mt-1 h-11 w-full rounded-lg border border-[var(--line)] bg-[var(--surface-raised)] px-3 text-sm outline-none focus:border-[var(--ink-signal)]';

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
  onSettle,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  onSettle: (v: number) => void;
}) {
  // Text of its own, so a half-typed number is not corrected mid-keystroke.
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  return (
    <label className="block text-xs text-[var(--ink-muted)]">
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(n) && n >= min && n <= max) onChange(Math.round(n));
        }}
        onBlur={() => {
          const n = Number(text);
          const settled = Math.max(min, Math.min(max, Number.isFinite(n) && text !== '' ? Math.round(n) : value));
          setText(String(settled));
          onSettle(settled);
        }}
        className={`${FIELD} text-[var(--ink-primary)]`}
      />
    </label>
  );
}

function GenreField({
  label,
  values,
  onChange,
}: {
  label: string;
  values: string[];
  onChange: (v: string[]) => void;
}) {
  const [text, setText] = useState('');
  const inputId = useId();

  const commit = (raw: string) => {
    const genre = raw.trim().toLowerCase();
    setText('');
    if (genre && !values.includes(genre)) onChange([...values, genre]);
  };

  return (
    // Not one big <label>: a label hands a click anywhere inside it to its
    // first control, which here would be a chip's remove button.
    <div className="text-xs text-[var(--ink-muted)]">
      <label htmlFor={inputId}>{label}</label>
      <div className="mt-1 flex min-h-12 flex-wrap items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-raised)] px-2 py-1.5 focus-within:border-[var(--ink-signal)]">
        {values.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => onChange(values.filter((v) => v !== g))}
            aria-label={`Remove ${g}`}
            className={`${FOCUS} inline-flex min-h-10 items-center gap-1.5 rounded-md bg-[var(--surface-signal)] px-2.5 text-xs text-[var(--ink-on-signal)]`}
          >
            {g} <span aria-hidden>✕</span>
          </button>
        ))}
        <input
          id={inputId}
          value={text}
          onChange={(e) => {
            const v = e.target.value;
            if (v.includes(',')) commit(v.replace(/,/g, ''));
            else setText(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit(text);
            } else if (e.key === 'Backspace' && text === '' && values.length > 0) {
              onChange(values.slice(0, -1));
            }
          }}
          onBlur={() => commit(text)}
          placeholder="Type a genre"
          enterKeyHint="done"
          autoCapitalize="none"
          className="h-10 min-w-24 flex-1 bg-transparent px-1 text-sm text-[var(--ink-primary)] outline-none placeholder:text-[var(--ink-muted)]"
        />
      </div>
    </div>
  );
}

/** The build settings. Every change applies at once; "Done" only closes. */
export default function ShapeEditor({
  filters,
  onChange,
  onDone,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  onDone: () => void;
}) {
  // After a field settles, a minimum above its maximum pulls the maximum up.
  const settle = (next: Filters) =>
    onChange({
      ...next,
      durationMaxMinutes: Math.max(next.durationMaxMinutes, next.durationMinMinutes),
      popularityMax: Math.max(next.popularityMax, next.popularityMin),
    });

  const number = (key: keyof Filters, label: string, min: number, max: number) => (
    <NumberField
      label={label}
      value={filters[key] as number}
      min={min}
      max={max}
      onChange={(v) => onChange({ ...filters, [key]: v })}
      onSettle={(v) => settle({ ...filters, [key]: v })}
    />
  );

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        {number('durationMinMinutes', 'Shortest, minutes', 10, 240)}
        {number('durationMaxMinutes', 'Longest, minutes', 10, 240)}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {number('popularityMin', 'Least popular, 0 to 100', 0, 100)}
        {number('popularityMax', 'Most popular', 0, 100)}
      </div>
      <GenreField
        label="Only these genres"
        values={filters.genreAllow}
        onChange={(genreAllow) => onChange({ ...filters, genreAllow })}
      />
      <GenreField
        label="Never these genres"
        values={filters.genreDeny}
        onChange={(genreDeny) => onChange({ ...filters, genreDeny })}
      />
      <button type="button" onClick={onDone} className={`${BUTTON_PRIMARY} justify-self-end`}>
        Done
      </button>
    </div>
  );
}
