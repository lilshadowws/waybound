// Stands in for Supabase's API gateway in the tests: one address for sign-in, REST and realtime.
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';

const PORT = 54321;
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
export function token(claims, secret = process.env.SECRET) {
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: 'supabase', iat: 1700000000, exp: 2000000000, ...claims })}`;
  return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;
}
const ANON = token({ role: 'anon' });
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'access-control-expose-headers': '*' };
const route = (url) => {
  if (url.startsWith('/auth/v1')) return [9999, url.slice(8) || '/'];
  if (url.startsWith('/rest/v1')) return [3000, url.slice(8) || '/'];
  if (url.startsWith('/realtime/v1/api')) return [4000, url.slice(12)];
  if (url.startsWith('/realtime/v1')) return [4000, '/socket' + url.slice(12)];
  return null;
};
const headers = (req, port) => {
  const h = { ...req.headers, host: port === 4000 ? 'realtime-dev.localhost' : '127.0.0.1' };
  if (port === 3000 && !h.authorization) h.authorization = 'Bearer ' + ANON;
  return h;
};
const server = http.createServer((req, res) => {
  if (req.url === '/anon') { res.writeHead(200, cors); res.end(ANON); return; }
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  const to = route(req.url);
  if (!to) { res.writeHead(404, cors); res.end(); return; }
  const up = http.request({ host: '127.0.0.1', port: to[0], path: to[1], method: req.method, headers: headers(req, to[0]) }, (r) => {
    const h = { ...r.headers }; for (const k of Object.keys(h)) if (k.startsWith('access-control')) delete h[k];
    res.writeHead(r.statusCode, { ...h, ...cors }); r.pipe(res);
  });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502, cors); res.end(); });
  req.pipe(up);
});
server.on('upgrade', (req, sock, head) => {
  const to = route(req.url);
  if (!to) { sock.destroy(); return; }
  const up = net.connect(to[0], '127.0.0.1', () => {
    const h = headers(req, to[0]);
    up.write(`${req.method} ${to[1]} HTTP/1.1\r\n${Object.entries(h).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    up.write(head); sock.pipe(up); up.pipe(sock);
  });
  const end = () => { sock.destroy(); up.destroy(); };
  up.on('error', end); sock.on('error', end); up.on('close', end); sock.on('close', end);
});
if (process.argv[1]?.endsWith('gateway.mjs')) server.listen(PORT, '127.0.0.1');
