// Picks and orders a set so that neighbouring tracks mix.
//
// Two random library tracks clash about 95% of the time, so a set chosen for
// vibe and then reordered cannot come out clean. This chooses the tracks for
// how they run into each other first: it connects the picks through tracks
// that mix on both sides, then fills to length by inserting more of the same.
// Vibe score, artist spacing and energy only decide between tracks that mix.
//
// The search is bounded, not exhaustive: it can miss a cleaner run.

import { rateJoin } from '@/lib/curation/mix/rateJoin';

export interface ChainTrack {
  trackId: string;
  durationMs: number;
  bpm: number | null;
  camelotKey: string | null;
  energy: number; // 0-1
  score: number; // vibe score, higher is better
  artistNames: string[];
  inGenres: boolean; // passes "only these genres" (true when the list is empty)
  isNew: boolean; // never played
}

export interface ChainInput {
  picks: ChainTrack[];
  pool: ChainTrack[]; // candidates; picks may appear here too
  durationMs: [number, number]; // [min, max]
  newShare: number; // upper bound on the share of isNew tracks
}

export interface ChainResult {
  trackIds: string[]; // final order
  clashes: number; // joins rated 'clash'
  outsideGenreIds: string[]; // chosen tracks with inGenres === false (picks never listed)
}

const KEY = /^([1-9]|1[0-2])([AB])$/;
const MAX_BRIDGE = 6; // tracks between two picks
const MAX_PERMUTED_PICKS = 6;
const ORDERS_TRIED = 3;

// Tie-breakers between tracks that mix. Vibe scores run from 0 to 1.
const NEW_BONUS = 0.1;
const ARTIST_PENALTY = 0.3;
const ARTIST_WINDOW = 3;
const ENERGY_BONUS = 0.03;
const CLEAN_BONUS = 0.08; // per side: a clean join is worth giving up some vibe score for

function hasData(t: ChainTrack): boolean {
  return t.bpm != null && t.bpm > 0 && !!t.camelotKey && KEY.test(t.camelotKey);
}

/** True when a into b rates clean or lift. A side without tempo or key never mixes. */
export function mixes(a: ChainTrack, b: ChainTrack): boolean {
  if (!hasData(a) || !hasData(b)) return false;
  const rating = rateJoin(a, b).rating;
  return rating === 'clean' || rating === 'lift';
}

const validKey = (t: ChainTrack) => !!t.camelotKey && KEY.test(t.camelotKey);
const validTempo = (t: ChainTrack) => t.bpm != null && t.bpm > 0;

/** A pick with a tempo or a key can still be placed by the one it has. */
function hasSomeData(t: ChainTrack): boolean {
  return validKey(t) || validTempo(t);
}

function ratesWell(a: ChainTrack, b: ChainTrack): boolean {
  const rating = rateJoin(a, b).rating;
  return rating === 'clean' || rating === 'lift';
}

// What the builder asks of two neighbours. A tempo change reads slightly
// differently in each direction (+6.2% one way is -5.8% the other), so both
// are required: the chain can then be reversed safely. Pool tracks always
// have tempo and key. A pick may have only one, and is then judged by it,
// the same way the set view will rate that transition.
function mixesBothWays(a: ChainTrack, b: ChainTrack): boolean {
  return ratesWell(a, b) && ratesWell(b, a);
}

/** The keys a key can run into without clashing: itself, one step either way, and the other letter. */
function compatibleKeys(key: string): string[] {
  const m = key.match(KEY)!;
  const num = Number(m[1]);
  const letter = m[2];
  const up = (num % 12) + 1;
  const down = ((num + 10) % 12) + 1;
  return [`${num}${letter}`, `${up}${letter}`, `${down}${letter}`, `${num}${letter === 'A' ? 'B' : 'A'}`];
}

// Cheap screen before rateJoin decides: wider than any tempo change it accepts.
function tempoNear(a: number, b: number): boolean {
  const r = b / a;
  return (r > 0.9 && r < 1.1) || (r > 1.8 && r < 2.2) || (r > 0.45 && r < 0.55);
}

export interface MixIndex {
  /**
   * Tracks in the index that mix with t both ways, best first. Never t itself.
   * Indexed tracks must have tempo and key; t may have only one of them.
   */
  neighbours(t: ChainTrack): ChainTrack[];
  neighbourIds(t: ChainTrack): Set<string>;
}

