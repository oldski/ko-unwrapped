import { describe, it, expect } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { fillBlanksSet } from '@/lib/curation/mix/mixWrite';
import { NEWEST_FIRST } from '@/lib/curation/mix/enrichNewTracks';
import { backfillCursor } from '@/lib/curation/mix/backfillReccoBeats';

const render = (s: unknown) => new PgDialect().sqlToQuery(s as SQL);

describe('fillBlanksSet', () => {
  it('lets the database keep a stored value: every write is a coalesce', () => {
    const set = fillBlanksSet({ bpm: 120, camelotKey: '8A' }, 'reccobeats', 'whenComplete')!;
    const bpm = render(set.bpm);
    expect(bpm.sql).toMatch(/^coalesce\((?:"tracks"\.)?"bpm", \$1\)$/);
    expect(bpm.params).toEqual([120]);
    const key = render(set.camelotKey);
    expect(key.sql).toMatch(/^coalesce\((?:"tracks"\.)?"camelot_key", \$1\)$/);
    expect(key.params).toEqual(['8A']);
  });
  it('never mentions a column the source has no value for', () => {
    const set = fillBlanksSet({ bpm: null, camelotKey: '8A' }, 'deezer', 'always')!;
    expect('bpm' in set).toBe(false);
    expect('camelotKey' in set).toBe(true);
  });
  it('decides the source label from the stored row, in SQL', () => {
    const src = render(fillBlanksSet({ bpm: 120, camelotKey: null }, 'reccobeats', 'whenComplete')!.mixSource);
    expect(src.sql).toContain(`'mixed'`);
    expect(src.sql).toMatch(/"bpm" is null/);
    expect(src.sql).not.toMatch(/"camelot_key" is null/);
    expect(src.params).toContain('reccobeats');
  });
  it('writes nothing at all when the source found nothing and no stamp is due', () => {
    expect(fillBlanksSet({ bpm: null, camelotKey: null }, 'reccobeats', 'whenComplete')).toBeNull();
  });
  it('only stamps the row when the source found nothing and a stamp is due', () => {
    const set = fillBlanksSet({ bpm: null, camelotKey: null }, '', 'always')!;
    expect(Object.keys(set)).toEqual(['mixCheckedAt']);
  });
  it('stamps a ReccoBeats row only when it ends with both values', () => {
    const stamp = render(fillBlanksSet({ bpm: 120, camelotKey: null }, 'reccobeats', 'whenComplete')!.mixCheckedAt);
    expect(stamp.sql).toMatch(/"camelot_key" is not null/);
    expect(stamp.sql).toMatch(/else (?:"tracks"\.)?"mix_checked_at"/);
  });
});

describe('the hourly lookup', () => {
  it('asks about the newest unchecked tracks first, so old misses cannot starve new tracks', () => {
    expect(render(NEWEST_FIRST).sql).toMatch(/"created_at" desc/);
  });
});

describe('backfillCursor', () => {
  const ids = ['a', 'b', 'c'];
  it('is done when a short page finished', () => {
    expect(backfillCursor({ ids, completed: ids, limit: 5, stopped: false })).toEqual({ nextAfter: null, done: true });
  });
  it('continues after the last id of a full page', () => {
    expect(backfillCursor({ ids, completed: ids, limit: 3, stopped: false })).toEqual({ nextAfter: 'c', done: false });
  });
  it('resumes after the finished part when the run stopped early', () => {
    expect(backfillCursor({ ids, completed: ['a', 'b'], limit: 5, stopped: true })).toEqual({ nextAfter: 'b', done: false });
  });
  it('never skips an unfinished id that sits before a finished one', () => {
    expect(backfillCursor({ ids, completed: ['a', 'c'], limit: 5, stopped: true })).toEqual({ nextAfter: 'a', done: false });
  });
  it('is not done when it stopped before finishing anything', () => {
    expect(backfillCursor({ ids, completed: [], limit: 5, stopped: true, after: 'x' })).toEqual({ nextAfter: 'x', done: false });
    expect(backfillCursor({ ids, completed: [], limit: 5, stopped: true })).toEqual({ nextAfter: null, done: false });
  });
  it('is done on an empty page', () => {
    expect(backfillCursor({ ids: [], completed: [], limit: 5, stopped: false, after: 'x' })).toEqual({ nextAfter: null, done: true });
  });
});
