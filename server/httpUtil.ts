// Fetch responses must have their body consumed or explicitly cancelled,
// even when we don't care about the content — otherwise undici can't
// release the underlying socket back to the connection pool. Left
// unconsumed across enough requests (e.g. a 60s poll loop hitting several
// hosts), this exhausts available connections and every subsequent
// fetch() starts failing with a bare "TypeError: fetch failed".
export async function drain(res: Response): Promise<void> {
  try {
    await res.body?.cancel()
  } catch {
    // best-effort; nothing else to do if cancellation itself fails
  }
}
