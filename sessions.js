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

const engagementEndpoint = new URL('engagement', location.hostname === '127.0.0.1' ? location.origin : sessionEndpoint).href;
const engagement = (() => {
  const enabled = location.origin === 'https://infinite-maze.danielfschmidt.com' || location.hostname === '127.0.0.1';
  const random = size => Array.from(crypto.getRandomValues(new Uint8Array(size)),
    byte => byte.toString(16).padStart(2,'0')).join('');
  const visit = enabled ? random(32) : '';
  let visitor;
  const sent = new Set();
  if (enabled) {
    try {
      visitor = localStorage.getItem('infinite-maze.visitor.v1');
      if (!/^[0-9a-f]{64}$/.test(visitor || '')) {
        visitor = random(32);
        localStorage.setItem('infinite-maze.visitor.v1',visitor);
      }
    } catch { visitor = undefined; }
  }
  async function send(data, retries = 0) {
    if (!enabled) return;
    try {
      const response = await fetch(engagementEndpoint,{method:'POST',body:JSON.stringify(data),
        credentials:'omit',referrerPolicy:'no-referrer',keepalive:true});
      if (response.ok || (response.status < 500 && response.status !== 429)) return;
    } catch { /* Analytics must never interrupt play. */ }
    if (retries < 3) setTimeout(() => send(data,retries+1),2000 * 2 ** retries);
  }
  return {
    visit(stage) {
      if (!visitor || sent.has(stage)) return;
      sent.add(stage);
      send({stage,visitor,visit});
    },
    activity(token,kind,level) { if (token) send({token,kind,level,event:random(16)}); }
  };
})();
