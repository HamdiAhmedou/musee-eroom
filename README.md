# Musée des réussites de l'Humanité

Réponse au défi **EROOM** (Université d'Angers), Nuit de l'Info 2026.

Le narrateur revient de 2046 et ses souvenirs s'effacent. Son musée aussi : sept salles, chacune plus nue et plus légère que la précédente. La 3D se fige en image, l'image devient un dessin, puis tout disparaît. Trois couleurs sur tout le site : encre, sarcelle et brume.

## Réponse au défi

| Attendu | Réponse |
|---|---|
| Poids de la page et de la session toujours visibles | Barre fixe en bas des 7 pages |
| Page ≤ 2/3 de la précédente, ou ≤ seuil | Les 6 changements de page respectent les 2/3, sans jamais s'appuyer sur le seuil. Vérifié à l'écran (✓ ou ✗) et par `npm run verify` |
| Seuil choisi | **4 Ko**, le poids maximal de la dernière page. Toutes les autres sont au-dessus |
| Première page non gonflée | Une illustration et une vignette par œuvre, toutes affichées. Aucun remplissage, et une 3D calculée plutôt que téléchargée |

**Pourquoi 4 Ko ?** C'est le poids d'une page qui garde tout le nécessaire : le texte, la mise en page, l'accessibilité, le suivi du poids et un champ où le visiteur écrit sa propre réussite. Son idée est pesée en octets et reste sur son appareil (`localStorage`). Les pages précédentes restent au-dessus, donc chacune doit vraiment maigrir d'un tiers.

## La 3D, sans bibliothèque

Dans le hall, le défilement fait traverser les sept salles en 3D. Dans les salles 1 à 3, l'œuvre tourne à la souris, au doigt ou avec un bouton. Ensuite, le souvenir se fige : une image, un dessin, puis rien.

- **Légère.** `js/relief.js` et la description des scènes pèsent quelques kilo-octets. Les objets sont des formules calculées par la carte graphique : aucun modèle 3D ni texture à télécharger.
- **Sobre à l'usage.** Le dessin s'arrête hors de l'écran et quelques secondes après la dernière action. La définition baisse si la machine peine.
- **Facultative.** Sans WebGL 2 ou sur une machine trop lente, les images fixes restent en place. Si l'utilisateur a réduit les animations, le hall reste fixe et les œuvres ne tournent que sur demande.

## Lancer le site

Il n'y a rien à installer ni à construire. Node 18 ou plus récent suffit.

```bash
npm start              # http://localhost:8046, avec gzip comme en production
npm start -- --brut    # sans compression, pour comparer
npm run mesure         # contre-mesure : télécharge tout avec curl et compte les octets reçus
npm run verify         # contrôle les poids, échoue si une règle est enfreinte
```

En production, n'importe quel hébergement statique **qui active gzip ou Brotli** convient (GitHub Pages, Netlify, etc.). Il suffit de publier les fichiers `.html`, `css/`, `js/` et `img/`. `vercel.json` et `netlify.toml` règlent ces deux hébergeurs : rien à construire, dix minutes de cache. Chaque hébergeur compresse à sa façon : les poids affichés en ligne diffèrent un peu du tableau ci-dessous.

## Poids mesurés

1 Ko = 1000 octets. Chaque valeur additionne le HTML, le CSS, le JavaScript et les images de la page. La colonne « F12 » ajoute 200 octets d'en-têtes HTTP par fichier, comme l'onglet Réseau du navigateur : la règle des 2/3 est respectée dans les deux cas.

<!-- poids -->
| Page | Poids affiché (gzip) | / précédente | Avec en-têtes HTTP (F12) | / précédente | Sans compression |
|---|--:|--:|--:|--:|--:|
| `index.html` | **62,0 Ko** | référence | 64,8 Ko | référence | 81,2 Ko |
| `salle-1.html` | **37,9 Ko** | 61,1 % | 39,7 Ko | 61,2 % | 52,2 Ko |
| `salle-2.html` | **22,2 Ko** | 58,5 % | 23,8 Ko | 59,9 % | 36,9 Ko |
| `salle-3.html` | **14,3 Ko** | 64,3 % | 15,7 Ko | 65,9 % | 28,6 Ko |
| `salle-4.html` | **9,0 Ko** | 62,8 % | 10,2 Ko | 64,9 % | 17,2 Ko |
| `salle-5.html` | **5,9 Ko** | 65,4 % | 6,7 Ko | 65,5 % | 13,8 Ko |
| `salle-finale.html` | **3,8 Ko** | 65,4 % | 4,4 Ko | 66,5 % | 8,1 Ko |
<!-- /poids -->

## Méthode de comptage

- **Dans le navigateur.** `js/weight.js` additionne `encodedBodySize` pour la page et toutes ses ressources, avec la Performance API. C'est la taille compressée des fichiers, sans les en-têtes HTTP.
- **Carte de bilan.** Présente sur chaque page, elle se remplit au fil de la visite. Le hall n'a qu'une taille, la référence fixe : son poids envoyé. Pour les autres salles, « Taille normale » est la page complète sans compression (`decodedBodySize`). « Taille réduite » est ce qui est réellement envoyé, après gzip (`encodedBodySize`) : la règle porte sur elle.
- **Cache.** Un fichier en cache compte comme s'il venait d'être téléchargé. Le cache ne peut donc pas faire baisser les chiffres. Si le serveur répond « inchangé » (304), le navigateur ne donne plus la taille : le script relit alors les fichiers dans le cache pour la retrouver.
- **Rechargement et retour.** Chaque page a une seule ligne dans `sessionStorage` : le rechargement de la salle en cours n'est pas compté deux fois. Pour une salle revue, seuls les octets retéléchargés s'ajoutent à la session.
- **Page quittée trop tôt.** Son poids publié (attribut `data-poids`) est utilisé et précédé de « ≈ ».
- **Script.** `scripts/verify.mjs` refait le calcul depuis les fichiers compressés. La règle est exigée avec gzip, puis avec les en-têtes HTTP, puis avec le Brotli rapide de Vercel, plus lourd. Il vérifie que la dernière page arrive au seuil sur Vercel (au dixième de Ko près, sans le dépasser) et que les autres restent au-dessus. Il refuse aussi les ressources externes, le chargement différé et l'ouverture d'une salle sautée.

- **Contre-mesure.** `scripts/mesure.mjs` n'utilise ni le code du site ni les fichiers du disque : curl télécharge les pages et compte les octets reçus. En ligne : `npm run mesure -- https://mon-site.example`.

Après une modification, `node scripts/verify.mjs --ecrire` met à jour les poids publiés et le tableau ci-dessus.

## Navigation

On avance vers des salles toujours plus légères. On peut aussi revoir une salle déjà visitée, avec le bouton « Retour », la barre de navigation ou le bouton Précédent du navigateur :

- la barre affiche les octets vraiment retéléchargés. Les fichiers sortent du cache, donc c'est 0 Ko, sous le seuil : « ✓ En cache ». La règle reste vraie à chaque changement de page ;
- si le cache est désactivé, tout est retéléchargé : la barre l'affiche, l'ajoute à la session et indique « ✗ Hors cache » au-dessus du seuil. Le hall garde la mention « Référence » ;
- une salle sautée est barrée. Elle est plus lourde que la salle la plus avancée, donc même son adresse renvoie vers celle-ci.

Le bouton « Nouvelle visite », présent sur chaque page, ou le logo « Musée 2046 » vide la session et revient au hall, qui redevient la référence.

## Éco-conception

- HTML, CSS et JavaScript sans dépendance, sans police ni ressource externe.
- Images WebP aux dimensions affichées. Une seule version par image : le poids est le même sur tous les écrans. Les grands aplats de couleur se compressent très bien.
- Dégradation choisie : trois images, puis deux, une, une image en quatre teintes, un dessin SVG dans la page, et enfin du texte.
- Les styles et scripts s'allègent aussi : `oeuvres.css` n'est chargé que par les salles avec images, `salles.css` par toutes sauf la dernière.
- Aucun chargement différé, pour que la mesure soit complète.

## Accessibilité

Structure sémantique, lien d'évitement, focus visible, textes alternatifs, thème clair à fort contraste, animations réservées à ceux qui ne les ont pas désactivées. Les mots perdus par le narrateur sont écrits « oublié », donc lus par les lecteurs d'écran. Aucun audit complet avec lecteur d'écran n'a été mené.

## Contenu

Les faits des salles 1 et 2 (2006 à 2026) sont réels. Les salles 3 à 5 sont une fiction, signalée sur chaque page. Sources :

- CRISPR : [prix Nobel de chimie 2020](https://www.nobelprize.org/prizes/chemistry/2020/press-release/), [premier traitement autorisé, MHRA 2023](https://www.gov.uk/government/news/mhra-authorises-world-first-gene-therapy-that-aims-to-cure-sickle-cell-disease-and-transfusion-dependent-thalassemia)
- Philae : [ESA](https://www.esa.int/Science_Exploration/Space_Science/Rosetta/Three_touchdowns_for_Rosetta_s_lander)
- Ondes gravitationnelles : [LIGO](https://ligo.org/science-summaries/gw150914/)
- Trou noir M87 : [ESO, 10 avril 2019](https://www.eso.org/public/news/eso1907/)
- Vaccin à ARN messager : [gouvernement britannique, 2 décembre 2020](https://www.gov.uk/government/news/uk-authorises-pfizer-biontech-covid-19-vaccine), [prix Nobel de médecine 2023](https://www.nobelprize.org/prizes/medicine/2023/press-release/)
- Lynx ibérique : [UICN, juin 2024](https://www.iucn.org/press-release/202406/iberian-lynx-rebounding-thanks-conservation-action-iucn-red-list)

## Limites connues

- Sans JavaScript, on peut visiter le musée, mais le poids n'est pas mesuré.
- Ouvert directement depuis le disque (`file://`), le navigateur ne donne pas la taille des fichiers : la barre affiche les poids publiés, avec « ≈ ».
- Sans compression (`python -m http.server`, Live Server), le texte pèse plus lourd et certaines salles affichent ✗. Utiliser `npm start`.
- Une extension qui injecte des fichiers dans la page peut fausser la mesure.

## Fichiers

```
index.html  salle-1.html … salle-5.html  salle-finale.html
css/musee.css        styles communs
css/salles.css       récits et porte vers la salle suivante
css/oeuvres.css      styles des salles avec images
js/weight.js         mesure et barre de poids
js/relief.js         moteur 3D (WebGL 2)
img/                 images WebP (-v : vignette du hall)
scripts/images.py    dessine les images en 3D (numpy et Pillow)
scripts/verify.mjs   contrôle des poids
scripts/mesure.mjs   contre-mesure avec curl
scripts/serve.mjs    serveur local
vercel.json          réglages Vercel
netlify.toml         réglages Netlify
```

Toutes les images sont originales, générées par `scripts/images.py`.
