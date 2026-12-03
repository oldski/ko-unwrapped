# Mixing-first sets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A built set is chosen so neighbouring tracks mix, Fix searches the whole library and never removes a track by surprise, and genres start from the picks.

**Architecture:** A pure chain builder picks and orders the set from every scored library track that has tempo and key; the LLM only names and annotates the finished order. Fix and swap ask a new route that scores the library and returns tracks that mix with both neighbours. Genres ride along on track search results and an auto-following allow-list.

**Tech Stack:** Next 16 app router, TypeScript, Drizzle + Postgres (live DB via `.env.local`), vitest (node, pure modules only, no test DB), Anthropic SDK.

**Spec:** `docs/superpowers/specs/2026-12-02-mix-first-build-design.md`

## Global Constraints

- `rateJoin`, its 3% / 6% tempo steps and the Camelot rules do not change.
- "Mixes" means `rateJoin(a, b).rating` is `clean` or `lift`. `unknown` is never treated as mixing.
- Every pick is in the built set exactly once.
- No track without both tempo and key is chosen by the build, except a pick.
- "Never these genres", the popularity range and the excluded list are never relaxed. "Only these genres" is relaxed before a clash is accepted, and each track from outside is labelled "outside your genres".
- Discovery share is "up to" 0 / 30% / 60%; it never costs a clash.
- A played track is `library`; a never-played track is `discovery` ("new"). `familiar` uses played tracks only.
- A build must still return a set when the LLM call fails.
- Tests are pure (no DB, no network). DB and route code is verified by `npx tsc --noEmit` and the real runs in Task 8.
- `.env.local` is the live production DB: this plan only reads from it, apart from what a normal build already writes.
- Commit on branch `mix-first-build`; nothing is pushed. Commit messages end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- UI copy: sentence case, plain words, no all-caps labels.

## Review Focus

1. Picks that cannot be connected to each other (far-apart tempo or key): the set still contains all of them, with the fewest clashes found, and the page says so.
2. A genre list that leaves almost nothing (2 to 30 tracks): the build steps outside rather than clashing or coming back short, and labels those tracks.
3. Every pick lacks tempo or key: the build returns the picks plus a chain that mixes among itself; nothing throws.
4. Fix request fails or is slow: the panel shows a failure with retry, never "nothing fits"; a late answer for a closed or changed panel is ignored.
5. A saved page state from before this change (has `alternates`, no `genreAllowAuto`, tracks without `genres`): loads, keeps its genre list, and nothing reads `undefined.length`.

Each is pinned by a test in the owning task below (1 to 3: Task 1; 4: Task 5 hook test; 5: Task 6).

---

### Task 1: Chain builder

**Files:**
- Create: `lib/curation/set/buildChain.ts`
- Test: `tests/curation/buildChain.test.ts`

**Interfaces:**
- Produces:

```ts
export interface ChainTrack {
  trackId: string;
  durationMs: number;
  bpm: number | null;
  camelotKey: string | null;
  energy: number;          // 0-1
  score: number;           // vibe score, higher is better
  artistNames: string[];
  inGenres: boolean;       // passes "only these genres" (true when the list is empty)
  isNew: boolean;          // never played
}
export interface ChainInput {
  picks: ChainTrack[];
  pool: ChainTrack[];              // candidates, picks excluded or not (builder de-dupes by trackId)
  durationMs: [number, number];    // [min, max]
  newShare: number;                // 0, 0.3 or 0.6: upper bound on the share of isNew tracks
}
export interface ChainResult {
  trackIds: string[];              // final order
  clashes: number;                 // joins rated 'clash'
  outsideGenreIds: string[];       // chosen tracks with inGenres === false (picks never listed)
}
export function buildChain(input: ChainInput): ChainResult;
export function mixes(a: ChainTrack, b: ChainTrack): boolean; // clean or lift
```

