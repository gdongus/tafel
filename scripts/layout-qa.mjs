// Run against a local production preview. Only temporary, unshared boards are used.
import { chromium } from '@playwright/test';

const sizes = [
  [320, 568], [360, 640], [390, 844], [568, 320], [640, 360], [641, 360], [667, 375],
  [844, 390], [768, 1024], [1024, 768], [1159, 720], [1160, 720], [1440, 900],
];

async function probe() {
  const { app, board } = window.tafel;
  const tick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const problems = [];
  const bars = ['.rail'];
  function check(selector, label, obstacles = bars) {
    const el = document.querySelector(selector);
    const r = el?.getBoundingClientRect();
    if (!r?.width || !r.height) {
      problems.push(label + ' hidden');
      return;
    }
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
      problems.push(label + ' clipped');
    for (const other of obstacles) {
      const q = document.querySelector(other).getBoundingClientRect();
      if (q.left < r.right && r.left < q.right && q.top < r.bottom && r.top < q.bottom)
        problems.push(label + ' overlaps ' + other);
    }
    if (selector === '.ctx' && el.scrollWidth > el.clientWidth)
      problems.push(label + ' horizontal overflow ' + (el.scrollWidth - el.clientWidth));
  }
  check('.rail', 'rail', []);
  const rail = document.querySelector('.rail').getBoundingClientRect();
  const controls = [];
  for (const button of document.querySelectorAll('.rail button')) {
    const r = button.getBoundingClientRect();
    if (!r.width) continue;
    const label = button.getAttribute('aria-label');
    if (r.x < rail.x || r.right > rail.right || r.top < rail.top || r.bottom > rail.bottom) problems.push(label + ' clipped');
    for (const q of controls) {
      if (q.left < r.right && r.left < q.right && q.top < r.bottom && r.top < q.bottom) problems.push(label + ' overlaps another control');
    }
    controls.push(r);
  }
  check('.empty-hint', 'start');
  const x = innerWidth / 2 - 60, y = innerHeight / 2 - 40;
  app.setCam({ x: 0, y: 0, z: 1 });
  const ids = [];
  const objects = [
    { type: 'note', color: 'yellow', fontSize: 0, text: 'QA', align: 'left' },
    { type: 'shape', kind: 'rect', fill: 'blue', stroke: 'dark', strokeWidth: 1, fontSize: 18, text: '' },
    { type: 'text', text: 'Hi', color: 'dark', fontSize: 20, align: 'left' },
    { type: 'frame', title: 'QA', fill: 'white' },
    { type: 'line', style: 'elbow', width: 2, from: { x, y }, to: { x: x + 120, y: y + 80 },
      startCap: 'none', endCap: 'arrow', color: 'dark' },
  ];
  for (const obj of objects) {
    const id = board.create({ x, y, w: 120, h: 80, ...obj });
    ids.push(id);
    app.state.select([id]);
    await tick();
    check('.ctx', obj.type);
  }
  app.state.select(ids.slice(0, 2));
  await tick();
  check('.ctx', 'mixed selection');
  app.state.select([]);
  board.remove(ids);
  await tick();
  return problems;
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
let checked = 0;
try {
  for (const hasTouch of [true, false]) {
    const page = await browser.newPage({ hasTouch, isMobile: hasTouch, reducedMotion: 'reduce' });
    page.on('pageerror', error => {
      process.exitCode = 1;
      console.error(error);
    });
    await page.goto('http://127.0.0.1:4173/?sig=&local');
    await page.waitForFunction(() => window.tafel);
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction(([w, h]) => window.tafel.app.viewW === w && window.tafel.app.viewH === h, [width, height]);
        const problems = await page.evaluate(probe);
        checked++;
        if (problems.length) {
          process.exitCode = 1;
          console.error({ hasTouch, colorScheme, width, height, problems });
        }
      }
    }
    await page.close();
  }
  console.log(checked, 'layouts checked');
} finally {
  await browser.close();
}
