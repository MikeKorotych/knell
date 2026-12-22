import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { IncomingMessage, ServerResponse, createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import { Db } from './db';
import { Lobby } from './lobby';

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.bin': 'application/octet-stream', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
export interface Opts { port: number; host?: string; db: string; root?: string; handler?: (q: IncomingMessage, s: ServerResponse) => void; seed?: number; wait?: number; keep?: number }

/** Behind a proxy the socket is the proxy's. KNELL_PROXY=1 trusts the last X-Forwarded-For entry; a header name trusts that header. */
function address(q: IncomingMessage) { const via = process.env.KNELL_PROXY, h = via && q.headers[via === '1' ? 'x-forwarded-for' : via.toLowerCase()]; return (h ? String(h).split(',').pop()!.trim() : '') || (q.socket.remoteAddress ?? ''); }

const PACK = new Set(['.html', '.js', '.css', '.json', '.bin', '.svg']), packed = new Map<string, Promise<Buffer>>(), squeeze = promisify(gzip);
/** one file with an ETag, so a returning player downloads nothing, and gzip (packed once, kept in memory) for a first visit */
function serveFile(q: IncomingMessage, s: ServerResponse, f: string) {
  const st = statSync(f), zip = PACK.has(extname(f)) && /\bgzip\b/.test(String(q.headers['accept-encoding'] ?? '')), tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}${zip ? '-z' : ''}"`; s.setHeader('etag', tag); s.setHeader('vary', 'accept-encoding');
  if (q.headers['if-none-match'] === tag) { s.statusCode = 304; s.end(); return; }
  const raw = () => { s.setHeader('content-length', st.size); if (q.method === 'HEAD') { s.end(); return; } createReadStream(f).on('error', () => s.destroy()).pipe(s); }; if (!zip) { raw(); return; }
  const key = f + tag; let b = packed.get(key); if (!b) { b = readFile(f).then((d) => squeeze(d, { level: 7 })); packed.set(key, b); b.catch(() => packed.delete(key)); }
  b.then((d) => { s.setHeader('content-encoding', 'gzip'); s.setHeader('content-length', d.length); s.end(q.method === 'HEAD' ? undefined : d); }, () => { s.statusCode = 500; s.end(); });
}

export function start(o: Opts): Promise<{ port: number; lobby: Lobby; db: Db; close(): Promise<void> }> {
  const db = new Db(o.db), lobby = new Lobby(db, { seed: o.seed, wait: o.wait, keep: o.keep }), root = o.root ? resolve(o.root) : '';
  const http = createServer((q, s) => {
    let path = '/'; try { path = decodeURIComponent((q.url ?? '/').split('?')[0]); } catch { s.statusCode = 400; s.end(); return; } if (path === '/health') { s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ ok: true, online: lobby.conns.size, matches: lobby.rooms.size, tick: +lobby.load.toFixed(2) })); return; }
    if (o.handler) { o.handler(q, s); return; } if (!root) { s.statusCode = 404; s.end(); return; }
    let f = normalize(join(root, path === '/' ? 'index.html' : path)); if (f !== root && !f.startsWith(root + sep)) { s.statusCode = 403; s.end(); return; } if (!existsSync(f) || !statSync(f).isFile()) { if (extname(f)) { s.statusCode = 404; s.end(); return; } f = join(root, 'index.html'); }
    s.setHeader('content-type', MIME[extname(f)] ?? 'application/octet-stream'); s.setHeader('x-content-type-options', 'nosniff'); s.setHeader('cache-control', f.includes(`${sep}build${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache'); serveFile(q, s, f);
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16384, perMessageDeflate: false });
  http.on('upgrade', (q, sock, head) => { if ((q.url ?? '').split('?')[0] !== '/ws') { sock.destroy(); return; } const from = q.headers.origin; let same = true; try { same = !from || new URL(from).host === q.headers.host; } catch { same = false; } if (!same) { sock.destroy(); return; } sock.on('error', () => sock.destroy()); wss.handleUpgrade(q, sock, head, (ws) => lobby.add(ws, address(q))); });
  const beat = setInterval(() => { for (const c of lobby.conns) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; c.ws.ping(); } }, 15000);
  return new Promise((ok, no) => { http.once('error', no); http.listen(o.port, o.host, () => ok({ port: (http.address() as { port: number }).port, lobby, db, close: async () => { clearInterval(beat); lobby.close(); wss.close(); await new Promise<void>((r) => { http.close(() => r()); http.closeAllConnections(); }); db.close(); } })); });
}

if (process.env.KNELL_MAIN || import.meta.url.endsWith('/server.mjs')) {
  const s = await start({ port: +(process.env.PORT ?? 8080), db: process.env.KNELL_DB ?? 'data/knell.db', root: process.env.KNELL_ROOT ?? join(import.meta.dirname, 'client') });
  console.log(`KNELL слушает порт ${s.port}`); const stop = () => { void s.close().then(() => process.exit(0)); }; process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
