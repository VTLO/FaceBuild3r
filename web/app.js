/* FaceBuild3r — interface, renderer and animations. By VTLO. */
(async function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const canvas = $('#gl'), loading = $('#loading');
  const fail = msg => { loading.innerHTML = '<p>' + msg + '</p>'; };
  const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
  if (!gl) return fail('This device has no WebGL, which FaceBuild3r needs to draw the head.');
  if (!window.DecompressionStream) return fail('Please update your browser or Android System WebView (version 80 or newer).');

  let head;
  try {
    head = new FaceBuild3rEngine.Head(await FaceBuild3rEngine.inflate(window.HEAD_DATA_GZ));
  } catch (e) { console.error(e); return fail('The head model could not be loaded.'); }
  window.HEAD_DATA_GZ = null;

  /* ---------- sampling ---------- */
  const EXPRESSIONS = ['Surprise','Disgust','Suck','Compress','Stretch','Happy','Squint','Platysma','Blow','Funneler',
    'Wide smile','Corners down','Pucker','Wink left','Wink right','Mouth left','Mouth right','Lips in','Snarl','Tongue'];
  const ETHNICITIES = ['Middle Eastern', 'Asian', 'White', 'Black'];
  function rng(seed) {
    return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function latent(kind, seed, scale) {
    const r = rng(seed);
    return Float32Array.from({ length: head.header.samplers[kind].latent },
      () => scale * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()));
  }
  const newSeed = () => (Math.random() * 1e9) | 0;
  const oneExpression = (i, seed) => head.decode('expression', latent('expression', seed, 0.6),
    EXPRESSIONS.map((_, k) => +(k === i)));

  /* ---------- saved faces ---------- */
  const mine = new Map();                 // id -> saved face, ready to use
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  /* Checks a stored or imported record and unpacks it. Throws if it is not a face. */
  function unpack(r) {
    const identity = Float32Array.from(r.identity), colors = unb64(r.colors), uvw = unb64(r.uvw);
    if (identity.length !== head.I || !identity.every(Number.isFinite) || colors.length !== head.V * 3 || uvw.length !== head.V * 6 ||
        !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(r.texture)) throw new Error('not a face');
    const image = new Image(); image.src = r.texture;
    return { record: r, id: String(r.id).slice(0, 40), name: String(r.name).slice(0, 30), identity, colors,
      uvw: new Uint16Array(uvw.buffer), image, ready: image.decode().catch(() => {}) };
  }
  const museFace = unpack(window.MUSE_RECORD);   // built in, not listed under My faces
  const current = () => state.face?.muse ? museFace : state.face?.mine ? mine.get(state.face.mine) : null;

  /* ---------- state ---------- */
  const state = {
    face: null,               // {seed, gender, variety, eth:[...]} or null for the template
    idTrim: {}, exTrim: {},   // manual sliders
    expr: [], exSeed: 7, strength: 1,
    pose: { neck: [0,0,0], head: [0,0,0], eyes: [0,0] },
    hair: FaceHair.defaults(),
    anims: new Set(), speed: 1, look: 0, light: 'studio', hour: 10.5, sunMoves: false
  };
  let faceVec = new Float32Array(head.I), dirty = true;

  function applyIdentity() {
    faceVec = new Float32Array(head.I);
    const f = state.face;
    if (f && f.mine) {
      if (mine.has(f.mine)) faceVec.set(mine.get(f.mine).identity);
    } else if (f && f.muse) {
      faceVec.set(museFace.identity);
    } else if (f) {
      const eth = f.eth.length ? f.eth : [(rng(f.seed ^ 0x5f3759df)() * 4) | 0];
      const cond = [1 - f.gender, f.gender, ...ETHNICITIES.map((_, k) => eth.includes(k) ? 1 / eth.length : 0)];
      faceVec.set(head.decode('identity', latent('identity', f.seed, f.variety), cond));
    }
    head.identity.set(faceVec);
    for (const [i, v] of Object.entries(state.idTrim)) head.identity[i] += v;
    dirty = true; hairDirty = true;
    markMine();
  }
  function applyExpression() {
    const e = new Float32Array(head.E);
    for (const i of state.expr) {
      const one = oneExpression(i, state.exSeed + i);
      for (let c = 0; c < head.E; c++) e[c] += one[c] * state.strength;
    }
    for (const [i, v] of Object.entries(state.exTrim)) e[i] += v;
    head.expression.set(e);
    dirty = true;
  }

  /* ---------- widgets ---------- */
  function slider(parent, text, min, max, step, value, onInput) {
    const l = document.createElement('label');
    l.innerHTML = `${text} <output></output><input type="range" min="${min}" max="${max}" step="${step}" value="${value}">`;
    const input = $('input', l), out = $('output', l);
    const show = () => out.textContent = (+input.value).toFixed(step < 1 ? 1 : 0);
    input.addEventListener('input', () => { show(); onInput(+input.value); });
    show(); parent.append(l); return input;
  }
  function group(parent, title, open) {
    const d = document.createElement('details');
    d.open = !!open; d.innerHTML = `<summary>${title}</summary>`; parent.append(d); return d;
  }
  const idGroup = group($('#idSliders'), 'Main shape axes', true);
  for (let i = 0; i < 16; i++) slider(idGroup, 'Axis ' + (i + 1), -3, 3, 0.1, 0, v => { state.idTrim[i] = v; applyIdentity(); });
  const regions = {};
  head.header.expressionNames.forEach((n, i) => (regions[n.replace(/_\d+$/, '')] ||= []).push(i));
  for (const [name, ids] of Object.entries(regions)) {
    const g = group($('#exSliders'), name.replace(/_/g, ' '));
    ids.slice(0, 6).forEach((id, k) => slider(g, 'Shape ' + (k + 1), -3, 3, 0.1, 0, v => { state.exTrim[id] = v; applyExpression(); }));
  }

  const POSE = [['neck', 0, 'Neck nod', 25], ['neck', 1, 'Neck turn', 40], ['head', 0, 'Head nod', 25], ['head', 1, 'Head turn', 40],
    ['head', 2, 'Head tilt', 25], ['eyes', 0, 'Eyes up / down', 25], ['eyes', 1, 'Eyes left / right', 35]];
  const poseInputs = POSE.map(([j, k, name, lim]) => slider($('#poseSliders'), name, -lim, lim, 1, 0, v => { state.pose[j][k] = v; dirty = true; }));
  $('#poseReset').onclick = () => { poseInputs.forEach(i => { i.value = 0; i.dispatchEvent(new Event('input')); }); };

  const outputs = id => { const i = $('#' + id), o = $('output', i.parentElement); o.textContent = (+i.value).toFixed(2); return i; };
  ['gender', 'variety', 'strength', 'speed'].forEach(id => outputs(id).addEventListener('input', () => outputs(id)));
  const eth = new Set();
  ETHNICITIES.forEach((n, k) => {
    const b = document.createElement('button'); b.textContent = n; $('#ethnicity').append(b);
    b.onclick = () => { eth.has(k) ? eth.delete(k) : eth.add(k); b.classList.toggle('on'); if (state.face?.seed !== undefined) roll(state.face.seed); };
  });
  function roll(seed) {
    if (!state.face && state.look === 1) $('[data-look="0"]').click();   // leaving the empty model
    state.face = { seed, gender: +$('#gender').value, variety: +$('#variety').value, eth: [...eth] };
    applyIdentity();
  }
  $('#roll').onclick = () => roll(newSeed());
  $('#gender').addEventListener('change', () => roll(state.face?.seed ?? newSeed()));
  $('#variety').addEventListener('change', () => roll(state.face?.seed ?? newSeed()));
  $('#neutral').onclick = () => emptyModel();

  const exprButtons = EXPRESSIONS.map((n, i) => {
    const b = document.createElement('button'); b.textContent = n; $('#expr').append(b);
    b.onclick = () => { state.expr = state.expr.includes(i) ? state.expr.filter(x => x !== i) : [...state.expr, i]; syncExpr(); applyExpression(); };
    return b;
  });
  const syncExpr = () => exprButtons.forEach((b, i) => b.classList.toggle('on', state.expr.includes(i)));
  $('#strength').addEventListener('input', e => { state.strength = +e.target.value; applyExpression(); });
  $('#exprRoll').onclick = () => { state.exSeed = newSeed(); applyExpression(); };
  $('#exprClear').onclick = () => {
    state.expr = []; state.exTrim = {}; syncExpr();
    $$('#exSliders input').forEach(i => { i.value = 0; $('output', i.parentElement).textContent = '0.0'; });
    applyExpression();
  };

  /* ---------- hair ---------- */
  const Hair = FaceHair.create(head);
  let hairGeo = null, hairDirty = true, hairKeep = 0;
  const HAIR_KINDS = [['style', 'hairStyles', FaceHair.STYLES], ['brow', 'browStyles', FaceHair.BROWS],
    ['beard', 'beardStyles', FaceHair.BEARDS], ['stache', 'stacheStyles', FaceHair.STACHES], ['lash', 'lashStyles', FaceHair.LASHES]];
  const hairChips = {};
  /* Called after every hair change; a selected saved face remembers its hair. */
  function hairChanged() {
    hairDirty = true; syncHair();
    const f = current();
    if (f) { f.record.hair = FaceHair.clean(state.hair); clearTimeout(hairKeep); hairKeep = setTimeout(() => FaceScan.faces.put(f.record), 500); }
  }
  for (const [key, id, list] of HAIR_KINDS) hairChips[key] = list.map((s, i) => {
    const b = document.createElement('button'); b.textContent = s.name; $('#' + id).append(b);
    b.onclick = () => { state.hair[key] = state.hair[key] === i ? -1 : i; hairChanged(); };
    return b;
  });
  const swatches = FaceHair.COLORS.map(([name, hex]) => {
    const b = document.createElement('button'); b.className = 'swatch'; b.style.background = hex; b.title = b.ariaLabel = name; $('#hairColors').append(b);
    b.onclick = () => { state.hair.color = hex; hairChanged(); };
    return b;
  });
  const hairSliders = {};
  for (const [title, list] of Object.entries(FaceHair.SLIDERS)) {
    const g = group($('#hairSliders'), title, title === 'Scalp');
    for (const [key, text] of list)
      hairSliders[key] = slider(g, text, -1, 1, 0.1, 0, v => { v ? state.hair.trim[key] = v : delete state.hair.trim[key]; hairChanged(); });
  }
  const setOut = (input, v, digits) => { input.value = v; $('output', input.parentElement).textContent = v.toFixed(digits); };
  function syncHair() {
    const h = state.hair;
    for (const [key] of HAIR_KINDS) hairChips[key].forEach((b, i) => b.classList.toggle('on', h[key] === i));
    swatches.forEach((b, i) => b.classList.toggle('on', FaceHair.COLORS[i][1] === h.color));
    $('#hairColor').value = h.color;
    setOut($('#hairAmount'), h.amount, 2); setOut($('#hairVariety'), h.variety, 2);
    for (const [key, input] of Object.entries(hairSliders)) setOut(input, h.trim[key] || 0, 1);
  }
  function setHair(h) { state.hair = FaceHair.clean(h); hairDirty = true; syncHair(); }
  $('#hairAmount').addEventListener('input', e => { state.hair.amount = +e.target.value; hairChanged(); });
  $('#hairVariety').addEventListener('input', e => { state.hair.variety = +e.target.value; hairChanged(); });
  $('#hairColor').addEventListener('input', e => { state.hair.color = e.target.value; hairChanged(); });
  function rollHair(seed) {
    const r = rng(seed), h = state.hair, pick = list => r() * list.length | 0, male = state.face?.muse ? 0 : state.face?.gender ?? .5;
    h.seed = seed;
    h.lash = r() < 1 - male ? 1 : 0;
    h.style = pick(FaceHair.STYLES); h.brow = pick(FaceHair.BROWS);
    h.beard = r() < male * .45 ? pick(FaceHair.BEARDS) : -1;
    h.stache = h.beard >= 0 ? (r() < .6 ? pick(FaceHair.STACHES) : -1) : (r() < male * .12 ? pick(FaceHair.STACHES) : -1);
    h.color = FaceHair.COLORS[r() * 10 | 0][1];           // natural colours only
    hairChanged();
  }
  $('#hairRoll').onclick = () => rollHair(newSeed());
  $('#hairNone').onclick = () => { Object.assign(state.hair, { style: -1, brow: -1, beard: -1, stache: -1, trim: {}, amount: 1 }); hairChanged(); };
  syncHair();

  $$('nav button').forEach(b => b.onclick = () => {
    $$('nav button').forEach(x => x.classList.toggle('on', x === b));
    $$('section').forEach(s => s.classList.toggle('on', s.id === b.dataset.tab));
  });
  const setLook = n => $(`[data-look="${n}"]`).click();
  $$('[data-look]').forEach(b => b.onclick = () => {
    state.look = +b.dataset.look; $$('[data-look]').forEach(x => x.classList.toggle('on', x === b));
  });
  $$('[data-anim]').forEach(b => b.onclick = () => {
    const a = b.dataset.anim;
    state.anims.has(a) ? state.anims.delete(a) : state.anims.add(a);
    b.classList.toggle('on'); dirty = true;
  });
  $('#speed').addEventListener('input', e => state.speed = +e.target.value);

  /* ---------- daylight ---------- */
  const hourInput = $('#hour');
  const showHour = () => {
    const m = Math.round(state.hour * 60);
    $('output', hourInput.parentElement).textContent = `${m / 60 | 0}:${String(m % 60).padStart(2, '0')}`;
    hourInput.value = state.hour;
  };
  hourInput.addEventListener('input', () => { state.hour = +hourInput.value; setLight('day'); showHour(); });
  $('#sunMoves').addEventListener('change', e => state.sunMoves = e.target.checked);
  showHour();

  /* ---------- the showcase face ---------- */
  const MUSE = { muse: true };
  const MUSE_HAIR = { style: 16, brow: -1, lash: 0, color: '#7e3410', variety: 0, trim: { dens: .9, thick: .2, wave: .3, len: -.45, line: -.8 } };
  function muse() {
    setLook(0);
    state.face = MUSE; state.idTrim = {};
    $$('#idSliders input').forEach(i => { i.value = 0; $('output', i.parentElement).textContent = '0.0'; });
    applyIdentity(); setHair(MUSE_HAIR); smile();
    const gazeDown = POSE.findIndex(([j, k]) => j === 'eyes' && k === 0);
    poseInputs[gazeDown].value = 15; poseInputs[gazeDown].dispatchEvent(new Event('input'));
  }
  /* Her own smile, as measured in the portrait. */
  function smile() {
    const names = head.header.expressionNames, squint = oneExpression(6, 3), trim = {};
    // the mouth as measured; the eyes relaxed into a slight smiling squint
    for (const [i, v] of Object.entries(window.MUSE_RECORD.smile)) if (!/eye|pupil/.test(names[i])) trim[i] = v * .85;
    squint.forEach((v, i) => { if (/eye/.test(names[i]) && Math.abs(v) > .03) trim[i] = Math.round(v * 500) / 1000; });
    state.expr = []; state.exTrim = trim; syncExpr(); applyExpression();
  }
  $('#muse').onclick = muse;

  /* ---------- the empty model: template head, clay, no hair ---------- */
  const BARE = { style: -1, brow: -1, beard: -1, stache: -1, lash: -1, trim: {} };
  function emptyModel() {
    state.face = null; state.idTrim = {}; state.expr = []; state.exTrim = {};
    $$('#idSliders input, #exSliders input, #poseSliders input[type=range]').forEach(i => { i.value = 0; i.dispatchEvent(new Event('input')); });
    state.idTrim = {}; state.exTrim = {};
    applyIdentity(); setHair(BARE); syncExpr(); applyExpression(); setLook(1);
  }

  /* ---------- animation layers ---------- */
  const names = head.header.expressionNames;
  const only = (vec, prefix) => vec.map((v, i) => names[i].startsWith(prefix) ? v : 0);
  const winkL = only(oneExpression(13, 11), 'left_eye'), winkR = only(oneExpression(14, 11), 'right_eye');
  const blink = head.expressionDelta(winkL.map((v, i) => v + winkR[i]));
  const TOUR = [5, 0, 12, 10, 18, 8, 19, 13, 1];
  const tourCache = [];
  const tourShape = i => tourCache[i] ||= head.expressionDelta(oneExpression(TOUR[i], 100 + i));
  let morph = null;
  const morphDelta = (a, b) => { // identity difference as vertex offsets
    const n = head.V * 3, out = new Float32Array(n), q = head.a.identity, s = head.a.identity_scale;
    for (let c = 0; c < head.I; c++) {
      const w = (b[c] - a[c]) * s[c]; if (!w) continue;
      for (let i = 0; i < n; i++) out[i] += w * q[c * n + i];
    }
    return out;
  };
  const randomFace = () => mine.size && Math.random() < 0.4 ? [...mine.values()][Math.random() * mine.size | 0].identity : head.decode('identity', latent('identity', newSeed(), 0.9),
    [0.5, 0.5, 0, 0, 0, 0].map((v, k) => k < 2 ? v : +(k === 2 + (Math.random() * 4 | 0))));
  const ease = x => x * x * (3 - 2 * x);

  /* ---------- camera ---------- */
  const cam = { yaw: 0, pitch: 0, dist: 1.0 }, pointers = new Map();
  let gaze = [0, 0], pinch = 0;
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); });
  const up = e => { pointers.delete(e.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointermove', e => {
    const prev = pointers.get(e.pointerId);
    if ($('#follow').checked) {
      const r = canvas.getBoundingClientRect();
      gaze = [((e.clientY - r.top) / r.height - 0.45) * 30, ((e.clientX - r.left) / r.width - 0.5) * 50]; dirty = true;
    }
    if (!prev) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) cam.dist = Math.min(2.2, Math.max(0.5, cam.dist * pinch / d));
      pinch = d;
    } else {
      cam.yaw += (e.clientX - prev[0]) * 0.008;
      cam.pitch = Math.min(1.2, Math.max(-1.2, cam.pitch + (e.clientY - prev[1]) * 0.008));
    }
  });
  canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.min(2.2, Math.max(0.5, cam.dist * Math.exp(e.deltaY * 0.001))); }, { passive: false });

  /* ---------- renderer ---------- */
  /* Daylight: a warm sun with soft shadows, a blue sky from above, light bouncing from below. */
  const LIGHT = `precision highp float;
    uniform vec3 sunDir, sunCol, skyCol, gndCol, upDir, rimDir, rimCol; uniform sampler2D shadowMap;
    varying vec4 vs;
    float unpack(vec4 c){ return dot(c, vec4(1., 1./255., 1./65025., 1./16581375.)); }
    float sunlit(float bias){
      vec3 q = vs.xyz*.5+.5;
      if(q.x<0.||q.x>1.||q.y<0.||q.y>1.||q.z>1.) return 1.;
      float s=0.;
      for(int i=-2;i<=1;i++) for(int j=-2;j<=1;j++)
        s += step(q.z-bias, unpack(texture2D(shadowMap, q.xy + (vec2(float(i),float(j))+.5)*(1.3/1024.))));
      return s/16.;
    }
    vec3 toLinear(vec3 c){ return pow(c, vec3(2.2)); }
    vec3 film(vec3 x){ x*=.74; x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14); return pow(clamp(x,0.,1.), vec3(1./2.2)); }`;
  const VS = `attribute vec3 p,n,c,a,rest; attribute vec4 m; attribute float ao;
    uniform mat4 mv,pr,sun; varying vec3 vn,vc,vp,va,vr; varying vec4 vm,vs; varying float vo;
    void main(){ vec4 q=mv*vec4(p,1.); vp=q.xyz; vn=mat3(mv)*n; vc=c; va=a; vr=rest; vm=m; vo=ao;
      vs=sun*vec4(p+n*.0026,1.); gl_Position=pr*q; }`;
  const FS = LIGHT + `
    varying vec3 vn,vc,vp,va,vr; varying vec4 vm; varying float vo; uniform int look; uniform float photo, vignette; uniform vec3 irisCol; uniform sampler2D tex;
    float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
    float noise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y), f.z); }
    void main(){ vec3 N=normalize(vn), V=normalize(-vp);
      float side=smoothstep(-.3,.3,N.x), rim=pow(1.-abs(dot(N,V)),2.5);
      vec3 neon=mix(vec3(0.,.9,1.),vec3(1.,.2,.85),side);
      if(look==2){ gl_FragColor=vec4(neon*(rim*.8+.08),1.); return; }
      if(look==3){ gl_FragColor=vec4(neon*(.35+.65*max(dot(N,sunDir),0.)),1.); return; }

      float kind = floor(vm.w*255.+.5), skin = step(kind,.5), eye = step(.5,kind)*step(kind,1.5), tooth=step(1.5,kind)*step(kind,2.5);
      float lip = vm.x*skin, detail = skin*(1.-photo*.35);
      vec3 base = vc;
      float gloss=.16, power=24.;
      if(skin>.5){
        float big=noise(vr*260.)-.5, mid=noise(vr*900.)-.5, fine=noise(vr*2600.)-.5;
        base *= 1. + detail*(big*.07 + mid*.05 + fine*.045);
        base = mix(base, base*vec3(1.08,.87,.85), vm.y*.42*detail);
        base = mix(base, base*vec3(.84,.74,.74), vm.z*.55*detail);
        float freckle = smoothstep(.74,.86,noise(vr*1500.))*smoothstep(.15,.6,vm.y);
        base = mix(base, base*vec3(.8,.66,.55), freckle*.32*detail);
        base = mix(base, vec3(.69,.36,.37)*(1.+mid*.18), smoothstep(.15,.85,vm.x)*.78*detail*(1.-photo));
        /* blood under the skin: nose tip and cheeks run warmer, in patches */
        float tip = 1.-smoothstep(.006,.02,length(vr.xy-vec2(0.,.272)));
        float patch = noise(vr*420.);
        base *= mix(vec3(1.), vec3(1.05,.93,.92), clamp(tip*.8 + vm.y*patch, 0., 1.));
        base *= 1. - .07*smoothstep(.72,.9,noise(vr*1150.))*(1.-lip);
        gloss = mix(.12 + noise(vr*1400.)*.12, .34, lip); power = mix(22., 70., lip);
        /* pores: nudge the normal */
        float e=.00035;
        #define BUMP(F) (vec3(noise((vr+vec3(e,0,0))*F), noise((vr+vec3(0,e,0))*F), noise((vr+vec3(0,0,e))*F)) - noise(vr*F))
        vec3 g = BUMP(1900.)*.36 + BUMP(3600.)*.2 + BUMP(800.)*.12;
        /* lips: fine upright creases */
        vec3 K = vec3(2600.,420.,900.);
        vec3 lg = vec3(noise((vr+vec3(e,0,0))*K), noise((vr+vec3(0,e,0))*K), noise((vr+vec3(0,0,e))*K)) - noise(vr*K);
        N = normalize(N - mix(g*detail, lg*.55, smoothstep(.3,.8,vm.x)));
      }
      if(eye>.5){
        vec2 d = vr.xy - vec2(sign(vr.x)*.03095, .3031);
        float r = length(d)/.0066;
        vec3 sclera = vec3(.68,.63,.6)*(1.-.34*smoothstep(1.1,2.4,r));
        sclera = mix(sclera, sclera*vec3(1.,.82,.8), smoothstep(1.6,2.6,r)*noise(vr*700.));
        float streak = noise(vec3(atan(d.y,d.x)*14., r*3., 0.));
        vec3 iris = mix(irisCol*vec3(1.35,1.1,.8), irisCol, smoothstep(.35,.8,r))*(.62+.75*streak);
        iris *= 1.-.55*smoothstep(.78,1.,r);
        iris = mix(vec3(.02), iris, smoothstep(.36,.44,r));
        base = mix(iris, sclera, smoothstep(.93,1.07,r));
        gloss=.55; power=180.;
      }
      if(tooth>.5){ base=vec3(.70,.64,.55); gloss=.3; power=50.; }
      float sharp = look==1 ? 0. : va.z*photo*(1.-eye)*(1.-tooth*.6);
      if(sharp>0.) base=mix(base,texture2D(tex,va.xy).rgb,sharp);
      if(look==1){ base=vec3(.66,.64,.62); gloss=.1; power=16.; skin=0.; lip=0.; eye=0.; }

      vec3 albedo = toLinear(base);
      float nl = dot(N,sunDir), shade = sunlit(.0065);
      /* light seeps under skin: red reaches further past the shadow edge than blue */
      vec3 wrap = skin>.5 ? vec3(.34,.17,.11) : vec3(.05);
      vec3 diff = clamp((vec3(nl)+wrap)/(1.+wrap),0.,1.);
      vec3 occl = mix(vec3(1.), vec3(shade), .92); occl = mix(occl, sqrt(occl)*vec3(1.,.93,.9), skin*.35);
      float hemi = dot(N,upDir)*.5+.5;
      vec3 amb = mix(gndCol, skyCol, hemi) * mix(vec3(vo), vec3(vo, vo*vo, vo*vo), skin*.35);
      vec3 col = albedo*(sunCol*diff*occl + amb);
      vec3 H = normalize(sunDir+V);
      float fres = .35 + .65*pow(1.-max(dot(N,V),0.),4.);
      col += sunCol * pow(max(dot(N,H),0.),power) * gloss * shade * step(0.,nl) * (power+8.)/60. * (1.-photo*.25);
      if(skin>.5){ /* a second, tight highlight where the skin is oily, broken up by the pores */
        float oil = .5 + .9*(1.-smoothstep(.008,.045,length(vr.xy-vec2(0.,.285)))) + .6*(1.-smoothstep(.01,.04,length(vr.xy-vec2(0.,.352))));
        col += sunCol * pow(max(dot(N,H),0.),95.) * .11 * oil * shade * step(0.,nl) * (.35+1.3*noise(vr*2100.));
        /* the light that turns red as it dies at the edge of the shadow */
        col += albedo * sunCol * vec3(.09,.022,.009) * (1.-smoothstep(0.,.42,abs(nl-.05))) * mix(.4,1.,shade);
      }
      col += rimCol * (.25*albedo+.035) * pow(1.-max(dot(N,V),0.),2.2) * smoothstep(-.2,.6,dot(N,rimDir)) * vo;
      col += skyCol * fres * gloss * .22 * vo;
      col += skyCol * pow(1.-max(dot(N,V),0.),3.) * .2 * hemi;
      col = mix(col, albedo*(sunCol*(.32+.2*max(nl,0.)*shade) + skyCol*.9), sharp*.14);   // a touch of the photo's own light
      if(eye>.5){ /* the window reflected in the eye, and the upper lid's shadow */
        vec2 d = vr.xy - vec2(sign(vr.x)*.03095, .3031);
        col *= 1.-.62*smoothstep(-.0006,.0048,d.y);
        col += vec3(1.3)*(1.-smoothstep(.0007,.0012,length(d-vec2(.0019,.0021)))) + vec3(.25)*(1.-smoothstep(.0004,.0008,length(d-vec2(-.0022,-.0018))));
      }
      // studio: a crew-neck top over the shoulders, fading out below the chest
      float neckline = .171 + 3.2*vr.x*vr.x - .012*smoothstep(.02,.11,vr.z)*(1.-smoothstep(.0,.06,abs(vr.x)));
      float cloth = (look==0 ? vignette : 0.)*(1.-smoothstep(neckline-.0008, neckline+.0008, vr.y));
      vec3 fabric = vec3(.012,.018,.040)*(.85+.3*noise(vr*2600.))*(.45+1.5*max(dot(normalize(vn),sunDir),0.)+.5*max(normalize(vn).y,0.));
      col = mix(col, fabric + vec3(.02,.024,.035)*pow(1.-max(dot(normalize(vn),normalize(-vp)),0.),3.), cloth);
      col *= mix(1., .82, vignette*(1.-cloth)*(1.-smoothstep(.0,.006,vr.y-neckline)));   // shadow along the collar
      float fade = mix(1., smoothstep(.092,.135,vr.y), vignette);
      if(fade<.04) discard;
      gl_FragColor=vec4(film(col)*fade, fade); }`;
  const prog = gl.createProgram();
  const compile = (program, pairs) => {
    for (const [type, src] of pairs) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s);
    }
  };
  compile(prog, [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]);
  gl.linkProgram(prog); gl.useProgram(prog);
  const buffer = (name, size, type, normalize) => {
    const b = gl.createBuffer(), loc = gl.getAttribLocation(prog, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, type, normalize, 0, 0); return b;
  };
  const posB = buffer('p', 3, gl.FLOAT, false), norB = buffer('n', 3, gl.FLOAT, false), colB = buffer('c', 3, gl.UNSIGNED_BYTE, true);
  gl.bindBuffer(gl.ARRAY_BUFFER, colB); gl.bufferData(gl.ARRAY_BUFFER, head.colors, gl.STATIC_DRAW);
  const lines = new Uint16Array(head.triangles.length * 2);
  for (let i = 0, k = 0; i < head.triangles.length; i += 3) {
    const [a, b, c] = head.triangles.subarray(i, i + 3);
    lines.set([a, b, b, c, c, a], k); k += 6;
  }
  const triB = gl.createBuffer(), lineB = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triB); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, head.triangles, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lineB); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, lines, gl.STATIC_DRAW);
  const restB = buffer('rest', 3, gl.FLOAT, false);
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(head.a.template), gl.STATIC_DRAW);
  const maskB = buffer('m', 4, gl.UNSIGNED_BYTE, true);
  gl.bufferData(gl.ARRAY_BUFFER, head.a.mask, gl.STATIC_DRAW);
  const aoB = buffer('ao', 1, gl.FLOAT, false), ao = new Float32Array(head.V);
  /* Creases get less sky: how far the neighbours of a vertex rise above its surface. */
  function occlusion(v, n) {
    const sum = new Float32Array(head.V), count = new Float32Array(head.V), t = head.triangles;
    for (let i = 0; i < t.length; i += 3) for (let e = 0; e < 3; e++) {
      const a = t[i+e], b = t[i+(e+1)%3];
      const x = v[3*b]-v[3*a], y = v[3*b+1]-v[3*a+1], z = v[3*b+2]-v[3*a+2], l = Math.hypot(x, y, z) || 1;
      const up = (x*n[3*a] + y*n[3*a+1] + z*n[3*a+2]) / l;
      sum[a] += up; count[a]++; sum[b] -= (x*n[3*b] + y*n[3*b+1] + z*n[3*b+2]) / l; count[b]++;
    }
    for (let i = 0; i < head.V; i++) sum[i] /= count[i] || 1;
    for (let pass = 0; pass < 2; pass++) {          // soften
      const s = sum.slice(), c = new Float32Array(head.V).fill(1);
      for (let i = 0; i < t.length; i += 3) for (let e = 0; e < 3; e++) { const a = t[i+e], b = t[i+(e+1)%3]; s[a] += sum[b]; c[a]++; }
      for (let i = 0; i < head.V; i++) sum[i] = s[i] / c[i];
    }
    for (let i = 0; i < head.V; i++) ao[i] = Math.max(.35, Math.min(1, 1 - 2.6 * Math.max(0, sum[i]) + .25 * Math.min(0, sum[i])));
    return ao;
  }
  const uvB = buffer('a', 3, gl.UNSIGNED_SHORT, true), texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  const blank = new Uint16Array(head.V * 3), uPhoto = gl.getUniformLocation(prog, 'photo'),
    uVignette = gl.getUniformLocation(prog, 'vignette'), uIris = gl.getUniformLocation(prog, 'irisCol');
  let skinned = null;
  gl.bindBuffer(gl.ARRAY_BUFFER, uvB); gl.bufferData(gl.ARRAY_BUFFER, blank, gl.STATIC_DRAW);
  /* Puts on the saved face's colours, or the model's own, tinted where hair grows. */
  function dress() {
    const f = state.anims.has('morph') ? null : current();
    const wanted = f && f.image.complete && f.image.naturalWidth ? f : null;
    if (wanted === skinned) return;
    skinned = wanted;
    skinColors = wanted ? wanted.colors : head.colors;
    let uvw = wanted ? wanted.uvw : blank;
    if (hairGeo) {
      skinColors = skinColors.slice(); uvw = uvw.slice();
      const { tint, color } = hairGeo;
      for (let i = 0; i < head.V; i++) if (tint[i]) {
        for (let k = 0; k < 3; k++) skinColors[3*i+k] += (color[k] * .72 - skinColors[3*i+k]) * tint[i];
        uvw[3*i+2] *= 1 - tint[i];
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, colB); gl.bufferData(gl.ARRAY_BUFFER, skinColors, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, uvB); gl.bufferData(gl.ARRAY_BUFFER, uvw, gl.STATIC_DRAW);
    if (wanted) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, wanted.image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
  }
  const uMV = gl.getUniformLocation(prog, 'mv'), uPR = gl.getUniformLocation(prog, 'pr'), uLook = gl.getUniformLocation(prog, 'look');

  /* Hair has its own small program: strands are lit along their direction. */
  if (!gl.getExtension('OES_element_index_uint')) return fail('This device cannot draw the hair strands.');
  const HVS = `attribute vec3 p,t,c; uniform mat4 mv,pr,sun; uniform mat3 turn; varying vec3 vt,vc,vp; varying vec4 vs; varying float vy;
    void main(){ vec4 q=mv*vec4(p,1.); vp=q.xyz; vt=mat3(mv)*(turn*t); vc=c; vy=p.y; vs=sun*vec4(p,1.); gl_Position=pr*q; }`;
  const HFS = LIGHT + `
    varying vec3 vt,vc,vp; varying float vy; uniform int look; uniform float vignette;
    void main(){ vec3 T=normalize(vt), V=normalize(-vp);
      vec3 neon=mix(vec3(0.,.9,1.),vec3(1.,.2,.85),smoothstep(-.3,.3,vp.x*8.));
      float d=sqrt(max(0.,1.-pow(dot(T,sunDir),2.)));
      if(look==2){ gl_FragColor=vec4(neon*.05,1.); return; }
      if(look==3){ gl_FragColor=vec4(neon*(.25+.6*d),1.); return; }
      vec3 albedo = toLinear(look==1 ? vec3(.5,.49,.48) : vc);
      float shade = .25+.75*sunlit(.006);
      vec3 H=normalize(sunDir+V);
      float s1=sqrt(max(0.,1.-pow(dot(normalize(T-H*.08),H),2.))), s2=sqrt(max(0.,1.-pow(dot(normalize(T+H*.2),H),2.)));
      vec3 col = albedo*(sunCol*(.18+.72*d)*shade + (skyCol+gndCol)*.62);
      col += sunCol*shade*(pow(s1,140.)*.05 + pow(s2,30.)*sqrt(albedo)*.11);
      float dr=sqrt(max(0.,1.-pow(dot(T,rimDir),2.)));
      col += rimCol*sqrt(albedo)*pow(dr,6.)*.1*(1.-max(V.z,0.)*.5);
      float fade = mix(1., smoothstep(.085,.21,vy), vignette);
      if(fade<.04) discard;
      gl_FragColor=vec4(film(col)*fade, fade); }`;
  const hairProg = gl.createProgram();
  compile(hairProg, [[gl.VERTEX_SHADER, HVS], [gl.FRAGMENT_SHADER, HFS]]);
  gl.linkProgram(hairProg);
  const hair = { p: gl.createBuffer(), t: gl.createBuffer(), c: gl.createBuffer(), i: gl.createBuffer() };
  const hairAt = Object.fromEntries(['p', 't', 'c'].map(n => [n, gl.getAttribLocation(hairProg, n)]));
  const LIGHTS = ['sun', 'sunDir', 'sunCol', 'skyCol', 'gndCol', 'upDir', 'rimDir', 'rimCol', 'shadowMap'];
  const hairU = Object.fromEntries(['mv', 'pr', 'turn', 'look', 'vignette', ...LIGHTS].map(n => [n, gl.getUniformLocation(hairProg, n)]));
  const headU = Object.fromEntries(LIGHTS.map(n => [n, gl.getUniformLocation(prog, n)]));
  const headLayout = [[posB, 'p', 3, gl.FLOAT, false], [norB, 'n', 3, gl.FLOAT, false], [colB, 'c', 3, gl.UNSIGNED_BYTE, true],
    [uvB, 'a', 3, gl.UNSIGNED_SHORT, true], [restB, 'rest', 3, gl.FLOAT, false], [maskB, 'm', 4, gl.UNSIGNED_BYTE, true], [aoB, 'ao', 1, gl.FLOAT, false]]
    .map(([b, n, size, type, norm]) => ({ b, at: gl.getAttribLocation(prog, n), size, type, norm }));
  const headOff = () => headLayout.forEach(l => gl.disableVertexAttribArray(l.at));
  const headOn = () => headLayout.forEach(l => { gl.bindBuffer(gl.ARRAY_BUFFER, l.b); gl.enableVertexAttribArray(l.at); gl.vertexAttribPointer(l.at, l.size, l.type, l.norm, 0, 0); });

  /* Sun shadows: distance from the sun, packed into a colour texture. */
  const SVS = `attribute vec3 p; uniform mat4 sun; void main(){ gl_Position=sun*vec4(p,1.); }`;
  const SFS = `precision highp float;
    void main(){ vec4 e=fract(vec4(1.,255.,65025.,16581375.)*gl_FragCoord.z); gl_FragColor=e-e.yzww*vec4(vec3(1./255.),0.); }`;
  const shadowProg = gl.createProgram();
  compile(shadowProg, [[gl.VERTEX_SHADER, SVS], [gl.FRAGMENT_SHADER, SFS]]);
  gl.linkProgram(shadowProg);
  const shadowAt = gl.getAttribLocation(shadowProg, 'p'), shadowSun = gl.getUniformLocation(shadowProg, 'sun');
  const shadowTex = gl.createTexture(), shadowFb = gl.createFramebuffer(), shadowZ = gl.createRenderbuffer();
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1024, 1024, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindRenderbuffer(gl.RENDERBUFFER, shadowZ); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, 1024, 1024);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadowTex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, shadowZ);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  /* Where the sun is and what colour everything gets at a given hour. */
  function daylight(hour) {
    const day = Math.min(1, Math.max(0, (hour - 6) / 14)), high = Math.sin(Math.PI * day);
    const az = (day - .5) * 1.9 - .12, el = .12 + .72 * high, warm = 1 - Math.min(1, Math.max(0, (high - .35) / .55));
    return {
      dir: [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)],
      sun: mix([1.9, 1.76, 1.62], [2.15, 1.18, .6], warm),
      sky: mix([.46, .55, .72], [.34, .34, .52], warm),
      ground: mix([.30, .23, .19], [.24, .15, .12], warm),
      top: mix([80, 156, 236], [122, 116, 190], warm), bottom: mix([178, 212, 248], [246, 188, 160], warm)
    };
  }
  /* Orthographic view from the sun, framing head and shoulders (column-major). */
  function sunMatrix(d) {
    const l = Math.hypot(d[2], d[0]) || 1, x = [d[2] / l, 0, -d[0] / l];
    const y = [d[1]*x[2] - d[2]*x[1], d[2]*x[0] - d[0]*x[2], d[0]*x[1] - d[1]*x[0]];
    const c = [0, .24, .02], s = 1 / .24, z = -1 / .6, dot = v => v[0]*c[0] + v[1]*c[1] + v[2]*c[2];
    return [x[0]*s, y[0]*s, d[0]*z, 0,  x[1]*s, y[1]*s, d[1]*z, 0,  x[2]*s, y[2]*s, d[2]*z, 0,  -dot(x)*s, -dot(y)*s, -dot(d)*z, 1];
  }
  function drawShadows(sun) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFb); gl.viewport(0, 0, 1024, 1024);
    gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    headOff(); gl.useProgram(shadowProg); gl.uniformMatrix4fv(shadowSun, false, sun); gl.enableVertexAttribArray(shadowAt);
    gl.bindBuffer(gl.ARRAY_BUFFER, posB); gl.vertexAttribPointer(shadowAt, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triB); gl.drawElements(gl.TRIANGLES, head.triangles.length, gl.UNSIGNED_SHORT, 0);
    if (hairGeo && hairGeo.strands) {
      gl.bindBuffer(gl.ARRAY_BUFFER, hair.p); gl.vertexAttribPointer(shadowAt, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, hair.i); gl.drawElements(gl.TRIANGLES, hairGeo.index.length, gl.UNSIGNED_INT, 0);
    }
    gl.disableVertexAttribArray(shadowAt); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(prog); headOn();
  }
  function setLights(u, sun, light, R) {
    const toView = d => [R[0]*d[0] + R[3]*d[1] + R[6]*d[2], R[1]*d[0] + R[4]*d[1] + R[7]*d[2], R[2]*d[0] + R[5]*d[1] + R[8]*d[2]];
    gl.uniformMatrix4fv(u.sun, false, sun); gl.uniform3fv(u.sunDir, toView(light.dir)); gl.uniform3fv(u.upDir, toView([0, 1, 0]));
    gl.uniform3fv(u.sunCol, light.sun); gl.uniform3fv(u.skyCol, light.sky); gl.uniform3fv(u.gndCol, light.ground); gl.uniform1i(u.shadowMap, 1);
    gl.uniform3fv(u.rimDir, toView(light.rimDir)); gl.uniform3fv(u.rimCol, light.rim);
  }
  let backdrop = '';
  /* Studio: a warm key, a dim fill and a cool back light on a dark backdrop. Daylight: the sun at the chosen hour. */
  const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  const STUDIO = { dir: unit([-.48, .42, .77]), sun: [2.0, 1.9, 1.82], sky: [.2, .21, .25], ground: [.14, .105, .09],
    rimDir: unit([.8, .3, -.52]), rim: [1.7, 1.85, 2.15], top: [86, 86, 90], bottom: [28, 28, 31] };
  const lighting = () => state.light === 'studio' ? STUDIO : { ...daylight(state.hour), rimDir: unit([.7, .4, -.6]), rim: [.6, .7, .9] };
  function setLight(name) {
    state.light = name; $$('[data-light]').forEach(b => b.classList.toggle('on', b.dataset.light === name));
    $('#stage').classList.toggle('studio', name === 'studio');
  }
  $$('[data-light]').forEach(b => b.onclick = () => setLight(b.dataset.light));
  setLight(state.light);
  function paintSky(light) {
    const css = state.look > 1 ? '' : `linear-gradient(rgb(${light.top.map(Math.round)}), rgb(${light.bottom.map(Math.round)}))`;
    if (css !== backdrop) $('#stage').style.background = backdrop = css;
  }
  let hairPos = new Float32Array(0), skinColors = null;
  function drawHair(mv, pr, sun, light, R) {
    if (!hairGeo || !hairGeo.strands) return;
    headOff(); gl.useProgram(hairProg);
    for (const [n, size, type, norm] of [['p', 3, gl.FLOAT, false], ['t', 3, gl.FLOAT, false], ['c', 3, gl.UNSIGNED_BYTE, true]]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, hair[n]); gl.enableVertexAttribArray(hairAt[n]); gl.vertexAttribPointer(hairAt[n], size, type, norm, 0, 0);
    }
    const H = head.headRot;
    gl.uniformMatrix4fv(hairU.mv, false, mv); gl.uniformMatrix4fv(hairU.pr, false, pr);
    gl.uniformMatrix3fv(hairU.turn, false, [H[0],H[3],H[6], H[1],H[4],H[7], H[2],H[5],H[8]]);
    gl.uniform1i(hairU.look, state.look);
    gl.uniform1f(hairU.vignette, state.light === 'studio' ? 1 : 0);
    setLights(hairU, sun, light, R);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, hair.i);
    gl.drawElements(gl.TRIANGLES, hairGeo.index.length, gl.UNSIGNED_INT, 0);
    Object.values(hairAt).forEach(a => gl.disableVertexAttribArray(a));
    gl.useProgram(prog); headOn();
  }
  /* Grows the strands again after a change of style or identity. */
  function regrow() {
    hairDirty = false;
    hairGeo = FaceHair.isBare(state.hair) ? null : Hair.build(state.hair);
    if (hairGeo) {
      if (hairPos.length !== hairGeo.offset.length) hairPos = new Float32Array(hairGeo.offset.length);
      for (const [b, data] of [[hair.t, hairGeo.tangent], [hair.c, hairGeo.rgb]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, hair.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, hairGeo.index, gl.STATIC_DRAW);
    }
    skinned = undefined;                              // the skin under the hair changes colour
  }

  const view = { R: null, t: null, f: 0, w: 0, h: 0 };
  /* Pixel position and depth of every vertex, as last drawn. */
  function project(v) {
    const { R, t, f, w, h } = view, out = new Float32Array(v.length);
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i], y = v[i+1], z = v[i+2];
      const cx = R[0]*x + R[3]*y + R[6]*z + t[0], cy = R[1]*x + R[4]*y + R[7]*z + t[1], cz = R[2]*x + R[5]*y + R[8]*z + t[2] - view.dist;
      out[i] = w / 2 + f * h / 2 * cx / -cz; out[i+1] = h / 2 - f * h / 2 * cy / -cz; out[i+2] = -cz;
    }
    return out;
  }

  function draw() {
    const dpr = Math.min(Math.max(devicePixelRatio || 1, 1.5), 2), w = canvas.clientWidth * dpr | 0, h = canvas.clientHeight * dpr | 0;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const light = lighting(), sun = sunMatrix(light.dir);
    drawShadows(sun); paintSky(light);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cx = Math.cos(cam.pitch), sx = Math.sin(cam.pitch);
    const dist = cam.dist * Math.max(1, 0.9 * h / w), mid = [0, 0.245, 0.02];
    const R = [cy, sx*sy, -cx*sy,  0, cx, sx,  sy, -sx*cy, cx*cy];
    const t = [0, 1, 2].map(r => -(R[r]*mid[0] + R[3+r]*mid[1] + R[6+r]*mid[2]));
    const mv = [R[0],R[1],R[2],0, R[3],R[4],R[5],0, R[6],R[7],R[8],0, t[0],t[1],t[2]-dist,1];
    gl.uniformMatrix4fv(uMV, false, mv);
    const f = 1 / Math.tan(0.24), near = 0.05, far = 10;
    Object.assign(view, { R, t, f, w, h, dist });
    const pr = [f*h/w,0,0,0, 0,f,0,0, 0,0,(far+near)/(near-far),-1, 0,0,2*far*near/(near-far),0];
    gl.uniformMatrix4fv(uPR, false, pr);
    gl.uniform1i(uLook, state.look);
    gl.uniform1f(uVignette, state.light === 'studio' ? 1 : 0);
    gl.uniform3fv(uIris, state.face?.muse ? [.25, .27, .23] : [.3, .27, .15]);
    setLights(headU, sun, light, R);
    dress();
    gl.uniform1f(uPhoto, skinned ? 1 : 0);
    if (state.look === 2) { gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); }
    else { gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); }
    if (state.look === 3) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lineB); gl.drawElements(gl.LINES, lines.length, gl.UNSIGNED_SHORT, 0); }
    else { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triB); gl.drawElements(gl.TRIANGLES, head.triangles.length, gl.UNSIGNED_SHORT, 0); }
    drawHair(mv, pr, sun, light, R);
  }

  let verts, time = 0, last = null;
  const RAD = Math.PI / 180;
  function step(dt) {
    time += dt * state.speed;
    if (state.sunMoves) { state.hour = 7 + (state.hour - 7 + dt * 1.2) % 12; showHour(); }
    const a = state.anims, t = time, layers = [], P = state.pose;
    const rot = head.rotations;
    rot.set([P.neck[0]*RAD, P.neck[1]*RAD, P.neck[2]*RAD, P.head[0]*RAD, P.head[1]*RAD, P.head[2]*RAD, 0,0,0, 0,0,0]);
    let ex = P.eyes[0] + ($('#follow').checked ? gaze[0] : 0), ey = P.eyes[1] + ($('#follow').checked ? gaze[1] : 0);
    if (a.has('idle')) {
      const phase = t % 3.7;
      if (phase < 0.3) layers.push([blink, Math.sin(phase / 0.3 * Math.PI)]);
      rot[0] += 0.015 * Math.sin(t * 1.3); rot[4] += 0.03 * Math.sin(t * 0.47); rot[5] += 0.015 * Math.sin(t * 0.71);
      const look = Math.floor(t / 2.3), r = rng(look * 97 + 5);
      ex += (r() - 0.5) * 8; ey += (r() - 0.5) * 16;
    }
    if (a.has('nod')) {
      const phase = t % 6;
      if (phase < 3) rot[3] += 0.18 * Math.sin(phase / 3 * Math.PI * 4);
      else rot[4] += 0.28 * Math.sin((phase - 3) / 3 * Math.PI * 4);
    }
    for (const j of [2, 3]) { rot[j*3] = ex * RAD; rot[j*3+1] = ey * RAD; }
    if (a.has('tour')) {
      const u = t / 1.8, i = Math.floor(u) % TOUR.length, f = u % 1;
      layers.push([tourShape(i), Math.sin(Math.min(f, 1) * Math.PI) ** 0.6]);
    }
    if (a.has('morph')) {
      if (!morph) { const from = head.identity.slice(); morph = { from, to: randomFace(), u: 0 }; morph.d = morphDelta(head.identity, morph.from); morph.step = morphDelta(morph.from, morph.to); }
      morph.u += dt * state.speed / 2.5;
      if (morph.u >= 1) { morph.from = morph.to; morph.to = randomFace(); morph.u = 0; morph.d = morphDelta(head.identity, morph.from); morph.step = morphDelta(morph.from, morph.to); dirty = true; }
      layers.push([morph.d, 1], [morph.step, ease(morph.u)]);
    } else morph = null;
    if (a.has('turn')) cam.yaw += dt * state.speed * 0.8;
    const moving = a.has('idle') || a.has('nod') || a.has('tour') || a.has('morph');
    let grown = false;
    if (hairDirty) { regrow(); grown = true; }
    if (dirty || moving || grown) {
      verts = head.evaluate(layers); dirty = false;
      gl.bindBuffer(gl.ARRAY_BUFFER, posB); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      const normals = head.normals(verts);
      gl.bindBuffer(gl.ARRAY_BUFFER, norB); gl.bufferData(gl.ARRAY_BUFFER, normals, gl.DYNAMIC_DRAW);
      if (grown || !moving) { gl.bindBuffer(gl.ARRAY_BUFFER, aoB); gl.bufferData(gl.ARRAY_BUFFER, occlusion(verts, normals), gl.DYNAMIC_DRAW); }
      if (hairGeo) {
        Hair.place(hairGeo, verts, head.headRot, hairPos);
        gl.bindBuffer(gl.ARRAY_BUFFER, hair.p); gl.bufferData(gl.ARRAY_BUFFER, hairPos, gl.DYNAMIC_DRAW);
      }
    }
    draw();
  }

  /* ---------- export ---------- */
  let toastTimer;
  function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600); }
  function save(name, blob) {
    if (window.FaceBuild3rAndroid) {
      const r = new FileReader();
      r.onload = () => toast(window.FaceBuild3rAndroid.save(name, blob.type, r.result.split(',')[1]));
      r.readAsDataURL(blob);
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Saved ' + name);
    }
  }
  function obj() {
    let s = '# FaceBuild3r by VTLO — GNM Head (Google, Apache-2.0). Units: metres.\n';
    const c = skinColors || head.colors;
    for (let i = 0; i < verts.length; i += 3) s += `v ${verts[i].toFixed(6)} ${verts[i+1].toFixed(6)} ${verts[i+2].toFixed(6)} ` +
      `${(c[i]/255).toFixed(3)} ${(c[i+1]/255).toFixed(3)} ${(c[i+2]/255).toFixed(3)}\n`;
    const t = head.triangles;
    for (let i = 0; i < t.length; i += 3) s += `f ${t[i]+1} ${t[i+1]+1} ${t[i+2]+1}\n`;
    if (hairGeo) {
      const hv = [], base = head.V + 1, ix = hairGeo.index, rgb = hairGeo.rgb;
      for (let i = 0; i < hairPos.length; i += 3) hv.push(`v ${hairPos[i].toFixed(5)} ${hairPos[i+1].toFixed(5)} ${hairPos[i+2].toFixed(5)} ` +
        `${(rgb[i]/255).toFixed(3)} ${(rgb[i+1]/255).toFixed(3)} ${(rgb[i+2]/255).toFixed(3)}\n`);
      for (let i = 0; i < ix.length; i += 3) hv.push(`f ${ix[i]+base} ${ix[i+1]+base} ${ix[i+2]+base}\n`);
      return new Blob([s, 'g hair\n', ...hv], { type: 'model/obj' });
    }
    return new Blob([s], { type: 'model/obj' });
  }
  function stl() { // binary, millimetres, Z up for slicers
    const t = head.triangles, n = t.length / 3, buf = new ArrayBuffer(84 + n * 50), d = new DataView(buf);
    d.setUint32(80, n, true);
    for (let f = 0; f < n; f++) {
      let o = 84 + f * 50 + 12;
      for (let k = 0; k < 3; k++) {
        const v = t[f*3+k] * 3;
        for (const c of [verts[v], -verts[v+2], verts[v+1]]) { d.setFloat32(o, c * 1000, true); o += 4; }
      }
    }
    return new Blob([buf], { type: 'model/stl' });
  }
  const preset = () => ({ app: 'FaceBuild3r', version: 1, face: state.face, idTrim: state.idTrim, exTrim: state.exTrim,
    expr: state.expr, exSeed: state.exSeed, strength: state.strength, pose: state.pose, light: state.light, hour: state.hour, hair: state.hair, saved: state.face?.muse ? null : current()?.record || null });
  $$('[data-save]').forEach(b => b.onclick = () => {
    const kind = b.dataset.save, stamp = 'facebuild3r-' + Date.now();
    step(0);
    if (kind === 'png') canvas.toBlob(bl => save(stamp + '.png', bl), 'image/png');
    if (kind === 'obj') save(stamp + '.obj', obj());
    if (kind === 'stl') save(stamp + '.stl', stl());
    if (kind === 'json') save(stamp + '.json', new Blob([JSON.stringify(preset())], { type: 'application/json' }));
  });
  $('#load').onclick = () => $('#file').click();
  $('#file').onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const p = JSON.parse(await file.text());
      if (!['FaceBuild3r', 'H3' + 'ad3r', 'Had' + '3r'].includes(p.app)) throw new Error('not a preset');
      const num = (v, d) => Number.isFinite(+v) ? +v : d;
      const trims = (o, n) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => +k >= 0 && +k < n && Number.isFinite(v)));
      let own = null;
      if (p.saved) { own = unpack(p.saved); await own.ready; mine.set(own.id, own); await FaceScan.faces.put(own.record); listFaces(); }
      state.face = own ? { mine: own.id } : p.face?.muse ? MUSE : p.face && !p.face.mine ? { seed: num(p.face.seed, 1) | 0, gender: num(p.face.gender, .5), variety: num(p.face.variety, 1),
        eth: (p.face.eth || []).filter(k => ETHNICITIES[k]) } : null;
      state.idTrim = trims(p.idTrim, head.I); state.exTrim = trims(p.exTrim, head.E);
      state.expr = (p.expr || []).filter(i => EXPRESSIONS[i]); state.exSeed = num(p.exSeed, 7) | 0; state.strength = num(p.strength, 1);
      POSE.forEach(([j, k], n) => { poseInputs[n].value = num(p.pose?.[j]?.[k], 0); poseInputs[n].dispatchEvent(new Event('input')); });
      setHair(p.hair);
      state.hour = Math.min(19, Math.max(7, num(p.hour, 10.5))); showHour(); setLight(p.light === 'day' ? 'day' : 'studio');
      syncExpr(); applyIdentity(); applyExpression(); toast('Preset loaded');
    } catch { toast('That file is not a FaceBuild3r preset'); }
  };

  /* ---------- scan and import ---------- */
  function markMine() { $$('#myFaces .face').forEach(b => b.classList.toggle('on', b.dataset.id === state.face?.mine)); }
  function use(id) {
    state.face = { mine: id }; state.idTrim = {};
    $$('#idSliders input').forEach(i => { i.value = 0; $('output', i.parentElement).textContent = '0.0'; });
    applyIdentity(); setLook(0);
    if (mine.get(id)?.record.hair) setHair(mine.get(id).record.hair);
  }
  function listFaces() {
    const box = $('#myFaces');
    box.innerHTML = '';
    for (const f of mine.values()) {
      const item = document.createElement('div'), pick = document.createElement('button'), del = document.createElement('button');
      item.className = 'mine'; pick.className = 'face'; pick.dataset.id = f.id;
      const img = document.createElement('img'), label = document.createElement('span');
      img.src = f.record.texture; img.alt = ''; label.textContent = f.name;
      pick.append(img, label);
      pick.onclick = async () => { await f.ready; use(f.id); };
      del.className = 'del'; del.textContent = '✕'; del.ariaLabel = 'Delete ' + f.name;
      del.onclick = async () => {
        if (!confirm(`Delete “${f.name}” from this device?`)) return;
        mine.delete(f.id); await FaceScan.faces.remove(f.id);
        if (state.face?.mine === f.id) { state.face = null; applyIdentity(); }
        listFaces();
      };
      item.append(pick, del); box.append(item);
    }
    markMine();
  }

  const busy = text => { loading.innerHTML = '<div class="ring"></div><p></p>'; $('p', loading).textContent = text || ''; loading.hidden = !text; };
  const paintFrame = () => new Promise(r => setTimeout(r, 60));

  /* Views -> fitted shape, colours and texture -> a saved face. */
  async function build(views, name) {
    busy('Building your 3D face…'); await paintFrame();
    const keep = Float32Array.from(head.expression), turn = Float32Array.from(head.rotations);
    const result = FaceFit.fit(head, FACE_MAP, views), look = FaceFit.paint(head, result, views);
    head.expression.set(keep); head.rotations.set(turn);
    const tex = document.createElement('canvas'); tex.width = tex.height = 1024;
    const src = document.createElement('canvas'); src.width = views[0].width; src.height = views[0].height;
    src.getContext('2d').putImageData(views[0].image, 0, 0);
    const k = 1024 / look.crop.side, ctx = tex.getContext('2d');
    ctx.fillStyle = '#a88272'; ctx.fillRect(0, 0, 1024, 1024);
    ctx.drawImage(src, -look.crop.x * k, -look.crop.y * k, src.width * k, src.height * k);
    const uvw = new Uint16Array(head.V * 3);
    for (let i = 0; i < head.V; i++) {
      const clamp = x => Math.max(0, Math.min(1, x)) * 65535;
      uvw.set([clamp(look.uv[2*i]), clamp(look.uv[2*i+1]), clamp(look.sharp[i])], 3 * i);
    }
    const record = { id: 'f' + Date.now().toString(36), name, identity: Array.from(result.identity, x => Math.round(x * 1e4) / 1e4),
      hair: FaceHair.clean(FaceHair.isBare(state.hair) ? { ...state.hair, brow: 0, lash: 0 } : state.hair), colors: b64(look.colors), uvw: b64(new Uint8Array(uvw.buffer)), texture: tex.toDataURL('image/jpeg', 0.9) };
    const face = unpack(record);
    await face.ready;
    mine.set(face.id, face);
    const kept = await FaceScan.faces.put(record);
    listFaces(); use(face.id); step(0);
    busy();
    toast(kept ? `“${name}” added to My faces` : `“${name}” added for this session only`);
    return face;
  }
  const nextName = () => 'My face ' + (mine.size + 1);
  async function guard(job) {
    try { await job(); }
    catch (e) { console.error(e); busy(); toast('The face could not be built'); }
  }
  $('#scanStart').onclick = () => guard(async () => {
    const views = await FaceScan.capture();
    if (views) await build(views, nextName());
  });
  $('#photoStart').onclick = () => $('#photos').click();
  $('#photos').onchange = e => guard(async () => {
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    busy('Looking for a face…'); await paintFrame();
    const { views, skipped, frontYaw } = await FaceScan.fromFiles(files);
    if (!views.length) { busy(); return toast('No single face found in that photo'); }
    await build(views, nextName());
    if (skipped.length) toast(`Added. ${skipped.length} photo(s) without a single clear face were skipped`);
    else if (frontYaw > 20) toast('Added. A front-facing photo would look better');
  });
  $('#rename').onclick = async () => {
    const f = current();
    if (!f || state.face.muse) return toast('Pick one of My faces first');
    const name = (prompt('Name of this face', f.name) || '').trim().slice(0, 30);
    if (!name) return;
    f.name = f.record.name = name; await FaceScan.faces.put(f.record); listFaces();
  };
  for (const record of await FaceScan.faces.all()) {
    try { const f = unpack(record); mine.set(f.id, f); } catch (e) { console.warn('Skipped a damaged face', e); }
  }
  listFaces();

  /* ---------- first-run guide ---------- */
  const art = body => `<svg viewBox="0 0 240 150" fill="none" stroke="#0b63f6" stroke-width="3" stroke-linecap="round">${body}</svg>`;
  const face = '<path d="M120 22c-30 0-46 22-46 48 0 34 24 60 46 60s46-26 46-60c0-26-16-48-46-48Z"/><path d="M101 68h8M131 68h8M108 100q12 8 24 0"/>';
  const SLIDES = [
    ['Put yourself in', 'Identity → “Scan my face” guides you through three angles, or import your photos. Nothing leaves this device.',
      art('<g class="anim">' + face + '</g><path stroke="#12a6d8" d="M52 40V20h22M188 40V20h-22M52 110v22h22M188 110v22h-22"/>')],
    ['Turn the head', 'Drag to orbit, pinch or scroll to zoom. The buttons under the head switch between Skin, Clay, X-ray and Wire.',
      art(face + '<g class="swipe" stroke="#12a6d8"><circle cx="120" cy="138" r="8"/></g>')],
    ['Make someone', 'Identity: choose a mix, then tap “New head”. Fine-tune with the shape axes. “Template” goes back to the average head.',
      art('<g class="anim">' + face + '</g><path stroke="#12a6d8" d="M188 40a28 28 0 1 1-4 44m0 0 2-16m-2 16 16 2"/>')],
    ['Add hair', 'Hair: 20 styles, eyebrows, beards, moustaches and colours, then fine sliders for each.',
      art('<g class="anim">' + face + '<path stroke="#12a6d8" d="M76 66c-6-34 16-56 44-56s50 22 44 56M84 54c22-4 42-14 52-30 4 14 12 24 22 30"/></g>')],
    ['Give it a mood', 'Expression: tap one or several, then set the strength. Pose: turn neck, head and eyes.',
      art('<g class="anim">' + face + '<path stroke="#12a6d8" d="M102 96q18 24 36 0"/></g>')],
    ['Animate and export', 'Motion brings the head to life. Export saves a picture, an OBJ mesh, an STL for 3D printing or a preset.',
      art(face + '<g class="anim" stroke="#12a6d8"><path d="M204 45v50m-14-14 14 14 14-14M188 112h32"/></g>')]
  ];
  const guide = $('#guide'); let slide = 0;
  function show(i) {
    slide = i; const [h, p, svg] = SLIDES[i];
    $('#slides').innerHTML = `${svg}<h3>${h}</h3><p>${p}</p>`;
    $('.dots').innerHTML = SLIDES.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
    $('#next').textContent = i === SLIDES.length - 1 ? 'Start ✓' : 'Next →';
  }
  $('#next').onclick = () => slide < SLIDES.length - 1 ? show(slide + 1) : guide.close();
  guide.addEventListener('close', () => { try { localStorage.setItem('facebuild3r.guide', '1'); } catch {} });
  $('#help').onclick = () => { show(0); guide.showModal(); };

  await museFace.ready;
  emptyModel();
  step(0);
  loading.hidden = true;
  let seen = false;
  try { seen = !!localStorage.getItem('facebuild3r.guide'); } catch {}
  if (!seen) { show(0); guide.showModal(); }

  // ?film=1 lets the capture script drive the clock frame by frame.
  const film = new URLSearchParams(location.search).has('film');
  window.facebuild3r = { blank: emptyModel, muse, smile, setLight, daylight, showHour, rollHair, setHair, hairInfo: () => hairGeo && { strands: hairGeo.strands, vertices: hairGeo.vertices },
    head, state, cam, step, roll, applyExpression, syncExpr, project, view, build, use, mine };
  if (!film) requestAnimationFrame(function loop(now) {
    step(last === null ? 0 : Math.min(0.1, (now - last) / 1000)); last = now; requestAnimationFrame(loop);
  });
})();
