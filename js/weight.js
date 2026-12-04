// Poids de la page et de la session, expliqué dans README.md
(() => {
  const SEUIL = 4000;
  const id = nom => document.getElementById(nom);
  const { salle, poids } = document.documentElement.dataset;
  const ko = (o, a) => (a ? '≈ ' : '') + (o / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' Ko';

  let visite = [];
  try { visite = JSON.parse(sessionStorage.musee || '[]'); } catch {}
  const retour = visite.some(p => p.n > salle);
  let recu = 0, page = visite.find(p => p.n == salle);
  if (!page) visite.push(page = { n: +salle, t: document.title.split(' · ')[0], u: location.pathname, o: +poids, a: 1 });

  const verdict = (p, avant) => avant
    ? (p.o * 3 <= avant.o * 2 || p.o <= SEUIL ? '✓' : '✗') + ` −${Math.round(100 - p.o / avant.o * 100)} %`
    : 'Référence';

  const affiche = () => {
    try { sessionStorage.musee = JSON.stringify(visite); } catch {}
    const total = visite.reduce((s, p) => s + p.o + (p.r || 0), 0), texte = retour && page !== visite[0] ? `${recu > SEUIL ? '✗ Hors' : '✓ En'} cache` : verdict(page, visite[visite.indexOf(page) - 1]);
    id('poids').innerHTML = [['Page', retour ? ko(recu) : ko(page.o, page.a)], ['Session', ko(total, visite.some(p => p.a))], ['Seuil', ko(SEUIL)]]
      .map(([nom, v]) => `<span><small>${nom}</small> ${v}</span> `).join('') + `<strong class="${texte[0] === '✗' ? 'non' : ''}">${texte}</strong>`;
    id('bilan').innerHTML = `<p><b>${ko(total)}</b> pour ${visite.length} salle${visite.length > 1 ? 's' : ''}</p><table><tr><th>Salle<th>Taille normale<th>Taille réduite<th>Évolution` + visite.map((p, i) =>
      `<tr${p === page ? ' id=ici' : ''}><td>${p.t}<i style="width:${p.o / visite[0].o * 100}%"></i><td>${i && p.b ? ko(p.b) : '—'}<td><b>${ko(p.o, p.a)}</b><td><em>${verdict(p, visite[i - 1])}</em>`).join('');
  };
  affiche();

  addEventListener('load', () => setTimeout(async () => {
    let fichiers = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
    recu = fichiers.reduce((s, f) => s + (f.transferSize > f.encodedBodySize && f.encodedBodySize), 0);
    if (retour) page.r = (page.r || 0) + recu;
    if (fichiers.some(f => !f.encodedBodySize)) {
      await Promise.all(fichiers.map(f => fetch(f.name, { cache: 'force-cache' }).then(f => f.text())));
      fichiers = performance.getEntriesByType('resource').slice(-fichiers.length);
    }
    const somme = taille => fichiers.reduce((s, f) => s + f[taille], 0);
    Object.assign(page, { o: somme('encodedBodySize'), b: somme('decodedBodySize'), a: 0 });
    affiche();
  }));

  addEventListener('pageshow', e => e.persisted && location.reload());
  id('neuf').onclick = () => sessionStorage.removeItem('musee');
})();
