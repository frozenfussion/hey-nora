#!/usr/bin/env node
import { appendFile } from 'node:fs';
import { setDefaultResultOrder } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { createReadStream, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream';
import WebSocket, { WebSocketServer } from 'ws';

setDefaultResultOrder('ipv4first');
const root = fileURLToPath(new URL('./dist/', import.meta.url));
const upstream = { hostname: 'localhost', family: 4, port: 8080 };
const types = {
  '.txt': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.vrm': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};
const routes = new Set([
  'GET /ollama/models',
  'POST /ollama/model',
  'GET /asr/models',
  'POST /asr/model',
  'POST /memories/clear',
  'GET /prompt-audio',
]);
const bridge = new WebSocketServer({ noServer: true, maxPayload: 2 ** 20, perMessageDeflate: false });

function sameOrigin(req) {
  const origin = req.headers.origin;
  const protocol = req.socket.encrypted ? 'https:' : 'http:';
  return !origin || origin === protocol + '//' + req.headers.host;
}
function reply(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(message);
}
async function handle(req, res) {
  try {
    if (!sameOrigin(req)) return reply(res, 403, 'Use the Hey Nora page.');
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const route = req.method + ' ' + path;
    if (route === 'GET /health') return reply(res, 200, 'Hey Nora is running');
    if (route === 'POST /diag') {
      // Page diagnostics (no audio, no personal data): appended to a local log file.
      let body = '';
      for await (const part of req) {
        body += part;
        if (body.length > 200000) break;
      }
      appendFile(new URL('../logs/page-diagnostics.log', import.meta.url), body + '\n', () => {});
      return reply(res, 204, '');
    }
    if (route === 'GET /voice') {
      // Older adapters advertise cache filenames while the Maeve preset is already loaded.
      const state = await fetch('http://localhost:8080/state', {
        signal: AbortSignal.timeout(5000),
      }).then((r) => r.json());
      res
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(
          JSON.stringify({
            loaded: state.last_prompt === 'maeve' && state.tts_ready,
            ready: state.session_ready,
          }),
        );
      return;
    }
    if (routes.has(route)) {
      if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json'))
        return reply(res, 415, 'Use JSON.');
      const proxy = http.request(
        {
          ...upstream,
          path,
          method: req.method,
          headers: req.method === 'POST' ? { 'Content-Type': 'application/json' } : {},
        },
        (remote) => {
          res.writeHead(remote.statusCode ?? 502, {
            'Content-Type': remote.headers['content-type'] ?? 'application/json',
            'Cache-Control': 'no-store',
          });
          pipeline(remote, res, () => {});
        },
      );
      proxy.setTimeout(90000, () => proxy.destroy(Error('timeout')));
      proxy.on('error', () => {
        if (!res.headersSent) reply(res, 502, 'Nora’s voice server is unavailable.');
        else res.destroy();
      });
      res.on('close', () => proxy.destroy());
      req.pipe(proxy);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return reply(res, 405, 'Method unavailable.');
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(resolve(root) + sep) || !types[extname(file)])
      return reply(res, 404, 'File unavailable.');
    const info = await stat(file);
    if (!info.isFile()) return reply(res, 404, 'File unavailable.');
    res.writeHead(200, {
      'Content-Type': types[extname(file)],
      'Content-Length': info.size,
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end();
    else pipeline(createReadStream(file), res, () => {});
  } catch (error) {
    if (!res.headersSent)
      reply(res, error.code === 'ENOENT' ? 404 : 502, 'Nora could not load this resource.');
    else res.destroy();
  }
}

// Turn-taking settings for Vui, sent before every conversation (Vui forgets
// them when it restarts). Its defaults decide you have finished after 0.3 s of
// silence, so a normal pause mid-sentence made Nora answer half a question.
const VUI_TURN_SETTINGS = { vad_stop_secs: 0.8, trailing_off_delay: 0.6 };
function tuneVui() {
  return fetch('http://localhost:8080/test/settings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(VUI_TURN_SETTINGS),
    signal: AbortSignal.timeout(3000),
  }).catch(() => {});
}
tuneVui();

function upgrade(req, socket, head) {
  if (req.url === '/v1/realtime') tuneVui();
  if (req.url !== '/v1/realtime' || !sameOrigin(req))
    return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  const upstreamWs = new WebSocket('ws://localhost:8080/v1/realtime', {
    family: 4,
    handshakeTimeout: 10000,
    perMessageDeflate: false,
  });
  let client;
  socket.on('close', () => upstreamWs.terminate());
  socket.on('error', () => upstreamWs.terminate());
  function rejected(status) {
    if (socket.destroyed || client) return;
    if (req.headers['sec-websocket-protocol'] === 'heynora.v1') {
      // Browsers conceal the HTTP status of a failed upgrade. Carry it in a close frame.
      bridge.handleUpgrade(req, socket, head, (ws) => {
        client = ws;
        ws.close(
          status === 409 ? 4409 : 4502,
          status === 409 ? 'Nora is already talking in another tab' : 'Voice server unavailable',
        );
      });
    } else {
      socket.end(
        'HTTP/1.1 ' +
          status +
          ' ' +
          (status === 409 ? 'Conflict' : 'Bad Gateway') +
          '\r\nConnection: close\r\n\r\n',
      );
    }
  }
  upstreamWs.on('unexpected-response', (_request, response) => {
    response.resume();
    rejected(response.statusCode === 409 ? 409 : 502);
    upstreamWs.terminate();
  });
  upstreamWs.on('error', () => {
    if (client) {
      if (client.readyState === WebSocket.OPEN) client.close(1011, 'Voice server unavailable');
    } else rejected(502);
  });
  upstreamWs.on('open', () => {
    if (socket.destroyed) return upstreamWs.terminate();
    bridge.handleUpgrade(req, socket, head, (ws) => {
      client = ws;
      const relay = (target, data, binary) => {
        if (target.readyState === WebSocket.OPEN)
          target.send(data, { binary }, (error) => {
            if (error) target.terminate();
          });
      };
      ws.on('message', (data, binary) => relay(upstreamWs, data, binary));
      upstreamWs.on('message', (data, binary) => relay(ws, data, binary));
      ws.on('error', () => upstreamWs.terminate());
      ws.on('close', () => upstreamWs.close());
      upstreamWs.on('close', () => ws.close());
    });
  });
}

function listen(server, port, host) {
  server.on('upgrade', upgrade);
  server.on('error', (e) => {
    console.error('Could not open port', port, e.code);
    process.exit(1);
  });
  server.listen(port, host, () => console.log('Hey Nora listening on port', port));
}
if (process.env.HEYNORA_TLS_CERT || process.env.HEYNORA_TLS_KEY) {
  const cert = readFileSync(process.env.HEYNORA_TLS_CERT);
  const key = readFileSync(process.env.HEYNORA_TLS_KEY);
  listen(https.createServer({ cert, key }, handle), 8445);
}
listen(http.createServer(handle), 8088, 'localhost');