/** Finds the tracks that mix with a given one without comparing every pair. */
export function createMixIndex(tracks: ChainTrack[]): MixIndex {
  const rank = new Map<string, number>();
  const buckets = new Map<string, ChainTrack[]>();
  tracks.forEach((t, i) => {
    rank.set(t.trackId, i);
    const bucket = buckets.get(t.camelotKey!);
    if (bucket) bucket.push(t);
    else buckets.set(t.camelotKey!, [t]);
  });
  const lists = new Map<string, ChainTrack[]>();
  const sets = new Map<string, Set<string>>();

  function neighbours(t: ChainTrack): ChainTrack[] {
    const cached = lists.get(t.trackId);
    if (cached) return cached;
    const out: ChainTrack[] = [];
    if (hasSomeData(t)) {
      // Without a key every bucket is a candidate; without a tempo, every tempo.
      const keys = validKey(t) ? compatibleKeys(t.camelotKey!) : [...buckets.keys()];
      const tempo = validTempo(t) ? t.bpm! : null;
      for (const key of keys) {
        for (const other of buckets.get(key) ?? []) {
          if (other.trackId === t.trackId) continue;
          if (tempo !== null && !tempoNear(tempo, other.bpm!)) continue;
          if (mixesBothWays(t, other)) out.push(other);
        }
      }
      out.sort((a, b) => rank.get(a.trackId)! - rank.get(b.trackId)!);
    }
    lists.set(t.trackId, out);
    return out;
  }

  function neighbourIds(t: ChainTrack): Set<string> {
    let set = sets.get(t.trackId);
    if (!set) {
      set = new Set(neighbours(t).map((n) => n.trackId));
      sets.set(t.trackId, set);
    }
    return set;
  }

  return { neighbours, neighbourIds };
}

function dedupe(tracks: ChainTrack[]): ChainTrack[] {
  const seen = new Set<string>();
  return tracks.filter((t) => (seen.has(t.trackId) ? false : (seen.add(t.trackId), true)));
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const out: T[][] = [];
  items.forEach((item, i) => {
    for (const rest of permutations([...items.slice(0, i), ...items.slice(i + 1)])) out.push([item, ...rest]);
  });
  return out;
}

type Cost = [clashes: number, outside: number, ms: number];

function compareCost(a: Cost, b: Cost): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

