// Renders banner heads, screenshots and guide frames from the running app.
// usage: node tools/media.mjs WORKDIR   then: python3 tools/compose.py WORKDIR
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const out = process.argv[2];
for (const d of ['banner', 'guide', 'cam']) mkdirSync(`${out}/${d}`, { recursive: true });
mkdirSync('assets/screens', { recursive: true });
const url = 'file://' + path.resolve('web/index.html') + '?film=1';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] });
const open = async (w, h, scale = 1) => {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  await p.addInitScript(() => localStorage.setItem('facebuild3r.guide', '1'));
  await p.goto(url); await p.waitForSelector('#loading', { state: 'hidden', timeout: 90000 });
  return p;
};
const png = (file, data) => writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));

// All demos use the app's own showcase face. To demonstrate the scan, renders of her are fed to the app as photos and as a webcam.
const PULLED = { style: 4, brow: -1, lash: 0, color: '#7e3410', variety: 0, trim: { dens: .5 } };
const MUSE_HAIR = { style: 16, brow: -1, lash: 0, color: '#7e3410', variety: 0, trim: { dens: .9, thick: .2, wave: .3, len: -.45, line: -.8 } };
{
  const q = await open(1100, 800);
  for (const [name, yaw] of [['front', 0], ['left', 0.42], ['right', -0.42]]) {
    png(`${out}/cam/${name}.png`, await q.evaluate(([yaw, hair]) => {
      const h = window.facebuild3r, gl = document.querySelector('#gl');
      h.muse(); h.setHair(hair); h.state.hour = 11; h.cam.yaw = yaw; h.cam.dist = 0.74; h.step(0);
      const c = document.createElement('canvas'); c.width = 640; c.height = 480;
      const x = c.getContext('2d'), k = 560 / gl.height;
      x.fillStyle = '#8d93a8'; x.fillRect(0, 0, 640, 480);
      x.drawImage(gl, 320 - gl.width * k / 2, -40, gl.width * k, gl.height * k);
      return c.toDataURL('image/png');
    }, [yaw, PULLED]));
  }
  await q.close();
  const c = n => `${out}/cam/${n}.png`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-t', '12', '-i', c('front'), '-loop', '1', '-t', '12', '-i', c('left'),
    '-loop', '1', '-t', '12', '-i', c('right'), '-filter_complex', 'concat=n=3,fps=10,format=yuv420p', `${out}/cam/feed.y4m`]);
}
const photos = ['front', 'left', 'right'].map(n => `${out}/cam/${n}.png`);

{
  const q = await open(512, 512);
  png(`${out}/icon.png`, await q.evaluate(async () => {
    const img = new Image(); img.src = 'icon.svg'; await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 256; c.getContext('2d').drawImage(img, 0, 0, 256, 256);
    return c.toDataURL('image/png');
  }));
  await q.close();
}

// Banner: the same woman three ways, one seamless 4 s loop at 12 fps. Studio light, supersampled.
let p = await open(1000, 600, 2);
await p.addStyleTag({ content: '#app{display:block;padding:0}#panel,header,.headline,#hud,#stage::before{display:none}#stage{width:440px;height:520px;border:0;background:none!important}' });
const N = 48;
for (let i = 0; i < N; i++) {
  const shots = await p.evaluate(([i, N, MUSE_HAIR]) => {
    const a = i / N * Math.PI * 2, h = window.facebuild3r, c = document.querySelector('#gl');
    const shot = (look, yaw, hour, expr, strength, hair) => {
      h.muse(); h.setHair(hair);
      h.state.look = look; h.state.hour = hour; h.cam.yaw = yaw; h.cam.dist = 0.82;
      if (look) { h.state.exTrim = {}; } h.state.pose.eyes[1] = look ? 0 : -yaw * 38; h.applyExpression(); h.step(0);
      return c.toDataURL('image/png');
    };
    return [
      shot(0, 0.32 * Math.sin(a), 12 - 3.5 * Math.cos(a), [], 0, MUSE_HAIR),
      shot(0, -0.35 + 0.12 * Math.sin(a), 13 + 4 * Math.sin(a), [], 0, { ...MUSE_HAIR, style: 17 }),
      shot(2, -0.5 + a, 11, [], 0, {})];
  }, [i, N, MUSE_HAIR]);
  shots.forEach((s, k) => png(`${out}/banner/${k}_${String(i).padStart(3, '0')}.png`, s));
}
await p.close();

// Screenshots.
p = await open(1280, 720);
const shot = async (name, tab, fn, arg) => {
  await p.click(`nav button[data-tab=${tab}]`); await p.evaluate(fn, arg); await p.evaluate(() => facebuild3r.step(0));
  await p.screenshot({ path: `assets/screens/${name}.png` });
};
const smile = () => { facebuild3r.cam.dist = 0.82; };
await p.evaluate(smile);
await shot('identity', 'identity', () => { facebuild3r.cam.yaw = 0.35; });
await shot('hair', 'hair', hair => { facebuild3r.setHair(hair); facebuild3r.cam.yaw = -0.35; }, MUSE_HAIR);
await shot('expression', 'expression', () => { facebuild3r.state.expr = [13]; facebuild3r.state.strength = 0.7; facebuild3r.syncExpr(); facebuild3r.applyExpression(); facebuild3r.cam.yaw = -0.2; });
await p.click('[data-look="3"]');
await shot('wire', 'pose', () => { facebuild3r.cam.yaw = 0.7; });
await p.click('[data-look="2"]');
await shot('xray', 'export', () => { facebuild3r.cam.yaw = 0.35; });
await p.close();

