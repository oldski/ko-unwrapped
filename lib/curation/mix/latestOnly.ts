/**
 * Wraps an async function so that only the most recent call's answer is
 * delivered. An earlier call that answers late resolves to null, whether it
 * succeeded or failed: its answer is for a question nobody is asking any more.
 */
export function latestOnly<A extends unknown[], R>(fn: (...args: A) => Promise<R>): (...args: A) => Promise<R | null> {
  let latest = 0;
  return async (...args: A) => {
    const mine = ++latest;
    try {
      const result = await fn(...args);
      return mine === latest ? result : null;
    } catch (e) {
      if (mine === latest) throw e;
      return null;
    }
  };
}