- [ ] **Step 1: Write the failing tests** in `tests/curation/buildChain.test.ts`. Helper: `t(id, bpm, key, extra?)` returning a `ChainTrack` with `durationMs: 240_000`, `energy: 0.5`, `score: 0.5`, `artistNames: [id]`, `inGenres: true`, `isNew: false`. Cases (each its own `it`):
  - `mixes` is true for 120/8A with 121/9A, false for 120/8A with 121/11A, false when either side has null bpm or key.
  - Two picks `p1` 120/8A and `p2` 121/10A, pool has `bridge` 120/9A and `noise` 150/3B, window `[12, 16]` minutes: result order contains `p1, bridge, p2` contiguous in one direction, `clashes === 0`, no `noise`.
  - Every pick appears exactly once, including a pick duplicated inside `pool`.
  - Unconnectable picks (120/8A and 150/3B, pool empty of bridges): both present, `clashes === 1`.
  - A pick with null bpm and key is in the result; a pool track with null key is never chosen.
  - Every pick lacks bpm and key, pool has 20 mutually mixing tracks, window `[20, 28]` minutes: all picks present, the rest mix with each other (`clashes === 0`), duration inside the window, nothing throws.
  - Duration: with 40 mutually mixing pool tracks (all 120/8A) and window `[40, 48]` minutes, total duration is within the window.
  - Picks alone already exceed the max: result is exactly the picks.
  - Genres: bridge available both inside (`inGenres: true`) and outside: the inside one is used and `outsideGenreIds` is empty. Only an outside bridge exists: it is used and listed in `outsideGenreIds`.
  - Filling to duration prefers inside-genre tracks; outside ones are added only when no inside track can be inserted and the set is still under the minimum.
  - `newShare: 0`: no `isNew` track chosen even when it is the only bridge (the pair clashes instead). `newShare: 0.3` with 10 tracks chosen: at most 3 are `isNew`.
  - Higher `score` wins between two otherwise equal insert candidates.
  - Same input twice gives the same `trackIds`.
  - 5,000 synthetic pool tracks (deterministic pseudo-random bpm 90 to 140 and all 24 keys), 3 picks, window `[60, 90]` minutes: returns in under 3000 ms with `clashes <= 1`.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run tests/curation/buildChain.test.ts`
Expected: FAIL, cannot resolve `@/lib/curation/set/buildChain`.

- [ ] **Step 3: Implement `buildChain` and `mixes`.** Approach (the tests and signature do not determine it):
  1. `mixes` wraps `rateJoin`. Neighbours are found through an index, never by comparing all pairs: bucket usable tracks by `camelotKey`; a track's candidates are the buckets for the same key, the two adjacent numbers on the same letter, and the same number on the other letter, then filtered with `mixes`.
  2. Usable pool = tracks with both values, not picks, de-duped; drop `isNew` when `newShare === 0`. Stable order: `inGenres` first, then `score` descending, then `trackId`.
  3. Picks with data: try every order when there are 6 or fewer (otherwise nearest-neighbour from the first), and for each order connect consecutive picks by breadth-first search through unused usable tracks, at most 4 tracks per bridge, searching inside-genre tracks only first and the whole usable pool second. A pair that cannot be bridged is a clash. Keep the order with the fewest clashes, then the fewest outside-genre tracks, then the shortest duration.
  4. Picks without data go at the front of the set.
  5. Fill until the minimum duration is reached without passing the maximum: repeatedly take the best track that can be inserted between two neighbours it mixes with on both sides, or added at either end. Inside-genre tracks are exhausted before any outside one is considered. A track that would push the `isNew` share over `newShare` is not eligible. "Best" is `score`, plus a bonus for an `isNew` track while the share is under `newShare`, minus a penalty when the same artist is within 3 positions, plus a small bonus when its energy sits between its neighbours'. When there are no picks with data, the chain starts from the best usable track.
  6. If the chain's highest-energy track sits in the first third, reverse the whole chain (mixing is symmetric here) so the set builds before it peaks, unless that moves nothing.
  7. Count clashes over the final order with `rateJoin`.

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run tests/curation/buildChain.test.ts`
Expected: PASS, all cases.

