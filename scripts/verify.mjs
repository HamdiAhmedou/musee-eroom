// Pèse chaque page avec toutes ses ressources et contrôle la règle EROOM.
// Usage : node scripts/verify.mjs            contrôle seul, code de sortie 1 en cas d'échec
//         node scripts/verify.mjs --ecrire   met d'abord à jour data-poids et le tableau du README
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';

const SEUIL = 3600; // 1 Ko = 1000 octets
const PAGES = ['index', 'salle-1', 'salle-2', 'salle-3', 'salle-4', 'salle-5', 'salle-finale'].map(p => p + '.html');
const racine = new URL('../', import.meta.url), erreurs = [];
const lire = f => readFileSync(new URL(f, racine));
const texte = f => lire(f).toString('utf8');
const taille = (f, gzip) => (gzip && !f.endsWith('.webp') ? gzipSync(lire(f)) : lire(f)).length;
const exige = (ok, message) => { if (!ok) erreurs.push(message); };
const tous = (t, motif) => [...t.matchAll(motif)].map(m => m[1]);

// Fichiers téléchargés par une page
function ressources(page) {
  const html = texte(page), css = tous(html, /<link rel="stylesheet" href="([^"]+)"/g);
  const images = [html, ...css.map(texte)].flatMap(t => tous(t, /url\(["']?([^"')]+)/g));
  return [...new Set([...css, ...images, ...tous(html, /<(?:img|script)[^>]* src="([^"]+)"/g)])];
}
const peser = (page, gzip = true) => [page, ...ressources(page)].reduce((s, f) => s + taille(f, gzip), 0);
const ENTETES = 200; // en-têtes HTTP par fichier, mesurés dans l'onglet Réseau du navigateur
const transfere = page => peser(page) + ENTETES * (1 + ressources(page).length);

// Vercel : Brotli rapide (niveau 3), et petits fichiers envoyés sans compression. Le cas le plus lourd.
const brotli = f => f.endsWith('.webp') || lire(f).length < 1024 ? lire(f).length
  : brotliCompressSync(lire(f), { params: { [constants.BROTLI_PARAM_QUALITY]: 3 } }).length;
const vercel = page => [page, ...ressources(page)].reduce((s, f) => s + brotli(f), 0);

const ko = o => (o / 1000).toFixed(1).replace('.', ',') + ' Ko';
const part = (chaine, i) => i ? (chaine[i] / chaine[i - 1] * 100).toFixed(1).replace('.', ',') + ' %' : 'référence';

if (process.argv.includes('--ecrire')) {
  // Le poids publié fait partie de la page : on recommence jusqu'à ce qu'il soit exact
  for (const page of PAGES) for (let essai = 0; essai < 20; essai++) {
    const valeur = `data-poids="${peser(page)}"`;
    const html = texte(page);
    if (html.includes(valeur)) break;
    writeFileSync(new URL(page, racine), html.replace(/data-poids="[^"]*"/, valeur));
  }
  const [g, t, b] = [p => peser(p), transfere, p => peser(p, false)].map(f => PAGES.map(f));
  const lignes = PAGES.map((p, i) => `| \`${p}\` | **${ko(g[i])}** | ${part(g, i)} | ${ko(t[i])} | ${part(t, i)} | ${ko(b[i])} |`);
  writeFileSync(new URL('README.md', racine), texte('README.md').replace(/(<!-- poids -->\n)[^]*?(<!-- \/poids -->)/, (_, a, z) => a + [
    '| Page | Poids affiché (gzip) | / précédente | Avec en-têtes HTTP (F12) | / précédente | Sans compression |',
    '|---|--:|--:|--:|--:|--:|', ...lignes, ''].join('\n') + z));
}

// 1. La chaîne des poids, sans puis avec les en-têtes HTTP
const [poids, reseau, enLigne] = [PAGES.map(p => peser(p)), PAGES.map(transfere), PAGES.map(vercel)];
PAGES.forEach((page, i) => {
  const derniere = i === PAGES.length - 1, baisse = c => !i || c[i] * 3 <= c[i - 1] * 2;
  const seuil = derniere ? poids[i] <= SEUIL && enLigne[i] <= SEUIL && ko(enLigne[i]) === ko(SEUIL) : poids[i] > SEUIL;
  const ok = baisse(poids) && baisse(reseau) && baisse(enLigne) && seuil;
  console.log(`${ok ? '✓' : '✗'} ${page.padEnd(18)} ${ko(poids[i]).padStart(8)} ${part(poids, i).padStart(10)}   | avec en-têtes ${ko(reseau[i]).padStart(8)} ${part(reseau, i).padStart(10)}   | Vercel ${ko(enLigne[i]).padStart(8)} ${part(enLigne, i).padStart(10)}`);
  exige(baisse(poids), `${page} : ne baisse pas d'un tiers`);
  exige(baisse(reseau), `${page} : ne baisse pas d'un tiers avec les en-têtes HTTP`);
  exige(baisse(enLigne), `${page} : ne baisse pas d'un tiers sur Vercel`);
  exige(seuil, `${page} : n'est pas du bon côté du seuil (${poids[i]} octets)`);
});

// 2. Les règles qui rendent la mesure honnête
PAGES.forEach((page, i) => {
  const html = texte(page), liens = tous(html, /<a (?!class="logo")[^>]*href="([^"#]+\.html)"/g); // le logo relance une visite
  exige(!/loading="lazy"/.test(html), `${page} : loading="lazy" interdit`);
  exige(ressources(page).every(f => !/^(https?:)?\/\//.test(f)), `${page} : ressource externe`);
  // Retour permis vers une salle déjà comptée, jamais vers une salle sautée
  exige(i === PAGES.length - 1 || html.includes(`if (p.n > ${i} && !vue(${i})) location.replace(p.u)`), `${page} : une salle sautée peut être ouverte`);
  exige(i === PAGES.length - 1 || liens.includes(PAGES[i + 1]), `${page} : pas de lien vers la salle suivante`);
  const publie = +html.match(/data-poids="(\d+)/)[1], reel = peser(page);
  exige(Math.abs(publie - reel) <= 5, `${page} : poids publié ${publie}, réel ${reel}. Lancer avec --ecrire`);
});
exige(texte('js/weight.js').includes(`SEUIL = ${SEUIL}`), 'weight.js : seuil différent de celui du script');

if (erreurs.length) {
  console.error('\n✗ ' + erreurs.join('\n✗ '));
  process.exit(1);
}
console.log('\n✓ Toutes les règles sont respectées');
