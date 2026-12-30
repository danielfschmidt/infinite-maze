import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { handler } from './index.mjs';

const db = new PGlite();
await db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
// Adapt the same parameterized statements to in-memory Postgres.
function sql(parts, ...values) {
  const query = parts.reduce((s, part, i) => s + '$' + i + part);
  return db.query(query, values).then(r => r.rows);
}
sql.transaction = queries => Promise.all(queries);
const serve = handler(() => sql);
const origin = 'https://infinite-maze.danielfschmidt.com';
const call = (path = '', init) => serve(new Request('https://example.org/' + path, init));
const send = (body, site = origin) => call('', {method: 'POST', headers: {origin: site}, body});
const token = 'a'.repeat(64);
assert.equal((await send(token + ':1', 'https://other.invalid')).status, 403);
assert.equal((await send('bad')).status, 400);
assert.equal((await send(token + ':0')).status, 400);
assert.equal((await send(token + ':1000001')).status, 400);
assert.equal((await send('a'.repeat(129))).status, 413);
assert.equal((await call('?before=abc')).status, 400);
assert.equal((await (await call()).json()).rows.length, 0);
for (const n of [1,3,2,3]) assert.equal((await send(token + ':' + n)).status, 204);
const data = await (await call()).json();
assert.equal(data.rows.length, 1);
assert.equal(data.rows[0].levels, 3);
assert.deepEqual(Object.keys(data.rows[0]).sort(), ['id','levels','started']);
for (let i=0;i<31;i++) await send(String(i).padStart(64, '0') + ':1');
const page = await (await call()).json();
assert.equal(Number(page.sessions), 32);
assert.equal(Number(page.levels), 34);
assert.equal(page.best, 3);
assert.equal(page.more, true);
assert.equal(page.rows.length, 30);
const next = await (await call('?before=' + page.rows.at(-1).id)).json();
assert.equal(next.more, false);
assert.deepEqual(next.rows.at(-1), data.rows[0]);
assert.equal(new Set([...page.rows,...next.rows].map(r => r.id)).size, 32);
await db.close();
console.log('Passed validation, retry, isolation, totals and pagination checks.');