- [ ] **Step 5: Commit**

```bash
git add lib/curation/set/buildChain.ts tests/curation/buildChain.test.ts
git commit -m "Add a chain builder that picks and orders a set for mixing"
```

---

### Task 2: Score the whole library, with genres and played state

**Files:**
- Create: `lib/curation/set/genreGate.ts`
- Modify: `lib/curation/candidateScorer.ts`
- Test: `tests/curation/genreGate.test.ts`

**Interfaces:**
- Produces:

```ts
// lib/curation/set/genreGate.ts
/** 'denied' beats everything; 'in' when allow is empty or any genre is listed; otherwise 'out'. */
export function genreGate(trackGenres: string[], allow: string[], deny: string[]): 'in' | 'out' | 'denied';

// lib/curation/candidateScorer.ts
export interface ScoredTrack extends CandidateTrack {
  genres: string[];
  inGenres: boolean;
  played: boolean;
}
export interface ScoreLibraryResult {
  scored: ScoredTrack[];          // every track passing deny, popularity, exclude; score desc; seeds excluded
  seedProfile: RankCandidatesResult['meta']['seedProfile'];
}
export function scoreLibrary(input: RankCandidatesInput): Promise<ScoreLibraryResult>;
```

- `rankCandidates` keeps its signature and behaviour (the `candidates` route uses it), now built on `scoreLibrary` with `inGenres === false` tracks filtered out.

- [ ] **Step 1: Write the failing test** `tests/curation/genreGate.test.ts`: empty allow and deny gives `'in'`; a denied genre gives `'denied'` even when also allowed; allow `['nu disco']` with track `['nu disco', 'house']` gives `'in'`; allow set and track `[]` gives `'out'`; allow set and track `['techno']` gives `'out'`.
- [ ] **Step 2: Run** `npx vitest run tests/curation/genreGate.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `genreGate`.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Refactor `candidateScorer.ts`.** Move everything from loading tracks through sorting `scored` into `scoreLibrary`. Changes inside it: replace the two genre hard gates with `genreGate` (skip only `'denied'`, record `inGenres`); load played ids with `selectDistinct({ trackId: playHistory.trackId })`; return full `ScoredTrack`s (reuse `toCandidate`, adding `genres`, `inGenres`, `played`). `rankCandidates` calls `scoreLibrary`, filters to `inGenres`, then runs the existing duration selection, sequencing and alternates unchanged.
- [ ] **Step 6: Verify.** Run `npx tsc --noEmit` (Expected: no errors) and `npx vitest run` (Expected: all pass).
- [ ] **Step 7: Commit**

```bash
git add lib/curation/set/genreGate.ts lib/curation/candidateScorer.ts tests/curation/genreGate.test.ts
git commit -m "Score the whole library with genres and played state"
```

---

### Task 3: The LLM annotates a finished order

**Files:**
- Create: `lib/curation/agent/validateAnnotations.ts`
- Modify: `lib/curation/agent/director.ts`
- Test: `tests/curation/validateAnnotations.test.ts`

**Interfaces:**
- Produces:

```ts
// validateAnnotations.ts
export interface SetAnnotations {
  placementNotes: Record<string, string>;                // trackId -> note
  transitions: { fromIndex: number; note: string }[];
  narrative: string;
  title: string;                                         // '' when none
}
export function validateAnnotations(raw: unknown, orderedIds: string[]): SetAnnotations;

