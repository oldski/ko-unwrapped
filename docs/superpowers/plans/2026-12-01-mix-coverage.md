# Tempo and Key Coverage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill missing tempo and key on library and discovered tracks from ReccoBeats, once in a backfill and then automatically.

**Architecture:** One new source module fetches ReccoBeats by Spotify id in chunks of 40. One DB function, `fillFromReccoBeats(trackIds)`, reads stored values, merges with a pure fill-blanks rule and writes. The backfill, the hourly sync, the set build and the Spotify import all call that one function.

**Tech Stack:** Next 16 route handlers, Drizzle + Postgres, vitest (node, pure modules and injected `fetch` only; no DB in tests).

**Spec:** `docs/superpowers/specs/2026-12-01-mix-coverage-design.md`

## Global Constraints

- A stored tempo or key is never replaced. Only a null is filled.
- Tempo must pass the existing range, 40 to 220, or it is null.
- ReccoBeats: `GET https://api.reccobeats.com/v1/audio-features?ids=<id>,<id>…`, at most 40 ids per request, no API key. Items are matched back by the Spotify id at the end of `href`.
- No lookup failure may fail a set build or the history sync.
- `mix_source` values: `reccobeats` when the row had no tempo and no key before; `mixed` when ReccoBeats filled one blank beside a value from another source. Existing values `getsongbpm` and `deezer` are unchanged otherwise.
- `mix_checked_at` is stamped by the ReccoBeats path only when the row ends with both tempo and key. Rows it cannot complete stay unstamped so the GetSongBPM and Deezer sweep still tries them.
- The backfill writes to the live database. Task 6 does not start without Kris's go-ahead in chat.
- Tests live in `tests/curation/*.test.ts`, import through `@/`, run with `npx vitest run`.
- Commits end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Branch `mix-coverage`; nothing pushed or merged without asking.

## Review Focus

1. ReccoBeats returns fewer items than asked, in another order, or an `href` with a query string or trailing slash: each item still maps to the right track; a track not returned is "nothing found", not an error. (Test in Task 1.)
2. `tempo: 0`, a tempo outside 40 to 220, `key: -1` or a missing `mode`: the value is null, never a made-up key. (Test in Task 1.)
3. ReccoBeats is down or slow during a set build: the build returns a set with the pool unchanged. (Test in Task 5.)
4. More than 40 ids, or the same id twice: requests are de-duplicated and chunked at 40. (Test in Task 1.)
5. A 429 partway through a backfill: values from finished chunks are kept and the run reports where to resume. (Test in Task 1; resume cursor in Task 3.)

---

### Task 1: The ReccoBeats source

**Files:**
- Modify: `lib/curation/mix/camelot.ts`
- Create: `lib/curation/mix/reccobeats.ts`
- Test: `tests/curation/camelot.test.ts` (add), `tests/curation/reccobeats.test.ts` (new)

**Interfaces:**
- Produces:
  - `camelotFromPitch(key: number, mode: number): string | null` in `camelot.ts`
  - `type MixValues = { bpm: number | null; camelotKey: string | null }`
  - `parseReccoBeats(json: unknown): Map<string, MixValues>` keyed by Spotify track id
  - `fetchReccoBeats(spotifyIds: string[], opts?: { fetchImpl?: typeof fetch; signal?: AbortSignal; pauseMs?: number }): Promise<{ found: Map<string, MixValues>; completedIds: string[]; rateLimited: boolean }>`

- [ ] **Step 1: Write the failing tests**

```ts
// camelot.test.ts
describe('camelotFromPitch', () => {
  it('maps pitch class and mode to the wheel', () => {
    expect(camelotFromPitch(0, 1)).toBe('8B');   // C major
    expect(camelotFromPitch(9, 0)).toBe('8A');   // A minor
    expect(camelotFromPitch(10, 0)).toBe('3A');  // Bb minor
    expect(camelotFromPitch(11, 1)).toBe('1B');  // B major
  });
  it('returns null for no key or no mode', () => {
    expect(camelotFromPitch(-1, 1)).toBeNull();
    expect(camelotFromPitch(12, 0)).toBeNull();
    expect(camelotFromPitch(3, 2)).toBeNull();
    expect(camelotFromPitch(NaN, 1)).toBeNull();
  });
});
```

