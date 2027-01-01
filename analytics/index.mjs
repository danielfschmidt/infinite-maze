// Neon Function "mazestats". Only this server receives DATABASE_URL.
import { createHash } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import {recordEngagement,engagementDashboard} from './engagement.mjs';

const origin = 'https://infinite-maze.danielfschmidt.com';
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Cache-Control': 'no-store',
  'Vary': 'Origin'
};
const empty = status => new Response(null, { status, headers });
const size = 30;

// Per-instance burst guard. Clients can safely retry the latest total.
let credits = 120, last = Date.now();
function accept() {
  const now = Date.now();
  credits = Math.min(120, credits + (now - last) / 250);
  last = now;
  if (credits < 1) return false;
  credits--;
  return true;
}

async function record(request, sql) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'text/plain') return empty(415);
  if (Number(request.headers.get('content-length')) > 128) return empty(413);
  let body = '';
  for await (const chunk of request.body ?? []) {
    if (body.length + chunk.length > 128) return empty(413);
    body += new TextDecoder().decode(chunk);
  }
  const match = /^([0-9a-f]{64}):([1-9][0-9]{0,6})$/.exec(body);
  if (!match || Number(match[2]) > 1000000) return empty(400);
  const key = createHash('sha256').update(match[1]).digest('hex');
  const total = Number(match[2]);
  // A retry or late arrival can never decrease or double the counter.
  await sql`
    INSERT INTO public.maze_sessions (write_hash, levels) VALUES (${key}, ${total})
    ON CONFLICT (write_hash) DO UPDATE SET levels = excluded.levels
    WHERE maze_sessions.levels < excluded.levels`;
  return empty(204);
}

async function dashboard(url, sql) {
  const before = url.searchParams.get('before') ?? null;
  if (before !== null && !/^[1-9][0-9]{0,17}$/.test(before)) return empty(400);
  const [totals, rows] = await sql.transaction([
    sql`SELECT count(*) AS sessions, coalesce(sum(levels), 0) AS levels,
               coalesce(max(levels), 0) AS best FROM public.maze_sessions`,
    sql`SELECT id, started_at AS started, levels FROM public.maze_sessions
        WHERE id < coalesce(${before}::bigint, 9223372036854775807)
        ORDER BY id DESC LIMIT ${size + 1}`
  ], { isolationLevel: 'RepeatableRead' });
  return Response.json({ ...totals[0], rows: rows.slice(0, size), more: rows.length > size }, { headers });
}

export function handler(connect, site = origin) {
  return async function fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== '/' && url.pathname !== '/engagement') return empty(404);
    const source = request.headers.get('origin');
    if (source !== site && (source || request.method !== 'GET')) return empty(403);
    if (!accept()) return empty(429);
    try {
      const sql = connect();
      if (url.pathname === '/engagement') {
        if (request.method === 'POST') return empty(await recordEngagement(request,sql));
        if (request.method === 'GET') {
          const data = await engagementDashboard(url,sql);
          return data ? Response.json(data,{headers}) : empty(400);
        }
        return empty(405);
      }
      if (request.method === 'GET') return await dashboard(url, sql);
      if (request.method === 'POST') return await record(request, sql);
      return empty(405);
    } catch {
      return empty(503);
    }
  };
}

export default { fetch: handler(() => neon(process.env.DATABASE_URL)) };
