/** Longer waits are better told to the user than sat out. */
const MAX_WAIT_SECONDS = 20;
const PAUSES_SECONDS = [2, 6];

function wait(seconds, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, seconds * 1000);
    signal?.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });
}

/**
 * Free services often refuse one request and take the next. Try again twice
 * on a short rate limit or an overloaded server, never on anything else.
 */
export async function withRetry(request, { signal, pause = wait, onWait = () => {} } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      const seconds = error?.retryAfter ?? PAUSES_SECONDS[attempt];
      const worthIt = (error?.code === 'rate-limit' || error?.code === 'server') && attempt < PAUSES_SECONDS.length && seconds <= MAX_WAIT_SECONDS;
      if (!worthIt || signal?.aborted) throw error;
      onWait(seconds);
      await pause(seconds, signal);
      if (signal?.aborted) throw error;
    }
  }
}
