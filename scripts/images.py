"""Dessine les images du musée en 3D (lancer de rayons sur des formes mathématiques), puis les encode en WebP.

Usage : python scripts/images.py [nom ...]     (toutes les images par défaut ; --vite pour un brouillon)
Dépendances : numpy et Pillow. Inutile pour lancer le site : img/ est déjà fourni.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

OUT = Path(__file__).resolve().parent.parent / 'img'
VITE = '--vite' in sys.argv
f32 = np.float32


def rgb(code):
    """Couleur #rrggbb vers RVB linéaire."""
    return np.array([int(code[i:i + 2], 16) / 255 for i in (1, 3, 5)], f32) ** 2.2


# Trois couleurs : blanc, sarcelle, encre. Après l'entrée, les murs vont de la sarcelle au blanc.
MURS = ['#dbe8e3', '#2a7d72', '#5fa497', '#93c4b9', '#bfdcd4', '#e2efea', '#ffffff']
FOND = '#d3e3dd'  # mur de toutes les œuvres
ENCRE, SARCELLE, PALE, BLANC = map(rgb, ('#0e1a1c', '#2a7d72', '#9fcabf', '#f3f7f4'))

# --- Formes : distance signée d'un point à un volume -------------------------------------------
hyp = np.hypot


def boite(x, y, z, a, b, c, r=0.02):
    qx, qy, qz = abs(x) - a + r, abs(y) - b + r, abs(z) - c + r
    return np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2) \
        + np.minimum(np.maximum(np.maximum(qx, qy), qz), 0) - r


def boule(x, y, z, r):
    return np.sqrt(x * x + y * y + z * z) - r


def cylindre(x, y, z, r, h, arrondi=0.02):
    dr, dy = hyp(x, z) - r + arrondi, abs(y) - h + arrondi
    return hyp(np.maximum(dr, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dr, dy), 0) - arrondi


def capsule(x, y, z, a, b, r):
    a, b = np.array(a, f32), np.array(b, f32)
    d = b - a
    t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d @ d), 0, 1)
    return np.sqrt((x - a[0] - t * d[0]) ** 2 + (y - a[1] - t * d[1]) ** 2 + (z - a[2] - t * d[2]) ** 2) - r


def union(*formes):
    """Réunit des couples (distance, matière) : la plus proche l'emporte."""
    d, m = formes[0]
    m = np.full(d.shape, m, np.int16) if np.isscalar(m) else m
    for d2, m2 in formes[1:]:
        m = np.where(d2 < d, np.int16(m2) if np.isscalar(m2) else m2, m)
        d = np.minimum(d, d2)
    return d, m


def studio(x, y, z, fond=3.2, r=1.6):
    """Sol et mur du fond réunis par un arrondi, comme un fond de photographe."""
    a, b = y, fond - z
    return np.where((a < r) & (b < r), r - hyp(np.maximum(r - a, 0), np.maximum(r - b, 0)), np.minimum(a, b))


