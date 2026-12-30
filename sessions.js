'use strict';

const sessionEndpoint = 'https://br-blue-cell-boq9j1w0-mazestats.compute.c-11.us-east-2.aws.neon.tech/';

// Each game document gets a fresh, in-memory write key. Browsing history
// restores old mazes without calling recordGeneration again.
const reportLevel = (() => {
  if (location.origin !== 'https://infinite-maze.danielfschmidt.com' || !document.getElementById('map')) return () => {};
  const key = Array.from(crypto.getRandomValues(new Uint8Array(32)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  let total = 0, saved = 0, timer, retries = 0;
  async function send() {
    clearTimeout(timer);
    if (saved >= total) return;
    const count = total;
    try {
      const response = await fetch(sessionEndpoint, {
        method: 'POST', body: key + ':' + count, credentials: 'omit',
        referrerPolicy: 'no-referrer', keepalive: true
      });
      if (response.ok) saved = Math.max(saved, count);
    } catch { /* Gameplay works offline. Retry only the latest count. */ }
    if (count === total && saved < count && retries < 5) {
      timer = setTimeout(send, 2000 * 2 ** retries++);
    }
  }
  window.addEventListener('online', send);
  return () => {
    total++;
    retries = 0;
    send();
  };
})();