// The guided scan, with the synthetic person in front of the "camera".
{
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${path.resolve(out, 'cam/feed.y4m')}`] });
  const q = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await q.addInitScript(() => localStorage.setItem('facebuild3r.guide', '1'));
  await q.goto(url); await q.waitForSelector('#loading', { state: 'hidden', timeout: 90000 });
  await q.click('#scanStart');
  await q.waitForFunction(() => /1\/3/.test(document.querySelector('#scanTitle').textContent) && document.querySelectorAll('#scanChecks li.ok').length >= 5, null, { timeout: 60000 });
  await q.screenshot({ path: 'assets/screens/scan.png' });
  await b.close();
}

// Guide video: a captioned walkthrough, 12 fps.
p = await open(1280, 720);
await p.addStyleTag({ content: '#cap{position:fixed;left:24px;bottom:66px;max-width:830px;z-index:9;background:#07070dee;border:1px solid #22e6ff;border-radius:10px;padding:12px 18px;font-size:20px;color:#e8ecff}#cap b{color:#ff2bd6;margin-right:10px}' });
await p.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div id="cap"></div>'));
let frame = 0;
const scene = async (n, title, text, seconds, setup, each) => {
  await p.evaluate(([n, title, text]) => { document.querySelector('#cap').innerHTML = `<b>${n} ${title}</b>${text}`; }, [n, title, text]);
  if (setup) await setup();
  const total = Math.round(seconds * 12);
  for (let i = 0; i < total; i++) {
    if (each) await each(i / total, i);
    await p.evaluate(() => facebuild3r.step(1 / 12));
    await p.screenshot({ path: `${out}/guide/${String(frame++).padStart(4, '0')}.jpg`, quality: 90 });
  }
};
const tab = t => p.click(`nav button[data-tab=${t}]`);
await p.evaluate(() => { facebuild3r.cam.dist = 0.85; });
const soft = (expr, strength) => p.evaluate(([e, s]) => { facebuild3r.state.expr = e; facebuild3r.state.strength = s; facebuild3r.syncExpr(); facebuild3r.applyExpression(); }, [expr, strength]);
const yaw = v => p.evaluate(v => { facebuild3r.cam.yaw = v; }, v);
await scene('01', 'Light', 'Studio light, or the sun and sky from morning to dusk.', 5, async () => { await tab('motion'); await p.evaluate(() => facebuild3r.setLight('day')); },
  async f => { await p.evaluate(h => { facebuild3r.state.hour = h; facebuild3r.showHour(); }, 7.5 + 11 * f); await yaw(0.4 * Math.sin(f * Math.PI * 2)); });
await p.evaluate(() => { facebuild3r.state.hour = 10.5; facebuild3r.showHour(); facebuild3r.setLight('studio'); });
await scene('02', 'Hair', 'Styles, eyelashes, eyebrows and colours.', 6, () => tab('hair'),
  async (f, i) => {
    if (i % 12 === 0) await p.evaluate(([k, MUSE_HAIR]) => facebuild3r.setHair({ ...MUSE_HAIR, ...[
      {}, { style: 17 }, { style: 13 }, { style: 13, color: '#2e1d12' }, { color: '#b8935a' }, {}][k] }), [i / 12, MUSE_HAIR]);
    await yaw(0.45 * Math.sin(f * Math.PI * 2));
  });
await scene('03', 'Yourself', 'Scan your face or import photos. Here: a synthetic test person.', 4, async () => {
    await tab('identity'); await p.evaluate(() => facebuild3r.muse());
    await p.setInputFiles('#photos', photos);
    await p.waitForFunction(() => facebuild3r.mine.size > 0 && document.querySelector('#loading').hidden, null, { timeout: 120000 });
    await p.evaluate(hair => facebuild3r.setHair(hair), MUSE_HAIR);
  }, f => yaw(0.4 * Math.sin(f * Math.PI * 2)));
await p.evaluate(() => facebuild3r.muse());
await scene('04', 'Turn', 'Drag to orbit the head, pinch or scroll to zoom.', 3, () => p.evaluate(() => facebuild3r.smile()), f => yaw(0.8 * Math.sin(f * Math.PI * 2)));
await scene('05', 'Mood', 'Expression → tap one or several, then set the strength.', 5, async () => { await yaw(0.15); await tab('expression'); await p.click('#exprClear'); },
  async (f, i) => {
    if (i % 20 === 0) await soft([[5, 6, 0][i / 20]], 0);
    await p.evaluate(s => { facebuild3r.state.strength = s; facebuild3r.applyExpression(); }, 0.35 * Math.min(1, (i % 20) / 9));
  });
await scene('06', 'Pose', 'Turn the neck, the head and the eyes.', 3.5,
  async () => { await p.click('#exprClear'); await p.evaluate(() => facebuild3r.smile()); await tab('pose'); },
  f => p.evaluate(f => { facebuild3r.state.pose.head[1] = 22 * Math.sin(f * Math.PI * 2); facebuild3r.state.pose.eyes[1] = -15 * Math.sin(f * Math.PI * 4); facebuild3r.applyExpression(); }, f));
await scene('07', 'Animate', 'Motion → Alive, Turntable, Expression tour, Identity morph, Yes / No.', 4,
  async () => { await tab('motion'); await p.click('[data-anim=idle]'); });
await scene('08', 'Looks', 'Skin, Clay, X-ray and Wire.', 4, null,
  async (f, i) => { if (i % 12 === 0) await p.click(`[data-look="${(i / 12 + 1) % 4}"]`); });
await scene('09', 'Export', 'PNG, OBJ, STL for 3D printing, or a preset. Everything stays on your device.', 3, () => tab('export'));
copyFileSync(`${out}/guide/0040.jpg`, `${out}/poster.jpg`);
console.log('guide frames', frame);
await browser.close();
