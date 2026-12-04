// Mesure le poids de la page et de la session, puis l'affiche dans la barre.
// Une salle : { n, t: titre, u: adresse, o: octets, b: sans compression, a: poids publié, pas encore mesuré }
(() => {
  const SEUIL = 3600; // octets, le poids de la dernière salle
  const id = nom => document.getElementById(nom);
  const { salle, poids } = document.documentElement.dataset;
  const ko = (o, a) => (a ? '≈ ' : '') + (o / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' Ko';

  // Une salle rechargée remplace sa propre ligne : pas de double comptage
  let visite = [];
  try { visite = JSON.parse(sessionStorage.musee || '[]').filter(p => p.n < salle); } catch {}
  const page = { n: +salle, t: document.title.split(' · ')[0], u: location.pathname, o: +poids, a: 1 };
  visite.push(page);

  // Règle : au plus les 2/3 de la page précédente, ou au plus le seuil
  const verdict = (p, avant) => avant
    ? (p.o * 3 <= avant.o * 2 || p.o <= SEUIL ? '✓' : '✗') + ` −${Math.round(100 - p.o / avant.o * 100)} %`
    : 'Référence';

  const affiche = () => {
    try { sessionStorage.musee = JSON.stringify(visite); } catch {}
    const total = visite.reduce((s, p) => s + p.o, 0), texte = verdict(page, visite.at(-2));
    id('poids').innerHTML = [['Page', ko(page.o, page.a)], ['Session', ko(total, visite.some(p => p.a))], ['Seuil', ko(SEUIL)]]
      .map(([nom, v]) => `<span><small>${nom}</small> ${v}</span> `).join('') + `<strong class="${texte[0] === '✗' ? 'non' : ''}">${texte}</strong>`;
    id('bilan').innerHTML = `<p><b>${ko(total)}</b> pour ${visite.length} salle${visite.length > 1 ? 's' : ''}</p><table><tr><th>Salle<th>Taille normale<th>Taille réduite<th>Évolution` + visite.map((p, i) =>
      `<tr><td>${p.t}<i style="width:${p.o / visite[0].o * 100}%"></i><td>${p.b ? ko(p.b) : '?'}<td><b>${ko(p.o, p.a)}</b><td><em>${verdict(p, visite[i - 1])}</em>`).join('');
  };
  affiche();

  // encodedBodySize : taille compressée, identique depuis le réseau ou le cache
  addEventListener('load', () => setTimeout(() => {
    const fichiers = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
    if (!fichiers[0]?.encodedBodySize) return; // ouvert en file:// : on garde le poids publié
    const somme = taille => fichiers.reduce((s, f) => s + f[taille], 0);
    page.b = somme('decodedBodySize');
    page.o = somme('encodedBodySize');
    page.a = 0;
    affiche();
  }));

  // Page restaurée par le navigateur : visite périmée
  addEventListener('pageshow', e => e.persisted && location.reload());
  id('neuf').addEventListener('click', e => {
    e.preventDefault();
    sessionStorage.removeItem('musee');
    location.replace('index.html');
  });
})();