// director.ts
export function annotateSet(args: { seeds: PoolTrack[]; ordered: PoolTrack[] }): Promise<SetAnnotations>;
```

- [ ] **Step 1: Write the failing test.** Cases: notes for ids not in `orderedIds` are dropped; `from_index` outside `0..orderedIds.length-2` or non-integer is dropped; `title` goes through `cleanSetTitle`; a non-object `raw`, or missing arrays, returns empty notes, `''` narrative and `''` title without throwing.
- [ ] **Step 2: Run** `npx vitest run tests/curation/validateAnnotations.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `validateAnnotations`.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Add `annotateSet` to `director.ts`.** Same client, model and structured-output style as `directSet`. System prompt: the set and its order are final and were chosen so neighbours mix; write a placement note per track, a one-line note per adjacent pair, a 2 to 3 sentence narrative, and a title under the existing daylist-style title rules (copy that paragraph from `SYSTEM`). User message: the seeds line, then the tracks numbered in order with the same fields `directSet` lists. Schema: `placement_notes`, `transitions`, `narrative`, `title` (no `track_ids`). `max_tokens: 8000`. Return `validateAnnotations(parsed, ordered.map(t => t.trackId))`. Leave `directSet` in place; Task 4 stops calling it.
- [ ] **Step 6: Verify.** `npx tsc --noEmit`. Expected: no errors.
- [ ] **Step 7: Commit**

```bash
git add lib/curation/agent/validateAnnotations.ts lib/curation/agent/director.ts tests/curation/validateAnnotations.test.ts
git commit -m "Let the set director annotate a finished order"
```

---

### Task 4: Build route uses the chain

**Files:**
- Create: `lib/curation/set/toChainInput.ts`
- Modify: `app/api/curation/agent/generate/route.ts`, `lib/curation/agent/types.ts`
- Test: `tests/curation/toChainInput.test.ts`

**Interfaces:**
- Consumes: `scoreLibrary`, `ScoredTrack` (Task 2); `buildChain`, `ChainTrack`, `ChainInput` (Task 1); `annotateSet` (Task 3); existing `proposeDiscovery`, `similarForSeeds`, `resolveProposals`, `buildPool`, `fillPoolMix`, `fillFromReccoBeats`, `DISCOVERY_RATIO`.
- Produces:

```ts
// toChainInput.ts
export function toChainInput(args: {
  seeds: PoolTrack[];
  scored: ScoredTrack[];
  discovered: (PoolTrack & { genres: string[] | null })[]; // genres null when unknown
  genreAllow: string[];
  genreDeny: string[];
  preset: Preset;
  durationTargetMs: [number, number];
}): { input: ChainInput; byId: Map<string, PoolTrack & { genres: string[]; isNew: boolean }> };

// types.ts: AgentTrack gains
genres: string[];
outsideGenres: boolean;
// AgentGenerateResult.meta gains
clashes: number;
// and AgentGenerateResult.mode 'fallback' now means "no notes", the set itself is the chain's.
```

- Response no longer has `alternates`.

