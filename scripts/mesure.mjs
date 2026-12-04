// Contre-mesure indépendante : télécharge chaque page avec curl et compte les octets reçus.
// N'utilise ni le code du site ni les fichiers du disque. Fonctionne aussi en ligne.
// Usage : node scripts/mesure.mjs [adresse]     (http://localhost:8046 par défaut)
import { execFileSync } from 'node:child_process';

const base = (process.argv[2] || 'http://localhost:8046').replace(/\/*$/, '/');
const curl = (url, ...options) => {
  try {
    return execFileSync('curl', ['-sSfL', '-H', 'Accept-Encoding: gzip', ...options, url], { encoding: 'utf8', maxBuffer: 1e8 });
  } catch (e) {
    console.error(`✗ Téléchargement impossible : ${url}\n${e.stderr || e.message}`);
    process.exit(1);
  }
};
const recus = url => +curl(url, '-o', process.platform === 'win32' ? 'NUL' : '/dev/null', '-w', '%{size_download}');

let url = new URL('index.html', base).href, avant = 0, total = 0, ecart = 0;
const bilan = [];
while (url) {
  const html = curl(url, '--compressed');
  const fichiers = [...html.matchAll(/<(?:link rel="stylesheet" href|(?:img|script)[^>]* src)="([^"]+)"/g)].map(m => new URL(m[1], url).href);
  let page = 0;
  console.log('\n' + url);
  for (const f of new Set([url, ...fichiers])) {
    const o = recus(f);
    page += o;
    console.log(String(o).padStart(8), 'octets ', f.slice(base.length));
  }
  const annonce = +html.match(/data-poids="(\d+)/)[1];
  total += page;
  ecart = Math.max(ecart, Math.abs(page - annonce));
  bilan.push({ page: url.slice(base.length), 'octets reçus (curl)': page, 'octets annoncés par le site': annonce, 'part de la précédente': avant ? (page / avant * 100).toFixed(1) + ' %' : 'référence' });
  avant = page;
  const porte = html.match(/<a class="porte" href="([^"]+)"/);
  url = porte && new URL(porte[1], url).href;
}
console.table(bilan);
console.log(`Session : ${total} octets. Plus grand écart entre reçu et annoncé : ${ecart} octets.`);
