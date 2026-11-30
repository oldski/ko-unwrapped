# Curate Page Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `/curate` around one library-plus-Spotify search, an always-visible shape line, a full-screen mobile picker and a tracklist that shows and fixes every transition.

**Architecture:** Pure logic (query words, transition rating, fix suggestions, note keying, shape wording, saved state) lives in small tested modules. Three API routes serve search and import. All page state moves out of `CurateClient` into one hook, `useCurateState`, which the new picker, shape and set components consume.

**Tech Stack:** Next 16 (app router), React 19, Tailwind 4, Drizzle on Postgres, vitest (node environment, pure modules only). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-30-curate-redesign-design.md`. Mockups: `.superpowers/brainstorm/56913-1796048837/content/curate-layout.html` and `set-view.html`. Read all three before starting a UI task.

## Global Constraints

- Colours come only from the tokens in `app/globals.css`: `--surface-base`, `--surface-panel`, `--surface-raised`, `--surface-signal`, `--line`, `--ink-primary`, `--ink-muted`, `--ink-signal`, `--ink-on-signal`. Transition ratings use the Tailwind tones already on the page: emerald-300 (clean), amber-300 (lift), red-300 (clash).
- Display type is `font-display` / `font-figure`. Everything else inherits JetBrains Mono. Section headings use `components/Interface/SectionRule`.
- Every `/api/curation` route starts with `getSession()` and returns `{ success: false, error: 'Unauthorized' }` with status 401 when there is none. Errors return `{ success: false, error: 'Internal error' }` with 500 and never leak `error.message`.
- Any client fetch that gets a 401 sets `window.location.href = '/api/auth/login'`.
- Touch targets are at least 40px. Every control has a visible `focus-visible` state.
- No animation that is not a response to a user action, and none under `prefers-reduced-motion`.
- No horizontal page scroll at 360px wide.
- No colour-only signals: every transition line states its rating in words.
- UI copy is sentence case and uses the exact strings in the spec.
- Unit tests live in `tests/curation/*.test.ts` and import through the `@/` alias. Run one file with `npx vitest run tests/curation/<name>.test.ts`. Type-check with `npx tsc --noEmit`. `npm run lint` is broken under Next 16; do not rely on it.
- UI tasks have no unit tests. They are verified in a browser at 390px and 1280px wide. Log in at `http://127.0.0.1:3000/curate` (Spotify rejects `localhost`).
- Commit messages are one imperative sentence in sentence case, like "Require the owner session on curate read routes", ending with the line `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

1. **Double-tapping add on a Spotify row** must start one import and produce one seed. Pinned in Task 7.
2. **Search responses arriving out of order** must never show results for an older query, in either group. Pinned in Task 8.
3. **A set with zero or one track** (after removals) must show no transition lines, no verdict, a disabled "Smooth the order", and must not crash. Pinned in Tasks 4, 5 and 11.
4. **Unreadable, old-version or over-quota `localStorage`** must leave the page working with empty state. Pinned in Tasks 6 and 7.
5. **A query of only spaces, or containing `%` or `_`** must show the browse views or match those characters literally, never every track. Pinned in Task 1.

---

## File Structure

```
lib/curation/search/queryWords.ts        split and escape a search query
lib/curation/search/trackHits.ts         one SQL helper returning TrackHit rows
lib/curation/importSpotifyTrack.ts       insert + enrich one Spotify track
lib/curation/agent/spotifySearch.ts      (modify) multi-result search, get by id
lib/curation/smoothTransitions.ts        (modify) export the cost function
lib/curation/mix/rateJoin.ts             rating, label and verdict for transitions
lib/curation/mix/suggestFixes.ts         ranked replacements and fixes
lib/curation/set/transitionNotes.ts      notes keyed by track pair
app/api/curation/tracks/route.ts         (modify) words, q+tags, ids, mix fields
app/api/curation/spotify-search/route.ts new
app/api/curation/tracks/import/route.ts  new
app/curate/types.ts                      (modify) TrackHit fields, SpotifyHit, Seed
app/curate/shapeSummary.ts               shape line wording
app/curate/savedState.ts                 localStorage read/write
app/curate/useCurateState.ts             all page state and actions
app/curate/useIsDesktop.ts               matchMedia('(min-width: 1024px)')
app/curate/ModalSurface.tsx              native <dialog>, full-screen or bottom sheet
app/curate/TrackPicker.tsx               search box, vibes, browse views, results
app/curate/TrackRow.tsx                  one result row with its add button
app/curate/ShapeSummary.tsx, ShapeEditor.tsx
app/curate/BuildControls.tsx             seeds, shape line, preset, build button
app/curate/SetView.tsx                   header, energy strip, list
app/curate/SetRow.tsx, JoinLine.tsx, FixPanel.tsx
app/curate/CurateClient.tsx              (rewrite) layout only
delete: SearchTab.tsx, VibesTab.tsx, ShapeTab.tsx, SeedTray.tsx, SetTimeline.tsx
keep:   SessionsTab.tsx (rendered inside the picker), PushDialog.tsx
```

---

### Task 0: Branch

- [ ] **Step 1:** `git checkout -b curate-redesign`
- [ ] **Step 2:** Commit the spec and this plan: `git add docs/superpowers && git commit -m "Add the curate redesign spec and plan"`

---

### Task 1: Library search that matches every word

**Files:**
- Create: `lib/curation/search/queryWords.ts`, `lib/curation/search/trackHits.ts`
- Modify: `app/api/curation/tracks/route.ts`, `app/curate/types.ts`
- Test: `tests/curation/queryWords.test.ts`

**Interfaces:**
- Produces:
  - `splitQueryWords(q: string): string[]` returns ILIKE patterns, one per word.
  - `fetchTrackHits(where: SQL | null, orderBy: SQL, limit: number): Promise<TrackHit[]>`
  - `TrackHit` gains `bpm: number | null; camelotKey: string | null; tags: string[]`
  - `GET /api/curation/tracks` accepts `q`, `tags`, `shelf`, `ids` (comma-separated track ids).

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { splitQueryWords } from '@/lib/curation/search/queryWords';

describe('splitQueryWords', () => {
  it('makes one pattern per word', () => {
    expect(splitQueryWords('radiohead creep')).toEqual(['%radiohead%', '%creep%']);
  });
  it('collapses whitespace and returns nothing for blanks', () => {
    expect(splitQueryWords('  four   tet ')).toEqual(['%four%', '%tet%']);
    expect(splitQueryWords('   ')).toEqual([]);
  });
  it('escapes ILIKE wildcards so they match literally', () => {
    expect(splitQueryWords('100% a_b')).toEqual(['%100\\%%', '%a\\_b%']);
    expect(splitQueryWords('back\\slash')).toEqual(['%back\\\\slash%']);
  });
  it('keeps at most 6 words', () => {
    expect(splitQueryWords('a b c d e f g h')).toHaveLength(6);
  });
});
```

- [ ] **Step 2:** Run `npx vitest run tests/curation/queryWords.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `splitQueryWords` in `lib/curation/search/queryWords.ts`.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Add the three fields to `TrackHit` in `app/curate/types.ts`. Fix the minimal-hit literal in `CurateClient.tsx` (`bpm: null, camelotKey: null, tags: []`) so `npx tsc --noEmit` passes.
- [ ] **Step 6:** Implement `fetchTrackHits` in `lib/curation/search/trackHits.ts`. Move `BASE_SELECT` and the row mapping out of the route into it. Add `t.bpm`, `t.camelot_key as "camelotKey"`, and tags as a correlated subquery: up to 3 tags from `vibe_tags` for the track, ordered by tag. `where` is applied as `where t.id in (<subquery or list>)`-style filtering before `group by t.id`.
- [ ] **Step 7:** Rewrite `GET` in `app/api/curation/tracks/route.ts` on top of `fetchTrackHits`:
  - `ids` present: return exactly those tracks, no limit beyond 100 ids.
  - Otherwise build one filter from the parts that are present, all ANDed: each pattern from `splitQueryWords(q)` must match `t.track_name` or exist in the track's artist names (`ilike ... escape '\'`); `tags` keeps the existing "has all tags" subquery.
  - `q` of only whitespace counts as absent.
  - No `q`, `tags` or `ids`: the `shelf` behaviour as today.
  - Order by plays descending, limit 30, except `shelf=recent`.
- [ ] **Step 8:** `npx tsc --noEmit` passes. With `npm run dev` and a logged-in browser, open `/api/curation/tracks?q=<artist> <title>` for a track known to be in the library and confirm it is returned with `bpm`, `camelotKey` and `tags` keys. Open `?q=%25` and confirm it does not return 30 arbitrary tracks.
- [ ] **Step 9:** Commit: "Match every search word against track or artist".

---

### Task 2: Spotify search route

**Files:**
- Modify: `lib/curation/agent/spotifySearch.ts`, `app/curate/types.ts`
- Create: `app/api/curation/spotify-search/route.ts`

**Interfaces:**
- Consumes: `fetchTrackHits` (Task 1).
- Produces:
  - `searchTracks(q: string, limit: number): Promise<SpotifyTrackHit[]>` in `spotifySearch.ts`. `SpotifyTrackHit` gains `artists: { spotifyArtistId: string; name: string }[]`.
  - `getSpotifyTrack(spotifyTrackId: string): Promise<SpotifyTrackHit | null>` (null on 404).
  - `SpotifyHit` in `app/curate/types.ts`: `{ spotifyTrackId: string; trackName: string; artistNames: string[]; durationMs: number; albumImageUrl: string | null }`
  - `GET /api/curation/spotify-search?q=` returns `{ success: true, library: TrackHit[], spotify: SpotifyHit[] }`.

- [ ] **Step 1:** Refactor the private `search` in `spotifySearch.ts` into a shared mapper plus `searchTracks` (`/v1/search?type=track&limit=<limit>`) and `getSpotifyTrack` (`/v1/tracks/<id>`). `searchTrack` keeps its behaviour by calling `searchTracks(q, 1)`.
- [ ] **Step 2:** Run `npx vitest run` to confirm nothing that imports `spotifySearch` broke.
- [ ] **Step 3:** Write the route. `q` shorter than 2 characters after trimming returns empty arrays. Call `searchTracks(q, 10)`. Look up which returned Spotify ids already exist in `tracks`. Those go through `fetchTrackHits` into `library`, the rest map to `spotify`, both in Spotify's result order. A Spotify failure returns 502 `{ success: false, error: 'Spotify search failed' }`.
- [ ] **Step 4:** `npx tsc --noEmit` passes. In the logged-in browser open `/api/curation/spotify-search?q=<an artist in the library>` and confirm tracks already owned appear under `library` and not under `spotify`.
- [ ] **Step 5:** Commit: "Add a Spotify search route that folds owned tracks into the library".

---

### Task 3: Import a Spotify track

**Files:**
- Create: `lib/curation/importSpotifyTrack.ts`, `app/api/curation/tracks/import/route.ts`

**Interfaces:**
- Consumes: `getSpotifyTrack` (Task 2), `fetchTrackHits` (Task 1), `tagTrackIds`, `enrichArtistGenres`, `lookupMix`.
- Produces:
  - `importSpotifyTrack(spotifyTrackId: string): Promise<string | null>` returns the `tracks.id`, or null when Spotify has no such track.
  - `POST /api/curation/tracks/import` body `{ spotifyTrackId: string }` returns `{ success: true, track: TrackHit }`, 400 on a bad body, 404 when the track does not exist on Spotify.

- [ ] **Step 1:** Implement `importSpotifyTrack`:
  1. If a `tracks` row with that `spotify_track_id` exists, return its id and do nothing else.
  2. `getSpotifyTrack`; null returns null.
  3. Insert the track with `onConflictDoNothing`; on a lost race, select and return the existing id.
  4. Upsert every artist and its `track_artists` row (all artists, not only the first).
  5. Run three enrichment steps, each in its own `try/catch` that swallows the error: `tagTrackIds([id])`; `enrichArtistGenres()`; `lookupMix(firstArtistName, trackName)` then update `bpm`, `camelotKey`, `mixSource`, and set `mixCheckedAt` to now.
- [ ] **Step 2:** Write the route with `export const maxDuration = 60`. Validate the body, call `importSpotifyTrack`, then return the row from `fetchTrackHits` for that id.
- [ ] **Step 3:** `npx tsc --noEmit` passes. The end-to-end check happens in Task 8, Step 6.
- [ ] **Step 4:** Commit: "Import a Spotify track with tags, genres and mix data".

---

### Task 4: Rate a transition

**Files:**
- Create: `lib/curation/mix/rateJoin.ts`
- Test: `tests/curation/rateJoin.test.ts`

**Interfaces:**
- Consumes: `harmonicCompat`, `MixInfo`.
- Produces:

```ts
export type JoinRating = 'clean' | 'lift' | 'clash' | 'unknown';
export interface JoinResult { rating: JoinRating; keyRelation: MixCompat['keyRelation']; bpmDelta: number | null }
export const RATING_RANK: Record<JoinRating, number>; // clean 0, lift 1, unknown 2, clash 3
export function rateJoin(a: MixInfo, b: MixInfo): JoinResult;
export function joinLabel(a: MixInfo & { trackName: string }, b: MixInfo & { trackName: string }, r: JoinResult): string;
export function summarizeJoins(ratings: JoinRating[]): string;
```

Rules: key rating is clean for `same`/`adjacent`, lift for `energy-boost`, clash for `clash`. Tempo rating on `Math.abs(bpmDelta)`: 3 or less clean, over 3 up to 6 lift, over 6 clash. The result is the worse of whichever ratings exist; `unknown` only when neither exists.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { rateJoin, joinLabel, summarizeJoins } from '@/lib/curation/mix/rateJoin';

const m = (bpm: number | null, camelotKey: string | null, trackName = 'T') => ({ bpm, camelotKey, trackName });

describe('rateJoin', () => {
  it('rates by key', () => {
    expect(rateJoin(m(118, '8A'), m(118, '8A')).rating).toBe('clean');
    expect(rateJoin(m(118, '8A'), m(120, '9A')).rating).toBe('clean');
    expect(rateJoin(m(131, '3B'), m(132, '3A')).rating).toBe('lift');
    expect(rateJoin(m(120, '9A'), m(121, '3B')).rating).toBe('clash');
  });
  it('rates by tempo at the 3% and 6% lines', () => {
    // values sit clear of the lines to stay out of floating-point trouble
    expect(rateJoin(m(100, '8A'), m(102.9, '8A')).rating).toBe('clean');
    expect(rateJoin(m(100, '8A'), m(103.5, '8A')).rating).toBe('lift');
    expect(rateJoin(m(100, '8A'), m(105.9, '8A')).rating).toBe('lift');
    expect(rateJoin(m(100, '8A'), m(106.5, '8A')).rating).toBe('clash');
    expect(rateJoin(m(100, '8A'), m(97.1, '8A')).rating).toBe('clean');
  });
  it('treats double and half time as the same tempo', () => {
    expect(rateJoin(m(70, '8A'), m(140, '8A')).rating).toBe('clean');
  });
  it('lets the one known signal decide', () => {
    expect(rateJoin(m(120, null), m(125, null)).rating).toBe('lift');
    expect(rateJoin(m(null, '8A'), m(null, '9A')).rating).toBe('clean');
  });
  it('is unknown when nothing can be compared', () => {
    expect(rateJoin(m(null, null), m(120, '8A')).rating).toBe('unknown');
    expect(rateJoin(m(120, null), m(null, '8A')).rating).toBe('unknown');
  });
});

describe('joinLabel', () => {
  const label = (a: ReturnType<typeof m>, b: ReturnType<typeof m>) => joinLabel(a, b, rateJoin(a, b));
  it('words each case', () => {
    expect(label(m(118, '8A'), m(118.5, '8A'))).toBe('Same key, tempo +0.4%');
    expect(label(m(118, '8A'), m(120, '9A'))).toBe('8A to 9A, tempo +1.7%');
    expect(label(m(131, '3B'), m(132, '3A'))).toBe('3B to 3A, a lift in energy, tempo +0.8%');
    expect(label(m(120, '9A'), m(131, '3B'))).toBe('9A to 3B clashes, tempo +9.2%');
    expect(label(m(120, null), m(117, null))).toBe('Tempo -2.5%');
    expect(label(m(null, '8A'), m(null, '9A'))).toBe('8A to 9A');
  });
  it('names the track with no data', () => {
    expect(label(m(120, '8A', 'Baby'), m(null, null, 'Sunset Lover'))).toBe('No tempo or key for Sunset Lover');
    expect(label(m(null, null, 'Baby'), m(120, '8A', 'Kerala'))).toBe('No tempo or key for Baby');
    expect(label(m(120, null, 'A'), m(null, '8A', 'B'))).toBe('Not enough tempo and key data to judge');
  });
});

describe('summarizeJoins', () => {
  it('counts in a fixed order and leaves out zeros', () => {
    expect(summarizeJoins(['clean', 'clash', 'clean', 'unknown', 'lift'])).toBe("2 clean, 1 lift, 1 clash, 1 can't be judged");
    expect(summarizeJoins(['clean'])).toBe('1 clean');
    expect(summarizeJoins([])).toBe('');
  });
});
```

- [ ] **Step 2:** Run `npx vitest run tests/curation/rateJoin.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement the three functions and `RATING_RANK`. Tempo is printed with a sign and one decimal.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit: "Rate and label transitions by key and tempo".

---

### Task 5: Suggest fixes and swaps

**Files:**
- Modify: `lib/curation/smoothTransitions.ts` (export `cost` as `transitionCost`, no behaviour change)
- Create: `lib/curation/mix/suggestFixes.ts`
- Test: `tests/curation/suggestFixes.test.ts`

**Interfaces:**
- Consumes: `rateJoin`, `RATING_RANK`, `JoinRating` (Task 4), `transitionCost`.
- Produces:

```ts
type Mixable = { trackId: string; energy: number; bpm: number | null; camelotKey: string | null };
export type FixMode = 'replace-incoming' | 'replace-outgoing' | 'insert-between';
export interface Suggestion<T> { track: T; into: JoinRating | null; outOf: JoinRating | null; result: JoinRating }

/** Every spare not already in the set, best first. `prev`/`next` are the neighbours the track would sit between. */
export function rankReplacements<T extends Mixable>(prev: T | null, next: T | null, spares: T[], setIds: Set<string>): Suggestion<T>[];