```ts
// reccobeats.test.ts
const item = (id: string, over = {}) => ({
  href: `https://open.spotify.com/track/${id}`, tempo: 124.003, key: 10, mode: 0, ...over,
});
const ok = (content: unknown[]) => new Response(JSON.stringify({ content }), { status: 200 });

describe('parseReccoBeats', () => {
  it('keys values by the Spotify id in href', () => {
    const m = parseReccoBeats({ content: [item('aaa'), item('bbb', { tempo: 90, key: 0, mode: 1 })] });
    expect(m.get('aaa')).toEqual({ bpm: 124.003, camelotKey: '3A' });
    expect(m.get('bbb')).toEqual({ bpm: 90, camelotKey: '8B' });
  });
  it('reads the id from an href with a query string or trailing slash', () => {
    const m = parseReccoBeats({ content: [
      { ...item('x'), href: 'https://open.spotify.com/track/abc123?si=1' },
      { ...item('x'), href: 'https://open.spotify.com/track/def456/' },
    ] });
    expect([...m.keys()]).toEqual(['abc123', 'def456']);
  });
  it('nulls an unusable tempo or key and drops items with neither', () => {
    const m = parseReccoBeats({ content: [
      item('t0', { tempo: 0 }), item('t300', { tempo: 300 }),
      item('k', { key: -1 }), item('nomode', { mode: undefined }),
      item('none', { tempo: 0, key: -1 }), { tempo: 120, key: 1, mode: 1 },
    ] });
    expect(m.get('t0')).toEqual({ bpm: null, camelotKey: '3A' });
    expect(m.get('t300')).toEqual({ bpm: null, camelotKey: '3A' });
    expect(m.get('k')).toEqual({ bpm: 124.003, camelotKey: null });
    expect(m.get('nomode')).toEqual({ bpm: 124.003, camelotKey: null });
    expect(m.has('none')).toBe(false);
    expect(m.size).toBe(4);
  });
  it('returns an empty map for anything that is not the expected shape', () => {
    expect(parseReccoBeats(null).size).toBe(0);
    expect(parseReccoBeats({ content: 'no' }).size).toBe(0);
  });
});

