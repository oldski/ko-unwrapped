import Anthropic from '@anthropic-ai/sdk';
import type { PoolTrack } from './types';
import { validateAnnotations, type SetAnnotations } from './validateAnnotations';

const MODEL = 'claude-sonnet-5-5';

function getClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
}

const TITLE_RULE = `Name the set the way a playful daylist would: all lowercase, 3-6 words, stacking a mood or two, the vibe or genre feel, and a time or setting the music fits ("hazy synth-pop rooftop sunday", "sad banger 2am drive", "sparkly kitchen disco"). Riff on the feeling instead of repeating tag names back; specific to this set, and a little silly is good. No artist or track names, no quotes or emoji, never the word "set" or a date.`;

const ANNOTATE_SYSTEM = `You write the notes for a finished DJ set in a personal set builder. The tracks and their order are final. They were chosen so that each track mixes into the next by tempo and key. You cannot add, remove or reorder tracks.

Write:
- For every track, a short placement note: what it does at this point in the set.
- For every adjacent pair, a one-line transition note. from_index is the position (starting at 0) of the first track of the pair.
- A 2-3 sentence narrative describing the set's journey.
- A title. ${TITLE_RULE}
Use each track's id exactly as given.`;

/** Notes and a title for a set that is already built. Never changes the set. */
export async function annotateSet(args: {
  seeds: PoolTrack[];
  ordered: PoolTrack[];
  /** Give up after this long. The caller already has the set and must not lose it waiting. */
  timeoutMs: number;
}): Promise<SetAnnotations> {
  const { seeds, ordered, timeoutMs } = args;
  const client = getClient();

  const lines = ordered
    .map(
      (p, i) =>
        `${i}. id:${p.trackId} | "${p.trackName}" by ${p.artistNames.join(', ')} | source:${p.source} | energy:${p.energy.toFixed(2)}${p.bpm != null ? ` | bpm:${Math.round(p.bpm)}` : ''}${p.camelotKey ? ` | key:${p.camelotKey}` : ''} | tags:${p.tags.join(',') || 'none'}${p.discoveryReason ? ` | why-suggested:${p.discoveryReason}` : ''}`
    )
    .join('\n');

  const user = `Seeds (the listener's picks): ${seeds.map((s) => `"${s.trackName}" by ${s.artistNames.join(', ')}`).join('; ')}

The set, in order (${ordered.length} tracks):
${lines}`;

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 8000,
    system: ANNOTATE_SYSTEM,
    messages: [{ role: 'user', content: user }],
    output_config: {
      format: {
        type: 'json_schema',
        schema: {
          type: 'object',
          properties: {
            placement_notes: {
              type: 'array',
              items: {
                type: 'object',
                properties: { track_id: { type: 'string' }, note: { type: 'string' } },
                required: ['track_id', 'note'],
                additionalProperties: false,
              },
            },
            transitions: {
              type: 'array',
              items: {
                type: 'object',
                properties: { from_index: { type: 'integer' }, note: { type: 'string' } },
                required: ['from_index', 'note'],
                additionalProperties: false,
              },
            },
            narrative: { type: 'string' },
            title: { type: 'string' },
          },
          required: ['placement_notes', 'transitions', 'narrative', 'title'],
          additionalProperties: false,
        },
      },
    },
  }, { timeout: timeoutMs, maxRetries: 0 });

  if (response.stop_reason !== 'end_turn') {
    throw new Error(`annotation stopped early: ${response.stop_reason}`);
  }
  const text = response.content.find((b) => b.type === 'text');
  if (!text || text.type !== 'text') throw new Error('annotation returned nothing');
  return validateAnnotations(JSON.parse(text.text), ordered.map((t) => t.trackId));
}
