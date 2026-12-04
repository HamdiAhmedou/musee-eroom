// Serveur local, avec gzip comme en production. Usage : node scripts/serve.mjs [--brut]   (PORT=8046)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const racine = new URL('../', import.meta.url), brut = process.argv.includes('--brut'), port = process.env.PORT || 8046;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp' };

createServer(async (req, res) => {
  const chemin = req.url.split('?')[0].slice(1) || 'index.html';
  try {
    // Uniquement les fichiers du site : pages à la racine, css/, js/ et img/
    if (!/^((css|js|img)\/)?[\w-]+\.(html|css|js|webp)$/.test(chemin)) throw 0;
    let corps = await readFile(new URL(chemin, racine));
    const entetes = { 'Content-Type': types[extname(chemin)], 'Cache-Control': 'no-cache' };
    if (!brut && !chemin.endsWith('.webp')) {
      corps = gzipSync(corps);
      entetes['Content-Encoding'] = 'gzip';
    }
    // Fichier inchangé : réponse 304, sans contenu, comme en ligne
    entetes.ETag = `"${createHash('sha1').update(corps).digest('base64url')}"`;
    if (req.headers['if-none-match'] === entetes.ETag) return res.writeHead(304, { ETag: entetes.ETag, 'Cache-Control': 'no-cache' }).end();
    res.writeHead(200, { ...entetes, 'Content-Length': corps.length }).end(corps);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Page introuvable');
  }
}).on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`Le port ${port} est déjà utilisé. Si le musée est déjà lancé, ouvrez http://localhost:${port}
Sinon, choisissez un autre port : PowerShell  $env:PORT=8050; npm start`);
  process.exitCode = 1;
}).listen(port, '127.0.0.1', () => console.log(`Musée EROOM, version 3D : http://localhost:${port} (${brut ? 'sans compression' : 'gzip'})`));
