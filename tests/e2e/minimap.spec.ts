import { expect, test } from '@playwright/test';
import { open } from './helpers';

type Tafel = {
  board: { create(o: object): string; all(): unknown[] };
  app: {
    cam: { x: number; y: number; z: number };
    setCam(c: { x: number; y: number; z: number }): void;
    contentBounds(): unknown;
    theme: { rgba(name: string): { color: number; alpha: number } };
  };
  ctx: { run(id: string): void };
};

const setup = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const t = (window as unknown as { tafel: Tafel }).tafel;
    t.board.create({ type: 'frame', x: 0, y: 0, w: 800, h: 600, title: 'Rahmen', fill: 'white' });
    t.board.create({ type: 'note', x: 100, y: 100, w: 128, h: 128, color: 'yellow', text: 'Gelb', fontSize: 0, align: 'center' });
    t.board.create({ type: 'note', x: 650, y: 450, w: 128, h: 128, color: 'blue', text: 'Blau', fontSize: 0, align: 'center' });
  });

test.describe('Board_When_showing_the_minimap', () => {
  test('then_camera_movement_does_not_walk_all_objects', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: Tafel }).tafel;
      for (let i = 0; i < 60; i++) {
        t.board.create({
          type: 'note', x: (i % 10) * 400, y: Math.floor(i / 10) * 400, w: 176, h: 176,
          color: 'yellow', text: '', fontSize: 0, align: 'center',
        });
      }
      // Ansicht ganz im Inhalt: der Kartenausschnitt bleibt beim Schwenken gleich.
      t.app.setCam({ x: 0, y: 0, z: 1 });
    });
    const count = await page.evaluate(() => {
      const t = (window as unknown as { tafel: Tafel }).tafel;
      const w = window as unknown as { __mmBounds: number };
      w.__mmBounds = 0;
      const orig = t.app.contentBounds.bind(t.app);
      t.app.contentBounds = () => {
        w.__mmBounds++;
        return orig();
      };
      t.ctx.run('view.minimap');
      return true;
    });
    expect(count).toBe(true);
    await expect(page.locator('.minimap canvas')).toBeVisible();
    // Ersten Durchlauf abwarten, dann den Zähler auf null setzen.
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      (window as unknown as { __mmBounds: number }).__mmBounds = 0;
    });
    // Schwenken und zoomen, ohne den Kartenausschnitt (Inhalt ∪ Ansicht) zu ändern.
    await page.evaluate(async () => {
      const t = (window as unknown as { tafel: Tafel }).tafel;
      const next = () => new Promise<void>(r => requestAnimationFrame(() => r()));
      for (const cam of [
        { x: -300, y: 0, z: 1 },
        { x: -600, y: -300, z: 1 },
        { x: -600, y: -300, z: 1.5 },
        { x: -300, y: -150, z: 1.2 },
      ]) {
        t.app.setCam(cam);
        await next();
        await next();
      }
    });
    await page.waitForTimeout(200);
    const walked = await page.evaluate(() => (window as unknown as { __mmBounds: number }).__mmBounds);
    expect(walked).toBe(0);
  });

  test('then_the_minimap_shows_the_objects_and_the_view_frame', async ({ page }) => {
    await open(page);
    await setup(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: Tafel }).tafel;
      // Ansicht (0,0,640,400) liegt im Inhalt (0,0,800,600): Maßstab 184/800 bzw. 124/600.
      t.app.setCam({ x: 0, y: 0, z: 2 });
      t.ctx.run('view.minimap');
    });
    await expect(page.locator('.minimap canvas')).toBeVisible();
    const pixels = () =>
      page.evaluate(() => {
        const t = (window as unknown as { tafel: Tafel }).tafel;
        const canvas = document.querySelector<HTMLCanvasElement>('.minimap canvas')!;
        const g = canvas.getContext('2d')!;
        const at = (x: number, y: number) => [...g.getImageData(x, y, 1, 1).data];
        const rgb = (name: string) => {
          const { color } = t.app.theme.rgba(name);
          return [(color >> 16) & 255, (color >> 8) & 255, color & 255];
        };
        // Blaue Notiz (650,450) liegt außerhalb der Ansicht: reine Notizfarbe.
        // Rahmenfläche bei (100,550) außerhalb der Ansicht: reine Oberflächenfarbe.
        return {
          blue: at(155, 104),
          wantBlue: rgb('--note-blue'),
          surface: at(38, 121),
          wantSurface: rgb('--surface'),
          corner: at(2, 2),
        };
      });
    await expect.poll(async () => (await pixels()).blue.slice(0, 3)).toEqual((await pixels()).wantBlue);
    const p = await pixels();
    expect(p.blue[3]).toBe(255);
    expect(p.surface.slice(0, 3)).toEqual(p.wantSurface);
    expect(p.surface[3]).toBe(255);
    expect(p.corner).toEqual([0, 0, 0, 0]);

    // Nach dem Themewechsel muss das Bild neu entstehen (kein alter Stand aus dem Cache).
    await page.evaluate(() => {
      (window as unknown as { tafel: Tafel }).tafel.ctx.run('view.theme.dark');
    });
    await expect
      .poll(async () => (await pixels()).blue.slice(0, 3))
      .toEqual((await pixels()).wantBlue);
  });
});
