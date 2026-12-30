'use strict';
const byId = id => document.getElementById(id);
const rows = byId('rows'), statusLine = byId('status');
const refresh = byId('refresh'), more = byId('more');
const number = n => Number(n).toLocaleString();
const date = new Intl.DateTimeFormat(undefined, {year:'numeric', month:'short', day:'numeric'});
const clock = new Intl.DateTimeFormat(undefined, {hour:'numeric', minute:'2-digit'});
const zone = new Intl.DateTimeFormat(undefined,{timeZoneName:'short'}).formatToParts(new Date());
byId('zone').textContent = '(' + zone.find(p => p.type === 'timeZoneName').value + ')';
let cursor, sessionNumber, best;

function addRow(session, best) {
  const row = rows.insertRow();
  const name = document.createElement('th');
  name.scope = 'row';
  name.textContent = '#' + sessionNumber--;
  row.append(name);
  const started = new Date(session.started);
  const time = document.createElement('time');
  time.dateTime = started.toISOString();
  const hour = document.createElement('span');
  hour.textContent = clock.format(started);
  time.append(date.format(started), ' ', hour);
  row.insertCell().append(time);
  const levels = row.insertCell();
  levels.innerHTML = '<div class="level"><span class="track" aria-hidden="true"><span class="bar"></span></span><span class="count"></span></div>';
  levels.querySelector('.bar').style.width = (session.levels / best * 100) + '%';
  levels.querySelector('.count').textContent = number(session.levels);
}

async function load(older = false) {
  if (refresh.disabled) return;
  refresh.disabled = more.disabled = true;
  const url = new URL(sessionEndpoint);
  if (older) url.searchParams.set('before', cursor);
  try {
    const response = await fetch(url, {
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw Error('Unavailable');
    const data = await response.json();
    if (!older) {
      for (const key of ['sessions','levels','best']) byId(key).textContent = number(data[key]);
      rows.replaceChildren();
      sessionNumber = Number(data.sessions);
      best = Number(data.best);
    }
    for (const session of data.rows) addRow(session, best);
    cursor = data.rows.at(-1)?.id;
    more.hidden = !data.more;
    if (!older) statusLine.textContent = rows.children.length
      ? 'Updated at ' + clock.format(new Date())
      : 'No sessions yet. Start a maze to see the first one here.';
  } catch {
    statusLine.textContent = 'Couldn’t load sessions. Try refreshing in a moment.';
  } finally {
    refresh.disabled = more.disabled = false;
  }
}
refresh.onclick = () => load();
more.onclick = () => load(true);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && rows.children.length <= 30) load();
});
load();

// Keep recent sessions current while the dashboard is in use. Stop polling
// when hidden, reading older pages, or left unattended for five minutes.
let activeUntil = Date.now() + 300000;
function active() { activeUntil = Date.now() + 300000; }
for (const event of ['pointerdown', 'keydown', 'visibilitychange']) document.addEventListener(event, active);
setInterval(() => {
  if (!document.hidden && rows.children.length <= 30 && Date.now() < activeUntil) load();
}, 30000);
