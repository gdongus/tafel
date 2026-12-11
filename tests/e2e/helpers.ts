import { expect, type Page } from '@playwright/test';

export interface Obj {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  [k: string]: unknown;
}

/** Öffnet tafel ohne Vermittlungsdienst; `local` = ohne Speicherung im Browser. */
export async function open(page: Page, opts: { local?: boolean; hash?: string } = {}): Promise<void> {
  const q = opts.local === false ? '?sig=' : '?sig=&local';
  await page.goto(`/${q}${opts.hash ?? ''}`);
  await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
}

export function objects(page: Page): Promise<Obj[]> {
  return page.evaluate(() => (window as unknown as { tafel: { board: { all(): Obj[] } } }).tafel.board.all());
}

/** Aufgelöste Punkte einer Linie (Start, ggf. Stützpunkte, Ende) in Weltkoordinaten. */
export function lineEnds(page: Page, id: string): Promise<{ a: { x: number; y: number }; b: { x: number; y: number } }> {
  return page.evaluate(lid => {
    const p = (window as unknown as { tafel: { linePoints(id: string): number[] } }).tafel.linePoints(lid);
    return { a: { x: p[0], y: p[1] }, b: { x: p[p.length - 2], y: p[p.length - 1] } };
  }, id);
}

export async function byType(page: Page, type: string): Promise<Obj[]> {
  return (await objects(page)).filter(o => o.type === type);
}

/** Bildschirmposition (im Fenster) eines Weltpunkts. */
export async function toScreen(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(([wx, wy]) => {
    const t = (window as unknown as { tafel: { app: { cam: { x: number; y: number; z: number } } } }).tafel;
    const c = t.app.cam;
    return { x: wx * c.z + c.x, y: wy * c.z + c.y };
  }, [x, y]);
}

export async function center(page: Page, o: Obj): Promise<{ x: number; y: number }> {
  return toScreen(page, o.x + o.w / 2, o.y + o.h / 2);
}

export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps = 8): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps });
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}

export async function createNote(page: Page, x: number, y: number, text: string): Promise<void> {
  const before = (await byType(page, 'note')).length;
  await page.mouse.dblclick(x, y);
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await byType(page, 'note')).length).toBe(before + 1);
}

export const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
