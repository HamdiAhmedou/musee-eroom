// On peut revoir une salle visitée, pas ouvrir une salle sautée, plus lourde
try {
  const vues = JSON.parse(sessionStorage.musee).map(p => p.n);
  document.querySelectorAll('#salles a').forEach((lien, n) => {
    if (n < vues.at(-1) && !vues.includes(n)) lien.removeAttribute('href');
  });
} catch {}
