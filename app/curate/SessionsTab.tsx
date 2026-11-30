'use client';

import { useEffect, useState } from 'react';
import { BUTTON_QUIET } from './ui';

interface SessionSummary {
  id: string;
  startedAt: string;
  trackCount: number;
  hourOfDay: number;
  dayOfWeek: number;
  sampleTracks: { trackId: string; trackName: string }[];
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Past listening sessions: stretches of plays that hung together. */
export default function SessionsTab({
  onSeedFromSession,
}: {
  onSeedFromSession: (trackIds: string[]) => void;
}) {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);

  useEffect(() => {
    fetch('/api/curation/sessions')
      .then((r) => r.json())
      .then((d) => setSessions(d.success ? d.sessions : []))
      .catch(() => setSessions([]));
  }, []);

  if (sessions === null) return <p className="text-sm text-[var(--ink-muted)]">Loading…</p>;
  if (sessions.length === 0) {
    return <p className="text-sm text-[var(--ink-muted)]">No listening sessions found yet.</p>;
  }

  return (
    <ul className="grid grid-cols-1 gap-2">
      {sessions.map((s) => {
        const date = new Date(s.startedAt);
        return (
          <li key={s.id} className="rounded-lg border border-[var(--line)] p-3">
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="text-sm">
                {DAYS[s.dayOfWeek]} {date.toLocaleDateString()} at {s.hourOfDay}:00
              </span>
              <span className="shrink-0 text-xs text-[var(--ink-muted)]">{s.trackCount} tracks</span>
            </div>
            <p className="mb-2 truncate text-xs text-[var(--ink-muted)]">
              {s.sampleTracks.map((t) => t.trackName).join(', ')}
            </p>
            <button
              type="button"
              onClick={() => onSeedFromSession(s.sampleTracks.map((t) => t.trackId))}
              className={BUTTON_QUIET}
            >
              Use as seeds
            </button>
          </li>
        );
      })}
    </ul>
  );
}