def bruit(x, y, graine=0):
    """Bruit lissé en plusieurs octaves."""
    table = np.random.default_rng(graine).random((64, 64)).astype(f32)
    total, amp = 0, 0.5
    for _ in range(4):
        xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
        u, v = x - xi, y - yi
        u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        g = lambda i, j: table[(xi + i) % 64, (yi + j) % 64]
        total = total + amp * ((g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v)
        x, y, amp = x * 2.03 + 7, y * 2.03 + 3, amp / 2
    return total


# --- Moteur -------------------------------------------------------------------------------------
def marche(carte, o, d, n, loin):
    """Avance chaque rayon jusqu'à la première surface. Seuls les rayons encore en vol sont calculés."""
    t, actif = np.full(len(d), 0.01, f32), np.arange(len(d))
    for _ in range(n):
        p = o[actif] + d[actif] * t[actif, None]
        pas = carte(*p.T)[0]
        t[actif] += pas
        actif = actif[(pas > 0.0006 * np.maximum(t[actif], 1)) & (t[actif] < loin)]
        if not len(actif):
            break
    return np.minimum(t, loin)


def eclaire(carte, couleur, lampe, o, d, reflets, n=150, loin=60, ambiance=0.42):
    t = marche(carte, o, d, n, loin)
    p = o + d * t[:, None]
    x, y, z = p.T
    m = carte(x, y, z)[1]
    e, N = 0.0015, 0
    for k in np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], f32):
        N = N + k * carte(x + k[0] * e, y + k[1] * e, z + k[2] * e)[0][:, None]
    N = N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)
    # Lumière directe et ombre douce
    vers = lampe(x, y, z) - p
    dist = np.linalg.norm(vers, axis=1)
    L = vers / dist[:, None]
    ombre, s, po = np.ones(len(d), f32), np.full(len(d), 0.03, f32), p + N * 0.01
    i = np.flatnonzero((N * L).sum(1) > 0)
    for _ in range(48):  # sans le décor, qui ne se fait pas d'ombre à lui-même
        h = carte(*(po[i] + L[i] * s[i, None]).T, decor=False)[0]
        ombre[i] = np.minimum(ombre[i], 9 * np.maximum(h, 0) / s[i])
        s[i] += np.clip(h * .6, 0.02, 0.4)
        i = i[(ombre[i] > .005) & (s[i] < np.minimum(dist[i], 9))]
        if not len(i):
            break
    direct = np.maximum((N * L).sum(1), 0) * ombre
    # Les creux reçoivent moins de lumière ambiante
    ao = np.ones(len(d), f32)
    for i, h in enumerate((0.05, 0.15, 0.32, 0.6)):
        ao -= (h - carte(*(p + N * h).T)[0]) * 0.75 / 2 ** i
    ao = np.clip(ao, 0.12, 1)
    base, brillance, lueur = couleur(x, y, z, m)
    H = L - d
    H /= np.linalg.norm(H, axis=1, keepdims=True)
    eclat = np.maximum((N * H).sum(1), 0) ** 60 * brillance * ombre
    c = base * (ambiance * ao * (0.75 + 0.25 * N[:, 1]) + 0.95 * direct)[:, None] + eclat[:, None] + base * lueur[:, None]
    if reflets is not None:
        i = np.flatnonzero(m == reflets)
        if len(i):
            r = d[i] - 2 * (d[i] * N[i]).sum(1, keepdims=True) * N[i]
            k = 0.10 + 0.5 * (1 - abs((d[i] * N[i]).sum(1, keepdims=True))) ** 3
            c[i] = c[i] * (1 - k) + k * eclaire(carte, couleur, lampe, p[i] + N[i] * 0.02, r, None, n, loin, ambiance)
    return c