export function buildChain(input: ChainInput): ChainResult {
  const [minMs, maxMs] = input.durationMs;
  const targetMs = (minMs + maxMs) / 2;
  const newShare = Math.max(0, input.newShare);

  const picks = dedupe(input.picks);
  const pickIds = new Set(picks.map((p) => p.trackId));
  // Picks with a tempo or a key are placed by it. Picks with neither cannot
  // be judged against anything, so they open the set.
  const dataPicks = picks.filter(hasSomeData);
  const blankPicks = picks.filter((p) => !hasSomeData(p));
  const picksMs = picks.reduce((s, p) => s + p.durationMs, 0);

  const usable = dedupe(input.pool)
    .filter((t) => hasData(t) && !pickIds.has(t.trackId) && (newShare > 0 || !t.isNew))
    .sort(
      (a, b) =>
        Number(b.inGenres) - Number(a.inGenres) || b.score - a.score || (a.trackId < b.trackId ? -1 : a.trackId > b.trackId ? 1 : 0)
    );
  const index = createMixIndex(usable);

  const avgMs = usable.length ? usable.reduce((s, t) => s + t.durationMs, 0) / usable.length : 240_000;
  const newBudget = Math.floor(newShare * Math.max(picks.length, Math.round(targetMs / avgMs)));

  // ---- Connecting two picks ----

  /** Shortest run of allowed tracks from a to b, at most MAX_BRIDGE long. Null when there is none. */
  function search(a: ChainTrack, b: ChainTrack, allowed: (t: ChainTrack) => boolean): ChainTrack[] | null {
    const intoB = index.neighbourIds(b);
    const parent = new Map<string, ChainTrack | null>();
    const seen = new Set([a.trackId, b.trackId]);
    let frontier = [a];
    for (let depth = 1; depth <= MAX_BRIDGE && frontier.length; depth++) {
      const next: ChainTrack[] = [];
      for (const node of frontier) {
        for (const n of index.neighbours(node)) {
          if (seen.has(n.trackId) || !allowed(n)) continue;
          seen.add(n.trackId);
          parent.set(n.trackId, node === a ? null : node);
          if (intoB.has(n.trackId)) {
            const path: ChainTrack[] = [];
            for (let at: ChainTrack | null = n; at; at = parent.get(at.trackId) ?? null) path.unshift(at);
            return path;
          }
          next.push(n);
        }
      }
      frontier = next;
    }
    return null;
  }

  interface Limits {
    used: Set<string>;
    msLeft: number;
    newLeft: number;
  }

  /** Tracks to put between a and b: [] when they mix directly, null when nothing connects them. */
  function bridge(a: ChainTrack, b: ChainTrack, limits: Limits, insideFirst = true): ChainTrack[] | null {
    if (mixesBothWays(a, b)) return [];
    if (limits.msLeft <= 0) return null;
    const fits = (path: ChainTrack[] | null) =>
      path !== null &&
      path.reduce((s, t) => s + t.durationMs, 0) <= limits.msLeft &&
      path.filter((t) => t.isNew).length <= limits.newLeft;
    // Inside the genres first; outside only when that finds nothing.
    for (const insideOnly of insideFirst ? [true, false] : [false]) {
      const base = (t: ChainTrack) => !limits.used.has(t.trackId) && (!insideOnly || t.inGenres);
      const any = limits.newLeft > 0 ? search(a, b, base) : null;
      if (fits(any)) return any;
      const played = search(a, b, (t) => base(t) && !t.isNew);
      if (fits(played)) return played;
    }
    return null;
  }

  interface Run {
    chain: ChainTrack[];
    cost: Cost;
  }

  function realize(order: ChainTrack[], insideFirst: boolean): Run {
    const used = new Set<string>();
    const chain: ChainTrack[] = [];
    let ms = picksMs;
    let fresh = 0;
    let clashes = 0;
    let outside = 0;
    order.forEach((pick, i) => {
      if (i > 0) {
        const path = bridge(order[i - 1], pick, { used, msLeft: maxMs - ms, newLeft: newBudget - fresh }, insideFirst);
        if (path === null) clashes++;
        for (const t of path ?? []) {
          used.add(t.trackId);
          chain.push(t);
          ms += t.durationMs;
          if (t.isNew) fresh++;
          if (!t.inGenres) outside++;
        }
      }
      chain.push(pick);
    });
    return { chain, cost: [clashes, outside, ms] };
  }

  // ---- Order of the picks ----

  const pairCosts = new Map<string, Cost>();
  function pairCost(a: ChainTrack, b: ChainTrack): Cost {
    const key = a.trackId < b.trackId ? `${a.trackId}|${b.trackId}` : `${b.trackId}|${a.trackId}`;
    let cost = pairCosts.get(key);
    if (!cost) {
      const path = bridge(a, b, { used: new Set(), msLeft: maxMs - picksMs, newLeft: newBudget });
      cost = path
        ? [0, path.filter((t) => !t.inGenres).length, path.reduce((s, t) => s + t.durationMs, 0)]
        : [1, 0, 0];
      pairCosts.set(key, cost);
    }
    return cost;
  }

  function orderCost(order: ChainTrack[]): Cost {
    const total: Cost = [0, 0, 0];
    for (let i = 1; i < order.length; i++) {
      const c = pairCost(order[i - 1], order[i]);
      total[0] += c[0];
      total[1] += c[1];
      total[2] += c[2];
    }
    return total;
  }

  let orders: ChainTrack[][];
  if (dataPicks.length <= MAX_PERMUTED_PICKS) {
    orders = permutations(dataPicks)
      .map((order, i) => ({ order, cost: orderCost(order), i }))
      .sort((a, b) => compareCost(a.cost, b.cost) || a.i - b.i)
      .slice(0, ORDERS_TRIED)
      .map((o) => o.order);
  } else {
    // Too many picks to try every order: walk to the cheapest next pick each time.
    const left = dataPicks.slice(1);
    const order = [dataPicks[0]];
    while (left.length) {
      const from = order[order.length - 1];
      let best = 0;
      for (let i = 1; i < left.length; i++) {
        if (compareCost(pairCost(from, left[i]), pairCost(from, left[best])) < 0) best = i;
      }
      order.push(left.splice(best, 1)[0]);
    }
    orders = [order];
  }

  let best: Run | null = null;
  for (const order of orders) {
    let run = realize(order, true);
    if (run.cost[0] > 0) {
      // An inside-genre bridge can be the long way round and use up the
      // length a later pair needed. Genres give way before a clash does, so
      // try again taking the shortest bridge from the whole pool.
      const direct = realize(order, false);
      if (compareCost(direct.cost, run.cost) < 0) run = direct;
    }
    if (!best || compareCost(run.cost, best.cost) < 0) best = run;
  }
  const chain = best ? best.chain : [];

  // ---- Fill to length ----

  const used = new Set(chain.map((t) => t.trackId));
  let ms = picksMs + chain.reduce((s, t) => s + (pickIds.has(t.trackId) ? 0 : t.durationMs), 0);
  let fresh = chain.filter((t) => t.isNew && !pickIds.has(t.trackId)).length;

  function sharesArtist(t: ChainTrack, at: number): boolean {
    for (let i = Math.max(0, at - ARTIST_WINDOW); i < Math.min(chain.length, at + ARTIST_WINDOW); i++) {
      if (chain[i].artistNames.some((name) => t.artistNames.includes(name))) return true;
    }
    return false;
  }

  function value(t: ChainTrack, at: number): number {
    const left = chain[at - 1];
    const right = chain[at];
    let v = t.score;
    if (t.isNew) v += NEW_BONUS;
    if (sharesArtist(t, at)) v -= ARTIST_PENALTY;
    if (left && right) {
      const lo = Math.min(left.energy, right.energy);
      const hi = Math.max(left.energy, right.energy);
      if (t.energy >= lo && t.energy <= hi) v += ENERGY_BONUS;
    }
    if (left && rateJoin(left, t).rating === 'clean') v += CLEAN_BONUS;
    if (right && rateJoin(t, right).rating === 'clean') v += CLEAN_BONUS;
    return v;
  }

  function bestInsert(insideOnly: boolean): { track: ChainTrack; at: number } | null {
    const length = blankPicks.length + chain.length;
    const eligible = (t: ChainTrack) =>
      !used.has(t.trackId) &&
      (!insideOnly || t.inGenres) &&
      ms + t.durationMs <= maxMs &&
      (!t.isNew || fresh + 1 <= newShare * (length + 1));

    let found: { track: ChainTrack; at: number } | null = null;
    let foundValue = -Infinity;
    const consider = (t: ChainTrack, at: number) => {
      if (!eligible(t)) return;
      const v = value(t, at);
      if (v > foundValue) {
        found = { track: t, at };
        foundValue = v;
      }
    };

    if (chain.length === 0) {
      for (const t of usable) consider(t, 0);
      return found;
    }
    for (let at = 0; at <= chain.length; at++) {
      const left = chain[at - 1];
      const right = chain[at];
      if (!left) for (const t of index.neighbours(right)) consider(t, at);
      else if (!right) for (const t of index.neighbours(left)) consider(t, at);
      else if (mixesBothWays(left, right)) {
        const intoRight = index.neighbourIds(right);
        for (const t of index.neighbours(left)) if (intoRight.has(t.trackId)) consider(t, at);
      } else {
        // Already a clash here: a track that mixes with one side does not add another.
        for (const t of index.neighbours(left)) consider(t, at);
        for (const t of index.neighbours(right)) consider(t, at);
      }
    }
    return found;
  }

  while (ms < targetMs) {
    // Outside the genres only while the set is still short of its minimum.
    const next = bestInsert(true) ?? (ms < minMs ? bestInsert(false) : null);
    if (!next) break;
    chain.splice(next.at, 0, next.track);
    used.add(next.track.trackId);
    ms += next.track.durationMs;
    if (next.track.isNew) fresh++;
  }

  // ---- Shape: build before the peak ----

  const peak = Math.max(...chain.map((t) => t.energy));
  if (chain.length > 2 && peak > Math.min(...chain.map((t) => t.energy))) {
    const at = chain.map((t, i) => (t.energy === peak ? i : -1)).filter((i) => i >= 0);
    const mean = at.reduce((s, i) => s + i, 0) / at.length;
    if (mean < (chain.length - 1) / 3) chain.reverse();
  }

  const order = [...blankPicks, ...chain];
  let clashes = 0;
  for (let i = 0; i < order.length - 1; i++) {
    if (rateJoin(order[i], order[i + 1]).rating === 'clash') clashes++;
  }
  return {
    trackIds: order.map((t) => t.trackId),
    clashes,
    outsideGenreIds: order.filter((t) => !t.inGenres && !pickIds.has(t.trackId)).map((t) => t.trackId),
  };
}
