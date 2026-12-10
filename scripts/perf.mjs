// Leistungsmessung: tafel mit N Objekten bei 4-facher CPU-Drosselung (Referenz: 7 Jahre alter Rechner).
// Aufruf: pnpm perf [N …]   (Vorschau-Server muss laufen: pnpm build && pnpm preview)
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.TAFEL_URL ?? 'http://127.0.0.1:4173/';
const SIZES = process.argv.slice(2).map(Number).filter(Boolean);
const RUNS = SIZES.length ? SIZES : [1000, 3000];
const THROTTLE = Number(process.env.THROTTLE ?? 4);

const stats = a => {
  const s = [...a].sort((x, y) => x - y);
  const q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { avg: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2), p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), max: +s[s.length - 1].toFixed(2) };
};

async function measure(n) {
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  await cdp.send('Performance.enable');
  const t0 = Date.now();
  await page.goto(`${BASE}?perf=${n}`);
  await page.waitForFunction(() => window.tafel, null, { timeout: 120000 });
  const loadMs = Date.now() - t0;
  await page.waitForTimeout(1500);

  // Läuft eine Kamera-Animation über `frames` Bilder und misst Bildabstände und Renderzeit.
  const run = (kind, frames) => page.evaluate(async ([kind, frames]) => {
    const { app, renderer, board } = window.tafel;
    const start = { ...app.cam };
    const deltas = [], render = [];
    const notes = board.all().filter(o => o.type === 'note').slice(0, 20);
    let last = performance.now();
    for (let i = 0; i < frames; i++) {
      await new Promise(r => requestAnimationFrame(r));
      const now = performance.now();
      if (i > 0) deltas.push(now - last);
      last = now;
      render.push(renderer.stats.lastFrameMs);
      const t = i / frames;
      if (kind === 'pan') app.setCam({ ...start, x: start.x - Math.sin(t * Math.PI * 2) * 900, y: start.y - t * 400 });
      if (kind === 'zoom') { const z = Math.exp(Math.log(0.15) + (Math.log(1.6) - Math.log(0.15)) * (0.5 - Math.cos(t * Math.PI * 2) / 2)); app.setCam({ x: app.viewW / 2 - (app.viewW / 2 - start.x) / start.z * z, y: app.viewH / 2 - (app.viewH / 2 - start.y) / start.z * z, z }); }
      if (kind === 'drag') board.transact(() => notes.forEach((o, k) => board.update(o.id, { x: o.x + Math.sin(t * 6) * 80 + k, y: o.y + t * 60 })));
    }
    app.setCam(start);
    return { deltas, render };
  }, [kind, frames]);

  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  // Hauptthread-Zeit (JS + Layout + Style) pro Bild – ohne das Warten auf die (hier softwareemulierte) GPU.
  const scenario = async (kind, frames, prepare) => {
    const reps = [];
    for (let rep = 0; rep < 3; rep++) {
      await page.evaluate(prepare);
      await page.waitForTimeout(400);
      const m0 = await metrics();
      const r = await run(kind, frames);
      const m1 = await metrics();
      const cpu = ['ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration'].reduce((a, k) => a + (m1[k] - m0[k]), 0) * 1000 / frames;
      reps.push({ cpu, render: stats(r.render), frame: stats(r.deltas) });
    }
    const med = f => reps.map(f).sort((a, b) => a - b)[1];
    return { cpuMsPerFrame: +med(x => x.cpu).toFixed(2), renderP50: med(x => x.render.p50), renderP95: med(x => x.render.p95), frameP50: med(x => x.frame.p50) };
  };
  const work = () => { const { app } = window.tafel; app.setCam({ x: app.viewW / 2 - 1200, y: app.viewH / 2 - 1200, z: 1 }); };
  const overview = () => window.tafel.app.fitAll(false);
  const result = { n, throttle: THROTTLE, loadMs };
  result.pan = await scenario('pan', 120, work);
  result.drag = await scenario('drag', 90, work);
  result.zoom = await scenario('zoom', 120, overview);
  result.overview = await page.evaluate(() => ({ visible: window.tafel.renderer.visibleCount(), nodes: window.tafel.renderer.nodeCount() }));

  await cdp.send('HeapProfiler.collectGarbage');
  await page.waitForTimeout(300);
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  result.memory = { jsHeapMB: +(m.JSHeapUsedSize / 1048576).toFixed(1), nodes: m.Nodes, docs: m.Documents };
  await browser.close();
  return result;
}

const results = [];
for (const n of RUNS) {
  const r = await measure(n);
  results.push(r);
  const f = k => `${k} cpu ${r[k].cpuMsPerFrame} ms/Bild, render ${r[k].renderP50}/${r[k].renderP95}`;
  console.log(`N=${n} ×${r.throttle}: load ${r.loadMs} ms | ${f('pan')} | ${f('drag')} | ${f('zoom')} | heap ${r.memory.jsHeapMB} MB`);
}
mkdirSync('perf-results', { recursive: true });
writeFileSync(`perf-results/perf-${Date.now()}.json`, JSON.stringify(results, null, 2));
