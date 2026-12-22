/* H3ad3r — interface, renderer and animations. By VTLO. */
(async function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const canvas = $('#gl'), loading = $('#loading');
  const fail = msg => { loading.innerHTML = '<p>' + msg + '</p>'; };
  const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
  if (!gl) return fail('This device has no WebGL, which H3ad3r needs to draw the head.');
  if (!window.DecompressionStream) return fail('Please update your browser or Android System WebView (version 80 or newer).');

  let head;
  try {
    head = new H3ad3rEngine.Head(await H3ad3rEngine.inflate(window.H3AD3R_DATA_GZ));
  } catch (e) { console.error(e); return fail('The head model could not be loaded.'); }
  window.H3AD3R_DATA_GZ = null;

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

  /* ---------- state ---------- */
  const state = {
    face: null,               // {seed, gender, variety, eth:[...]} or null for the template
    idTrim: {}, exTrim: {},   // manual sliders
    expr: [], exSeed: 7, strength: 1,
    pose: { neck: [0,0,0], head: [0,0,0], eyes: [0,0] },
    anims: new Set(), speed: 1, look: 0
  };
  let faceVec = new Float32Array(head.I), dirty = true;

  function applyIdentity() {
    faceVec = new Float32Array(head.I);
    const f = state.face;
    if (f) {
      const eth = f.eth.length ? f.eth : [(rng(f.seed ^ 0x5f3759df)() * 4) | 0];
      const cond = [1 - f.gender, f.gender, ...ETHNICITIES.map((_, k) => eth.includes(k) ? 1 / eth.length : 0)];
      faceVec.set(head.decode('identity', latent('identity', f.seed, f.variety), cond));
    }
    head.identity.set(faceVec);
    for (const [i, v] of Object.entries(state.idTrim)) head.identity[i] += v;
    dirty = true;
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
    b.onclick = () => { eth.has(k) ? eth.delete(k) : eth.add(k); b.classList.toggle('on'); if (state.face) roll(state.face.seed); };
  });
  function roll(seed) {
    state.face = { seed, gender: +$('#gender').value, variety: +$('#variety').value, eth: [...eth] };
    applyIdentity();
  }
  $('#roll').onclick = () => roll(newSeed());
  $('#gender').addEventListener('change', () => roll(state.face ? state.face.seed : newSeed()));
  $('#variety').addEventListener('change', () => roll(state.face ? state.face.seed : newSeed()));
  $('#neutral').onclick = () => {
    state.face = null; state.idTrim = {};
    $$('#idSliders input').forEach(i => { i.value = 0; $('output', i.parentElement).textContent = '0.0'; });
    applyIdentity();
  };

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

  $$('nav button').forEach(b => b.onclick = () => {
    $$('nav button').forEach(x => x.classList.toggle('on', x === b));
    $$('section').forEach(s => s.classList.toggle('on', s.id === b.dataset.tab));
  });
  $$('[data-look]').forEach(b => b.onclick = () => {
    state.look = +b.dataset.look; $$('[data-look]').forEach(x => x.classList.toggle('on', x === b));
  });
  $$('[data-anim]').forEach(b => b.onclick = () => {
    const a = b.dataset.anim;
    state.anims.has(a) ? state.anims.delete(a) : state.anims.add(a);
    b.classList.toggle('on'); dirty = true;
  });
  $('#speed').addEventListener('input', e => state.speed = +e.target.value);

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
  const randomFace = () => head.decode('identity', latent('identity', newSeed(), 0.9),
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
  const VS = `attribute vec3 p,n,c; uniform mat4 mv,pr; varying vec3 vn,vc,vp;
    void main(){ vec4 q=mv*vec4(p,1.); vp=q.xyz; vn=mat3(mv)*n; vc=c; gl_Position=pr*q; }`;
  const FS = `precision mediump float; varying vec3 vn,vc,vp; uniform int look;
    void main(){ vec3 N=normalize(vn), V=normalize(-vp);
      float rim=pow(1.-abs(dot(N,V)),2.5);
      vec3 base = look==1 ? vec3(.62,.63,.68) : vc;
      float key=max(dot(N,normalize(vec3(.45,.55,.7))),0.), fill=max(dot(N,normalize(vec3(-.8,.1,.4))),0.);
      vec3 col=base*(.22+.72*key+.22*fill*vec3(.6,.8,1.));
      col+=pow(max(dot(N,normalize(normalize(vec3(.45,.55,.7))+V)),0.),40.)*.16;
      float side=smoothstep(-.3,.3,N.x); col+=rim*mix(vec3(0.,.55,.7),vec3(.7,.05,.55),side);
      if(look==2) gl_FragColor=vec4(mix(vec3(0.,.9,1.),vec3(1.,.2,.85),side)*(rim*.8+.08),1.);
      else if(look==3) gl_FragColor=vec4(mix(vec3(0.,.9,1.),vec3(1.,.2,.85),side)*(.35+.65*key),1.);
      else gl_FragColor=vec4(col,1.); }`;
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    gl.attachShader(prog, s);
  }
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
  const uMV = gl.getUniformLocation(prog, 'mv'), uPR = gl.getUniformLocation(prog, 'pr'), uLook = gl.getUniformLocation(prog, 'look');

  function draw() {
    const dpr = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth * dpr | 0, h = canvas.clientHeight * dpr | 0;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cx = Math.cos(cam.pitch), sx = Math.sin(cam.pitch);
    const dist = cam.dist * Math.max(1, 0.9 * h / w), mid = [0, 0.245, 0.02];
    const R = [cy, sx*sy, -cx*sy,  0, cx, sx,  sy, -sx*cy, cx*cy];
    const t = [0, 1, 2].map(r => -(R[r]*mid[0] + R[3+r]*mid[1] + R[6+r]*mid[2]));
    gl.uniformMatrix4fv(uMV, false, [R[0],R[1],R[2],0, R[3],R[4],R[5],0, R[6],R[7],R[8],0, t[0],t[1],t[2]-dist,1]);
    const f = 1 / Math.tan(0.24), near = 0.05, far = 10;
    gl.uniformMatrix4fv(uPR, false, [f*h/w,0,0,0, 0,f,0,0, 0,0,(far+near)/(near-far),-1, 0,0,2*far*near/(near-far),0]);
    gl.uniform1i(uLook, state.look);
    if (state.look === 2) { gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); }
    else { gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); }
    if (state.look === 3) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lineB); gl.drawElements(gl.LINES, lines.length, gl.UNSIGNED_SHORT, 0); }
    else { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triB); gl.drawElements(gl.TRIANGLES, head.triangles.length, gl.UNSIGNED_SHORT, 0); }
  }

  let verts, time = 0, last = null;
  const RAD = Math.PI / 180;
  function step(dt) {
    time += dt * state.speed;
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
    if (dirty || moving) {
      verts = head.evaluate(layers); dirty = false;
      gl.bindBuffer(gl.ARRAY_BUFFER, posB); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, norB); gl.bufferData(gl.ARRAY_BUFFER, head.normals(verts), gl.DYNAMIC_DRAW);
    }
    draw();
  }

  /* ---------- export ---------- */
  let toastTimer;
  function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600); }
  function save(name, blob) {
    if (window.H3ad3rAndroid) {
      const r = new FileReader();
      r.onload = () => toast(window.H3ad3rAndroid.save(name, blob.type, r.result.split(',')[1]));
      r.readAsDataURL(blob);
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Saved ' + name);
    }
  }
  function obj() {
    let s = '# H3ad3r by VTLO — GNM Head (Google, Apache-2.0). Units: metres.\n';
    for (let i = 0; i < verts.length; i += 3) s += `v ${verts[i].toFixed(6)} ${verts[i+1].toFixed(6)} ${verts[i+2].toFixed(6)}\n`;
    const t = head.triangles;
    for (let i = 0; i < t.length; i += 3) s += `f ${t[i]+1} ${t[i+1]+1} ${t[i+2]+1}\n`;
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
  const preset = () => ({ app: 'H3ad3r', version: 1, face: state.face, idTrim: state.idTrim, exTrim: state.exTrim,
    expr: state.expr, exSeed: state.exSeed, strength: state.strength, pose: state.pose });
  $$('[data-save]').forEach(b => b.onclick = () => {
    const kind = b.dataset.save, stamp = 'h3ad3r-' + Date.now();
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
      if (!['H3ad3r', 'Had' + '3r'].includes(p.app)) throw new Error('not a preset');
      const num = (v, d) => Number.isFinite(+v) ? +v : d;
      const trims = (o, n) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => +k >= 0 && +k < n && Number.isFinite(v)));
      state.face = p.face ? { seed: num(p.face.seed, 1) | 0, gender: num(p.face.gender, .5), variety: num(p.face.variety, 1),
        eth: (p.face.eth || []).filter(k => ETHNICITIES[k]) } : null;
      state.idTrim = trims(p.idTrim, head.I); state.exTrim = trims(p.exTrim, head.E);
      state.expr = (p.expr || []).filter(i => EXPRESSIONS[i]); state.exSeed = num(p.exSeed, 7) | 0; state.strength = num(p.strength, 1);
      POSE.forEach(([j, k], n) => { poseInputs[n].value = num(p.pose?.[j]?.[k], 0); poseInputs[n].dispatchEvent(new Event('input')); });
      syncExpr(); applyIdentity(); applyExpression(); toast('Preset loaded');
    } catch { toast('That file is not a H3ad3r preset'); }
  };

  /* ---------- first-run guide ---------- */
  const art = body => `<svg viewBox="0 0 240 150" fill="none" stroke="#22e6ff" stroke-width="3" stroke-linecap="round">${body}</svg>`;
  const face = '<path d="M120 22c-30 0-46 22-46 48 0 34 24 60 46 60s46-26 46-60c0-26-16-48-46-48Z"/><path d="M101 68h8M131 68h8M108 100q12 8 24 0"/>';
  const SLIDES = [
    ['Turn the head', 'Drag to orbit, pinch or scroll to zoom. The buttons under the head switch between Skin, Clay, X-ray and Wire.',
      art(face + '<g class="swipe" stroke="#ff2bd6"><circle cx="120" cy="138" r="8"/></g>')],
    ['Make someone', 'Identity: choose a mix, then tap “New head”. Fine-tune with the shape axes. “Template” goes back to the average head.',
      art('<g class="anim">' + face + '</g><path stroke="#ff2bd6" d="M188 40a28 28 0 1 1-4 44m0 0 2-16m-2 16 16 2"/>')],
    ['Give it a mood', 'Expression: tap one or several, then set the strength. Pose: turn neck, head and eyes.',
      art('<g class="anim">' + face + '<path stroke="#ff2bd6" d="M102 96q18 24 36 0"/></g>')],
    ['Animate and export', 'Motion brings the head to life. Export saves a picture, an OBJ mesh, an STL for 3D printing or a preset.',
      art(face + '<g class="anim" stroke="#ff2bd6"><path d="M204 45v50m-14-14 14 14 14-14M188 112h32"/></g>')]
  ];
  const guide = $('#guide'); let slide = 0;
  function show(i) {
    slide = i; const [h, p, svg] = SLIDES[i];
    $('#slides').innerHTML = `${svg}<h3>${h}</h3><p>${p}</p>`;
    $('.dots').innerHTML = SLIDES.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
    $('#next').textContent = i === SLIDES.length - 1 ? 'Start ✓' : 'Next →';
  }
  $('#next').onclick = () => slide < SLIDES.length - 1 ? show(slide + 1) : guide.close();
  guide.addEventListener('close', () => { try { localStorage.setItem('h3ad3r.guide', '1'); } catch {} });
  $('#help').onclick = () => { show(0); guide.showModal(); };

  applyIdentity();
  step(0);
  loading.hidden = true;
  let seen = false;
  try { seen = !!localStorage.getItem('h3ad3r.guide'); } catch {}
  if (!seen) { show(0); guide.showModal(); }

  // ?film=1 lets the capture script drive the clock frame by frame.
  const film = new URLSearchParams(location.search).has('film');
  window.h3ad3r = { head, state, cam, step, roll, applyExpression, syncExpr };
  if (!film) requestAnimationFrame(function loop(now) {
    step(last === null ? 0 : Math.min(0.1, (now - last) / 1000)); last = now; requestAnimationFrame(loop);
  });
})();
