import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.vrm': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

const SUBPATH_PREFIXES = ['/demo', '/a/b/c'];

/**
 * Starts an in-process static HTTP server over `distDir` on 127.0.0.1:0.
 * Supports root `/` as well as subpath mounts (`/demo/`, `/a/b/c/`) to validate `base: './'`.
 */
export async function startStaticServer(distDir) {
  const resolvedRoot = path.resolve(distDir);
  if (!fs.existsSync(path.join(resolvedRoot, 'index.html'))) {
    throw new Error(`Missing dist/index.html at ${resolvedRoot}. Run "npm run build" first.`);
  }

  const requestLog = [];
  let forceNoStore = false;

  const server = http.createServer((req, res) => {
    const rawUrl = req.url || '/';
    const parsedUrl = new URL(rawUrl, 'http://127.0.0.1');
    let reqPath;
    try {
      reqPath = decodeURIComponent(parsedUrl.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    if (reqPath === '/favicon.ico' && !fs.existsSync(path.join(resolvedRoot, 'favicon.ico'))) {
      res.writeHead(204);
      res.end();
      return;
    }

    requestLog.push(reqPath);

    for (const prefix of SUBPATH_PREFIXES) {
      if (reqPath === prefix) {
        reqPath = '/';
        break;
      }
      if (reqPath.startsWith(`${prefix}/`)) {
        reqPath = reqPath.slice(prefix.length);
        break;
      }
    }

    if (reqPath === '/' || reqPath === '') {
      reqPath = '/index.html';
    }

    const safeRel = path.normalize(reqPath).replace(/^([/\\])+/, '');
    const filePath = path.resolve(resolvedRoot, safeRel);
    if (filePath !== resolvedRoot && !filePath.startsWith(resolvedRoot + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(`Not Found: ${reqPath}`);
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      const headers = {
        'Content-Type': mime,
        'Content-Length': String(stat.size),
        'Cross-Origin-Resource-Policy': 'same-origin',
      };
      if (forceNoStore || parsedUrl.searchParams.has('nostore')) {
        headers['Cache-Control'] = 'no-store';
      }

      res.writeHead(200, headers);
      fs.createReadStream(filePath).pipe(res);
    });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to resolve ephemeral server address');
  }

  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    requestLog,
    setNoStore(enabled) {
      forceNoStore = Boolean(enabled);
    },
    clearLog() {
      requestLog.length = 0;
    },
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