/** Fixes for the join between set[joinIndex] and set[joinIndex + 1]. Only clean or lift results. */
export function suggestFixes<T extends Mixable>(set: T[], joinIndex: number, mode: FixMode, spares: T[], limit?: number): Suggestion<T>[];

/** Replacements for set[index], for the row's Swap action. Not filtered by result. */
export function suggestSwaps<T extends Mixable>(set: T[], index: number, spares: T[], limit?: number): Suggestion<T>[];
```

Rules: `into` is the rating from `prev` to the candidate, `outOf` from the candidate to `next`; either is null when that neighbour is null. `result` is whichever of the two has the higher `RATING_RANK`. Sort by `RATING_RANK[result]`, then by `transitionCost` summed over the sides that exist. `limit` defaults to 5. Neighbours by mode, for join `i`: replace-incoming uses `set[i]` and `set[i + 2]`; replace-outgoing uses `set[i - 1]` and `set[i + 1]`; insert-between uses `set[i]` and `set[i + 1]`.

The spec says Swap "uses the same ranking". It does not get the clean-or-lift filter, because a Swap list that is usually empty would be useless; each row shows its ratings so a weak option is visible as one.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { suggestFixes, suggestSwaps } from '@/lib/curation/mix/suggestFixes';

const t = (trackId: string, bpm: number | null, camelotKey: string | null, energy = 0.5) => ({ trackId, bpm, camelotKey, energy });
const set = [t('a', 118, '8A'), t('b', 120, '9A'), t('c', 122, '11A'), t('d', 123, '11A')];
// join 1 (b 9A -> c 11A) clashes on key

describe('suggestFixes', () => {
  it('insert-between judges both new joins and drops anything not clean or lift', () => {
    // bridge: 9A->10A clean, 10A->11A clean. half: 9A->9A clean, 9A->11A clash.
    const spares = [t('half', 121, '9A'), t('nodata', null, null), t('bridge', 121, '10A')];
    const out = suggestFixes(set, 1, 'insert-between', spares);
    expect(out.map((s) => s.track.trackId)).toEqual(['bridge']);
    expect(out[0]).toMatchObject({ into: 'clean', outOf: 'clean', result: 'clean' });
  });
  it('replace-incoming judges against the track after it', () => {
    // x: 9A->10A clean, 10A->11A clean. y: 9A->9A clean, 9A->11A clash.
    const out = suggestFixes(set, 1, 'replace-incoming', [t('y', 121, '9A'), t('x', 121, '10A')]);
    expect(out.map((s) => s.track.trackId)).toEqual(['x']);
  });
  it('replace-outgoing judges against the track before it', () => {
    // a 8A -> x 10A clashes
    expect(suggestFixes(set, 1, 'replace-outgoing', [t('x', 121, '10A')])).toEqual([]);
  });
  it('puts clean results before lift results', () => {
    // replacing d (last): 11A->11A is clean, 11A->11B is a lift
    const out = suggestFixes(set, 2, 'replace-incoming', [t('lift', 122, '11B'), t('clean', 122, '11A')]);
    expect(out.map((s) => s.track.trackId)).toEqual(['clean', 'lift']);
    expect(out[0]).toMatchObject({ into: 'clean', outOf: null, result: 'clean' });
    expect(out[1]).toMatchObject({ into: 'lift', outOf: null, result: 'lift' });
  });
  it('never offers a track already in the set', () => {
    expect(suggestFixes(set, 2, 'replace-incoming', [set[0], set[2]])).toEqual([]);
  });
  it('returns nothing when the join does not exist', () => {
    expect(suggestFixes([set[0]], 0, 'insert-between', [t('x', 118, '8A')])).toEqual([]);
    expect(suggestFixes([], 0, 'insert-between', [t('x', 118, '8A')])).toEqual([]);
    expect(suggestFixes(set, 3, 'insert-between', [t('x', 118, '8A')])).toEqual([]);
  });
  it('returns at most 5 by default', () => {
    const many = Array.from({ length: 9 }, (_, i) => t(`s${i}`, 121, '10A'));
    expect(suggestFixes(set, 1, 'insert-between', many)).toHaveLength(5);
  });
});

describe('suggestSwaps', () => {
  it('ranks every spare without filtering: clean, then unjudged, then clash', () => {
    // replacing d (last): only the join from c (122, 11A) counts
    const out = suggestSwaps(set, 3, [t('nodata', null, null), t('bad', 122, '4B'), t('good', 122, '11A')]);
    expect(out.map((s) => s.track.trackId)).toEqual(['good', 'nodata', 'bad']);
    expect(out[1]).toMatchObject({ into: 'unknown', outOf: null, result: 'unknown' });
  });
  it('returns nothing for an index outside the set', () => {
    expect(suggestSwaps(set, 9, [t('x', 119, '8A')])).toEqual([]);
  });
});
```