- [ ] **Step 1: Write the failing test** for `toChainInput`: a scored track without bpm or key is not in `pool`; `played: false` becomes `isNew: true`; a discovered track not in `scored` gets the median score of `scored` and `isNew: true`; discovered with `genres: null` gets `inGenres: true`, with known genres it goes through `genreGate` and a `'denied'` one is dropped; a track present in both lanes appears once, using the scored row; `preset: 'familiar'` gives `newShare: 0`; seeds become `picks` with `inGenres: true`.
- [ ] **Step 2: Run** `npx vitest run tests/curation/toChainInput.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `toChainInput`.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Rewire the route.** Order of work in `POST`:
  1. Parse the body as today.
  2. `scoreLibrary(scorerInput)` (no `alternatesCount`), and `seedCandidates`.
  3. Discovery lanes as today (skipped for `familiar`), using `seedProfile` from step 2.
  4. `fillPoolMix` over `buildPool([], [], discovered)` only, then one query for the discovered tracks' artist genres (`track_artists` join `artist_genres`); a track with no row, or only empty arrays, has `genres: null`.
  5. `toChainInput(...)`, `buildChain(input)`.
  6. `annotateSet` inside `try`; on failure use empty annotations and `mode: 'fallback'`.
  7. Respond with `tracks` in chain order (each with `genres`, `outsideGenres`, `source: isNew ? 'discovery' : 'library'`, `placementNote`, `reasons`), `transitions`, `narrative`, `title`, `totalDurationMs`, `meta: { poolSize: input.pool.length, discoveredCount, clashes }`.
  Delete `fallbackResult`, `toAgentTracks` and the `directSet` import. `maxDuration` stays 120.
- [ ] **Step 6: Verify.** `npx tsc --noEmit` and `npx vitest run`. Expected: no errors, all pass. (The page still reads `data.alternates ?? []`, so it keeps working until Task 6.)
- [ ] **Step 7: Commit**

```bash
git add lib/curation/set/toChainInput.ts lib/curation/agent/types.ts app/api/curation/agent/generate/route.ts tests/curation/toChainInput.test.ts
git commit -m "Build sets with the chain builder and keep the LLM for notes"
```

---

### Task 5: Fix and swap search the library

**Files:**
- Create: `lib/curation/mix/pickFixes.ts`, `app/api/curation/fix/route.ts`, `app/curate/useFixSuggestions.ts`, `lib/curation/mix/latestOnly.ts`
- Modify: `app/curate/FixPanel.tsx`, `app/curate/SetView.tsx`, `app/curate/SetRow.tsx`, `app/curate/useCurateState.ts`
- Test: `tests/curation/pickFixes.test.ts`, `tests/curation/latestOnly.test.ts`

**Interfaces:**
- Consumes: `scoreLibrary`, `ScoredTrack` (Task 2); `rateJoin`, `RATING_RANK`.
- Produces:

```ts
// pickFixes.ts
export interface FixCandidate { trackId: string; bpm: number | null; camelotKey: string | null; score: number; inGenres: boolean }
export interface FixPick<T> { track: T; into: JoinRating | null; outOf: JoinRating | null; result: JoinRating; outsideGenres: boolean }
/**
 * strict: only results that are clean or lift, inside-genre ones; if there are none, outside-genre ones.
 * not strict: best `limit` by rating then score, inside-genre first, weak ones included.
 */
export function pickFixes<T extends FixCandidate>(
  prev: MixInfo | null, next: MixInfo | null, candidates: T[], opts: { strict: boolean; limit?: number }
): FixPick<T>[];

// latestOnly.ts
/** Wraps an async function so only the most recent call's result is delivered; earlier ones resolve to null. */
export function latestOnly<A extends unknown[], R>(fn: (...args: A) => Promise<R>): (...args: A) => Promise<R | null>;

// POST /api/curation/fix
// body: { prevId: string | null, nextId: string | null, strict: boolean, seedTrackIds: string[], setTrackIds: string[],
//         excludeTrackIds?: string[], genreAllow?: string[], genreDeny?: string[], popularityRange?: [number, number] }
// 200: { success: true, suggestions: (SetTrack & { into, outOf, result, outsideGenres })[] }

// useFixSuggestions.ts
export function useFixSuggestions(args: { prevId: string | null; nextId: string | null; strict: boolean; enabled: boolean }, state: CurateState):
  { status: 'idle' | 'loading' | 'ready' | 'error'; items: FixSuggestion[]; retry: () => void };

