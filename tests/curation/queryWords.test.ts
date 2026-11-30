import { describe, it, expect } from 'vitest';
import { foldAccents, splitQueryWords } from '@/lib/curation/search/queryWords';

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
  it('ignores case and accents, so "royksopp" can find "Röyksopp"', () => {
    expect(splitQueryWords('Röyksopp')).toEqual(['%royksopp%']);
    expect(splitQueryWords('ROYKSOPP')).toEqual(['%royksopp%']);
    expect(splitQueryWords('Sigur Rós')).toEqual(['%sigur%', '%ros%']);
    expect(foldAccents('Beyoncé Mø Ñu')).toBe('beyonce mo nu');
  });
  it('keeps at most 6 words', () => {
    expect(splitQueryWords('a b c d e f g h')).toHaveLength(6);
  });
});
