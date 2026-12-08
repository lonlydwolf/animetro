// Remembers fn's answer per key for the page's lifetime. Calls made while the first is still running share it;
// a failure isn't remembered, so the next call tries again.
// key(...args) picks what calls count as the same; by default the first argument.
export function memo<A extends unknown[], R, K = A[0]>(fn: (...args: A) => R | PromiseLike<R>, key: (...args: A) => K = (...args: A) => args[0] as K): (...args: A) => Promise<R> {
  const seen = new Map<K, Promise<R>>();
  return (...args: A): Promise<R> => {
    const k = key(...args);
    if (!seen.has(k)) {
      const p = Promise.resolve().then(() => fn(...args));
      seen.set(k, p);
      p.catch(() => { if (seen.get(k) === p) seen.delete(k); });
    }
    return seen.get(k)!; // set just above if it wasn't there
  };
}