// useCurateState.ts: CurateState gains
fixContext: { seedTrackIds: string[]; setTrackIds: string[]; excludeTrackIds: string[]; filters: Filters };
```

- [ ] **Step 1: Write the failing tests.**
  - `pickFixes.test.ts`: strict drops a candidate that clashes on either side and one with null data; strict returns inside-genre results only when any exist, and outside-genre ones (flagged `outsideGenres: true`) only when none do; clean ranks before lift, then higher score first; `prev: null` judges `outOf` only; not strict returns up to 5 including a clash, inside-genre first; default limit 5.
  - `latestOnly.test.ts`: two overlapping calls, the first resolving last: the first resolves to `null`, the second to its value; a rejection of a superseded call resolves to `null`, a rejection of the latest call rejects.
- [ ] **Step 2: Run** `npx vitest run tests/curation/pickFixes.test.ts tests/curation/latestOnly.test.ts`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement `pickFixes` and `latestOnly`.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Implement the route.** Session check as the other curation routes. Validate ids as uuids (`prevId` and `nextId` not both null, `seedTrackIds` non-empty, at most 200 `setTrackIds`). `scoreLibrary({ seedTrackIds, genreAllow, genreDeny, popularityRange, excludeTrackIds: [...excludeTrackIds, ...setTrackIds] })`; read `prev` and `next` bpm and key from `tracks` by id; `pickFixes(prev, next, scored, { strict })`; map each to the `SetTrack` shape (`energy: energyFromTags(tags)`, `source: played ? 'library' : 'discovery'`, `placementNote: ''`). Errors return `{ success: false }` with 500.
- [ ] **Step 6: Implement `useFixSuggestions`.** Fetches when `enabled` and the ids or `strict` change, through `latestOnly`; 401 goes to login as elsewhere; `retry` refetches.
- [ ] **Step 7: Rework `FixPanel`.** Props become `{ set, joinIndex, state, onReplace, onInsert }`. Modes in this order with `insert-between` the default: "Add a track between", `Replace ${incoming.trackName}`, `Replace ${outgoing.trackName}`. Above the list, a sentence that states the consequence: "Add one of these between A and B." / "Replace B with one of these. B leaves the set." Map the mode to `prevId` / `nextId` exactly as `suggestFixes` does today. States: loading "Looking through your library…"; error "Could not look for tracks." with a "Try again" button; empty "Nothing in your library mixes here. Move one of these two tracks, or remove one."; when the results are outside genres, a line "Nothing inside your genres fits. These are from outside them." `SuggestionList` rows show an "outside your genres" tag when flagged.
- [ ] **Step 8: Swap uses the same source.** `SetRow` takes `swapState: { status, items, retry }` instead of `swaps`; `SetView` calls `useFixSuggestions({ prevId, nextId, strict: false, enabled: swapping })` for the open row (one hook instance for the row being swapped) and passes it down. Remove `suggestSwaps`/`alternates` use from `SetView`.
- [ ] **Step 9: Undo.** In `useCurateState`, `replace` and `insertAt` pass an `Undo` to `changeSet` (labels "Replaced A with B." and "Added B."), restoring the previous set and `edited` flag the way `remove` does. Add `fixContext`. Leave the `alternates` state and its save in place, now unused by the views; Task 6 removes them.
- [ ] **Step 10: Verify.** `npx tsc --noEmit` and `npx vitest run`. Expected: no errors, all pass.
- [ ] **Step 11: Commit**

```bash
git add lib/curation/mix app/api/curation/fix app/curate tests/curation
git commit -m "Search the whole library for fixes, add by default, undo every fix"
```

---

### Task 6: The page shows the built order as returned

**Files:**
- Modify: `app/curate/useCurateState.ts`, `app/curate/savedState.ts`, `app/curate/types.ts`, `app/curate/SetView.tsx`, `app/curate/SetRow.tsx`
- Test: `tests/curation/savedState.test.ts`

**Interfaces:**
- Produces: `SetTrack` gains `genres?: string[]` and `outsideGenres?: boolean`. `SavedState` loses `alternates`.

- [ ] **Step 1: Write the failing tests** in `savedState.test.ts`: a saved object that still has `alternates` parses and the result has no `alternates` key; a saved set track without `genres` or `outsideGenres` parses unchanged.
- [ ] **Step 2: Run** `npx vitest run tests/curation/savedState.test.ts`. Expected: FAIL on the `alternates` assertion.
- [ ] **Step 3: Implement.** Drop `alternates` from `SavedState`, `parseSavedState`, `CurateState` and the state hook (state, save, `startOver`, return). In `build`: set the set to `data.tracks.map(withEnergy)` without `smoothTransitions`; key notes by pair from that same order; set the fallback notice to "The notes and title could not be written. The set itself is not affected." `SetRow` shows an "outside your genres" `Tag` when `track.outsideGenres`. `SetView`: when `!state.edited` and the verdict has clashes, a line under the verdict: "No cleaner run was found through these picks." "Smooth the order" stays.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`. Expected: all pass, no errors.
- [ ] **Step 5: Commit**

