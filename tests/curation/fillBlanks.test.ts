import { describe, it, expect } from 'vitest';
import { fillBlanks } from '@/lib/curation/mix/fillBlanks';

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
