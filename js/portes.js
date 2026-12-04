// La salle suivante remplace la salle actuelle dans l'historique :
// le bouton Précédent ne peut pas ramener à une page plus lourde.
for (const lien of document.querySelectorAll('.porte, #salles a')) lien.addEventListener('click', e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  location.replace(lien.href);
});