```bash
git add app/curate tests/curation/savedState.test.ts
git commit -m "Show the built order as returned and label tracks from outside the genres"
```

---

### Task 7: Genres from the picks

**Files:**
- Create: `lib/curation/set/picksGenres.ts`, `app/api/curation/genres/route.ts`, `app/api/curation/shape/count/route.ts`, `app/curate/useGenres.ts`
- Modify: `lib/curation/search/trackHits.ts`, `app/curate/types.ts`, `app/curate/savedState.ts`, `app/curate/useCurateState.ts`, `app/curate/ShapeEditor.tsx`, `app/curate/ShapeLine.tsx`, `app/curate/shapeSummary.ts`, `app/curate/TrackRow.tsx`
- Test: `tests/curation/picksGenres.test.ts`, `tests/curation/shapeSummary.test.ts`, `tests/curation/savedState.test.ts`

**Interfaces:**
- Produces:

```ts
// types.ts
TrackHit.genres?: string[];                 // optional: saved picks from before this change lack it
Filters.genreAllowAuto: boolean;            // true: "only these genres" follows the picks
DEFAULT_FILTERS.genreAllowAuto = true;

// picksGenres.ts
/** Union of the picks' genres: most shared first, then alphabetical. Pending picks and missing genres count as none. */
export function picksGenres(picks: { genres?: string[]; pending?: boolean }[]): string[];
/** When genreAllowAuto, returns filters with genreAllow = picksGenres(picks) (same object if unchanged). */
export function followPicks(filters: Filters, picks: { genres?: string[]; pending?: boolean }[]): Filters;
/** Genres containing `text` (case-insensitive), not already chosen, most tracks first, at most `limit` (default 8). */
export function suggestGenres(all: { genre: string; tracks: number }[], text: string, chosen: string[], limit?: number): { genre: string; tracks: number }[];

// GET /api/curation/genres -> { success: true, genres: { genre: string; tracks: number }[] }
// POST /api/curation/shape/count  body { genreAllow, genreDeny, popularityRange } -> { success: true, inside: number, total: number }
//   total: tracks with tempo and key passing deny and popularity; inside: of those, passing genreAllow.

// shapeSummary.ts
export function shapeSummary(f: Filters, count?: { inside: number; total: number } | null): string;
```

- [ ] **Step 1: Write the failing tests.**
  - `picksGenres.test.ts`: union across picks with the genre two picks share first; a pending pick and a pick with no `genres` add nothing; `followPicks` leaves filters untouched when `genreAllowAuto` is false, sets `genreAllow` when true, and returns the same object when nothing changes; `suggestGenres('house')` returns "melodic house" and "jazz house" ordered by track count, skips chosen ones, returns `[]` for blank text.
  - `shapeSummary.test.ts` additions: more than three allowed genres reads "only a, b, c and 2 more"; with `count` it ends ", 220 tracks to build from" (the `inside` number); without `count` the line is as before.
  - `savedState.test.ts` additions: saved filters without `genreAllowAuto` parse with `genreAllowAuto: false`; with `true` it is kept.
