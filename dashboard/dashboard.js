'use strict';
const byId = id => document.getElementById(id);
const rows = byId('rows'), statusLine = byId('status');
const refresh = byId('refresh'), more = byId('more');
const number = n => Number(n).toLocaleString();
const percent = (n,d) => Number(d) ? Math.round(100 * Number(n) / Number(d)) + '%' : '—';
const date = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const clock = new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
let cursor, readingOlder = false;
const descriptions = {signup:'signed up',enter:'entered the shared maze',explore:'switched to Auto-explore',manual:'switched to manual play','3d':'switched to 3D Walk',map:'switched to the map'};

function addRow(event) {
  const row = document.createElement('li');
  const icon = document.createElement('span');
  icon.className = 'event-icon ' + event.kind;
  icon.setAttribute('aria-hidden','true');
  icon.textContent = ({signup:'+',enter:'↗',level:'✓',explore:'◎',manual:'↖','3d':'◈',map:'▧',copy_text:'⧉'})[event.kind] || '·';
  const message = document.createElement('span');
  const name = document.createElement('strong');
  name.textContent = event.name;
  const action = event.kind === 'level' ? 'completed goal ' + event.level
    : event.kind==='copy_text' ? 'clicked Copy text for level '+event.level : descriptions[event.kind];
  message.append(name,' ' + (action || 'played'));
  const time = document.createElement('time');
  time.dateTime = event.time;
  time.textContent = date.format(new Date(event.time));
  row.append(icon,message,time);
  rows.append(row);
}
function renderTraffic(data) {
  const traffic = data.traffic.map(row => ({...row,landing:Number(row.landing),maze:Number(row.maze),solo:Number(row.solo),converted:Number(row.converted)}));
  const totals = traffic.reduce((sum,row) => {
    for (const kind of ['landing','maze','solo','converted']) sum[kind] += row[kind];
    return sum;
  },{landing:0,maze:0,solo:0,converted:0});
  for (const key of ['landing','maze','solo']) {
    byId(key).textContent = number(totals[key]);
    byId(key+'-detail').textContent = number(data.audience[key]) + ' unique browsers';
  }
  byId('conversion').textContent = percent(totals.converted,totals.landing);
  const chart = byId('chart');
  byId('chart-start').textContent = traffic[0]?.day || '';
  byId('chart-end').textContent = traffic.at(-1)?.day || '';
  chart.replaceChildren();
  const max = Math.max(1,...traffic.flatMap(row=>[row.landing,row.maze,row.solo]));
  for (const row of traffic) {
    const group = document.createElement('div');
    group.className = 'day';
    group.title = `${row.day} · Landing ${row.landing} · Maze ${row.maze} · Solo ${row.solo}`;
    group.setAttribute('aria-label',group.title);
    for (const kind of ['landing','maze','solo']) {
      const bar = document.createElement('i');
      bar.className = kind;
      bar.style.height = `${row[kind] / max * 100}%`;
      group.append(bar);
    }
    chart.append(group);
  }
  const r = data.retention;
  for (const [id,n,d] of [['returning',r.returning,r.players],['d1',r.d1_returned,r.d1_eligible],['d7',r.d7_returned,r.d7_eligible]]) {
    byId(id).textContent = percent(n,d);
    byId(id+'-detail').textContent = Number(d) ? `${number(n)} of ${number(d)} browsers` : 'Awaiting cohort data';
  }
  byId('coverage').textContent = data.started ? 'Tracking since ' + date.format(new Date(data.started)) + '. Earlier activity has no recorded timestamps.' : 'Waiting for engagement tracking.';
}
async function load(older = false) {
  if (refresh.disabled) return;
  refresh.disabled = more.disabled = true;
  const url = new URL(engagementEndpoint);
  if (older) url.searchParams.set('before',cursor);
  try {
    const response = await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('Unavailable');
    const data = await response.json();
    if (!older) {
      readingOlder = false;
      rows.replaceChildren();
      renderTraffic(data);
    } else readingOlder = true;
    data.rows.forEach(addRow);
    cursor = data.rows.at(-1)?.id;
    more.hidden = !data.more;
    statusLine.textContent = rows.children.length ? 'Updated at ' + clock.format(new Date()) : 'No recorded activity yet.';
  } catch { statusLine.textContent = 'Couldn’t load engagement. Please refresh.'; }
  finally { refresh.disabled = more.disabled = false; }
}
refresh.onclick = () => load();
more.onclick = () => load(true);
document.addEventListener('visibilitychange',() => {if (!document.hidden && !readingOlder) load()});
load();
let activeUntil = Date.now()+300000;
for (const event of ['pointerdown','keydown','visibilitychange']) document.addEventListener(event,()=>activeUntil=Date.now()+300000);
setInterval(()=>{if(!document.hidden && !readingOlder && Date.now()<activeUntil) load()},30000);
