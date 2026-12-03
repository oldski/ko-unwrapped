import { describe, it, expect } from 'vitest';
import { notesBudgetMs } from '@/lib/curation/agent/notesBudget';

describe('notesBudgetMs', () => {
  it('gives the notes what is left of the request, less a reserve to answer in', () => {
    expect(notesBudgetMs(40_000, 120_000)).toBe(70_000);
  });
  it('caps a long wait even when plenty of time is left', () => {
    expect(notesBudgetMs(1_000, 300_000)).toBe(90_000);
  });
  it('is zero when too little time is left to be worth asking', () => {
    expect(notesBudgetMs(104_000, 120_000)).toBe(0);
    expect(notesBudgetMs(200_000, 120_000)).toBe(0);
  });
});