- [ ] **Step 2: Run** `npx vitest run tests/curation/picksGenres.test.ts tests/curation/shapeSummary.test.ts tests/curation/savedState.test.ts`. Expected: FAIL (module not found, new assertions).
- [ ] **Step 3: Implement the pure parts** (`picksGenres.ts`, `shapeSummary`, `parseSavedState`: `genreAllowAuto` is `data.filters.genreAllowAuto === true`).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Genres on track hits.** In `fetchTrackHits` add a subselect returning the distinct genres of the track's artists (`unnest(ag.genres)` over `track_artists` join `artist_genres`), ordered, as `"genres"`, mapped to `genres: r.genres ?? []`.
- [ ] **Step 6: Routes.** `genres`: one query, genre and count of distinct tracks, ordered by count descending; session check; response cached per session by the hook, not by HTTP. `shape/count`: session check, validate arrays of strings and the range, one SQL count using the same any-genre-matches rule as `genreGate`.
- [ ] **Step 7: Page state.** In `useCurateState`, an effect on `[seeds, filters.genreAllowAuto]` applies `followPicks` (after hydration only). `startOver` resets to `DEFAULT_FILTERS` (auto on).
- [ ] **Step 8: `ShapeEditor`.** `GenreField` takes `all` (from `useGenres`, fetched once when the editor first opens) and shows `suggestGenres` results under the input as buttons with the track count ("melodic house, 326 tracks"); Enter or comma takes the first suggestion; text matching no genre is not added and the field says "No genre in your library matches that." Changing "Only these genres" by hand sets `genreAllowAuto: false`. When it is false, show a "Use my picks' genres" button that sets it true. When it is true and the list is non-empty, a line "From your picks. Remove any you do not want." When it is true and empty with picks present: "Your picks have no genre data, so the build uses all genres."
- [ ] **Step 9: `ShapeLine` and `TrackRow`.** `ShapeLine` fetches `shape/count` (debounced 400 ms, through `latestOnly`) when the genre lists or popularity change and passes it to `shapeSummary`. `TrackRow` shows up to two genres after the artist names, in the muted style the row already uses for secondary text.
- [ ] **Step 10: Verify.** `npx tsc --noEmit` and `npx vitest run`. Expected: no errors, all pass.
- [ ] **Step 11: Commit**

```bash
git add lib/curation app/api/curation/genres app/api/curation/shape app/curate tests/curation
git commit -m "Start genres from the picks and show which genres exist"
```

---

### Task 8: Real-world checks

**Files:** none committed (temporary scripts live in the session scratchpad or a deleted `scratch-tmp/`).

- [ ] **Step 1: Three real builds** through the page in Kris's logged-in Chrome at `http://127.0.0.1:3000/curate` (store the fetch result on `window` and poll; JS eval is limited to 45 s). Same three picks each time: (a) genre list cleared, (b) the picks' genres as prefilled, (c) one narrow genre. Record for each: tracks, clashes, lift, clean, can't be judged, outside-genre tracks, new tracks, seconds. Expected: (a) at most 1 clash; (b) and (c) no more clashes than (a) plus labelled outside-genre tracks; each under 90 seconds; every pick present.
- [ ] **Step 2: Fix, three ways, with undo.** On a set with a clash (make one by moving a track if the builds have none): add between, replace incoming, replace outgoing, pressing Undo after each. Expected: add leaves every existing track in place; each undo restores the previous order exactly; the panel shows its loading line, then results.
- [ ] **Step 3: Genres.** Add and remove picks and watch the list follow; remove a chip, add a pick, confirm the list no longer follows; press "Use my picks' genres"; type "house" and confirm suggestions with counts; confirm search rows show genres; reload and confirm the state survives.
- [ ] **Step 4: Phone width** (iframe at 390px, see memory note `curate-ui-verification`): Fix panel, genre suggestions and the shape sheet are usable and nothing overflows.
- [ ] **Step 5: Report** the numbers and anything that failed to Kris. Do not push; "Push to Spotify" is not part of this check.
