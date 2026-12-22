/** Per warm instance. A cold start checks immediately and failed scans can retry next tick. */
export function periodicScan(scan: () => Promise<number>, intervalMs: number, now = Date.now) {
  let next = 0;
  let running = false;
  return async () => {
    if (running || now() < next) return 0;
    running = true;
    try {
      const count = await scan();
      next = now() + intervalMs;
      return count;
    } finally {
      running = false;
    }
  };
}