- [ ] **Step 2:** Run `npx vitest run tests/curation/suggestFixes.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Export `transitionCost` from `smoothTransitions.ts`, then implement the three functions.
- [ ] **Step 4:** Run `npx vitest run tests/curation`. Expected: PASS, including the existing `smoothTransitions` tests.
- [ ] **Step 5:** Commit: "Suggest fixes and swaps ranked by the transitions they create".

---

### Task 6: Notes by pair, shape wording, saved state

**Files:**
- Create: `lib/curation/set/transitionNotes.ts`, `app/curate/shapeSummary.ts`, `app/curate/savedState.ts`
- Modify: `app/curate/types.ts` (add `Seed`)
- Test: `tests/curation/transitionNotes.test.ts`, `tests/curation/shapeSummary.test.ts`, `tests/curation/savedState.test.ts`

**Interfaces:**
- Produces:

```ts
// transitionNotes.ts
export function pairKey(fromId: string, toId: string): string; // `${fromId}>${toId}`
export function keyNotesByPair(orderedIds: string[], transitions: { fromIndex: number; note: string }[]): Record<string, string>;

// shapeSummary.ts
export function shapeSummary(f: Filters): string;

// types.ts
export interface Seed extends TrackHit { pending?: boolean }

// savedState.ts
export const SAVED_STATE_KEY = 'curate:v1';
export interface SavedState {
  version: 1; seeds: TrackHit[]; filters: Filters; preset: Preset;
  set: SetTrack[]; alternates: SetTrack[]; excluded: string[];
  notes: Record<string, string>; narrative: string; title: string; edited: boolean;
}
export function parseSavedState(raw: string | null): SavedState | null;
export function readSavedState(): SavedState | null;            // guarded localStorage read
export function writeSavedState(s: Omit<SavedState, 'version'>): void; // guarded, never throws
export function clearSavedState(): void;
```

- [ ] **Step 1: Write the failing tests**

```ts
// transitionNotes.test.ts
it('keys each note by the pair it was written for', () => {
  expect(keyNotesByPair(['a', 'b', 'c'], [{ fromIndex: 0, note: 'x' }, { fromIndex: 1, note: 'y' }]))
    .toEqual({ 'a>b': 'x', 'b>c': 'y' });
});
it('drops notes that point outside the set', () => {
  expect(keyNotesByPair(['a', 'b'], [{ fromIndex: 1, note: 'x' }, { fromIndex: -1, note: 'y' }])).toEqual({});
});

