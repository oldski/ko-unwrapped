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