describe('fetchReccoBeats', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `id${i}`);
  it('de-duplicates and asks for at most 40 ids per request', async () => {
    const urls: string[] = [];
    const fetchImpl = (async (u: string) => { urls.push(u); return ok([]); }) as unknown as typeof fetch;
    const r = await fetchReccoBeats([...ids(85), 'id0', 'id1'], { fetchImpl, pauseMs: 0 });
    expect(urls).toHaveLength(3);
    expect(urls.map((u) => new URL(u).searchParams.get('ids')!.split(',').length)).toEqual([40, 40, 5]);
    expect(r.completedIds).toHaveLength(85);
    expect(r.rateLimited).toBe(false);
  });
  it('treats a track that is not returned as nothing found', async () => {
    const fetchImpl = (async () => ok([item('id1')])) as unknown as typeof fetch;
    const r = await fetchReccoBeats(['id0', 'id1'], { fetchImpl, pauseMs: 0 });
    expect(r.found.has('id0')).toBe(false);
    expect(r.found.get('id1')?.camelotKey).toBe('3A');
    expect(r.completedIds).toEqual(['id0', 'id1']);
  });
  it('stops on a 429 and keeps what finished', async () => {
    let n = 0;
    const fetchImpl = (async () => (++n === 1 ? ok([item('id0')]) : new Response('', { status: 429 }))) as unknown as typeof fetch;
    const r = await fetchReccoBeats(ids(100), { fetchImpl, pauseMs: 0 });
    expect(n).toBe(2);
    expect(r.rateLimited).toBe(true);
    expect(r.completedIds).toHaveLength(40);
    expect(r.found.size).toBe(1);
  });
  it('throws on a server error or a network failure', async () => {
    const down = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;
    await expect(fetchReccoBeats(['a'], { fetchImpl: down, pauseMs: 0 })).rejects.toThrow();
    const dead = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    await expect(fetchReccoBeats(['a'], { fetchImpl: dead, pauseMs: 0 })).rejects.toThrow('offline');
  });
  it('makes no request for an empty list', async () => {
    let n = 0;
    const fetchImpl = (async () => { n++; return ok([]); }) as unknown as typeof fetch;
    await fetchReccoBeats([], { fetchImpl });
    expect(n).toBe(0);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/curation/camelot.test.ts tests/curation/reccobeats.test.ts`
Expected: FAIL, `camelotFromPitch` and `@/lib/curation/mix/reccobeats` not found.

- [ ] **Step 3: Implement**

`camelotFromPitch` reuses `MAJOR_NUM` / `MINOR_NUM`; `mode` 1 is major, 0 minor, anything else null; `key` must be an integer 0 to 11.
`reccobeats.ts`: tempo goes through the same 40 to 220 rule as `sanityBpm` in `sources.ts` (export that function and reuse it). Requests run one after another with `pauseMs` (default 400) between them. Status handling uses `classifyHttpStatus`: `rate-limited` stops the loop and sets `rateLimited`; `permanent` and `transient` throw. `signal` is passed to every `fetch`.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/curation/camelot.test.ts tests/curation/reccobeats.test.ts tests/curation/mixSources.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

`git commit -m "Add ReccoBeats as a tempo and key source"` with the files above.

---

### Task 2: Fill blanks only, and write it to the database

**Files:**
- Create: `lib/curation/mix/fillBlanks.ts`, `lib/curation/mix/fillFromReccoBeats.ts`
- Modify: `lib/curation/enrichMixData.ts`, `lib/curation/mix/sources.ts` (widen `MixLookup['source']` if needed)
- Test: `tests/curation/fillBlanks.test.ts`

**Interfaces:**
- Consumes: `MixValues`, `fetchReccoBeats` (Task 1).
- Produces:
  - `type StoredMix = MixValues & { mixSource: string | null }`
  - `fillBlanks(stored: StoredMix, found: MixValues, source: string): StoredMix & { changed: boolean }`
  - `fillFromReccoBeats(trackIds: string[], opts?: { signal?: AbortSignal }): Promise<{ considered: number; filled: number; rateLimited: boolean; completedTrackIds: string[]; values: Map<string, MixValues> }>` where `values` holds the tempo and key now stored for every requested track id that has either.

- [ ] **Step 1: Write the failing test**

```ts
describe('fillBlanks', () => {
  const none = { bpm: null, camelotKey: null, mixSource: null };
  it('fills an empty row and names the source', () => {
    expect(fillBlanks(none, { bpm: 120, camelotKey: '8A' }, 'reccobeats'))
      .toEqual({ bpm: 120, camelotKey: '8A', mixSource: 'reccobeats', changed: true });
  });
  it('never replaces a stored value, even when the source disagrees', () => {
    expect(fillBlanks({ bpm: 128, camelotKey: '5B', mixSource: 'getsongbpm' }, { bpm: 64, camelotKey: '8A' }, 'reccobeats'))
      .toEqual({ bpm: 128, camelotKey: '5B', mixSource: 'getsongbpm', changed: false });
  });
  it('adds a key beside a stored tempo and marks the row mixed', () => {
    expect(fillBlanks({ bpm: 128, camelotKey: null, mixSource: 'deezer' }, { bpm: 126, camelotKey: '8A' }, 'reccobeats'))
      .toEqual({ bpm: 128, camelotKey: '8A', mixSource: 'mixed', changed: true });
  });
  it('adds a tempo beside a stored key and marks the row mixed', () => {
    expect(fillBlanks({ bpm: null, camelotKey: '2A', mixSource: 'getsongbpm' }, { bpm: 99, camelotKey: '9B' }, 'reccobeats'))
      .toEqual({ bpm: 99, camelotKey: '2A', mixSource: 'mixed', changed: true });
  });
  it('changes nothing when the source found nothing', () => {
    expect(fillBlanks(none, { bpm: null, camelotKey: null }, 'reccobeats')).toEqual({ ...none, changed: false });
    expect(fillBlanks({ bpm: 128, camelotKey: null, mixSource: 'deezer' }, { bpm: 130, camelotKey: null }, 'reccobeats').changed).toBe(false);
  });
  it('keeps the same source name when one source fills a row in two passes', () => {
    expect(fillBlanks({ bpm: 120, camelotKey: null, mixSource: 'reccobeats' }, { bpm: 120, camelotKey: '8A' }, 'reccobeats').mixSource).toBe('reccobeats');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/curation/fillBlanks.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `fillBlanks`**, then run the test. Expected: PASS.

- [ ] **Step 4: Implement `fillFromReccoBeats`**

Select `id, spotifyTrackId, bpm, camelotKey, mixSource` for the given ids (chunk the `inArray` at 500). Rows with both values are not asked about. Call `fetchReccoBeats` with the remaining Spotify ids; for each completed id merge with `fillBlanks(…, 'reccobeats')`; write only rows where `changed`, and set `mixCheckedAt` only when the merged row has both values. `considered` counts rows asked about, `filled` counts rows written. `completedTrackIds` are track ids whose chunk finished, in the order the ids were passed in (rows that already had both count as completed). Errors from `fetchReccoBeats` propagate; callers decide.

- [ ] **Step 5: Make `enrichMixData` fill blanks too**

It currently writes `bpm: mix.bpm, camelotKey: mix.camelotKey` over the row. Select the stored values with the rows and write `fillBlanks(stored, mix, mix.source ?? '')` instead; `mixCheckedAt` is still stamped for every completed lookup, as today. The `PermanentLookupError` branch stamps `mixCheckedAt` only and leaves the other columns alone.

- [ ] **Step 6: Verify**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all tests pass, no type errors.

- [ ] **Step 7: Commit**

`git commit -m "Fill missing tempo and key without replacing stored values"`

---

### Task 3: Backfill mode on the enrich route

**Files:**
- Create: `lib/curation/mix/backfillReccoBeats.ts`
- Modify: `app/api/curation/enrich/mix/route.ts`

**Interfaces:**
- Consumes: `fillFromReccoBeats` (Task 2).
- Produces: `backfillReccoBeats(limit: number, after?: string): Promise<{ considered: number; filled: number; rateLimited: boolean; nextAfter: string | null }>`

- [ ] **Step 1: Implement `backfillReccoBeats`**

Select up to `limit` track ids where `bpm is null or camelot_key is null`, `id > after` when given, ordered by `id`. Pass them to `fillFromReccoBeats`. `nextAfter` is the last id in `completedTrackIds` order when more rows may remain (the select returned `limit` rows, or the run was rate limited); otherwise null. A rate limit before any chunk finished returns the incoming `after` unchanged (or null with `rateLimited: true` when there was none; the caller simply retries).

- [ ] **Step 2: Route**

`POST /api/curation/enrich/mix` with body `{ "mode": "reccobeats", "limit"?: number, "after"?: string }` calls `backfillReccoBeats` (default limit 2000, `after` must be a uuid or it is ignored) and returns `{ success: true, ...result }`. Without `mode` the route behaves exactly as before. Still owner-only, `maxDuration` 300.

- [ ] **Step 3: Verify**

Run: `npx vitest run && npx tsc --noEmit`
Expected: pass, clean. No request is sent to the route in this task; it is exercised in Task 6.

- [ ] **Step 4: Commit**

`git commit -m "Add a ReccoBeats backfill mode to the mix enrichment route"`

---

### Task 4: Look up new tracks in the hourly sync

**Files:**
- Create: `lib/curation/mix/enrichNewTracks.ts`
- Modify: `app/api/sync/listening-history/route.ts`

**Interfaces:**
- Consumes: `fillFromReccoBeats` (Task 2), `enrichMixData(limit)` (existing).
- Produces: `enrichNewTracks(): Promise<{ reccobeats: number; other: number; error?: string }>`; never throws.

- [ ] **Step 1: Implement `enrichNewTracks`**

Select up to 200 track ids where `mix_checked_at is null`, oldest `created_at` first. Run `fillFromReccoBeats` on them, then `enrichMixData(15)` for what is still unstamped. Each of the two stages is wrapped so a failure in one (including the `GETSONGBPM_API_KEY` guard) is caught, logged and reported in `error` without stopping the other. `reccobeats` is rows filled by the first stage; `other` is `enriched + bpmOnly + keyOnly` from the second.

- [ ] **Step 2: Call it from the sync**

In `POST`, after the history has been written and before the success response, `const mix = await enrichNewTracks();` and add `mix` to the JSON body. The early return when there is nothing new to sync still runs it. The sync's status code never depends on it. Add `export const maxDuration = 120;` to the sync route, since the second stage can take up to about 40 seconds.

- [ ] **Step 3: Verify**

Run: `npx vitest run && npx tsc --noEmit`
Expected: pass, clean.

- [ ] **Step 4: Commit**

`git commit -m "Look up tempo and key for new tracks during the hourly sync"`

---

### Task 5: Fill the pool during a build, and after an import

**Files:**
- Create: `lib/curation/agent/fillPoolMix.ts`
- Modify: `app/api/curation/agent/generate/route.ts`, `lib/curation/importSpotifyTrack.ts`
- Test: `tests/curation/fillPoolMix.test.ts`

**Interfaces:**
- Consumes: `MixValues` (Task 1), `fillFromReccoBeats` (Task 2), `PoolTrack` from `lib/curation/agent/types.ts`.
- Produces: `fillPoolMix(pool: PoolTrack[], lookup: (trackIds: string[]) => Promise<Map<string, MixValues>>): Promise<PoolTrack[]>`

- [ ] **Step 1: Write the failing test**

```ts
const t = (trackId: string, bpm: number | null, camelotKey: string | null) =>
  ({ trackId, spotifyTrackId: `sp-${trackId}`, bpm, camelotKey }) as unknown as PoolTrack;

describe('fillPoolMix', () => {
  it('asks only about tracks missing a tempo or key and fills only the blanks', async () => {
    const asked: string[][] = [];
    const out = await fillPoolMix(
      [t('a', 120, '8A'), t('b', null, null), t('c', 128, null), t('d', null, null)],
      async (ids) => { asked.push(ids); return new Map([['b', { bpm: 100, camelotKey: '5B' }], ['c', { bpm: 64, camelotKey: '2A' }]]); },
    );
    expect(asked).toEqual([['b', 'c', 'd']]);
    expect(out.map((p) => [p.bpm, p.camelotKey])).toEqual([[120, '8A'], [100, '5B'], [128, '2A'], [null, null]]);
  });
  it('returns the pool unchanged when the lookup fails', async () => {
    const pool = [t('a', null, null)];
    await expect(fillPoolMix(pool, async () => { throw new Error('down'); })).resolves.toEqual(pool);
  });
  it('does not call the lookup when nothing is missing', async () => {
    let n = 0;
    await fillPoolMix([t('a', 120, '8A')], async () => { n++; return new Map(); });
    expect(n).toBe(0);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/curation/fillPoolMix.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `fillPoolMix`**; it returns new objects and does not mutate its input. Run the test. Expected: PASS.

- [ ] **Step 4: Use it in the generate route**

Directly after `const pool = buildPool(library, seeds, discovered);` (make it `let` or name the result), before `directSet`:
`fillPoolMix(pool, async (ids) => (await fillFromReccoBeats(ids, { signal: AbortSignal.timeout(4000) })).values)`.
The fallback path that runs when the director fails must use the filled pool too.

- [ ] **Step 5: Use ReccoBeats after an import**

In `importSpotifyTrack`, after the existing `lookupMix` block (whether it succeeded or threw), call `fillFromReccoBeats([trackId], { signal: AbortSignal.timeout(4000) })` inside its own try/catch that logs and continues.

- [ ] **Step 6: Verify**

Run: `npx vitest run && npx tsc --noEmit`
Expected: pass, clean.

- [ ] **Step 7: Commit**

`git commit -m "Fill tempo and key for the set pool and imported tracks"`

---

### Task 6: Run the backfill and measure (needs Kris's go-ahead)

**Files:** none changed, unless a defect is found.

- [ ] **Step 1: Stop and ask Kris** before any request in this task. It writes to the live database.

- [ ] **Step 2: Record the before counts** with a read-only query: total tracks, tracks with tempo, tracks with key, tracks with both.

- [ ] **Step 3: Trial run.** From the logged-in browser session on `http://127.0.0.1:3000`, `POST /api/curation/enrich/mix` with `{ "mode": "reccobeats", "limit": 40 }`.
Expected: `success: true`, `considered: 40`, `filled` between roughly 15 and 35. Query those rows: every changed row has `mix_source` `reccobeats` or `mixed`, tempo within 40 to 220, key matching `^(1[0-2]|[1-9])[AB]$`; no row that had a value before has a different one now.

- [ ] **Step 4: Full run.** Repeat with `{ "mode": "reccobeats", "limit": 2000, "after": <nextAfter> }` until `nextAfter` is null. On `rateLimited: true`, wait a minute and continue from the same `nextAfter`.

- [ ] **Step 5: Record the after counts** with the same query and report both to Kris, against the 70% goal.

- [ ] **Step 6: One real build** on `/curate` with a balanced preset. Count rated transitions against "can't be judged" ones, and confirm at least one "new to you" track shows a tempo and key.

- [ ] **Step 7: Commit** any fix made in this task, with the test that reproduces it.
