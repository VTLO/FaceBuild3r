/* FaceBuild3r hair: strands grown on the head model — scalp, eyebrows, beard, moustache. By VTLO.
   Roots are points on model triangles, so hair follows identity, expression and pose. */
(function (g) {
  'use strict';

  /* len: metres. lift: how much it stands off the skin. grav: how much it falls.
     back / fwd / part / up: combing direction. top / side / front: length multipliers. */
  const base = { len: .05, lift: .5, grav: .5, back: 0, fwd: 0, part: 0, up: 0, curl: 0, wave: 0, vol: .25,
    top: 1, side: 1, front: 1, partAt: 0, crest: 0, line: 0, dens: 1, thick: 1 };
  const style = (name, o) => ({ name, ...base, ...o });
  const STYLES = [
    style('Buzz', { len: .004, lift: 1, grav: 0, vol: 0, dens: 1.5, thick: .7 }),
    style('Crew', { len: .014, lift: .9, grav: .1, fwd: .4, side: .5, vol: .05, dens: 1.3 }),
    style('Short', { len: .035, lift: .35, grav: .5, fwd: .5, side: .6, vol: .12 }),
    style('Side part', { len: .065, lift: .25, grav: .7, part: 1, back: .35, partAt: .028, side: .45, vol: .2 }),
    style('Slick back', { len: .09, lift: .1, grav: .45, back: 1.2, side: .6, vol: .1 }),
    style('Quiff', { len: .045, lift: .3, grav: .25, back: .8, front: 1.9, up: .25, side: .35, vol: .35 }),
    style('Spiky', { len: .032, lift: 1.1, grav: 0, up: .5, side: .45, vol: .1, dens: .9, thick: 1.2 }),
    style('Mohawk', { len: .046, lift: .8, grav: 0, up: 1.1, crest: 1, vol: .1, dens: 1.2 }),
    style('Undercut', { len: .085, lift: .3, grav: .5, back: .9, part: .3, side: .08, vol: .3 }),
    style('Curls', { len: .07, lift: .6, grav: .45, curl: .75, vol: .5 }),
    style('Afro', { len: .075, lift: 1.3, grav: 0, curl: 1, vol: .9, dens: 1.4 }),
    style('Pixie', { len: .055, lift: .3, grav: .7, fwd: .5, part: .6, partAt: .02, side: .65, vol: .25 }),
    style('Bowl', { len: .085, lift: .2, grav: 1, fwd: .7, front: 1, vol: .3, dens: 1.2 }),
    style('Bob', { len: .15, lift: .3, grav: 1.1, part: .7, partAt: .012, vol: .35, under: 1 }),
    style('Curtains', { len: .12, lift: .35, grav: .9, part: 1, back: .3, vol: .3 }),
    style('Shoulder', { len: .22, lift: .25, grav: 1.2, part: .7, back: .2, vol: .3 }),
    style('Long', { len: .34, lift: .2, grav: 1.4, part: .7, back: .25, vol: .25 }),
    style('Wavy long', { len: .3, lift: .3, grav: 1.1, part: .7, back: .2, wave: .8, vol: .5 }),
    style('Mullet', { len: .045, lift: .35, grav: .7, back: .8, side: .7, top: 1, vol: .25, mullet: 1 }),
    style('Receding', { len: .02, lift: .5, grav: .4, fwd: .2, line: .75, side: 1.1, dens: .75 })
  ];
  const BROWS = [
    { name: 'Natural', len: .0065, width: 1, arch: 1, dens: 1, thick: 1 },
    { name: 'Thin', len: .0055, width: .55, arch: 1.1, dens: .7, thick: .8 },
    { name: 'Thick', len: .0075, width: 1.5, arch: .8, dens: 1.5, thick: 1.15 },
    { name: 'Arched', len: .0065, width: .9, arch: 2, dens: 1, thick: 1 },
    { name: 'Straight', len: .0065, width: 1.1, arch: .15, dens: 1.1, thick: 1 },
    { name: 'Bushy', len: .011, width: 1.7, arch: .8, dens: 1.6, thick: 1.2 }
  ];
  const BEARDS = [
    { name: 'Stubble', len: .0017, dens: 1, area: 'full', vol: 0, curl: 0, tint: .3 },
    { name: 'Short', len: .007, dens: 1.1, area: 'full', vol: .1, curl: .2, tint: .45 },
    { name: 'Full', len: .024, dens: 1.2, area: 'full', vol: .4, curl: .45, tint: .55 },
    { name: 'Long', len: .075, dens: 1.2, area: 'full', vol: .5, curl: .4, tint: .55 },
    { name: 'Goatee', len: .012, dens: .9, area: 'goatee', vol: .2, curl: .25, tint: .45 },
    { name: 'Chin strap', len: .005, dens: .8, area: 'strap', vol: 0, curl: .1, tint: .45 }
  ];
  const STACHES = [
    { name: 'Natural', len: .008, width: 1, dens: 1, droop: .5, curlUp: 0 },
    { name: 'Chevron', len: .012, width: 1.3, dens: 1.5, droop: .9, curlUp: 0 },
    { name: 'Handlebar', len: .022, width: 1, dens: 1.2, droop: .2, curlUp: 1 },
    { name: 'Pencil', len: .005, width: .4, dens: .8, droop: .4, curlUp: 0 }
  ];
  const LASHES = [
    { name: 'Natural', len: .0062, dens: 1, thick: 1 },
    { name: 'Long', len: .0085, dens: 1.3, thick: 1.15 }
  ];
  const COLORS = [['Black', '#17120f'], ['Dark brown', '#2e1d12'], ['Brown', '#4e3120'], ['Light brown', '#7a5332'],
    ['Blonde', '#b8935a'], ['Platinum', '#d9c9a3'], ['Auburn', '#6b2a17'], ['Ginger', '#a44a1d'],
    ['Grey', '#8c8a86'], ['White', '#dedad2'], ['Cyan', '#1fb8d0'], ['Magenta', '#c11d9c']];
  /* Fine control: every slider is an offset of -1..1 on top of the chosen style. */
  const SLIDERS = {
    Scalp: [['len', 'Length'], ['top', 'Top length'], ['side', 'Side length'], ['front', 'Front length'], ['vol', 'Volume'],
      ['dens', 'Density'], ['thick', 'Thickness'], ['curl', 'Curl'], ['wave', 'Wave'], ['lift', 'Lift'], ['grav', 'Fall'],
      ['partAt', 'Parting position'], ['line', 'Hairline']],
    Colour: [['gray', 'Greying'], ['tone', 'Lighter / darker'], ['mix', 'Strand variation']],
    Eyebrows: [['bLen', 'Length'], ['bDens', 'Density'], ['bThick', 'Thickness'], ['bWidth', 'Width'], ['bHeight', 'Height'],
      ['bArch', 'Arch'], ['bGap', 'Spacing'], ['bTilt', 'Tilt']],
    Beard: [['fLen', 'Length'], ['fDens', 'Density'], ['fThick', 'Thickness'], ['fVol', 'Volume'], ['fCurl', 'Curl'], ['fLine', 'Cheek line']],
    Moustache: [['mLen', 'Length'], ['mDens', 'Density'], ['mThick', 'Thickness'], ['mWidth', 'Width'], ['mDroop', 'Droop'], ['mCurl', 'Tip curl']],
    Eyelashes: [['lLen', 'Length'], ['lDens', 'Density'], ['lCurl', 'Curl']]
  };
  const KEYS = Object.values(SLIDERS).flat().map(s => s[0]);

  const defaults = () => ({ style: -1, brow: -1, beard: -1, stache: -1, lash: -1, color: '#2e1d12', seed: 1, variety: .5, amount: 1, trim: {} });
  /* Accepts anything (a preset file, a stored record) and returns a safe configuration. */
  function clean(h) {
    const d = defaults();
    if (!h || typeof h !== 'object') return d;
    const pick = (v, list) => Number.isInteger(v) && v >= 0 && v < list.length ? v : -1;
    const num = (v, lo, hi, alt) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : alt;
    d.style = pick(h.style, STYLES); d.brow = pick(h.brow, BROWS); d.beard = pick(h.beard, BEARDS); d.stache = pick(h.stache, STACHES);
    d.lash = pick(h.lash, LASHES);
    if (/^#[0-9a-f]{6}$/i.test(h.color)) d.color = h.color;
    d.seed = num(h.seed, 0, 1e9, 1) | 0; d.variety = num(h.variety, 0, 1.5, .5); d.amount = num(h.amount, .3, 1.5, 1);
    for (const k of KEYS) { const v = num(h.trim?.[k], -1, 1, 0); if (v) d.trim[k] = v; }
    return d;
  }
  const isBare = h => h.style < 0 && h.brow < 0 && h.beard < 0 && h.stache < 0 && !(h.lash >= 0);

  function rng(seed) {
    return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const C = [0, .30, .015];                          // centre of the skull, in model metres

  /* Height of the hairline at an angle around the head (0 = face, 180 = nape). */
  const LINE = [[0, .370], [30, .364], [55, .345], [72, .312], [88, .320], [105, .300], [130, .262], [180, .238]];
  function hairline(x, z, recede) {
    const a = Math.abs(Math.atan2(x, z - C[2])) * 180 / Math.PI;
    let i = 1; while (i < LINE.length - 1 && LINE[i][0] < a) i++;
    const [a0, y0] = LINE[i - 1], [a1, y1] = LINE[i];
    const y = y0 + (y1 - y0) * clamp((a - a0) / (a1 - a0));
    return y + recede * .03 * (1 - smooth(20, 90, a)) * (1 + .5 * smooth(8, 35, a));
  }

  function create(head) {
    const tmpl = head.a.template, skin = head.a.skin, tri = head.triangles;
    const faces = [];                                // triangles that are outer skin
    for (let i = 0; i < tri.length; i += 3) if (skin[tri[i]] && skin[tri[i+1]] && skin[tri[i+2]]) faces.push(i);
    const tz = i => tmpl[i];

    /* Area-weighted random points over the template skin that satisfy `inside(x,y,z)`. */
    const pools = new Map();
    function pool(key, rough) {
      if (pools.has(key)) return pools.get(key);
      const ids = [], sum = [];
      let total = 0;
      for (const f of faces) {
        const [a, b, c] = [tri[f] * 3, tri[f+1] * 3, tri[f+2] * 3];
        const x = (tz(a) + tz(b) + tz(c)) / 3, y = (tz(a+1) + tz(b+1) + tz(c+1)) / 3, z = (tz(a+2) + tz(b+2) + tz(c+2)) / 3;
        if (!rough(x, y, z)) continue;
        const ux = tz(b)-tz(a), uy = tz(b+1)-tz(a+1), uz = tz(b+2)-tz(a+2), vx = tz(c)-tz(a), vy = tz(c+1)-tz(a+1), vz = tz(c+2)-tz(a+2);
        total += Math.hypot(uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx); ids.push(f); sum.push(total);
      }
      const p = { ids, sum, total }; pools.set(key, p); return p;
    }
    function sample(p, r, n, inside) {
      const out = [];
      for (let tries = 0; out.length < n && tries < n * 12; tries++) {
        const want = r() * p.total;
        let lo = 0, hi = p.sum.length - 1;
        while (lo < hi) { const m = lo + hi >> 1; p.sum[m] < want ? lo = m + 1 : hi = m; }
        const f = p.ids[lo], s = Math.sqrt(r()), v = r(), w = [1 - s, s * (1 - v), s * v];
        const vi = [tri[f], tri[f+1], tri[f+2]];
        const at = k => w[0] * tmpl[vi[0]*3+k] + w[1] * tmpl[vi[1]*3+k] + w[2] * tmpl[vi[2]*3+k];
        const x = at(0), y = at(1), z = at(2);
        if (inside(x, y, z, r)) out.push({ vi, w, x, y, z });
      }
      return out;
    }
    const rootAt = (v, root) => {
      const { vi, w } = root;
      return [0, 1, 2].map(k => w[0] * v[vi[0]*3+k] + w[1] * v[vi[1]*3+k] + w[2] * v[vi[2]*3+k]);
    };

    /* Neutral, unposed shape of the current identity, its normals, and its outline seen from the skull centre. */
    let cache = null;
    function rest() {
      const key = head.identity.join();
      if (cache?.key === key) return cache;
      const e = head.expression.slice(), rot = head.rotations.slice();
      head.expression.fill(0); head.rotations.fill(0);
      const v = head.evaluate().slice();
      head.expression.set(e); head.rotations.set(rot);
      const AZ = 72, EL = 48, map = new Float32Array(AZ * EL);
      for (let i = 0; i < head.V; i++) {
        if (!skin[i]) continue;
        const x = v[3*i] - C[0], y = v[3*i+1] - C[1], z = v[3*i+2] - C[2], r = Math.hypot(x, y, z);
        const a = ((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * AZ | 0, b = Math.min(EL - 1, (Math.asin(y / r) / Math.PI + .5) * EL | 0);
        map[b * AZ + a] = Math.max(map[b * AZ + a], r);
      }
      for (let pass = 0; pass < 6; pass++) {        // fill directions no vertex landed in
        const prev = map.slice();
        for (let b = 0; b < EL; b++) for (let a = 0; a < AZ; a++) if (!prev[b * AZ + a]) {
          let m = 0;
          for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) m = Math.max(m, prev[clamp(b + db, 0, EL - 1) * AZ + (a + da + AZ) % AZ]);
          map[b * AZ + a] = m;
        }
      }
      const radius = (x, y, z) => {
        const r = Math.hypot(x, y, z) || 1;
        const a = ((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * AZ - .5, b = clamp((Math.asin(y / r) / Math.PI + .5) * EL - .5, 0, EL - 1.001);
        const a0 = (Math.floor(a) + AZ) % AZ, a1 = (a0 + 1) % AZ, b0 = b | 0, fa = a - Math.floor(a), fb = b - b0;
        return (map[b0*AZ+a0] * (1-fa) + map[b0*AZ+a1] * fa) * (1-fb) + (map[(b0+1)*AZ+a0] * (1-fa) + map[(b0+1)*AZ+a1] * fa) * fb;
      };
      return cache = { key, v, n: head.normals(v), radius };
    }

    /* Returns the geometry for one configuration on the current identity. */
    function build(cfg) {
      const t = k => cfg.trim[k] || 0, amount = cfg.amount;
      const shape = rest(), strands = [];
      const tint = new Float32Array(head.V);
      const hex = parseInt(cfg.color.slice(1), 16), tone = 1 + t('tone') * .6;
      const col = [hex >> 16, hex >> 8 & 255, hex & 255].map(c => clamp(c * tone, 0, 255));
      const gray = Math.max(0, t('gray')), vary = .2 * (1 + t('mix'));

      /* points: absolute rest positions from the root outwards */
      const add = (root, at, points, width, r) => {
        const shade = 1 + (r() - .5) * 2 * vary;
        const c = r() < gray ? [200, 198, 192] : col;
        strands.push({ root, at, points, width, color: c.map(x => clamp(x * shade, 0, 255)) });
      };
      /* A path that keeps outside the head: used for scalp hair and beards. */
      function grow(from, dir, len, K, pull, margin, stop) {
        const pts = [from];
        let [x, y, z] = from, [dx, dy, dz] = dir;
        const step = len / K;
        for (let i = 1; i <= K; i++) {
          const f = typeof pull === 'function' ? pull(x, y, z) : pull;
          dx += f[0] * step * 45; dy += f[1] * step * 45; dz += f[2] * step * 45;
          let l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
          let nx = x + dx * step, ny = y + dy * step, nz = z + dz * step;
          const ox = nx - C[0], oy = ny - C[1], oz = nz - C[2], d = Math.hypot(ox, oy, oz) || 1;
          const want = shape.radius(ox, oy, oz) + margin(i / K);
          // Under the chin the outline jumps out to the shoulders: a deep "hit" there is not a real one.
          if (d < want && want - d < .012 + step && ny > .12) { const k = want / d; nx = C[0] + ox * k; ny = C[1] + oy * k; nz = C[2] + oz * k; }
          if (stop) [nx, ny, nz] = stop(nx, ny, nz);
          dx = nx - x; dy = ny - y; dz = nz - z; l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
          x = nx; y = ny; z = nz; pts.push([x, y, z]);
        }
        return pts;
      }
      /* Adds curls and waves; strands that start close together share them, which makes locks. */
      function twist(points, curl, wave, lock) {
        if (curl <= 0 && wave <= 0) return points;
        const lr = rng(lock), p1 = lr() * 6.28, p2 = lr() * 6.28;
        let s = 0;
        return points.map((p, i) => {
          if (!i) return p;
          const q = points[i - 1];
          let dx = p[0]-q[0], dy = p[1]-q[1], dz = p[2]-q[2];
          const l = Math.hypot(dx, dy, dz) || 1; s += l; dx /= l; dy /= l; dz /= l;
          let ax = dz, ay = 0, az = -dx;               // a direction square to the strand
          const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
          const bx = dy*az - dz*ay, by = dz*ax - dx*az, bz = dx*ay - dy*ax;
          const grow = Math.min(1, s / .012), a = curl * .0055 * grow, ph = s / .021 * 6.283 + p1;
          const ca = Math.cos(ph) * a, sa = Math.sin(ph) * a, wv = Math.sin(s / .055 * 6.283 + p2) * wave * .008 * grow;
          return [p[0] + ax*(ca+wv) + bx*sa, p[1] + by*sa, p[2] + az*(ca+wv) + bz*sa];
        });
      }
      const lockOf = root => ((root.x / .012 | 0) * 73856093) ^ ((root.y / .012 | 0) * 19349663) ^ ((root.z / .012 | 0) * 83492791) ^ cfg.seed;

      /* ----- scalp ----- */
      if (cfg.style >= 0) {
        const r = rng(cfg.seed + 11), vr = rng(cfg.seed + 5), jig = () => 1 + (vr() - .5) * .35 * cfg.variety;
        const s = STYLES[cfg.style];
        const len = s.len * jig() * (1 + t('len') * (t('len') > 0 ? 1.5 : .85)) * (.4 + .6 * amount);
        const lift = clamp(s.lift * jig() + t('lift'), 0, 2), grav = clamp(s.grav * jig() + t('grav'), 0, 2);
        const vol = clamp(s.vol * jig() + t('vol') * .6, 0, 1.4), curl = clamp(s.curl + t('curl'), 0, 1.3), wave = clamp(s.wave + t('wave'), 0, 1.3);
        const topM = s.top * (1 + t('top') * .9), sideM = s.side * (1 + t('side') * .95), frontM = s.front * jig() * (1 + t('front') * .9);
        const partAt = s.partAt + t('partAt') * .045, recede = clamp(s.line + t('line'), -.4, 1);
        const count = Math.round(9000 * clamp(s.dens * (1 + t('dens') * .9) * amount, .05, 1.8));
        const width = .00038 * s.thick * (1 + t('thick') * .7);
        const inHair = (x, y, z, jit) => y > hairline(x, z, recede) + jit && (!s.crest || Math.abs(x) < .019);
        const roots = sample(pool('scalp', (x, y) => y > .225), r, count, (x, y, z, r) => inHair(x, y, z, (r() - .5) * .006));
        for (const root of roots) {
          const from = rootAt(shape.v, root), n = rootAt(shape.n, root);
          const around = Math.abs(Math.atan2(root.x, root.z - C[2]));
          const onTop = smooth(.355, .39, root.y), atFront = (1 - smooth(.5, 1.1, around)) * (1 - smooth(.385, .405, root.y));
          let L = len * (sideM + (topM - sideM) * onTop) * (1 + (frontM - 1) * atFront) * (.82 + r() * .36);
          if (s.mullet) L *= 1 + 2.6 * smooth(1.9, 2.6, around);
          if (L < .0008) continue;
          const side = root.x > partAt ? 1 : -1, nearPart = smooth(0, .03, Math.abs(root.x - partAt));
          const comb = [side * s.part * (.35 + .65 * nearPart), s.up, s.fwd - s.back - (s.part >= .5 ? .9 * atFront : 0)];
          let d = [n[0]*lift + comb[0] + (r()-.5)*.25, n[1]*lift + comb[1] + (r()-.5)*.25, n[2]*lift + comb[2] + (r()-.5)*.25];
          if (s.part >= .5 && atFront > .3) d = [side * (.8 + r() * .3), n[1] * .35 + .1, n[2] * .2 - .45];   // leave the parting sideways
          const dl = Math.hypot(...d) || 1; d = d.map(x => x / dl);
          const K = Math.round(clamp(L / (curl > .3 ? .0055 : .014), 3, 24));
          const margin = u => .0008 + vol * .022 * Math.min(1, u * 2.5) * (.35 + .65 * ((lockOf(root) >>> 3) % 97) / 97) + r() * .0015;
          /* Long hair must not hang across the face. */
          const fringe = atFront > .5 && frontM >= 1 && s.part < .5 && !s.back;
          const stop = (x, y, z) => {
            if (z < .075 || y > (fringe ? .355 : .34) || y < .2) return [x, y, z];
            if (fringe) return [x, Math.max(y, .325 - t('front') * .03), z];
            return Math.abs(x) < .068 ? [x + ((x || side) > 0 ? 1 : -1) * Math.min(.006, .068 - Math.abs(x)), y, z - .003] : [x, y, z];
          };
          // Parted hair is swept off the forehead before it is allowed to fall.
          const fall = [comb[0] * .12, -grav + comb[1] * .25, comb[2] * .2];
          const swept = [side * 1.3, -grav * .2, -.7];
          const pull = s.part >= .5 && atFront > .3 ? (x, y, z) => z > .07 && y > .325 && Math.abs(x) < .06 ? swept : fall : fall;
          // A bob turns under at the ends.
          const shaped = !s.under ? pull : (x, y, z) => {
            const f = typeof pull === 'function' ? pull(x, y, z) : pull, u = 1 - smooth(.215, .262, y);
            return [f[0] - x * 7 * s.under * u, f[1], f[2] - (z - C[2]) * 6 * s.under * u];
          };
          let pts = twist(grow(from, d, L, K, shaped, margin, stop), curl, wave, lockOf(root));
          /* Whatever would still cross the face is cut there. */
          if (!fringe && s.len > .03) {
            const cross = pts.findIndex((q, i) => i && q[2] > .078 && q[1] < .357 && q[1] > .2 && Math.abs(q[0]) < .057);
            if (cross > 0) pts = pts.slice(0, cross);
            if (pts.length < 2) continue;
          }
          // fine, short-looking roots soften the hairline
          add(root, from, pts, width * (.3 + .7 * smooth(0, .014, root.y - hairline(root.x, root.z, recede))), r);
        }
        const cover = .9 * clamp(s.dens * (1 + t('dens')) * amount);
        for (let i = 0; i < head.V; i++) {
          if (!skin[i]) continue;
          const x = tmpl[3*i], y = tmpl[3*i+1], z = tmpl[3*i+2];
          if (y < .22 || (s.crest && Math.abs(x) > .024)) continue;
          tint[i] = Math.max(tint[i], cover * smooth(-.003, .009, y - hairline(x, z, recede)) * (s.crest ? 1 - smooth(.016, .024, Math.abs(x)) : 1));
        }
      }

      /* ----- eyebrows ----- */
      if (cfg.brow >= 0) {
        const s = BROWS[cfg.brow], r = rng(cfg.seed + 23);
        const gap = .009 + t('bGap') * .004, span = .05 * (1 + t('bWidth') * .25), height = .3165 + t('bHeight') * .006;
        const arch = s.arch + t('bArch') * 1.2, tilt = t('bTilt') * .006, half = .0031 * s.width * (1 + t('bWidth') * .35);
        const curve = u => height + .0042 * arch * Math.sin(Math.min(1, u) * Math.PI * .82) - .0012 * u + tilt * (u - .5);
        const inside = (x, y, z, r) => {
          const u = (Math.abs(x) - gap) / span;
          if (z < .08 || u < 0 || u > 1) return false;
          return Math.abs(y - curve(u)) < half * (1 - .65 * u * u) * (.7 + .6 * r());
        };
        const roots = sample(pool('brow', (x, y, z) => y > .295 && y < .34 && z > .085 && Math.abs(x) < .07), r,
          Math.round(620 * s.dens * clamp(1 + t('bDens') * .9, .1, 2)), inside);
        const len = s.len * (1 + t('bLen') * .8) * amount, width = .00019 * s.thick * (1 + t('bThick') * .7);
        for (const root of roots) {
          const from = rootAt(shape.v, root), n = rootAt(shape.n, root), sx = Math.sign(root.x), u = (Math.abs(root.x) - gap) / span;
          let d = [sx * (.55 + u), (1 - u) * .55 - .3 * u + (r()-.5)*.2, -.15 * u];
          const dot = d[0]*n[0] + d[1]*n[1] + d[2]*n[2];
          d = d.map((x, k) => x - n[k] * dot);        // lie along the skin
          const dl = Math.hypot(...d) || 1, L = len * (.7 + r() * .6);
          const pts = [0, 1/3, 2/3, 1].map(q => from.map((p, k) => p + d[k] / dl * L * q + n[k] * (.0004 + .0016 * q * (1 - q * .5))));
          add(root, from, pts, width, r);
          strands[strands.length - 1].color = strands[strands.length - 1].color.map(c => c * .9);
        }
        for (let i = 0; i < head.V; i++) {
          const x = tmpl[3*i], y = tmpl[3*i+1], z = tmpl[3*i+2], u = (Math.abs(x) - gap) / span;
          if (skin[i] && z > .08 && u > 0 && u < 1) tint[i] = Math.max(tint[i], .3 * (1 - smooth(half * .4, half * 1.2, Math.abs(y - curve(u)))));
        }
      }

      /* ----- beard ----- */
      const cheek = x => Math.min(.272, .229 + .85 * Math.max(0, Math.abs(x) - .022) + t('fLine') * .014) + (Math.abs(x) > .062 ? .02 : 0);
      const lips = (x, y, z) => z > .1 && Math.abs(x) < .027 && y > .2195 && y < .2525;
      const beardArea = (area, x, y, z) => {
        if (z < .042 || y < .179 || y > cheek(x) || lips(x, y, z)) return false;
        if (area === 'goatee') return Math.abs(x) < .029 && y < .222;
        if (area === 'strap') return y < .201 + Math.max(0, Math.abs(x) - .03) * 1.5 && z < .128;
        return true;
      };
      if (cfg.beard >= 0) {
        const s = BEARDS[cfg.beard], r = rng(cfg.seed + 37);
        const len = s.len * (1 + t('fLen') * (t('fLen') > 0 ? 1.4 : .8)) * (.4 + .6 * amount);
        const vol = clamp(s.vol + t('fVol') * .6, 0, 1.2), curl = clamp(s.curl + t('fCurl'), 0, 1.2);
        const width = (len < .004 ? .00022 : .00034) * (1 + t('fThick') * .7);
        const roots = sample(pool('beard', (x, y, z) => y > .172 && y < .3 && z > .025 && Math.abs(x) < .078), r,
          Math.round(4200 * clamp(s.dens * (1 + t('fDens') * .9) * amount, .05, 1.8)), (x, y, z) => beardArea(s.area, x, y, z));
        for (const root of roots) {
          const from = rootAt(shape.v, root), n = rootAt(shape.n, root);
          let d = [n[0] * .75 + (r()-.5)*.4, n[1] * .75 - .65 + (r()-.5)*.4, n[2] * .75 + (r()-.5)*.4];
          const dl = Math.hypot(...d) || 1; d = d.map(x => x / dl);
          const L = len * (.65 + r() * .7) * (.55 + .45 * smooth(.25, .2, root.y));
          const K = Math.round(clamp(L / .0045, 2, 18));
          const pts = L < .004 ? [from, from.map((p, k) => p + d[k] * L)]
            : twist(grow(from, d, L, K, [0, -.7, 0], u => .0004 + vol * .006 * Math.min(1, u * 2)), curl * .7, 0, lockOf(root));
          add(root, from, pts, width, r);
        }
        for (let i = 0; i < head.V; i++) if (skin[i] && beardArea(s.area, tmpl[3*i], tmpl[3*i+1], tmpl[3*i+2]))
          tint[i] = Math.max(tint[i], s.tint * clamp(1 + t('fDens') * .6) * (1 - smooth(-.012, 0, tmpl[3*i+1] - cheek(tmpl[3*i]))));
      }

      /* ----- moustache ----- */
      if (cfg.stache >= 0) {
        const s = STACHES[cfg.stache], r = rng(cfg.seed + 53);
        const half = .027 * (1 + t('mWidth') * .3), tall = .0062 * s.width * (1 + t('mWidth') * .25);
        const droop = clamp(s.droop + t('mDroop'), -.4, 1.6), tip = clamp(s.curlUp + t('mCurl'), 0, 2);
        const len = s.len * (1 + t('mLen') * .9) * amount, width = .00028 * (1 + t('mThick') * .7);
        const top = x => .2495 - .0035 * Math.pow(Math.abs(x) / half, 2);
        const inside = (x, y, z) => z > .1 && Math.abs(x) < half && y < top(x) && y > top(x) - tall;
        const roots = sample(pool('stache', (x, y, z) => y > .228 && y < .258 && z > .098 && Math.abs(x) < .038), r,
          Math.round(800 * s.dens * clamp(1 + t('mDens') * .9, .1, 2)), inside);
        for (const root of roots) {
          const from = rootAt(shape.v, root), n = rootAt(shape.n, root), sx = Math.sign(root.x) || 1, u = Math.abs(root.x) / half;
          const L = len * (.7 + r() * .6) * (1 + tip * u * u * .8);
          const pts = [from];
          let p = from;
          for (let i = 1; i <= 7; i++) {
            const q = i / 7;
            const d = [sx * (.55 + .7 * u), -droop * (1 - q * tip) + tip * u * q * q * 3, .35 * (1 - q) - .3 * u * q];
            const dl = Math.hypot(...d) || 1;
            p = p.map((v, k) => v + d[k] / dl * L / 7 + n[k] * .00022 * (1 - q));
            pts.push(p);
          }
          add(root, from, pts, width, r);
        }
        for (let i = 0; i < head.V; i++) if (skin[i] && inside(tmpl[3*i], tmpl[3*i+1], tmpl[3*i+2])) tint[i] = Math.max(tint[i], .35);
      }

      /* ----- eyelashes ----- */
      if (cfg.lash >= 0) {
        const s = LASHES[cfg.lash], r = rng(cfg.seed + 71);
        const { lash_vi: LV, lash_w: LW, lash_info: LI } = head.a, n = LI.length / 2;
        const dark = col.map(c => c * .25), curlUp = 1 + t('lCurl') * .8;
        const per = clamp(2 * s.dens * (1 + t('lDens') * .8), .4, 4);
        for (let k = 0; k < Math.round(n * per); k++) {
          const i = k % n, upper = LI[2*i], u = LI[2*i+1];
          const root = { vi: [LV[3*i], LV[3*i+1], LV[3*i+2]], w: [LW[3*i], LW[3*i+1], LW[3*i+2]] };
          const from = rootAt(shape.v, root), sx = Math.sign(from[0]) || 1;
          from[0] += (r() - .5) * .0007;
          const L = s.len * (1 + t('lLen') * .7) * (upper > 0 ? .6 + .55 * Math.sin(Math.PI * (.12 + u * .7)) : .24) * (.8 + r() * .4);
          const out = sx * (u - .4) * .9 + (r() - .5) * .25;
          const pts = [0, .25, .5, .75, 1].map(q => [from[0] + out * L * q,
            from[1] + upper * L * q * (-.18 + .95 * curlUp * q), from[2] + .00025 + L * q * (.95 - .3 * q)]);
          strands.push({ root, at: rootAt(shape.v, root), points: pts, width: .00011 * s.thick, color: dark });
        }
      }

      return pack(strands, shape, tint, col);
    }

    /* Strands -> ribbons. Positions are stored relative to their root. */
    function pack(strands, shape, tint, color) {
      let nv = 0, ni = 0;
      for (const s of strands) { nv += s.points.length * 2; ni += (s.points.length - 1) * 6; }
      const offset = new Float32Array(nv * 3), tangent = new Float32Array(nv * 3), rgb = new Uint8Array(nv * 3);
      const index = new Uint32Array(ni), roots = [];
      let v = 0, k = 0;
      for (const s of strands) {
        const P = s.points, start = v;
        for (let i = 0; i < P.length; i++) {
          const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], p = P[i];
          let tx = b[0]-a[0], ty = b[1]-a[1], tz = b[2]-a[2];
          const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
          const ox = p[0]-C[0], oy = p[1]-C[1], oz = p[2]-C[2];
          let wx = ty*oz - tz*oy, wy = tz*ox - tx*oz, wz = tx*oy - ty*ox;
          const wl = Math.hypot(wx, wy, wz) || 1;
          const u = i / (P.length - 1), half = s.width * (1 - .85 * u * u * u) / wl, shade = .62 + .5 * Math.min(1, u * 1.6);
          for (const side of [-1, 1]) {
            offset.set([p[0] + wx*half*side - s.at[0], p[1] + wy*half*side - s.at[1], p[2] + wz*half*side - s.at[2]], v * 3);
            tangent.set([tx, ty, tz], v * 3);
            rgb.set(s.color.map(c => Math.min(255, c * shade)), v * 3);
            v++;
          }
        }
        for (let i = 0; i < P.length - 1; i++) { const q = start + i * 2; index.set([q, q+1, q+2, q+1, q+3, q+2], k); k += 6; }
        roots.push({ vi: s.root.vi, w: s.root.w, n: P.length * 2 });
      }
      return { roots, offset, tangent, rgb, index, tint, color, strands: strands.length, vertices: nv };
    }

    /* World positions for the head as currently deformed. */
    function place(geo, verts, R, out) {
      const o = geo.offset;
      let i = 0;
      for (const { vi, w, n } of geo.roots) {
        const a = vi[0]*3, b = vi[1]*3, c = vi[2]*3;
        const x = w[0]*verts[a] + w[1]*verts[b] + w[2]*verts[c], y = w[0]*verts[a+1] + w[1]*verts[b+1] + w[2]*verts[c+1],
          z = w[0]*verts[a+2] + w[1]*verts[b+2] + w[2]*verts[c+2];
        for (let e = i + n * 3; i < e; i += 3) {
          const p = o[i], q = o[i+1], s = o[i+2];
          out[i] = x + R[0]*p + R[1]*q + R[2]*s; out[i+1] = y + R[3]*p + R[4]*q + R[5]*s; out[i+2] = z + R[6]*p + R[7]*q + R[8]*s;
        }
      }
      return out;
    }

    return { build, place };
  }

  g.FaceHair = { create, clean, defaults, isBare, STYLES, BROWS, BEARDS, STACHES, LASHES, COLORS, SLIDERS };
})(window);
