'use client';

import { useSyncExternalStore } from 'react';

const QUERY = '(min-width: 1024px)'; // Tailwind's `lg`

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

/**
 * True at `lg` and up. False on the server and for the first client render,
 * so the narrow layout is what hydrates and the wide one swaps in after.
 */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false
  );
}
