// Poids de la page et de la session
// n: salle, t: titre, u: adresse, o: octets, b: sans compression, a: pas encore mesuré
(() => {
  const SEUIL = 3600; // octets, le poids de la dernière salle
  const id = nom => document.getElementById(nom);
  const { salle, poids } = document.documentElement.dataset;
  const ko = (o, a) => (a ? '≈ ' : '') + (o / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' Ko';

  // Salle revue : pas de double comptage
  let visite = [];
  try { visite = JSON.parse(sessionStorage.musee || '[]'); } catch {}
  const retour = visite.some(p => p.n > salle);
  let page = visite.find(p => p.n == salle);
  if (!page) visite.push(page = { n: +salle, t: document.title.split(' · ')[0], u: location.pathname, o: +poids, a: 1 });

  // Règle : au plus 2/3 de la page précédente, ou le seuil
  const verdict = (p, avant) => avant
    ? (p.o * 3 <= avant.o * 2 || p.o <= SEUIL ? '✓' : '✗') + ` −${Math.round(100 - p.o / avant.o * 100)} %`
    : 'Référence';

  const affiche = () => {
    try { sessionStorage.musee = JSON.stringify(visite); } catch {}
    const total = visite.reduce((s, p) => s + p.o, 0), texte = retour && page !== visite[0] ? 'Déjà comptée' : verdict(page, visite[visite.indexOf(page) - 1]);
    id('poids').innerHTML = [['Page', ko(page.o, page.a)], ['Session', ko(total, visite.some(p => p.a))], ['Seuil', ko(SEUIL)]]
      .map(([nom, v]) => `<span><small>${nom}</small> ${v}</span> `).join('') + `<strong class="${texte[0] === '✗' ? 'non' : ''}">${texte}</strong>`;
    id('bilan').innerHTML = `<p><b>${ko(total)}</b> pour ${visite.length} salle${visite.length > 1 ? 's' : ''}</p><table><tr><th>Salle<th>Taille normale<th>Taille réduite<th>Évolution` + visite.map((p, i) =>
      `<tr${p === page ? ' id=ici' : ''}><td>${p.t}<i style="width:${p.o / visite[0].o * 100}%"></i><td>${i && p.b ? ko(p.b) : '—'}<td><b>${ko(p.o, p.a)}</b><td><em>${verdict(p, visite[i - 1])}</em>`).join('');
  };
  affiche();

  // encodedBodySize : taille compressée, identique depuis le réseau ou le cache
  addEventListener('load', () => setTimeout(() => {
    const fichiers = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
    if (fichiers.some(f => !f.encodedBodySize)) return; // file:// ou réponse 304 : taille inconnue
    const somme = taille => fichiers.reduce((s, f) => s + f[taille], 0);
    page.b = somme('decodedBodySize');
    page.o = somme('encodedBodySize');
    page.a = 0;
    affiche();
  }));

  // Retour arrière : page à actualiser
  addEventListener('pageshow', e => e.persisted && location.reload());
  id('neuf').addEventListener('click', e => {
    e.preventDefault();
    sessionStorage.removeItem('musee');
    location.replace('index.html');
  });
})();
