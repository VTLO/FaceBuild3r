// Renders banner heads, screenshots and guide frames from the running app.
// usage: node tools/media.mjs WORKDIR   then: python3 tools/compose.py WORKDIR
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
const out = process.argv[2];
for (const d of ['banner', 'guide']) mkdirSync(`${out}/${d}`, { recursive: true });
const url = 'file://' + path.resolve('web/index.html') + '?film=1';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] });
const open = async (w, h) => {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.addInitScript(() => localStorage.setItem('h3ad3r.guide', '1'));
  await p.goto(url); await p.waitForSelector('#loading', { state: 'hidden', timeout: 90000 });
  return p;
};
const png = (file, data) => writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));

// Banner: three bare heads, one seamless 4 s loop at 12 fps.
let p = await open(1000, 600);
await p.addStyleTag({ content: '#app{display:block}#panel,header,#hud,#stage::after{display:none}#stage{width:440px;height:480px}' });
const N = 48;
for (let i = 0; i < N; i++) {
  const shots = await p.evaluate(([i, N]) => {
    const a = i / N * Math.PI * 2, h = window.h3ad3r, c = document.querySelector('#gl');
    const shot = (look, yaw, seed, expr, strength) => {
      h.state.look = look; h.cam.yaw = yaw; h.cam.dist = 0.92;
      if (seed) h.roll(seed);
      h.state.expr = expr; h.state.strength = strength; h.applyExpression(); h.step(0);
      return c.toDataURL('image/png');
    };
    return [
      shot(0, 0.45 + 0.25 * Math.sin(a), 4242, [5], 0.5 - 0.5 * Math.cos(a)),
      shot(0, 0.18 * Math.sin(a), 1717, [i < N / 2 ? 0 : 13], Math.sin((i % (N / 2)) / (N / 2) * Math.PI)),
      shot(2, -0.5 + a, 4242, [], 0)];
  }, [i, N]);
  shots.forEach((s, k) => png(`${out}/banner/${k}_${String(i).padStart(3, '0')}.png`, s));
}
await p.close();

// Screenshots.
p = await open(1280, 720);
const shot = async (name, tab, fn) => {
  await p.click(`nav button[data-tab=${tab}]`); await p.evaluate(fn); await p.evaluate(() => h3ad3r.step(0));
  await p.screenshot({ path: `assets/screens/${name}.png` });
};
await shot('identity', 'identity', () => { h3ad3r.roll(4242); h3ad3r.cam.yaw = 0.4; });
await shot('expression', 'expression', () => { h3ad3r.state.expr = [5]; h3ad3r.syncExpr(); h3ad3r.applyExpression(); h3ad3r.cam.yaw = -0.3; });
await p.click('[data-look="3"]');
await shot('wire', 'pose', () => { h3ad3r.cam.yaw = 0.7; });
await p.click('[data-look="2"]');
await shot('xray', 'export', () => { h3ad3r.cam.yaw = 0.35; });
await p.close();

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
    await p.evaluate(() => h3ad3r.step(1 / 12));
    await p.screenshot({ path: `${out}/guide/${String(frame++).padStart(4, '0')}.jpg`, quality: 90 });
  }
};
const tab = t => p.click(`nav button[data-tab=${t}]`);
await scene('01', 'Turn', 'Drag to orbit the head, pinch or scroll to zoom.', 3, null,
  f => p.evaluate(f => { h3ad3r.cam.yaw = 0.8 * Math.sin(f * Math.PI * 2); }, f));
await scene('02', 'Make someone', 'Identity → “New head” generates a new face.', 4.5, () => tab('identity'),
  async (f, i) => { if (i % 13 === 0) await p.evaluate(s => h3ad3r.roll(s), 500 + i); });
await scene('03', 'Mood', 'Expression → tap one or several, then set the strength.', 5, () => tab('expression'),
  async (f, i) => {
    if (i % 20 === 0) await p.evaluate(e => { h3ad3r.state.expr = [e]; h3ad3r.syncExpr(); }, [5, 0, 18][i / 20]);
    await p.evaluate(s => { h3ad3r.state.strength = s; h3ad3r.applyExpression(); }, Math.min(1, (i % 20) / 9));
  });
await scene('04', 'Pose', 'Turn the neck, the head and the eyes.', 3.5,
  async () => { await p.click('#exprClear'); await tab('pose'); },
  f => p.evaluate(f => { h3ad3r.state.pose.head[1] = 30 * Math.sin(f * Math.PI * 2); h3ad3r.state.pose.eyes[1] = -25 * Math.sin(f * Math.PI * 4); h3ad3r.head.identity.set(h3ad3r.head.identity); h3ad3r.applyExpression(); }, f));
await scene('05', 'Animate', 'Motion → Alive, Turntable, Expression tour, Identity morph, Yes / No.', 6,
  async () => { await tab('motion'); await p.click('[data-anim=idle]'); await p.click('[data-anim=tour]'); });
await scene('06', 'Looks', 'Skin, Clay, X-ray and Wire.', 4, null,
  async (f, i) => { if (i % 12 === 0) await p.click(`[data-look="${(i / 12 + 1) % 4}"]`); });
await scene('07', 'Export', 'PNG, OBJ, STL for 3D printing, or a preset. Everything stays on your device.', 3.5, () => tab('export'));
copyFileSync(`${out}/guide/0060.jpg`, `${out}/poster.jpg`);
console.log('guide frames', frame);
await browser.close();
