// Fits renders of known heads and reports the shape error on the face. usage: node tools/verify_fit.mjs
import { chromium } from 'playwright';
import path from 'node:path';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] });
const p = await browser.newPage({ viewport: { width: 1000, height: 800 } });
p.on('pageerror', e => console.log('ERR', e.message));
await p.addInitScript(() => localStorage.setItem('facebuild3r.guide', '1'));
await p.goto('file://' + path.resolve('web/index.html') + '?film=1');
await p.waitForSelector('#loading', { state: 'hidden', timeout: 90000 });
const rows = await p.evaluate(async () => {
  const app = window.facebuild3r, head = app.head, gl = document.querySelector('#gl');
  const tracker = await window.FaceTracker(), map = window.FACE_MAP;
  const face = [...new Set(map.v)], out = [];
  const snap = () => { const c = document.createElement('canvas'); c.width = gl.width; c.height = gl.height;
    const x = c.getContext('2d'); x.fillStyle = '#556'; x.fillRect(0, 0, c.width, c.height); x.drawImage(gl, 0, 0); return c; };
  // Mean distance after removing the best translation and scale (neither is visible in a photo).
  const error = (a, b) => {
    const mean = v => [0, 1, 2].map(d => face.reduce((s, i) => s + v[3*i+d], 0) / face.length);
    const ma = mean(a), mb = mean(b); let ab = 0, bb = 0;
    for (const i of face) for (let d = 0; d < 3; d++) { ab += (a[3*i+d]-ma[d]) * (b[3*i+d]-mb[d]); bb += (b[3*i+d]-mb[d]) ** 2; }
    return face.reduce((s, i) => s + Math.hypot(...[0,1,2].map(d => a[3*i+d]-ma[d] - ab/bb*(b[3*i+d]-mb[d]))), 0) / face.length * 1000;
  };
  app.cam.dist = 0.8;
  for (const seed of [31, 77, 512, 901, 1234, 4321]) {
    app.roll(seed);
    const truth = Float32Array.from(head.identity);
    const views = [0, 0.45, -0.45].map(yaw => {
      app.cam.yaw = yaw; app.step(0);
      const c = snap(), r = tracker.detect(c);
      return { width: c.width, height: c.height, landmarks: r.faceLandmarks[0], image: c.getContext('2d').getImageData(0, 0, c.width, c.height) };
    });
    const t = performance.now();
    const res = window.FaceFit.fit(head, map, views), res1 = window.FaceFit.fit(head, map, views.slice(0, 1));
    const ms = performance.now() - t;
    const shape = id => { head.identity.set(id); head.expression.fill(0); head.rotations.fill(0); return Float32Array.from(head.evaluate()); };
    const real = shape(truth);
    out.push({ seed, template: +error(real, head.a.template).toFixed(2), one: +error(real, shape(res1.identity)).toFixed(2),
      three: +error(real, shape(res.identity)).toFixed(2), reproj: +(res.error * 100).toFixed(2), ms: Math.round(ms) });
  }
  return out;
});
console.table(rows);
await browser.close();
