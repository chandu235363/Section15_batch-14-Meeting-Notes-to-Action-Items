import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractWithProvider, ProviderError } from './lib/provider.mjs';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
try {
  const envFile = await readFile(resolve(root, '.env'), 'utf8');
  for (const line of envFile.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    const value = match[2].replace(/^(['"])(.*)\1$/, '$2');
    process.env[match[1]] = value;
  }
} catch { /* .env is optional; shell environment variables also work. */ }
const port = Number(process.env.PORT || 3000);

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 150_000) throw Object.assign(new Error('Notes are too long. Keep the request under 150 KB.'), { status: 413 });
  }
  try { return JSON.parse(body); }
  catch { throw Object.assign(new Error('Request body must be valid JSON.'), { status: 400 }); }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'POST' && url.pathname === '/api/extract') {
    try {
      const { notes, title = '' } = await readBody(req);
      if (typeof notes !== 'string' || !notes.trim()) return json(res, 400, { error: 'Paste meeting notes before extracting.' });
      if (typeof title !== 'string') return json(res, 400, { error: 'Meeting title must be text.' });
      const result = await extractWithProvider({ notes: notes.trim(), title: title.slice(0, 200) });
      return json(res, 200, result);
    } catch (error) {
      const status = error instanceof ProviderError ? error.status : (error.status || 500);
      return json(res, status, { error: error.message || 'Unexpected server error.', code: error.code || 'request_error' });
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed.' });
  let pathname;
  try { pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname); }
  catch { return json(res, 400, { error: 'Invalid path.' }); }
  const file = resolve(root, `.${pathname}`);
  if (!file.startsWith(`${root}${sep}`)) return json(res, 403, { error: 'Forbidden.' });
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8' };
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch { json(res, 404, { error: 'Page not found.' }); }
});

server.listen(port, () => console.log(`Minutes is running at http://localhost:${port}`));
