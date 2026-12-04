#!/usr/bin/env node
'use strict';

/**
 * Zero-dependency static file + HTTP/SSE WebRTC signaling server for Street Fighter 2D.
 *
 * Usage:
 *   node tools/signaling_server.js              # Serves game + signaling on port 8080
 *   node tools/signaling_server.js --port 8787  # Custom port
 *   PORT=8787 node tools/signaling_server.js
 *
 * Signaling API (CORS enabled):
 *   GET  /api/signal/health
 *   POST /api/signal/create   { roomCode? }       -> { ok, roomCode, role: 'host', peerId }
 *   POST /api/signal/join     { roomCode }        -> { ok, roomCode, role: 'guest', peerId }
 *   GET  /api/signal/events?room=CODE&peerId=ID   -> text/event-stream (SSE)
 *   POST /api/signal/send     { roomCode, peerId, type, payload } -> { ok }
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROJECT_ROOT = path.resolve(__dirname, '..');
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TTL_MS = 30 * 60 * 1000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.vrm': 'model/gltf-binary',
  '.vrma': 'model/gltf-binary',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.gltf', '.txt', '.md']);
const LONG_CACHE_EXTS = new Set([
  '.vrm',
  '.vrma',
  '.glb',
  '.bin',
  '.webp',
  '.avif',
  '.jpg',
  '.jpeg',
  '.gif',
  '.ico',
  '.wasm',
]);

function generateRoomCode(rooms) {
  for (let attempt = 0; attempt < 32; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 4);
}

function generatePeerId() {
  return crypto.randomBytes(6).toString('hex');
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res, statusCode, data) {
  setCorsHeaders(res);
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function createServer(options = {}) {
  const staticRoot = path.resolve(options.staticRoot || PROJECT_ROOT);
  const rooms = new Map(); // roomCode -> { code, createdAt, updatedAt, peers: Map<peerId, { role, res, queue }> }

  function deliver(peer, msg) {
    const line = `data: ${JSON.stringify(msg)}\n\n`;
    if (peer.res && !peer.res.writableEnded) {
      peer.res.write(line);
    } else {
      peer.queue.push(line);
      if (peer.queue.length > 64) peer.queue.shift();
    }
  }

  function pruneExpiredRooms() {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      if (now - room.updatedAt > ROOM_TTL_MS) {
        for (const peer of room.peers.values()) {
          if (peer.res && !peer.res.writableEnded) peer.res.end();
        }
        rooms.delete(code);
      }
    }
  }

  const cleanupInterval = setInterval(pruneExpiredRooms, 60 * 1000);
  if (cleanupInterval.unref) cleanupInterval.unref();

  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const pathname = parsedUrl.pathname;

    // Handle CORS preflight
    if (req.method === 'OPTIONS') {
      setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    // --- SIGNALING API ---
    if (pathname.startsWith('/api/signal/')) {
      try {
        if (pathname === '/api/signal/health' && req.method === 'GET') {
          sendJson(res, 200, { ok: true, rooms: rooms.size });
          return;
        }

        if (pathname === '/api/signal/create' && req.method === 'POST') {
          const body = await readJsonBody(req);
          let code = body.roomCode
            ? String(body.roomCode).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
            : '';
          if (!code) {
            code = generateRoomCode(rooms);
          } else if (rooms.has(code)) {
            sendJson(res, 409, { ok: false, error: `Salon ${code} deja occupe` });
            return;
          }

          const peerId = generatePeerId();
          const now = Date.now();
          const peers = new Map();
          peers.set(peerId, { role: 'host', res: null, queue: [] });
          rooms.set(code, { code, createdAt: now, updatedAt: now, peers });

          sendJson(res, 200, { ok: true, roomCode: code, role: 'host', peerId });
          return;
        }

        if (pathname === '/api/signal/join' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const code = String(body.roomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room) {
            sendJson(res, 404, { ok: false, error: `Salon ${code || '?'} introuvable` });
            return;
          }
          if (room.peers.size >= 2) {
            sendJson(res, 409, { ok: false, error: `Salon ${code} deja complet` });
            return;
          }

          const peerId = generatePeerId();
          room.peers.set(peerId, { role: 'guest', res: null, queue: [] });
          room.updatedAt = Date.now();

          // Notify host that guest joined
          for (const [id, peer] of room.peers.entries()) {
            if (id !== peerId) {
              deliver(peer, { type: 'peer_joined', from: peerId, roomCode: code });
            }
          }

          sendJson(res, 200, { ok: true, roomCode: code, role: 'guest', peerId });
          return;
        }

        if (pathname === '/api/signal/send' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const code = String(body.roomCode || '').trim().toUpperCase();
          const peerId = String(body.peerId || '');
          const room = rooms.get(code);
          if (!room || !room.peers.has(peerId)) {
            sendJson(res, 404, { ok: false, error: 'Salon ou pair introuvable' });
            return;
          }

          room.updatedAt = Date.now();
          const msg = {
            type: body.type,
            payload: body.payload,
            from: peerId,
          };
          for (const [id, peer] of room.peers.entries()) {
            if (id !== peerId) {
              deliver(peer, msg);
            }
          }

          sendJson(res, 200, { ok: true });
          return;
        }

        if (pathname === '/api/signal/events' && req.method === 'GET') {
          const code = (parsedUrl.searchParams.get('room') || '').trim().toUpperCase();
          const peerId = (parsedUrl.searchParams.get('peerId') || '').trim();
          const room = rooms.get(code);
          const peer = room && room.peers.get(peerId);
          if (!room || !peer) {
            sendJson(res, 404, { ok: false, error: 'Flux SSE: salon ou pair inconnu' });
            return;
          }

          setCorsHeaders(res);
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
          });
          res.write(': connected\n\n');

          peer.res = res;
          while (peer.queue.length > 0) {
            res.write(peer.queue.shift());
          }

          const keepAlive = setInterval(() => {
            if (!res.writableEnded) res.write(': keepalive\n\n');
          }, 20000);
          if (keepAlive.unref) keepAlive.unref();

          req.on('close', () => {
            clearInterval(keepAlive);
            if (peer.res === res) peer.res = null;
            room.peers.delete(peerId);
            for (const other of room.peers.values()) {
              deliver(other, { type: 'peer_left', from: peerId });
            }
            if (room.peers.size === 0) {
              rooms.delete(code);
            }
          });
          return;
        }

        sendJson(res, 404, { ok: false, error: 'Endpoint signalisation inconnu' });
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message || 'Bad Request' });
      }
      return;
    }

    // --- STATIC FILE SERVER ---
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    let reqPath;
    try {
      reqPath = decodeURIComponent(pathname);
    } catch (_) {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    if (reqPath === '/') reqPath = '/index.html';
    const filePath = path.resolve(staticRoot, '.' + reqPath);

    // Prevent directory traversal outside staticRoot
    if (filePath !== staticRoot && !filePath.startsWith(staticRoot + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.stat(filePath, (err, stats) => {
      if (err || !stats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const etag = `W/"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`;
      const cacheControl = LONG_CACHE_EXTS.has(ext)
        ? 'public, max-age=86400'
        : 'no-cache';

      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, {
          ETag: etag,
          'Cache-Control': cacheControl,
        });
        res.end();
        return;
      }

      const acceptEnc = String(req.headers['accept-encoding'] || '');
      const shouldCompress = COMPRESSIBLE_EXTS.has(ext) && stats.size >= 1024;
      let encoding = null;
      if (shouldCompress) {
        if (acceptEnc.includes('br')) encoding = 'br';
        else if (acceptEnc.includes('gzip')) encoding = 'gzip';
      }

      const headers = {
        'Content-Type': contentType,
        'Cache-Control': cacheControl,
        ETag: etag,
        Vary: 'Accept-Encoding',
      };
      if (encoding) {
        headers['Content-Encoding'] = encoding;
      } else {
        headers['Content-Length'] = stats.size;
      }

      res.writeHead(200, headers);

      if (req.method === 'HEAD') {
        res.end();
        return;
      }

      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });

      if (encoding === 'br') {
        const br = zlib.createBrotliCompress({
          params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
        });
        stream.pipe(br).pipe(res);
      } else if (encoding === 'gzip') {
        stream.pipe(zlib.createGzip({ level: 6 })).pipe(res);
      } else {
        stream.pipe(res);
      }
    });
  });

  server.on('close', () => {
    clearInterval(cleanupInterval);
    for (const room of rooms.values()) {
      for (const peer of room.peers.values()) {
        if (peer.res && !peer.res.writableEnded) peer.res.end();
      }
    }
    rooms.clear();
  });

  return server;
}

function parsePort(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port' || argv[i] === '-p') {
      const n = Number(argv[i + 1]);
      if (Number.isInteger(n) && n > 0 && n <= 65535) return n;
    }
    if (argv[i].startsWith('--port=')) {
      const n = Number(argv[i].slice(7));
      if (Number.isInteger(n) && n > 0 && n <= 65535) return n;
    }
  }
  const envPort = Number(process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535) return envPort;
  return 8080;
}

function parseHost(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--host' || argv[i] === '-H') {
      if (argv[i + 1]) return argv[i + 1];
    }
    if (argv[i].startsWith('--host=')) {
      return argv[i].slice(7);
    }
  }
  return process.env.HOST || '0.0.0.0';
}

function getLanIPv4s() {
  const ips = [];
  const ifaces = os.networkInterfaces();
  for (const [name, list] of Object.entries(ifaces)) {
    for (const addr of list || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        ips.push({ name, address: addr.address });
      }
    }
  }
  return ips;
}

const isDirectEntry = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;
if (isDirectEntry) {
  const argv = process.argv.slice(2);
  const port = parsePort(argv);
  const host = parseHost(argv);
  const server = createServer();
  server.listen(port, host, () => {
    console.log(`[SF-2D] Jeu + Serveur de signalisation actif sur http://${host}:${port}`);
    console.log(`[SF-2D] Local   : http://localhost:${port}`);
    if (host === '0.0.0.0') {
      for (const iface of getLanIPv4s()) {
        console.log(`[SF-2D] Réseau (${iface.name}) : http://${iface.address}:${port}`);
      }
    }
    console.log(`[SF-2D] Endpoints signalisation : /api/signal/*`);
  });
}

export { createServer };
