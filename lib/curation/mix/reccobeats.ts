// ReccoBeats: tempo and key by Spotify track id, 40 ids per request, no key.
// Items come back in no promised order and only for tracks it knows, so
// each one is matched by the Spotify id at the end of its href.

import { camelotFromPitch } from './camelot';
import { classifyHttpStatus, sanityBpm } from './sources';

export type MixValues = { bpm: number | null; camelotKey: string | null };

const ENDPOINT = 'https://api.reccobeats.com/v1/audio-features';
const MAX_IDS = 40;

function spotifyIdFromHref(href: unknown): string | null {
  if (typeof href !== 'string') return null;
  const match = href.match(/\/track\/([A-Za-z0-9]+)/);
  return match ? match[1] : null;
}

export function parseReccoBeats(json: unknown): Map<string, MixValues> {
  const out = new Map<string, MixValues>();
  const content = (json as { content?: unknown } | null)?.content;
  if (!Array.isArray(content)) return out;
  for (const raw of content) {
    const item = raw as { href?: unknown; tempo?: unknown; key?: unknown; mode?: unknown } | null;
    const id = spotifyIdFromHref(item?.href);
    if (!id) continue;
    const bpm = sanityBpm(item?.tempo);
    const camelotKey =
      typeof item?.key === 'number' && typeof item?.mode === 'number'
        ? camelotFromPitch(item.key, item.mode)
        : null;
    if (bpm === null && camelotKey === null) continue;
    out.set(id, { bpm, camelotKey });
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ReccoBeatsResult {
  found: Map<string, MixValues>;
  /** Ids whose request finished; an id here and not in `found` has no data. */
  completedIds: string[];
  rateLimited: boolean;
  /** Chunks the service refused (4xx); their ids count as nothing found. */
  rejectedChunks: number;
  /** Set when a later request failed; everything before it was kept. */
  error?: string;
}

export async function fetchReccoBeats(
  spotifyIds: string[],
  opts: {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    pauseMs?: number;
    /** Called with each finished chunk before the next request. */
    onChunk?: (found: Map<string, MixValues>, chunkIds: string[]) => Promise<void>;
  } = {}
): Promise<ReccoBeatsResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const pauseMs = opts.pauseMs ?? 400;
  const ids = [...new Set(spotifyIds)];
  const result: ReccoBeatsResult = { found: new Map(), completedIds: [], rateLimited: false, rejectedChunks: 0 };

  for (let i = 0; i < ids.length; i += MAX_IDS) {
    if (i > 0 && pauseMs > 0) await sleep(pauseMs);
    const chunk = ids.slice(i, i + MAX_IDS);
    const chunkFound = new Map<string, MixValues>();
    try {
      const res = await fetchImpl(`${ENDPOINT}?ids=${chunk.join(',')}`, { signal: opts.signal });
      const cls = classifyHttpStatus(res.status);
      if (cls === 'rate-limited') {
        result.rateLimited = true;
        break;
      }
      if (cls === 'transient') throw new Error(`api.reccobeats.com responded ${res.status}`);
      if (cls === 'permanent') {
        // Retrying a refused chunk cannot help; treat it as nothing found
        // so a backfill can move past it.
        result.rejectedChunks++;
      } else {
        for (const [id, values] of parseReccoBeats(await res.json())) {
          // Only ids we asked about; never trust an extra item.
          if (chunk.includes(id)) chunkFound.set(id, values);
        }
      }
    } catch (e) {
      // Nothing finished yet: let the caller see the failure. Otherwise
      // keep what finished and report where it stopped.
      if (result.completedIds.length === 0) throw e;
      result.error = e instanceof Error ? e.message : String(e);
      break;
    }
    for (const [id, values] of chunkFound) result.found.set(id, values);
    result.completedIds.push(...chunk);
    if (opts.onChunk) await opts.onChunk(chunkFound, chunk);
  }
  return result;
}
