// 3D en temps réel, sans bibliothèque. Chaque page décrit sa scène en GLSL dans <script id="relief">.
// Sans WebGL 2 ou sur une machine trop lente, l'image fixe reste en place.
// Pour économiser l'énergie, le dessin s'arrête hors de l'écran et quelques secondes après la dernière action.
(() => {
  const COMMUN = `#version 300 es
  precision highp float;
  uniform vec2 R, J; // taille du dessin, décalage d'anticrénelage
  uniform vec4 V;    // angle, inclinaison, avancée dans le hall, secondes
  out vec4 sortie;
  vec2 U(vec2 a, vec2 b) { return a.x < b.x ? a : b; }
  float boite(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
  float cyl(vec3 p, float r, float h, float a) { vec2 d = vec2(length(p.xz) - r, abs(p.y) - h) + a; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - a; }
  float caps(vec3 p, vec3 a, vec3 b, float r) { p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)) - r; }
  mat2 rot(float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)); }
  vec2 carte(vec3 p);      // distance et matière
  float ombrable(vec3 p);  // distance aux objets qui font de l'ombre
  vec4 teinte(float m, vec3 p); // couleur et brillance
  // Une boucle plutôt que quatre appels : le pilote compile bien plus vite
  vec3 normale(vec3 p) {
    vec3 n = vec3(0);
    for (int i = min(0, int(R.x)); i < 4; i++) {
      vec3 e = vec3((i + 3 >> 1) & 1, i >> 1 & 1, i & 1) * 2. - 1.;
      n += e * carte(p + e * .0012).x;
    }
    return normalize(n);
  }
  float ombre(vec3 p, vec3 l, float loin) {
    float o = 1., t = .04;
    for (int i = 0; i < 26 && t < loin; i++) {
      float h = ombrable(p + l * t);
      o = min(o, 8. * h / t);
      if (o < .01) break;
      t += clamp(h * .8, .04, .5);
    }
    return clamp(o, 0., 1.);
  }
  float creux(vec3 p, vec3 n) {
    float a = 1.;
    for (float i = 1.; i < 4.; i++) { float h = .13 * i * i; a -= (h - carte(p + n * h).x) * .55 / i / i; }
    return clamp(a, .15, 1.);
  }
  vec3 eclaire(vec3 p, vec3 d, float m, vec3 lampe) {
    vec3 n = normale(p), v = lampe - p, l = normalize(v);
    vec4 c = teinte(m, p);
    float s = ombre(p + n * .02, l, length(v));
    return c.rgb * (.45 * creux(p, n) * (.75 + .25 * n.y) + .95 * max(dot(n, l), 0.) * s)
      + max(c.a, 0.) * s * pow(max(dot(n, normalize(l - d)), 0.), 50.) + c.rgb * max(-c.a, 0.);
  }
  vec3 hexa(int c) { return pow(vec3(c >> 16, c >> 8 & 255, c & 255) / 255., vec3(2.2)); }
  vec4 image(vec2 u);
  void main() {
    vec4 c = image((gl_FragCoord.xy + J - .5 * R) / R.y);
    sortie = vec4(pow(clamp(c.rgb, 0., 1.), vec3(1. / 2.2)) * c.a, c.a);
  }`;
  // Un objet posé sur un sol invisible qui ne montre que son ombre
  const OBJET = `
  vec4 image(vec2 u) {
    vec3 o = vec3(0, 2.3 + V.y * 3., -7.6), c = vec3(0, 1.95, 0);
    vec3 a = normalize(c - o), b = normalize(cross(vec3(0, 1, 0), a)), d = normalize(a * 1.55 + u.x * b + u.y * cross(a, b));
    vec3 L = vec3(-4, 7, -5);
    float t = 4.;
    vec2 h = vec2(1);
    for (int i = 0; i < 110 && t < 12.; i++) {
      h = carte(o + d * t);
      if (h.x < .0015) return vec4(eclaire(o + d * t, d, h.y, L), 1);
      t += h.x;
    }
    if (d.y >= 0.) return vec4(0);
    vec3 p = o - d * o.y / d.y;
    float noir = (1. - ombre(p, normalize(L - p), 9.)) * .35 * smoothstep(5., 1., length(p.xz));
    return vec4(0, 0, 0, noir * smoothstep(R.x / R.y * .5, R.x / R.y * .5 - .12, abs(u.x)));
  }`;

  const source = document.getElementById('relief'), cadre = document.querySelector('.oeuvre');
  const marche = document.querySelector('.marche'), calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const toile = document.createElement('canvas');
  const gl = toile.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, failIfMajorPerformanceCaveat: true });
  if (!gl || (marche && calme)) return;

  const prog = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0,1);}'],
    [gl.FRAGMENT_SHADER, COMMUN + (marche ? '' : OBJET) + source.textContent]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, code);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);

  let angle = 0, pente = 0, avancee = 0;             // valeurs affichées
  let vAngle = 0, vPente = 0;                        // valeurs visées
  let echelle = .8, visible = true, eveil = 0, avant = 0, pose = 0, boucle = 0, lent = 16, saisi = null;
  const lieu = {};
  const veille = ms => { eveil = Math.max(eveil, performance.now() + ms); if (!boucle && visible) { avant = 0; boucle = requestAnimationFrame(dessine); } };
  const taille = e => {
    const w = Math.round(cadre.clientWidth * e), h = Math.round(cadre.clientHeight * e);
    if (toile.width !== w || toile.height !== h) { toile.width = w; toile.height = h; }
  };

  function dessine(t) {
    const dt = avant ? Math.min(t - avant, 100) : 16;
    avant = t;
    const bouge = t < eveil;
    if (bouge) {
      pose = 0;
      // Moins de pixels si la machine peine, davantage si elle suit.
      // Autour de 33 ms, c'est l'économiseur de batterie qui limite à 30 images par seconde : on ne change rien.
      lent = lent * .9 + dt * .1;
      if (lent > 26 && Math.abs(dt - 33.3) > 3) { echelle = Math.max(.35, Math.min(1, 420 / cadre.clientWidth), echelle * .9); lent = 18; } else if (lent < 17.5) echelle = Math.min(1, echelle * 1.03);
      taille(Math.round(echelle * 10) / 10);
      if (!marche && !saisi && !calme) vAngle += dt * .0004;
      const k = 1 - Math.exp(-dt / 140);
      angle += (vAngle - angle) * k;
      pente += (vPente - pente) * k;
      if (marche) {
        const but = Math.min(1, Math.max(0, -marche.getBoundingClientRect().top / (marche.offsetHeight - innerHeight)));
        if (Math.abs(but - avancee) > .0005) eveil = Math.max(eveil, t + 300);
        avancee += (but - avancee) * k;
        annonce();
      }
    } else if (!pose) taille(cadre.clientWidth < 700 ? Math.min(2, devicePixelRatio) : 1);
    // Au repos, huit dessins légèrement décalés sont fondus en un seul, très net
    gl.viewport(0, 0, toile.width, toile.height);
    gl.blendColor(0, 0, 0, 1 / (pose + 1));
    gl.uniform2f(lieu.R, toile.width, toile.height);
    gl.uniform2f(lieu.J, bouge ? 0 : (pose * 5 % 8) / 8 - .44, bouge ? 0 : pose / 8 - .44);
    gl.uniform4f(lieu.V, angle, pente, avancee, t / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    boucle = visible && (bouge || ++pose < 8) ? requestAnimationFrame(dessine) : 0;
  }

  // Hall : le nom de la salle qui s'ouvre devant le visiteur
  const cartel = document.getElementById('cartel');
  let ici = 0;
  function annonce() {
    marche.style.setProperty('--avancee', avancee);
    const n = Math.min(6, Math.max(0, Math.floor((avancee * 33.5 - 2.2) / 5)));
    if (n === ici) return;
    ici = n;
    cartel.textContent = n ? document.querySelectorAll('.plan h3')[n - 1].textContent : '';
  }

  function demarre() {
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return console.warn(gl.getProgramInfoLog(prog) || gl.getShaderInfoLog(gl.getAttachedShaders(prog)[1]));
    if (marche && scrollY > 200) return; // ne pas déplacer la page sous les yeux du visiteur
    gl.useProgram(prog);
    for (const u of 'RJV') lieu[u] = gl.getUniformLocation(prog, u);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    toile.setAttribute('aria-hidden', 'true');
    cadre.append(toile);
    document.documentElement.classList.add('relief');
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) veille(marche ? 400 : 6000); }).observe(cadre);
    new ResizeObserver(() => veille(300)).observe(cadre);

    if (marche) {
      addEventListener('scroll', () => veille(500), { passive: true });
      addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse' || !visible) return;
        vAngle = e.clientX / innerWidth - .5;
        vPente = e.clientY / innerHeight - .5;
        veille(700);
      });
    } else {
      cadre.addEventListener('pointerdown', e => { saisi = [e.clientX, e.clientY]; cadre.setPointerCapture(e.pointerId); });
      cadre.addEventListener('pointermove', e => {
        if (!saisi) return;
        vAngle += (e.clientX - saisi[0]) * .009;
        vPente = Math.min(.7, Math.max(-.25, vPente + (e.clientY - saisi[1]) * .003));
        saisi = [e.clientX, e.clientY];
        veille(6000);
      });
      for (const fin of ['pointerup', 'pointercancel']) cadre.addEventListener(fin, () => { saisi = null; });
      const bouton = document.getElementById('tourner');
      bouton.hidden = false;
      bouton.addEventListener('click', () => { vAngle += Math.PI / 4; veille(6000); });
    }
  }

  // Compilation en arrière-plan quand le navigateur le permet
  const para = gl.getExtension('KHR_parallel_shader_compile');
  (function attend() {
    if (para && !gl.getProgramParameter(prog, para.COMPLETION_STATUS_KHR)) return setTimeout(attend, 50);
    demarre();
  })();
})();
