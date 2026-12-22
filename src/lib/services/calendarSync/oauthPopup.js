/**
 * Sign-in popup that does not depend on `window.opener`.
 *
 * Google's and Microsoft's sign-in pages can cut the link between the popup
 * and Study Hub (Cross-Origin-Opener-Policy). Then `popup.closed` reads
 * true while the window is still open, and `window.opener` is gone in the
 * popup. So the answer page (/oauth-callback.html, same origin) reports back
 * through a BroadcastChannel and localStorage as well, and a "closed" popup
 * only ends the wait after a grace period.
 */

export const CHANNEL = 'studyhub-oauth';
export const STORAGE_KEY = 'studyhub_oauth_result';
const CLOSED_GRACE_MS = 90_000;
const TOTAL_MS = 10 * 60_000;

export function redirectUri() {
  return `${window.location.origin}/oauth-callback.html`;
}

export function randomState() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Open `url` in a popup (call from a click, before any await) and resolve
 * with the answer page's parameters ({code} or {access_token, expires_in}).
 */
export function openAuthPopup(url, { state, name = 'studyhub-login', cancelText = 'Anmeldung abgebrochen.' } = {}) {
  const popup = window.open(url, name, 'width=520,height=680');
  if (!popup) {
    return Promise.reject(
      Object.assign(new Error('Das Anmeldefenster wurde vom Browser blockiert. Erlaube Pop-ups für diese Seite und versuch es nochmal.'), {
        code: 'popup_failed_to_open',
      }),
    );
  }
  return waitForAnswer(popup, state, cancelText);
}

export function waitForAnswer(popup, state, cancelText) {
  return new Promise((resolve, reject) => {
    let closedAt = 0;
    let channel = null;
    const started = Date.now();

    function finish(data) {
      if (!data || data.type !== CHANNEL || data.state !== state) return;
      cleanup();
      if (data.error) {
        reject(Object.assign(new Error(data.error_description || `Anmeldung abgelehnt (${data.error}).`), { code: data.error }));
      } else resolve(data);
    }
    const onMessage = (event) => {
      if (event.origin === window.location.origin) finish(event.data);
    };
    const onStorage = (event) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try {
        finish(JSON.parse(event.newValue));
      } catch {}
    };
    const timer = setInterval(() => {
      // A result written while this tab was not listening.
      try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        if (stored?.state === state) return finish(stored);
      } catch {}
      let closed = false;
      try {
        closed = popup.closed;
      } catch {}
      if (closed && !closedAt) closedAt = Date.now();
      if ((closedAt && Date.now() - closedAt > CLOSED_GRACE_MS) || Date.now() - started > TOTAL_MS) {
        cleanup();
        reject(Object.assign(new Error(cancelText), { code: 'popup_closed' }));
      }
    }, 500);

    function cleanup() {
      clearInterval(timer);
      window.removeEventListener('message', onMessage);
      window.removeEventListener('storage', onStorage);
      try {
        channel?.close();
      } catch {}
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {}
      try {
        popup.close();
      } catch {}
    }

    window.addEventListener('message', onMessage);
    window.addEventListener('storage', onStorage);
    try {
      channel = new BroadcastChannel(CHANNEL);
      channel.onmessage = (event) => finish(event.data);
    } catch {}
  });
}
