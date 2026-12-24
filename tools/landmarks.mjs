// Learns which head vertex each MediaPipe landmark corresponds to, by running the
// tracker on renders of the model itself. usage: node tools/landmarks.mjs   -> web/face_map.js
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] });
const p = await browser.newPage({ viewport: { width: 1000, height: 800 } });
await p.addInitScript(() => localStorage.setItem('facebuild3r.guide', '1'));
await p.goto('file://' + path.resolve('web/index.html') + '?film=1');
await p.waitForSelector('#loading', { state: 'hidden', timeout: 90000 });
const map = await p.evaluate(async () => {
  const app = window.facebuild3r, head = app.head, gl = document.querySelector('#gl');
  const tracker = await window.FaceTracker();
  const template = head.a.template, votes = Array.from({ length: 468 }, () => []);
  app.cam.dist = 0.8;
  let used = 0;
  for (let n = 0; n < 24; n++) {
    if (n) app.roll(1000 + n); 
    app.cam.yaw = [0, 0.3, -0.3][n % 3]; app.cam.pitch = 0;
    app.step(0);
    const res = tracker.detect(gl);
    if (res.faceLandmarks.length !== 1) continue;
    used++;
    const verts = head.evaluate(), q = app.project(verts);
    res.faceLandmarks[0].slice(0, 468).forEach((lm, i) => {
      const u = lm.x * gl.width, v = lm.y * gl.height;
      let best = -1, bestZ = 1e9, near = -1, nd = 1e9;
      for (let k = 0; k < head.V; k++) {
        const d = (q[3*k] - u) ** 2 + (q[3*k+1] - v) ** 2;
        if (d < 16 && q[3*k+2] < bestZ) { bestZ = q[3*k+2]; best = k; }
        if (d < nd) { nd = d; near = k; }
      }
      votes[i].push(best < 0 ? near : best);
    });
  }
  const dist = (a, b) => Math.hypot(template[3*a] - template[3*b], template[3*a+1] - template[3*b+1], template[3*a+2] - template[3*b+2]);
  const v = [], spread = [];
  for (const c of votes) { // medoid of the votes
    let best = -1, score = 1e9;
    for (const a of c) { const s = c.reduce((t, b) => t + dist(a, b), 0); if (s < score) { score = s; best = a; } }
    v.push(best); spread.push(Math.round(score / c.length * 10000) / 10);
  }

  // Second pass: on known shapes, measure where the tracker really puts each landmark.
  // offset: constant shift from the mapped vertex. gain: how much of a real shape change it follows.
  const face = v.length, A = v.map(() => new Float64Array(9)), b = v.map(() => new Float64Array(3)), samples = [];
  for (let n = 0; n < 180; n++) {
    app.roll(20000 + n);
    app.cam.yaw = [0, 0.45, -0.45][n % 3];
    app.step(0);
    const res = tracker.detect(gl);
    if (res.faceLandmarks.length !== 1) continue;
    const verts = head.evaluate(), q = app.project(verts), { R, f, h } = app.view;
    res.faceLandmarks[0].slice(0, 468).forEach((lm, i) => {
      const k = v[i], z = q[3*k+2], s = z / (f * h / 2);
      const r = [(lm.x * gl.width - q[3*k]) * s, -(lm.y * gl.height - q[3*k+1]) * s]; // metres, camera x and y-up
      const J = [[R[0], R[3], R[6]], [R[1], R[4], R[7]]];
      for (let a = 0; a < 2; a++) {
        for (let c = 0; c < 3; c++) { for (let d = 0; d < 3; d++) A[i][3*c+d] += J[a][c] * J[a][d]; b[i][c] += J[a][c] * r[a]; }
      }
      const d = [0,1,2].map(d => verts[3*k+d] - template[3*k+d]);
      samples.push([i, J.map(j => j[0]*d[0] + j[1]*d[1] + j[2]*d[2]), r, J]);
    });
  }
  const offset = v.map((_, i) => { // solve (A + ridge) o = b
    const m = [0,1,2].map(r => [...A[i].slice(3*r, 3*r+3), b[i][r]]);
    for (let r = 0; r < 3; r++) m[r][r] += 2;
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) if (r !== c) { const k = m[r][c] / m[c][c]; m[r] = m[r].map((x, j) => x - k * m[c][j]); }
    return m.map((row, r) => row[3] / row[r]);
  });
  const num = new Float64Array(face), den = new Float64Array(face);
  for (const [i, d, r, J] of samples) for (let a = 0; a < 2; a++) {
    const bias = J[a][0]*offset[i][0] + J[a][1]*offset[i][1] + J[a][2]*offset[i][2];
    num[i] += (d[a] + r[a] - bias) * d[a]; den[i] += d[a] * d[a];
  }
  const gain = v.map((_, i) => Math.round(Math.max(0.2, Math.min(1.2, num[i] / den[i])) * 100) / 100);
  return { v, spread, used, gain, offset: offset.flat().map(x => Math.round(x * 1e5) / 1e5) };
});
writeFileSync('web/face_map.js', '/* MediaPipe landmark -> head vertex, and spread in mm (tools/landmarks.mjs). */\n' +
  `window.FACE_MAP={v:[${map.v}],spread:[${map.spread}],gain:[${map.gain}],offset:[${map.offset}]};\n`);
const s = [...map.spread].sort((a, b) => a - b);
console.log('mean gain', (map.gain.reduce((a, c) => a + c, 0) / 468).toFixed(2));
console.log('renders used', map.used, 'median spread mm', s[234], '90th', s[420]);
await browser.close();
