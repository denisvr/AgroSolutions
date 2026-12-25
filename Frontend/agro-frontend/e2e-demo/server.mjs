// Serve o build de demonstração como o GitHub Pages: sob /AgroSolutions/, com 404.html de reserva.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/agro-frontend/browser', import.meta.url));
const BASE = '/AgroSolutions/';
const TYPES = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
  if (!path.startsWith(BASE)) return response.writeHead(404).end();

  let file = normalize(join(root, path.slice(BASE.length) || 'index.html'));
  const found = file.startsWith(root + sep) && isFile(file);
  if (!found) file = join(root, '404.html');

  response.writeHead(found ? 200 : 404, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
  });
  createReadStream(file).pipe(response);
}).listen(4300, '127.0.0.1');