// shapeSummary.test.ts
const base = { durationMinMinutes: 45, durationMaxMinutes: 60, popularityMin: 0, popularityMax: 100, genreAllow: [], genreDeny: [] };
it('words the defaults', () => {
  expect(shapeSummary(base)).toBe('45 to 60 min, any popularity, all genres');
});
it('words a popularity range and genre limits', () => {
  expect(shapeSummary({ ...base, popularityMin: 20, popularityMax: 80 })).toBe('45 to 60 min, popularity 20 to 80, all genres');
  expect(shapeSummary({ ...base, genreAllow: ['downtempo', 'dub'] })).toBe('45 to 60 min, any popularity, only downtempo, dub');
  expect(shapeSummary({ ...base, genreDeny: ['trip hop'] })).toBe('45 to 60 min, any popularity, no trip hop');
  expect(shapeSummary({ ...base, genreAllow: ['dub'], genreDeny: ['trip hop'] })).toBe('45 to 60 min, any popularity, only dub, no trip hop');
});

// savedState.test.ts
it('returns null for missing, broken or old data', () => {
  expect(parseSavedState(null)).toBeNull();
  expect(parseSavedState('{not json')).toBeNull();
  expect(parseSavedState(JSON.stringify({ version: 0, seeds: [], set: [] }))).toBeNull();
  expect(parseSavedState(JSON.stringify({ version: 1, seeds: 'x', set: [] }))).toBeNull();
  expect(parseSavedState('"a string"')).toBeNull();
});
it('fills defaults for missing optional fields', () => {
  const s = parseSavedState(JSON.stringify({ version: 1, seeds: [], set: [] }))!;
  expect(s.filters).toEqual(DEFAULT_FILTERS);
  expect(s.preset).toBe('balanced');
  expect(s).toMatchObject({ alternates: [], excluded: [], notes: {}, narrative: '', title: '', edited: false });
});
it('never throws when storage is unavailable', () => {
  // tests run in node: there is no localStorage at all
  expect(readSavedState()).toBeNull();
  expect(() => writeSavedState({ seeds: [], filters: DEFAULT_FILTERS, preset: 'balanced', set: [], alternates: [], excluded: [], notes: {}, narrative: '', title: '', edited: false })).not.toThrow();
  expect(() => clearSavedState()).not.toThrow();
});
```

- [ ] **Step 2:** Run `npx vitest run tests/curation/transitionNotes.test.ts tests/curation/shapeSummary.test.ts tests/curation/savedState.test.ts`. Expected: FAIL, modules not found.
- [ ] **Step 3:** Implement all three modules. `writeSavedState` catches quota errors as well as a missing `localStorage`.
- [ ] **Step 4:** Run the three tests. Expected: PASS.
- [ ] **Step 5:** Commit: "Add transition notes by pair, shape wording and saved state".

---

### Task 7: One hook for the page's state

**Files:**
- Create: `app/curate/useCurateState.ts`
- Modify: `app/curate/CurateClient.tsx` (use the hook; the old child components keep rendering for now)

**Interfaces:**
- Consumes: Tasks 1 to 6.
- Produces `useCurateState(): CurateState`:

```ts
export interface CurateState {
  // seeds
  seeds: Seed[];
  seedKeys: Set<string>;                 // trackIds, plus `spotify:<id>` for pending and imported Spotify picks
  pendingCount: number;
  failedImports: Set<string>;            // spotifyTrackIds whose last import failed
  addSeed(t: TrackHit): void;
  addSpotifySeed(h: SpotifyHit): Promise<void>;
  addSeedsByIds(trackIds: string[]): Promise<void>;   // GET /api/curation/tracks?ids=
  removeSeed(key: string): void;         // accepts a trackId or a `spotify:<id>` key
  // build settings
  filters: Filters; setFilters(f: Filters): void;
  preset: Preset; setPreset(p: Preset): void;
  // the set
  set: SetTrack[]; alternates: SetTrack[];
  notes: Record<string, string>; narrative: string; title: string;
  edited: boolean;                       // changed by hand since the last build
  generating: boolean; progressStage: string | null;
  error: string | null; fallbackNotice: string | null; dismissFallbackNotice(): void;
  build(): Promise<void>;
  move(from: number, to: number): void;
  remove(index: number): void;
  replace(index: number, track: SetTrack): void;
  insertAt(index: number, track: SetTrack): void;
  smooth(): void; canSmooth: boolean;
  undo: { label: string; run(): void } | null;
  startOver(): void;
}
```

Behaviour the signatures do not settle:

- **Spotify seeds.** `addSpotifySeed` immediately adds a seed with `trackId: 'spotify:<id>'`, `pending: true`, and the hit's name, artists and art. It then POSTs to `/api/curation/tracks/import`. On success the placeholder is replaced by the returned `TrackHit` and `spotify:<id>` stays in `seedKeys`. On failure the placeholder is removed and the id is added to `failedImports`. A call for an id that is already pending or already a seed does nothing (Review Focus 1). Starting a new attempt clears that id from `failedImports`.
- **Build.** Same request as `generate` today. It refuses to run while `pendingCount > 0`. On success: `notes = keyNotesByPair(data.tracks.map(t => t.trackId), data.transitions ?? [])` computed on the order the route returned, then `set = smoothTransitions(tracks)`, `edited = false`, `undo = null`.
- **Edits.** `move`, `remove`, `replace` and `insertAt` set `edited = true`. `move` clamps out-of-range targets and ignores `from === to`.
- **Remove** adds the track to the excluded list. Its undo (`label: 'Removed <trackName>.'`) puts the track back at its index and lifts the exclusion.
- **Smooth** sets the set to `smoothTransitions(set)`. `canSmooth` is false when that order equals the current one or the set has 3 or fewer tracks. Its undo (`label: 'Order smoothed.'`) restores the previous order.
- **Undo** is cleared by any later change to the set.
- **Persistence.** After mount, `readSavedState()` hydrates everything (never during render, to avoid a hydration mismatch). Every later change calls `writeSavedState`, leaving out pending seeds. `startOver` resets all state to defaults and calls `clearSavedState()`.
- `smoothed`, `baseOrder` and `toggleSmoothed` are gone.

- [ ] **Step 1:** Write the hook.
- [ ] **Step 2:** Make `CurateClient` use it, passing the old components what they need (`SeedTray`, `SearchTab`, `VibesTab`, `SessionsTab` via `addSeedsByIds`, `ShapeTab`, `SetTimeline`). In `SetTimeline`, drop the smoothing checkbox and the `smoothed`/`onToggleSmoothed` props, and read the transition note from `notes[pairKey(prev.trackId, cur.trackId)]`.
- [ ] **Step 3:** `npx tsc --noEmit` and `npx vitest run` pass.
- [ ] **Step 4: Verify in the browser** at 1280px:
  - Add seeds, build, reload: seeds and set are still there.
  - Seed from a session: seeds show real track names and art, never "From session".
  - In devtools set `localStorage['curate:v1'] = '{broken'` and reload: the page loads empty with no error (Review Focus 4).
- [ ] **Step 5:** Commit: "Move curate state into one hook and keep it across reloads".

---

### Task 8: The track picker

**Files:**
- Create: `app/curate/TrackPicker.tsx`, `app/curate/TrackRow.tsx`
- Modify: `app/curate/CurateClient.tsx`, `app/curate/SessionsTab.tsx` (takes `onSeedFromSession`, unchanged otherwise)
- Delete: `app/curate/SearchTab.tsx`, `app/curate/VibesTab.tsx`

**Interfaces:**
- Consumes: `CurateState` (`seedKeys`, `failedImports`, `addSeed`, `addSpotifySeed`, `addSeedsByIds`, `removeSeed`, `seeds`), `GET /api/curation/tracks`, `GET /api/curation/spotify-search`, `GET /api/curation/vibes`, `GET /api/curation/sessions`.
- Produces: `<TrackPicker state={CurateState} autoFocus?: boolean />`. It renders no outer card and no footer, so Task 9 can place it inline or inside a dialog.

Behaviour, top to bottom (see `curate-layout.html`):

1. **Search box**, full width, placeholder "Search tracks and artists", with a clear button when it has text.
2. **Vibe row**: one removable chip per selected vibe, then "+ Vibe". "+ Vibe" opens the tag list (name and count, from `/api/curation/vibes`) in place, in a scrolling area no taller than 160px. Selecting a tag adds its chip.
3. **Body**, by state:
   - Empty box and no vibes: three browse views chosen by a row of buttons, "Most played", "Recent", "Sessions". The first two list `?shelf=`. Sessions renders `SessionsTab`. The chosen view is remembered while the picker stays mounted.
   - Otherwise: a group headed "In your library" with its count, then a group headed "On Spotify" with the note "not in your library yet".
4. **Library group**: `?q=&tags=` debounced 250ms. Merge in the `library` rows from the Spotify response, without duplicates, after the direct matches. Empty: "Nothing in your library matches."
5. **Spotify group**: only when the box has 2 or more characters; debounced 350ms; loads independently with its own "Searching Spotify…" line. With any vibe selected, the group is replaced by "Vibe filters only cover your library." On failure: "Spotify search didn't respond. Library results are unaffected."
6. **Stale responses**: each fetch has its own `AbortController`, aborted when the query or vibes change. A response is applied only if its query still equals the current one (Review Focus 2).

`TrackRow` props: `{ art, title, subtitle, bpm?, camelotKey?, status: 'add' | 'pending' | 'added', error?: string, onToggle(): void }`.

- Subtitle is "Artist, 41 plays" for library rows and "Artist" for Spotify rows.
- Tempo and key sit right-aligned ("118 bpm" over "8A"); show "—" for a missing one, and nothing at all for Spotify rows.
- The add button is 40px square, always visible, with `aria-label` "Add <title>" / "Remove <title>" and `aria-pressed`. It shows "+", a spinner, or "✓".
- The row itself is not a button.
- For a Spotify row, status is `pending` while its seed is pending, `added` once `seedKeys` has `spotify:<id>`, and `error` is "Couldn't add that track. Try again." while its id is in `failedImports`.

- [ ] **Step 1:** Build `TrackRow`.
- [ ] **Step 2:** Build `TrackPicker`.
- [ ] **Step 3:** In `CurateClient`, replace the four source buttons and the Search and Vibes panels with `<TrackPicker>` inside the existing bordered panel. Keep the Shape panel reachable for now through a temporary "Shape" button; Task 10 removes it. Delete `SearchTab.tsx` and `VibesTab.tsx`.
- [ ] **Step 4:** `npx tsc --noEmit` passes.
- [ ] **Step 5: Verify in the browser** at 1280px and 390px:
  - "artist title" typed together finds the track.
  - Both groups appear; a track you own never appears under "On Spotify".
  - Add a vibe: the Spotify group becomes the vibe line and the library narrows.
  - Type quickly, then delete to one character: no Spotify results from the longer query remain.
  - With the network throttled to Slow 3G, type "ab" then quickly "abcdef": only "abcdef" results are ever shown.
- [ ] **Step 6: Verify import end to end.** Add a track from "On Spotify". The button spins, then ticks, the seed appears in the tray, and the Network tab shows exactly one `import` request even when the button is double-clicked (Review Focus 1). Search the same track again: it is now under "In your library" with tags. Build a set with it as the only seed and confirm the build succeeds.
- [ ] **Step 7:** Commit: "Replace the search and vibes tabs with one track picker".

---

### Task 9: Layout, the mobile picker and the build bar

**Files:**
- Create: `app/curate/ModalSurface.tsx`, `app/curate/useIsDesktop.ts`, `app/curate/BuildControls.tsx`
- Modify: `app/curate/CurateClient.tsx`
- Delete: `app/curate/SeedTray.tsx`

**Interfaces:**
- Consumes: `TrackPicker`, `CurateState`.
- Produces:
  - `useIsDesktop(): boolean` — `matchMedia('(min-width: 1024px)')`, false until mounted.
  - `<ModalSurface open onClose label variant="full" | "sheet">` — a native `<dialog>` opened with `showModal()`, which supplies the focus trap, Escape and focus return. `full` fills the viewport; `sheet` is anchored to the bottom with a dimmed backdrop and closes on a backdrop click. While open, `document.body` has `overflow: hidden`. Children own their own header and footer.
  - `<BuildControls state shapeSlot={ReactNode} showBuildButton: boolean />` — seed chips, then `shapeSlot`, then Familiar / Balanced / Adventurous, then (when `showBuildButton`) the build button.
  - `buildLabel(state): string`, exported from `BuildControls.tsx`.

Behaviour:

- **Seed chips** as today (art, name, ✕, whole chip removes). A pending seed shows "Analysing" in place of the ✕ and cannot be removed until it settles. No seeds: "Nothing yet. Add tracks to anchor the set."
- **Build label**, in order of precedence: `progressStage` while generating; "Analysing 1 new track…" / "Analysing N new tracks…" while `pendingCount > 0`; "Rebuild the set" when a set exists; otherwise "Build the set". The button is disabled while generating, while anything is pending, or with no seeds.
- **Rebuild confirmation.** When `state.edited` is true, pressing the button first shows, in a `sheet`, "Rebuild replaces this set, including your changes." with "Rebuild" and "Keep this set". An untouched set rebuilds straight away.
- **Desktop (`useIsDesktop()` true):** the two columns as now. Left: the set, then `BuildControls` with its button. Right: "Add tracks" `SectionRule`, then the picker in its bordered panel.
- **Mobile:** one column.
  - No set yet: seeds, an "Add tracks" button, shape, the three-way choice, then the set's empty message.
  - A set exists: the set first, then the same controls.
  - The build button is not inline. It sits in a bar fixed to the bottom of the viewport (`surface-panel`, top border, safe-area padding). The page has bottom padding so the footer is not hidden behind it.
- **Mobile picker.** "Add tracks" opens `ModalSurface variant="full"` containing: a header ("Add tracks" and a ✕), `<TrackPicker autoFocus>` in the scrolling middle, and a footer bar with a 30px thumbnail per seed (tap to remove, `aria-label` "Remove <name>"; the row scrolls sideways), "3 picked", and "Done". ✕, Done and Escape all close it.
- **Header.** Add a "Start over" text button beside the title. It asks once, in a `sheet`: "Clear the seeds, the set and the shape?" with "Start over" and "Keep everything", then calls `state.startOver()`. Hide it when there are no seeds and no set.

- [ ] **Step 1:** Build `useIsDesktop` and `ModalSurface`.
- [ ] **Step 2:** Build `BuildControls` (pass the existing temporary Shape button as `shapeSlot` for now) and delete `SeedTray.tsx`.
- [ ] **Step 3:** Rewrite `CurateClient`'s layout for both widths.
- [ ] **Step 4:** `npx tsc --noEmit` passes.
- [ ] **Step 5: Verify in the browser.**
  - 390px: "Add tracks" opens full screen with the keyboard focus in the search box; adding rows fills the bottom strip and the count; tapping a thumbnail removes it; Done returns to the page with the seeds listed; the page behind did not scroll.
  - 390px: the Build bar stays pinned while scrolling and never covers the last line of the page.
  - 360px: no horizontal scroll on the page or in the picker.
  - 1280px: no dialog; the picker is inline.
  - Tab through the open dialog: focus stays inside it and returns to "Add tracks" on close.
  - Build, move a track, press "Rebuild the set": the confirmation appears. Build again without editing: it does not.
- [ ] **Step 6:** Commit: "Add the full-screen mobile picker and pinned build bar".

---

### Task 10: Shape as its own component

**Files:**
- Create: `app/curate/ShapeSummary.tsx`, `app/curate/ShapeEditor.tsx`
- Modify: `app/curate/CurateClient.tsx`
- Delete: `app/curate/ShapeTab.tsx`

**Interfaces:**
- Consumes: `shapeSummary` (Task 6), `ModalSurface`, `useIsDesktop` (Task 9), `state.filters`, `state.setFilters`.
- Produces: `<ShapeSummary filters onChange />`, passed as `BuildControls`' `shapeSlot`.

Behaviour:

- **Summary:** one bordered line: the muted word "Shape", the `shapeSummary(filters)` text, and a "Change" button. The text wraps on narrow screens; it is never truncated.
- **Editor:** on desktop it opens directly under the line, pushing content down. On mobile it opens in a `sheet` titled "Shape the set". Both end with a "Done" button.
- **Fields**, each with a visible label: "Shortest, minutes" (10 to 240), "Longest, minutes" (10 to 240), "Least popular, 0 to 100", "Most popular", "Only these genres", "Never these genres".
- **Genre fields** are chip inputs: Enter or a comma turns the typed text into a lowercase, trimmed chip; duplicates and blanks are ignored; each chip has a ✕ with `aria-label` "Remove <genre>"; Backspace in an empty input removes the last chip. Placeholder "Type a genre".
- **Changes apply immediately** through `onChange`. On blur of a number field, clamp it to its range and, if the minimum is above the maximum, raise the maximum to the minimum.

- [ ] **Step 1:** Build `ShapeEditor`, then `ShapeSummary`.
- [ ] **Step 2:** Pass `<ShapeSummary>` as `shapeSlot`, remove the temporary Shape button, delete `ShapeTab.tsx`.
- [ ] **Step 3:** `npx tsc --noEmit` passes.
- [ ] **Step 4: Verify in the browser** at 390px and 1280px: the line reads "45 to 60 min, any popularity, all genres" on a fresh page; adding "trip hop" to "Never these genres" changes it to end "no trip hop" without pressing Done; setting Shortest to 90 with Longest at 60 leaves both at 90 after blur; the values survive a reload; a build's request body carries the edited values.
- [ ] **Step 5:** Commit: "Make shape an always-visible line with its own editor".

---

### Task 11: The transition-first set view

**Files:**
- Create: `app/curate/SetView.tsx`, `app/curate/SetRow.tsx`, `app/curate/JoinLine.tsx`, `app/curate/FixPanel.tsx`
- Modify: `app/curate/CurateClient.tsx`
- Delete: `app/curate/SetTimeline.tsx`

**Interfaces:**
- Consumes: `CurateState`; `rateJoin`, `joinLabel`, `summarizeJoins` (Task 4); `suggestFixes`, `suggestSwaps`, `FixMode` (Task 5); `pairKey` (Task 6); `useSequentialRamp` from `@/hooks/useChartPalette`.
- Produces: `<SetView state onPush={() => void} />`.

Behaviour (see `set-view.html`):

- **Empty set:** "Pick a few tracks, then build. The set lands here as an energy arc you can reorder." Nothing else.
- **Header:** total minutes in `font-figure` with "over N tracks"; the narrative, if any, in muted italics; the verdict line from `summarizeJoins`, with each count in its rating's colour, omitted when there are no transitions; "Smooth the order" (disabled unless `state.canSmooth`) and "Push to Spotify".
- **Undo line:** when `state.undo` is set, a line under the header with its label and an "Undo" button.
- **Energy strip:** one bar per track, 44px tall container, height `25 + energy * 75` percent, colour from the ramp as today, no art, no "new" badge. Each bar is a button (`aria-label` "<n>. <track name>") that opens that row and scrolls it into view. The open row's bar has a signal outline. Caption: "Energy across the set. Taller is louder."
- **Rows:** number, 36px art, name, artist, then tempo over key ("118 bpm" / "8A", "—" when missing). A "seed" tag when `state.seedKeys` has the track's id; a "new" tag when `source === 'discovery'`. Tapping the row toggles it open; one row open at a time.
- **Open row:** the `placementNote` (fallback: `reasons.join('; ')`, then "Picked for sitting close to your seeds."), then "Move up", "Move down", "Swap", "Remove". Move buttons are disabled at the ends. After a move the same track stays open.
- **Swap** lists `suggestSwaps(set, index, alternates)`: name, artist, tempo and key, and the "in" and "out" ratings in words ("clean in", "can't be judged out"). Choosing one calls `state.replace`. None: "No spare tracks left. Rebuild the set."
- **Desktop drag:** a grip at the end of each row, shown only when `useIsDesktop()`, reorders with the HTML drag events the old timeline used, calling `state.move`.
- **Join line** between each pair, from `rateJoin` and `joinLabel`: a 2px left border in the rating's colour (dotted and `--line` for unknown), the label text, and for a clash a "Fix" button. If `state.notes[pairKey(a, b)]` exists, the line is a button that toggles the note open beneath it, prefixed "Director's note:".
- **Fix panel**, under the line: the heading "Fix the move from <A> into <B>", three choices "Replace <B>" (default), "Replace <A>", "Put a track between", then the `suggestFixes` results in the Swap row format. Choosing one calls `state.replace(joinIndex + 1, t)`, `state.replace(joinIndex, t)` or `state.insertAt(joinIndex + 1, t)` and closes the panel. No results: "No spare track mixes better here. Rebuild the set, or change the order."
- A set of one track shows its row, no join lines and no verdict (Review Focus 3).

- [ ] **Step 1:** Build `JoinLine` and `FixPanel`.
- [ ] **Step 2:** Build `SetRow`.
- [ ] **Step 3:** Build `SetView` and use it in `CurateClient` in place of `SetTimeline`. Delete `SetTimeline.tsx`. `PushDialog` keeps working from `onPush`.
- [ ] **Step 4:** `npx tsc --noEmit` and `npx vitest run` pass.
- [ ] **Step 5: Verify in the browser** at 390px and 1280px with a built set:
  - Every pair of rows has a line whose words match its colour; the verdict counts add up to tracks minus one.
  - On a touch-emulated 390px viewport, Move up and Move down reorder and the verdict updates.
  - A join with a director's note opens it; move one of its tracks away and the note is gone from the new pair.
  - Fix on a clash: choosing a suggestion changes the line to the promised rating. Where there are none, the "No spare track mixes better here" message shows.
  - Remove a track, press Undo: it returns to its place. Rebuild after a removal without undo: the removed track is not in the new set.
  - "Smooth the order" after manual moves reorders; Undo restores the manual order; the button is disabled straight after a build.
  - Remove tracks down to one, then zero: no errors in the console, no verdict line, "Smooth the order" disabled.
  - Push to Spotify still creates a playlist in the displayed order.
- [ ] **Step 6:** Commit: "Show the set as a tracklist with rated, fixable transitions".

---

### Task 12: Final pass against a production build

**Files:**
- Modify: whatever the checks below turn up.

- [ ] **Step 1:** `npx vitest run` and `npx tsc --noEmit` pass. `git grep -n "SearchTab\|VibesTab\|ShapeTab\|SeedTray\|SetTimeline\|toggleSmoothed\|baseOrder"` returns nothing outside `docs/`.
- [ ] **Step 2:** `npm run build && npm run start`, then at `http://127.0.0.1:3000/curate` walk the spec's manual check at 390px and 1280px: search inside and outside the library, import a Spotify track and build with it, reorder by buttons on touch, fix a clash, reload mid-session.
- [ ] **Step 3:** Quality floor, at both widths: tab through the whole page and both dialogs and confirm a visible focus ring on every control; measure the add, move, fix and chip-remove targets at 40px or more; turn on "Emulate CSS prefers-reduced-motion" and confirm nothing animates; at 360px confirm no horizontal scroll with a set of 15 tracks and long track names.
- [ ] **Step 4:** Read every string on the page against the spec's copy. Fix any all-caps labels, hover-only controls or middle-dot separators that crept in.
- [ ] **Step 5:** Commit any fixes: "Tighten the curate redesign after a production pass".
