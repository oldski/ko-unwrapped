import { describe, it, expect } from 'vitest';
import { latestOnly } from '@/lib/curation/mix/latestOnly';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('latestOnly', () => {
  it('delivers only the most recent call when an earlier one answers last', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const queue = [first, second];
    const run = latestOnly(() => queue.shift()!.promise);
    const a = run();
    const b = run();
    second.resolve('second');
    first.resolve('first');
    expect(await a).toBeNull();
    expect(await b).toBe('second');
  });

  it('delivers a call that nothing replaced', async () => {
    const run = latestOnly(async (x: number) => x * 2);
    expect(await run(4)).toBe(8);
  });

  it('swallows the failure of a call that was replaced', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const queue = [first, second];
    const run = latestOnly(() => queue.shift()!.promise);
    const a = run();
    const b = run();
    first.reject(new Error('late failure'));
    second.resolve('ok');
    expect(await a).toBeNull();
    expect(await b).toBe('ok');
  });

  it('passes on the failure of the latest call', async () => {
    const run = latestOnly(async () => {
      throw new Error('down');
    });
    await expect(run()).rejects.toThrow('down');
  });
});
