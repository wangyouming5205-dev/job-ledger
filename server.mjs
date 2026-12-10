import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
import { createStore, dayOf, guardPath } from './lib/store.mjs';

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
guardPath(ROOT);
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/manifest.json'), 'utf8'));
export const extensionId = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32).replace(/[0-9a-f]/g, c => String.fromCharCode(97 + parseInt(c, 16)));
export function createRecorder({ stateRoot = ROOT } = {}) {
  guardPath(stateRoot, ROOT);
  const store = createStore(path.join(stateRoot, 'data'), ROOT);
  const local = guardPath(path.join(stateRoot, '.local'), ROOT); fs.mkdirSync(local, { recursive: true });
  const tokenPath = path.join(local, 'token');
  const token = fs.existsSync(tokenPath) ? fs.readFileSync(tokenPath, 'utf8') : randomBytes(32).toString('hex');
  if (!fs.existsSync(tokenPath)) fs.writeFileSync(tokenPath, token);
  let collectorAt = null;
  const server = http.createServer(async (req, res) => {
    const host = req.headers.host || '';
    const address = server.address();
    const base = 'http://127.0.0.1:' + address.port;
    const origins = [base, 'http://localhost:' + address.port, 'chrome-extension://' + extensionId];
    const origin = req.headers.origin;
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'");
    function json(code, data) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); }
    if (!['127.0.0.1:' + address.port, 'localhost:' + address.port].includes(host)) return json(403, { error: '不接受此访问地址' });
    if (origin && !origins.includes(origin)) return json(403, { error: '此来源未获授权' });
    if (origin) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
    if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Recorder-Token'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS'); res.writeHead(204); return res.end(); }
    const url = new URL(req.url, base);
    try {
      if (url.pathname === '/healthz') return json(200, { service: 'job-ledger', version: manifest.version });
      if (url.pathname === '/api/bootstrap' && req.method === 'GET') return json(200, { token, date: dayOf(), extensionId, extensionPath: path.join(ROOT, 'extension'), collectorAt, version: manifest.version });
      if (url.pathname.startsWith('/api/')) {
        if (req.headers['x-recorder-token'] !== token) return json(401, { error: '请刷新记录页后重试' });
        if (origin === 'chrome-extension://' + extensionId && (req.method !== 'POST' || !['/api/records', '/api/collector/ping'].includes(url.pathname))) return json(403, { error: '采集插件只允许新增候选记录和检查连接' });
        let body = {};
        if (['POST', 'PATCH', 'DELETE'].includes(req.method)) {
          if (!origin || !origins.includes(origin)) return json(403, { error: '操作来源未获授权' });
          let raw = ''; for await (const chunk of req) { raw += chunk; if (raw.length > 24000) throw new Error('记录内容过长'); }
          if (raw) body = JSON.parse(raw);
        }
        if (url.pathname === '/api/collector/ping' && req.method === 'POST') { collectorAt = new Date().toISOString(); return json(200, { ok: true }); }
        if (url.pathname === '/api/summary' && req.method === 'GET') return json(200, store.summary(url.searchParams.get('date') || dayOf()));
        if (url.pathname === '/api/records' && req.method === 'GET') return json(200, { records: store.list(Object.fromEntries(url.searchParams)) });
        if (url.pathname === '/api/records' && req.method === 'POST') {
          const source = origin === 'chrome-extension://' + extensionId ? 'observed' : 'manual';
          if (source === 'observed') collectorAt = new Date().toISOString();
          return json(200, store.add(body, source));
        }
        const match = url.pathname.match(/^\/api\/records\/([a-f0-9-]+)$/);
        if (match && req.method === 'PATCH') return json(200, { record: store.update(match[1], body) });
        if (match && req.method === 'DELETE') { store.remove(match[1]); return json(200, { ok: true }); }
        if (url.pathname === '/api/export' && req.method === 'POST') {
          const records = store.list(body.date ? { date: body.date } : {});
          const quote = value => '"' + String(value || '').replace(/^[=+\-@]/, "'$&").replaceAll('"', '""') + '"';
          const lines = [['公司', '岗位', '动作', '状态', '时间', '链接', '备注'], ...records.map(r => [r.company, r.title, r.action === 'contact' ? '发起沟通' : '发送简历', r.status, r.occurredAt, r.url, r.note])];
          const directory = guardPath(path.join(stateRoot, 'exports'), ROOT); fs.mkdirSync(directory, { recursive: true });
          const file = guardPath(path.join(directory, '投递记录-' + (body.date || dayOf()) + '-' + Date.now() + '.csv'), ROOT);
          fs.writeFileSync(file, '\ufeff' + lines.map(line => line.map(quote).join(',')).join('\r\n'));
          return json(200, { path: file, count: records.length });
        }
        return json(404, { error: '接口不存在' });
      }
      const files = { '/': 'index.html', '/app.js': 'app.js', '/style.css': 'style.css' };
      if (req.method !== 'GET' || !files[url.pathname]) return json(404, { error: '页面不存在' });
      const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
      const file = path.join(ROOT, 'public', files[url.pathname]);
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] + '; charset=utf-8' }); res.end(fs.readFileSync(file));
    } catch (error) { json(400, { error: error.message || '操作失败' }); }
  });
  server.on('close', () => store.close());
  return { server, store, token };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { server } = createRecorder();
  server.listen(4317, '127.0.0.1', () => console.log('投递记录器已启动：http://127.0.0.1:4317'));
  server.on('error', error => { console.error(error.code === 'EADDRINUSE' ? '4317 端口已被占用，请检查已启动的记录器。' : error.message); process.exitCode = 1; });
  process.on('SIGINT', () => server.close()); process.on('SIGTERM', () => server.close());
}