def rendu(carte, couleur, oeil, cible, w, h, champ=1.6, lampe=(-4, 7, -5), reflets=None, decal=(0, 0), **opt):
    ss = 1 if VITE else 2  # lissage : 4 rayons par pixel
    if VITE:
        w, h = w // 2, h // 2
    W, H = w * ss, h * ss
    oeil, cible = np.array(oeil, f32), np.array(cible, f32)
    av = (cible - oeil) / np.linalg.norm(cible - oeil)
    dr = np.cross([0, 1, 0], av)
    dr /= np.linalg.norm(dr)
    ha = np.cross(av, dr)
    u, v = np.meshgrid((np.arange(W) + .5 - W / 2) / H + decal[0], (H / 2 - np.arange(H) - .5) / H + decal[1])
    d = (av * champ + u[..., None] * dr + v[..., None] * ha).reshape(-1, 3).astype(f32)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    if not callable(lampe):
        pos = np.array(lampe, f32)
        lampe = lambda x, y, z: pos
    blocs = [eclaire(carte, couleur, lampe, np.broadcast_to(oeil, b.shape).astype(f32), b, reflets, **opt)
             for b in np.array_split(d, max(1, len(d) // 250000))]
    img = np.concatenate(blocs).reshape(H, W, 3).reshape(h, ss, w, ss, 3).mean((1, 3))
    return Image.fromarray((np.clip(img, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8))


def palette(*couleurs, brillance=(), lueur=()):
    """Couleur, brillance et lumière propre de chaque matière."""
    table = np.array(couleurs, f32)
    b, l = np.zeros(len(table), f32), np.zeros(len(table), f32)
    for i, v in dict(brillance).items(): b[i] = v
    for i, v in dict(lueur).items(): l[i] = v
    return lambda x, y, z, m: (table[m], b[m], l[m])


# --- Scènes -------------------------------------------------------------------------------------
def enfilade(w, h):
    """Le hall : sept salles en perspective, de la sarcelle au blanc."""
    murs = np.array([rgb(c) for c in MURS] + [rgb('#ffffff')] * 6, f32)
    P = 5.0  # profondeur d'une salle

    def carte(x, y, z, decor=True):
        zz = np.clip(np.round(z / P), 1, 6) * P
        ouverture = np.where(y > 2.3, hyp(x, y - 2.3), abs(x)) - 1.35
        cloison = np.maximum(abs(z - zz) - 0.28, -ouverture)
        coque = np.minimum(np.where(z < 4.9, 14, 3.4) - abs(x), 32 - z) * .9
        silhouette = np.minimum.reduce([
            capsule(x, y, z, (-.13, .08, 11.9), (-.07, .85, 12), .085), capsule(x, y, z, (.15, .08, 12.15), (.07, .85, 12), .085),
            capsule(x, y, z, (0, .95, 12), (0, 1.32, 12), .17),
            capsule(x, y, z, (-.22, 1.36, 12), (-.28, .85, 12), .055), capsule(x, y, z, (.22, 1.36, 12), (.3, .86, 11.95), .055)])
        tete = boule(x, y - 1.72, z - 12, .135)
        socle = np.minimum(boite(x + 2.1, y - .55, z - 2.3, .42, .55, .42), boite(x - 2.35, y - .4, z - 2.9, .42, .4, .42))
        lune = boule(x + 2.1, y - 1.62, z - 2.3, .5)
        for a, b, c, r in ((-2.6, 1.8, 1.82, .15), (-2.15, 1.5, 1.86, .1), (-2.35, 1.98, 1.95, .09), (-2.62, 1.42, 1.96, .07)):
            lune = np.maximum(lune, -boule(x - a - .25, y - b, z - c, r))
        cube = boite((x - 2.35) * .8 - (z - 2.9) * .6, y - 1.18, (x - 2.35) * .6 + (z - 2.9) * .8, .3, .38, .3, .05)
        cube = np.maximum(cube, -boule(x - 2.35, y - 1.25, z - 2.9, .41))
        perle = boule(x - 2.35, y - 1.18, z - 2.9, .22)
        return union(*[(y, 0), (np.minimum(coque, cloison), 1), (14 - y, 2)][:3 * decor], (silhouette, 3), (tete, 4), (socle, 5), (lune, 6), (cube, 7), (perle, 6))

    def couleur(x, y, z, m):
        salle = np.clip(np.floor(z / P), 0, 12).astype(int)
        mur = murs[salle]
        c = np.where((m == 0)[:, None], mur * .6 + .06, mur)
        c = np.where((m == 2)[:, None], mur * .5 + .5, c)
        for k, v in ((3, ENCRE), (4, ENCRE), (5, BLANC), (6, BLANC), (7, SARCELLE)):
            c = np.where((m == k)[:, None], v, c)
        lueur = np.where(m == 6, .35, np.where(m > 2, 0, np.minimum(salle, 6) * .07)).astype(f32)
        return c, np.where(m >= 6, .25, 0).astype(f32), lueur

    def lampe(x, y, z):  # une verrière par salle
        devant = z < 4.9
        return np.stack([np.where(devant, -3.5, -1.2), np.where(devant, 5.5, 4.4), np.where(devant, -1.5, np.floor(z / P) * P + 1.6)], 1).astype(f32)

    # Le titre se pose sur le mur, à gauche
    img = rendu(carte, couleur, (-.8, 1.75, -5.4), (-.8, 1.75, 10), w, h, champ=1.45, lampe=lampe, reflets=0, decal=(-.3, .03), ambiance=.5)
    # Halo autour des zones très claires
    a = np.asarray(img, f32) / 255
    clair = Image.fromarray((np.clip(a.min(2) - .95, 0, 1) / .05 * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(h / 22))
    return Image.fromarray((255 * (1 - (1 - a) * (1 - .55 * np.asarray(clair, f32)[..., None] / 255))).astype(np.uint8))


def helice(w, h):
    """CRISPR : une double hélice dont un barreau a été remplacé."""
    k, r = 2.0, .62

    def carte(x, y, z, decor=True):
        a = y * k
        ca, sa = np.cos(a), np.sin(a)
        u, v = x * ca + z * sa, -x * sa + z * ca
        hors = np.maximum(abs(y - 2.02) - 1.62, 0)
        s1, s2 = hyp(hyp(u - r, v), hors) - .1, hyp(hyp(u + r, v), hors) - .1
        n = np.clip(np.round((y - .5) / .28), 0, 11)
        barre = hyp(hyp(y - .5 - n * .28, v), np.maximum(abs(u) - r, 0)) - .048
        return union(*[(studio(x, y, z), 0)][:decor], (s1 * .62, 1), (s2 * .62, 2), (barre * .62, np.where(n == 6, 4, 3).astype(np.int16)),
                     (cylindre(x, y - .15, z, 1.0, .15), 5))
    return rendu(carte, palette(rgb(FOND), BLANC, BLANC, SARCELLE, BLANC, ENCRE, brillance={1: .3, 2: .3, 4: .4}, lueur={3: .4, 4: .8}),
                 (1.5, 2.5, -7.6), (0, 1.82, 0), w, h, champ=1.75)


def philae(w, h):
    """L'atterrisseur Philae posé de travers sur la comète."""
    def carte(x, y, z, decor=True):
        sol = (y - .95 * bruit(x * .75 + 9, z * .75 + 4, 5) + .25 + .04 * (x * x + z * z) ** .9) * .6
        # Repère de l'engin, incliné
        a, b = .97, .24
        X, Y = x * a + (y - 1.25) * b, -x * b + (y - 1.25) * a
        hexa = np.maximum.reduce([abs(X) * .866 + abs(z) * .5, abs(z)]) - .62
        corps = np.maximum(hexa, abs(Y) - .36) - .03
        toit = np.maximum(hexa - .06, abs(Y - .4) - .035)
        pied, patin = 9, 9
        for t in (.5, 2.6, 4.7):
            c, s = np.cos(t), np.sin(t)
            pied = np.minimum(pied, capsule(X, Y, z, (.3 * c, -.3, .3 * s), (1.15 * c, -.88, 1.15 * s), .035))
            patin = np.minimum(patin, cylindre(X - 1.15 * c, Y + .9, z - 1.15 * s, .16, .035))
        mat = np.minimum(capsule(X, Y, z, (.3, .4, 0), (.45, 1.05, .1), .022), boule(X - .45, Y - 1.08, z - .1, .07))
        return union((sol, 0), *[(7 - z, 1)][:decor], (corps, 2), (toit, 3), (pied, 4), (patin, 4), (mat, 5))

    def couleur(x, y, z, m):
        c, b, l = palette(rgb('#8fb5ac'), rgb(FOND), SARCELLE, BLANC, BLANC, BLANC, brillance={2: .5, 3: .3})(x, y, z, m)
        X, Y = x * .97 + (y - 1.25) * .24, -x * .24 + (y - 1.25) * .97
        grille = (np.abs((X * 5) % 1 - .5) > .43) | (np.abs((Y * 5) % 1 - .5) > .43)
        return np.where(((m == 2) & grille)[:, None], BLANC, c), b, np.where(m == 1, .15, 0).astype(f32)
    return rendu(carte, couleur, (1.6, 2.3, -6.6), (0, 1.1, 0), w, h, champ=1.75, lampe=(-5, 6, -4))


def ondes(w, h):
    """Deux trous noirs et l'onde spirale qu'ils envoient."""
    def creux(x, z):
        r = hyp(x, z)
        return .2 * np.sin(r * 4.2 - 2 * np.arctan2(z, x)) * np.minimum(r * .9, 1) / (1 + .22 * r) * np.clip(6.5 - r, 0, 1)

    def carte(x, y, z, decor=True):
        nappe = np.maximum((y - .4 - creux(x, z)) * .62, hyp(x, z) - 3.4)
        nappe = np.maximum(nappe, -y + .02)
        return union(*[(studio(x, y, z, 5.5), 0)][:decor], (nappe, 1), (boule(x - .42, y - .86, z - .16, .34), 2), (boule(x + .5, y - .82, z + .19, .27), 2))

    def couleur(x, y, z, m):
        c, b, l = palette(rgb(FOND), BLANC, ENCRE, brillance={1: .12, 2: .9})(x, y, z, m)
        t = np.clip(creux(x, z) * 4 + .5, 0, 1)[:, None]
        return np.where((m == 1)[:, None], SARCELLE * (1 - t) + BLANC * t, c), b, l
    return rendu(carte, couleur, (0, 5.0, -7.2), (0, .25, -.1), w, h, champ=1.75, lampe=(-6, 5, 1))


def trounoir(w, h):
    """La première image d'un trou noir, accrochée au mur."""
    def carte(x, y, z, decor=True):
        cadre = np.maximum(boite(x, y - 2.1, z - 3.05, 1.75, 1.45, .14), -boite(x, y - 2.1, z - 2.9, 1.58, 1.28, .12, 0))
        toile = boite(x, y - 2.1, z - 3.02, 1.6, 1.3, .06, 0)
        banc = np.minimum(boite(x, y - .42, z - .9, 1.0, .07, .24, .03),
                          boite(abs(x) - .8, y - .2, z - .9, .05, .2, .2))
        return union(*[(studio(x, y, z, 3.2, .05), 0)][:decor], (cadre, 1), (toile, 2), (banc, 3))

    def couleur(x, y, z, m):
        c, b, l = palette(rgb(FOND), BLANC, ENCRE, PALE)(x, y, z, m)
        u, v = x, y - 2.1
        r, a = hyp(u, v * 1.02), np.arctan2(v, u)
        feu = np.exp(-((r - .6) / .17) ** 2) * (.62 + .5 * np.cos(a + 1.9)) + .16 * np.exp(-((r - .6) / .42) ** 2)
        feu = np.clip(feu, 0, 1.1)[:, None]
        image = np.concatenate([np.clip(feu - .35, 0, 1) ** 1.2, np.clip(feu * .95, 0, 1), np.clip(feu * .75, 0, 1)], 1) + ENCRE
        toile = m == 2
        return np.where(toile[:, None], image.astype(f32), c), b, np.where(toile, .6, 0).astype(f32)
    return rendu(carte, couleur, (.9, 1.75, -5.6), (0, 1.72, 2), w, h, champ=1.75, lampe=(-2.5, 6.5, -3))


def flacons(w, h):
    """Trois flacons de vaccin."""
    def carte(x, y, z, decor=True):
        formes = [(studio(x, y, z), 0)][:decor]
        for cx, cz, e in ((-1.25, .35, .8), (0, 0, 1), (1.3, .5, .68)):
            X, Y, Z = (x - cx) / e, y / e, (z - cz) / e
            formes += [(cylindre(X, Y - .85, Z, .52, .85, .14) * e, 1), (cylindre(X, Y - 1.82, Z, .27, .2, .03) * e, 1),
                       (cylindre(X, Y - 2.12, Z, .36, .17, .04) * e, 2), (cylindre(X, Y - 2.32, Z, .2, .05) * e, 3),
                       (cylindre(X, Y - .8, Z, .53, .42, .01) * e, 4)]
        return union(*formes)

    def couleur(x, y, z, m):
        c, b, l = palette(rgb(FOND), BLANC, PALE, SARCELLE, BLANC, brillance={1: .8, 2: .5, 3: .3})(x, y, z, m)
        # L'étiquette porte un brin d'ARN
        brin = abs((y - .8) - .16 * np.sin(x * 9)) < .035
        return np.where(((m == 4) & brin)[:, None], SARCELLE, c), b, l
    return rendu(carte, couleur, (.9, 2.3, -7.4), (.02, 1.12, 0), w, h, champ=1.95)


def parapluie(w, h):
    """Le parapluie-citerne : il s'ouvre à l'envers et remplit un bidon."""
    def carte(x, y, z, decor=True):
        a = .12  # légère inclinaison
        X, Y = x * np.cos(a) + (y - 1) * np.sin(a), -x * np.sin(a) + (y - 1) * np.cos(a) + 1
        r, t = hyp(X, z), np.arctan2(z, X)
        pli = np.abs(((t / (2 * np.pi) * 8) % 1) - .5) * 2
        forme = 2.35 + .34 * r ** 1.75 - .09 * pli * r
        toile = np.maximum(abs(Y - forme) * .55 - .012, r - 1.75 + .16 * (1 - pli))
        manche = capsule(X, Y, z, (0, 1.1, 0), (0, 2.95, 0), .035)
        bidon = cylindre(x, y - .52, z, .5, .5, .1)
        bague = cylindre(x, y - 1.07, z, .16, .1)
        anse = np.maximum(abs(hyp(hyp(x - .5, y - .6) - .26, z)) - .05, .48 - x)
        goutte = np.minimum.reduce([boule(x - a, (y - b) * .7, z - c, .055) for a, b, c in ((-.5, 3.75, .1), (.35, 4.05, -.2), (.05, 3.5, -.4), (.8, 3.65, .2), (-.95, 4.0, -.2))])
        return union(*[(studio(x, y, z), 0)][:decor], (toile, np.where((t / (2 * np.pi) * 8).astype(int) % 2 == 0, 1, 2).astype(np.int16)),
                     (manche, 3), (bidon, 4), (bague, 3), (anse, 3), (goutte, 5))
    return rendu(carte, palette(rgb(FOND), SARCELLE, BLANC, PALE, BLANC, PALE, brillance={4: .3, 5: .8}),
                 (1.2, 2.5, -8.8), (0, 2.02, 0), w, h, champ=1.75)


def tasse(w, h):
    """La tasse oubliée, où un champignon a poussé."""
    def carte(x, y, z, decor=True):
        coque = np.maximum(cylindre(x, y - .8, z, .95, .8, .08), -cylindre(x, y - 1.05, z, .84, .8, .08))
        anse = np.maximum(abs(hyp(hyp(x - 1.0, y - .8) - .42, z)) - .1, .9 - x)
        cafe = cylindre(x, y - .6, z, .86, .5)
        pieds, chapeaux = [], []
        for a, b, c, e in ((-.25, 2.15, .1, .5), (.35, 1.85, -.1, .36), (.05, 1.62, -.45, .25), (-.6, 1.72, -.25, .2), (.55, 1.55, .35, .22)):
            pieds.append(capsule(x, y, z, (a * .6, 1, c * .6), (a, b, c), .16 * e + .02))
            chapeaux.append(np.maximum(boule(x - a, (y - b) * 1.25, z - c, e), b - .02 - y) * .75)
        return union(*[(studio(x, y, z), 0)][:decor], (coque, 1), (anse, 1), (cafe, 2), (np.minimum.reduce(pieds), 1), (np.minimum.reduce(chapeaux), 3))
    return rendu(carte, palette(rgb('#8fb5ac'), BLANC, ENCRE, PALE), (1.6, 2.7, -7), (.1, 1.12, 0), w, h, champ=1.9)


def trame(img, couleurs):
    """Réduit l'image à quelques couleurs avec une trame ordonnée, façon vieux journal."""
    gris = np.asarray(img.convert('L'), f32) / 255
    gris = np.clip((gris - .16) / .72, 0, 1)
    h, w = gris.shape
    B = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16 + 1 / 32
    v = gris * (len(couleurs) - 1)
    reste = v % 1
    reste = np.where(reste < .14, 0, np.where(reste > .86, 1, reste))  # les aplats restent nets
    idx = np.floor(v) + (reste > np.tile(B, (h // 4 + 1, w // 4 + 1))[:h, :w])
    res = Image.fromarray(idx.astype(np.uint8))
    res.putpalette([int(c[i:i + 2], 16) for c in couleurs for i in (1, 3, 5)])
    return res


# nom : (scène, largeur, hauteur, largeur de la vignette du hall, qualité)
IMAGES = {
    'tasse': (tasse, 380, 285, 0, 0),
    'helice': (helice, 600, 450, 400, 76),
    'trou-noir': (trounoir, 520, 390, 400, 76),
    'parapluie': (parapluie, 520, 390, 380, 62),
    'flacons': (flacons, 720, 540, 400, 74),
    'philae': (philae, 720, 540, 400, 74),
    'ondes': (ondes, 720, 540, 400, 76),
    'enfilade': (enfilade, 2000, 1125, 0, 84),
}

if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    choix = [a for a in sys.argv[1:] if not a.startswith('-')] or IMAGES
    for nom in choix:
        scene, w, h, vignette, qualite = IMAGES[nom]
        img = scene(w, h)
        for suffixe, l in (('', w), ('-v', vignette)):
            if not l:
                continue
            im = img if l == w else img.resize((l, round(l * h / w)), Image.LANCZOS)
            f = OUT / f'{nom}{suffixe}.webp'
            if nom == 'tasse':
                trame(im, ('#14302c', '#2a7d72', '#bfd6ce', '#ffffff')).convert('RGB').save(f, lossless=True, quality=100, method=6)
            else:
                im.save(f, quality=70 if suffixe else qualite, method=6)
            print(f'{f.name:20} {im.width}x{im.height}  {f.stat().st_size / 1000:6.1f} Ko', flush=True)
