import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { byType, open } from './helpers';
import { buildGif, fullFrame } from '../gif-fixture';

const LANG = 'Eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn zwanzig';

async function setCam(page: Page, z = 1, x = 0, y = 0): Promise<void> {
  await page.evaluate(([z, x, y]) => {
    const t = (window as unknown as { tafel: { app: { setCam(c: object): void }; renderer: { renderNow(): void } } }).tafel;
    t.app.setCam({ x, y, z });
    t.renderer.renderNow();
  }, [z, x, y] as const);
  await page.waitForTimeout(80);
}

async function createObj(page: Page, obj: Record<string, unknown>): Promise<string> {
  return page.evaluate(o => (window as unknown as { tafel: { board: { create(x: object): string } } }).tafel.board.create(o), obj);
}

async function updateObj(page: Page, id: string, patch: Record<string, unknown>): Promise<void> {
  await page.evaluate(([id, patch]) => {
    const t = (window as unknown as { tafel: { board: { update(i: string, p: object): void }; renderer: { renderNow(): void } } }).tafel;
    t.board.update(id, patch);
    t.renderer.renderNow();
  }, [id, patch] as const);
  await page.waitForTimeout(80);
}

/** Sichtbarkeit und Größe des Overflow-Hinweises (null = kein Hinweis im Knoten). */
async function hintOf(page: Page, id: string): Promise<{ visible: boolean; width: number; height: number } | null> {
  return page.evaluate(nid => {
    const r = (window as unknown as { tafel: { renderer: any } }).tafel.renderer;
    const n = r.nodes.get(nid);
    if (!n) return null;
    let found: any = null;
    const walk = (c: any): void => { for (const ch of c.children ?? []) { if (ch.label === 'overflow-hint') found = ch; walk(ch); } };
    walk(n.c);
    if (!found) return null;
    const b = found.getBounds();
    return { visible: found.visible && n.c.visible, width: b.width, height: b.height };
  }, id);
}

/** Einzelpixel der Bildschirmaufnahme (CSS-Pixel). */
async function pixelAt(page: Page, x: number, y: number): Promise<number[]> {
  const shot = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  return page.evaluate(async b64 => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    return [...g.getImageData(0, 0, 1, 1).data];
  }, shot.toString('base64'));
}

async function pasteBytes(page: Page, bytes: Uint8Array, type = 'image/gif', name = 'a.gif'): Promise<void> {
  await page.evaluate(async ([b64, type, name]) => {
    const bin = atob(b64);
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(bin, c => c.charCodeAt(0))], name, { type }));
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, [Buffer.from(bytes).toString('base64'), type, name] as const);
}

const animatedGif = (delayCs = 10) => buildGif({
  width: 16, height: 12,
  palette: [[0, 0, 0], [255, 0, 0], [0, 200, 0], [0, 0, 255]],
  frames: [fullFrame(16, 12, 1, { delayCs }), fullFrame(16, 12, 2, { delayCs })],
});

async function placeImage(page: Page, x: number, y: number, w: number, h: number): Promise<string> {
  const [img] = await byType(page, 'image');
  await updateObj(page, img.id, { x, y, w, h });
  return img.id;
}

test.describe('TextOverflow_When_text_is_cut_off', () => {
  test('then_a_note_with_fixed_font_shows_a_hint_at_the_bottom_center', async ({ page }) => {
    await open(page);
    await setCam(page);
    const id = await createObj(page, { type: 'note', x: 200, y: 150, w: 180, h: 110, color: 'yellow', text: LANG, fontSize: 16, align: 'left' });
    await expect.poll(() => hintOf(page, id)).toMatchObject({ visible: true });
    const hint = await hintOf(page, id);
    expect(hint!.width).toBeGreaterThan(24);
    expect(hint!.width).toBeLessThan(32);
    expect(hint!.height).toBeGreaterThan(11);
    expect(hint!.height).toBeLessThan(17);
    // Mittlerer Punkt der Pille (Welt 290, 249) ist dunkel wie der Notiztext.
    const [r, g, b] = await pixelAt(page, 290, 249);
    expect(Math.max(r, g, b)).toBeLessThan(90);
  });

  test('then_the_hint_disappears_when_the_note_grows_the_text_shrinks_or_the_font_is_reduced', async ({ page }) => {
    await open(page);
    await setCam(page);
    const id = await createObj(page, { type: 'note', x: 200, y: 150, w: 180, h: 110, color: 'yellow', text: LANG, fontSize: 16, align: 'left' });
    await expect.poll(() => hintOf(page, id)).toMatchObject({ visible: true });
    await updateObj(page, id, { h: 240 });
    await expect.poll(() => hintOf(page, id)).toBeNull();
    await updateObj(page, id, { h: 110 });
    await expect.poll(() => hintOf(page, id)).toMatchObject({ visible: true });
    await updateObj(page, id, { text: 'Kurz' });
    await expect.poll(() => hintOf(page, id)).toBeNull();
    await updateObj(page, id, { text: LANG, fontSize: 8 });
    expect(await hintOf(page, id)).toBeNull();
  });

  test('then_the_hint_is_hidden_while_the_text_is_edited', async ({ page }) => {
    await open(page);
    await setCam(page);
    const id = await createObj(page, { type: 'note', x: 200, y: 150, w: 180, h: 110, color: 'yellow', text: LANG, fontSize: 16, align: 'left' });
    await expect.poll(() => hintOf(page, id)).toMatchObject({ visible: true });
    await page.evaluate(nid => (window as unknown as { tafel: { app: { startEdit(i: string): void } } }).tafel.app.startEdit(nid), id);
    await expect.poll(() => hintOf(page, id)).toMatchObject({ visible: false });
    await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(() => (window as unknown as { tafel: { app: { editingId: string | null } } }).tafel.app.editingId)).toBeNull();
    await expect.poll(() => hintOf(page, id)).toMatchObject({ visible: true });
  });

  test('then_a_shape_shows_the_hint_and_automatic_size_only_below_its_minimum', async ({ page }) => {
    await open(page);
    await setCam(page);
    const shape = await createObj(page, { type: 'shape', x: 200, y: 150, w: 180, h: 100, kind: 'rect', fill: 'pink', stroke: 'dark', strokeWidth: 1, text: LANG, fontSize: 16 });
    await expect.poll(() => hintOf(page, shape)).toMatchObject({ visible: true });
    const auto = await createObj(page, { type: 'note', x: 420, y: 150, w: 180, h: 110, color: 'yellow', text: LANG, fontSize: 0, align: 'center' });
    await page.waitForTimeout(150);
    expect(await hintOf(page, auto)).toBeNull();
    const tiny = await createObj(page, { type: 'note', x: 420, y: 300, w: 90, h: 60, color: 'yellow', text: Array(80).fill('aaaa').join(' '), fontSize: 0, align: 'left' });
    await expect.poll(() => hintOf(page, tiny)).toMatchObject({ visible: true });
  });

  test('then_free_text_and_connector_labels_have_no_hint', async ({ page }) => {
    await open(page);
    await setCam(page);
    const text = await createObj(page, { type: 'text', x: 200, y: 150, w: 180, h: 30, text: LANG, fontSize: 16, bold: false, color: 'dark', align: 'left' });
    const a = await createObj(page, { type: 'note', x: 420, y: 150, w: 120, h: 90, color: 'yellow', text: 'A', fontSize: 16, align: 'center' });
    const b = await createObj(page, { type: 'note', x: 600, y: 150, w: 120, h: 90, color: 'yellow', text: 'B', fontSize: 16, align: 'center' });
    const line = await createObj(page, { type: 'line', x: 0, y: 0, w: 10, h: 10, from: { id: a, x: 540, y: 195, ax: 1, ay: 0.5 }, to: { id: b, x: 600, y: 195, ax: 0, ay: 0.5 }, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, label: LANG });
    await page.waitForTimeout(250);
    expect(await hintOf(page, text)).toBeNull();
    expect(await hintOf(page, line)).toBeNull();
  });

  test('then_the_hint_also_appears_on_a_second_page_of_a_shared_board', async ({ context }) => {
    const hash = '#b=mediahinttest1&k=secretkeyhint1';
    const a = await context.newPage();
    const b = await context.newPage();
    await open(a, { hash });
    await open(b, { hash });
    await setCam(a);
    const id = await createObj(a, { type: 'note', x: 200, y: 150, w: 180, h: 110, color: 'yellow', text: LANG, fontSize: 16, align: 'left' });
    await expect.poll(async () => (await byType(b, 'note')).length, { timeout: 10_000 }).toBe(1);
    await setCam(b);
    await expect.poll(() => hintOf(b, id), { timeout: 10_000 }).toMatchObject({ visible: true });
    await updateObj(a, id, { h: 240 });
    await expect.poll(() => hintOf(b, id), { timeout: 10_000 }).toBeNull();
  });

  test('then_png_export_does_not_contain_the_hint', async ({ page }) => {
    await open(page);
    await setCam(page);
    const id = await createObj(page, { type: 'note', x: 200, y: 150, w: 180, h: 110, color: 'yellow', text: LANG, fontSize: 16, align: 'left' });
    await expect.poll(() => hintOf(page, id)).toMatchObject({ visible: true });
    const seen = await page.evaluate(nid => {
      const r = (window as unknown as { tafel: { renderer: any } }).tafel.renderer;
      const n = r.nodes.get(nid);
      let hint: any = null;
      const walk = (c: any): void => { for (const ch of c.children ?? []) { if (ch.label === 'overflow-hint') hint = ch; walk(ch); } };
      walk(n.c);
      const extract = r.app.renderer.extract;
      const orig = extract.canvas.bind(extract);
      let during: boolean | null = null;
      extract.canvas = (opts: unknown) => { during = hint.visible; return orig(opts); };
      const canvas = r.exportCanvas({ x: 170, y: 120, w: 240, h: 180 }, 1, null, null);
      extract.canvas = orig;
      return { during, w: canvas.width, h: canvas.height, after: hint.visible };
    }, id);
    expect(seen.during).toBe(false);
    expect(seen.w).toBeGreaterThan(0);
    expect(seen.after).toBe(true);
  });
});

test.describe('AnimatedGif_When_inserting_a_gif', () => {
  test('then_a_small_animated_gif_is_stored_originally_and_plays', async ({ page }) => {
    await open(page);
    await pasteBytes(page, animatedGif());
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(1);
    expect((await byType(page, 'image'))[0].src).toMatch(/^data:image\/gif;base64,/);
    await placeImage(page, 200, 150, 160, 120);
    await setCam(page);
    const colours: string[] = [];
    const deadline = Date.now() + 2500;
    while (Date.now() < deadline && new Set(colours).size < 2) {
      const [r, g, b] = await pixelAt(page, 280, 210);
      colours.push(r > 150 && g < 80 ? 'red' : g > 120 ? 'green' : `other:${r},${g},${b}`);
      await page.waitForTimeout(70);
    }
    expect(new Set(colours)).toEqual(new Set(['red', 'green']));
  });

  test('then_a_single_frame_gif_becomes_a_still_picture', async ({ page }) => {
    await open(page);
    const bytes = buildGif({ width: 8, height: 8, palette: [[0, 0, 0], [255, 0, 0]], frames: [fullFrame(8, 8, 1)] });
    await pasteBytes(page, bytes);
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(1);
    expect((await byType(page, 'image'))[0].src).toMatch(/^data:image\/webp/);
  });

  test('then_a_patterned_gif_survives_the_browser_still_conversion', async ({ page }) => {
    await open(page);
    // Deterministisches 4x4-Blockmuster, das die LZW-Codegrößen mehrmals wachsen lässt;
    // der Browser dekodiert die Datei hier als Standbild (unabhängig vom eigenen Decoder).
    let seed = 42;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16;
    const palette: Array<[number, number, number]> = Array.from({ length: 8 }, (_, i): [number, number, number] => [i * 36, 255 - i * 30, i * 20]);
    const blocks = Array.from({ length: 12 * 8 }, () => rnd() % 8);
    const indices = Array.from({ length: 48 * 32 }, (_, i) => blocks[Math.floor(i / 48 / 4) * 12 + Math.floor(i % 48 / 4)]);
    const bytes = buildGif({ width: 48, height: 32, palette, frames: [{ x: 0, y: 0, w: 48, h: 32, indices }] });
    await pasteBytes(page, bytes);
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(1);
    await placeImage(page, 200, 150, 480, 320);
    await setCam(page);
    for (const [bx, by] of [[0, 0], [11, 0], [0, 7], [11, 7], [5, 3]] as const) {
      const [r, g, b] = await pixelAt(page, 200 + (bx * 4 + 2) * 10 + 5, 150 + (by * 4 + 2) * 10 + 5);
      const exp = palette[blocks[by * 12 + bx]];
      // WebP ist verlustbehaftet: Toleranz statt Gleichheit, aber die nächste Palettenfarbe muss stimmen.
      expect(Math.abs(r - exp[0])).toBeLessThanOrEqual(20);
      expect(Math.abs(g - exp[1])).toBeLessThanOrEqual(20);
      expect(Math.abs(b - exp[2])).toBeLessThanOrEqual(20);
      const nearest = palette.reduce((best, c, i) => {
        const d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;
        return d < best.d ? { i, d } : best;
      }, { i: -1, d: Infinity }).i;
      expect(nearest).toBe(blocks[by * 12 + bx]);
    }
  });

  test('then_an_oversized_animated_gif_becomes_a_still_with_a_toast', async ({ page }) => {
    await open(page);
    const bytes = buildGif({
      width: 8, height: 8,
      palette: [[0, 0, 0], [255, 0, 0], [0, 200, 0]],
      frames: [fullFrame(8, 8, 1), fullFrame(8, 8, 2)],
      comment: new Uint8Array(2 * 1024 * 1024),
    });
    await pasteBytes(page, bytes);
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(1);
    expect((await byType(page, 'image'))[0].src).toMatch(/^data:image\/webp/);
    await expect(page.locator('.toast', { hasText: 'GIF ist zu groß' })).toBeVisible();
  });

  test('then_reduced_motion_shows_only_the_first_frame', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await pasteBytes(page, animatedGif());
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(1);
    await placeImage(page, 200, 150, 160, 120);
    await setCam(page);
    const first = await pixelAt(page, 280, 210);
    await page.waitForTimeout(450);
    const second = await pixelAt(page, 280, 210);
    expect(first[0]).toBeGreaterThan(150);
    expect(second).toEqual(first);
  });

  test('then_nothing_is_requested_while_the_gif_is_offscreen_or_tiny', async ({ page }) => {
    await open(page);
    await pasteBytes(page, animatedGif());
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(1);
    await placeImage(page, 200, 150, 160, 120);
    await setCam(page);
    const frames = () => page.evaluate(() => (window as unknown as { tafel: { renderer: { stats: { frames: number } } } }).tafel.renderer.stats.frames);
    await setCam(page, 1, -5000, 0);
    await page.waitForTimeout(150);
    const off1 = await frames();
    await page.waitForTimeout(450);
    expect(await frames()).toBe(off1);
    await setCam(page, 1, 0, 0);
    await expect.poll(async () => (await pixelAt(page, 280, 210))[1]).toBeGreaterThan(120);
    await setCam(page, 0.05, 500, 300);
    await page.waitForTimeout(150);
    const tiny1 = await frames();
    await page.waitForTimeout(450);
    expect(await frames()).toBe(tiny1);
  });

  test('then_copy_paste_duplicates_share_the_animation_and_undo_restores_it', async ({ page }) => {
    await open(page);
    await pasteBytes(page, animatedGif());
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(1);
    const id = await placeImage(page, 200, 150, 160, 120);
    await setCam(page);
    await page.evaluate(nid => (window as unknown as { tafel: { app: { state: { select(ids: string[]): void } } } }).tafel.app.state.select([nid]), id);
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(2);
    const imgs = await byType(page, 'image');
    expect(imgs.every(i => String(i.src).startsWith('data:image/gif;base64,'))).toBe(true);
    const second = imgs.find(i => i.id !== id)!;
    await updateObj(page, second.id, { x: 420, y: 150, w: 160, h: 120 });
    await setCam(page);
    const seen = new Set<string>();
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline && seen.size < 2) {
      const [r, g] = await pixelAt(page, 500, 210);
      seen.add(r > 150 ? 'red' : g > 120 ? 'green' : 'other');
      await page.waitForTimeout(70);
    }
    expect(seen).toEqual(new Set(['red', 'green']));
    // Löschen gibt Canvas/Textur/Timer frei, Rückgängig bringt alles zurück.
    const probe = () => page.evaluate(nid => {
      const r = (window as unknown as { tafel: { renderer: any } }).tafel.renderer;
      return { slot: r.gifSlots.has(nid), channels: r.gifChannels.size };
    }, second.id);
    await page.evaluate(nid => (window as unknown as { tafel: { board: { remove(ids: string[]): void } } }).tafel.board.remove([nid]), second.id);
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(1);
    expect(await probe()).toEqual({ slot: false, channels: 1 });
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(2);
    await expect.poll(async () => (await probe()).slot).toBe(true);
  });

  test('then_a_broken_gif_never_throws', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await open(page);
    await setCam(page);
    const bytes = animatedGif().slice(0, -6);
    const b64 = Buffer.from(bytes).toString('base64');
    const id = await page.evaluate(b => (window as unknown as { tafel: { board: { create(o: object): string } } }).tafel.board.create({ type: 'image', x: 200, y: 150, w: 160, h: 120, src: `data:image/gif;base64,${b}` }), b64);
    expect(id).toBeTruthy();
    await page.waitForTimeout(600);
    await createObj(page, { type: 'note', x: 420, y: 150, w: 120, h: 90, color: 'yellow', text: 'OK', fontSize: 16, align: 'center' });
    expect(await byType(page, 'note')).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test('then_png_and_pdf_export_work_with_an_animated_gif', async ({ page }) => {
    await open(page);
    await pasteBytes(page, animatedGif());
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(1);
    await placeImage(page, 200, 150, 160, 120);
    await setCam(page);
    const exportAs = async (format: string) => {
      await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.export'));
      await page.locator('.dialog.export [data-format] button', { hasText: format }).click();
      const dl = page.waitForEvent('download');
      await page.locator('.dialog.export [data-go]').click();
      return dl;
    };
    const png = readFileSync((await (await exportAs('PNG')).path())!);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    const pdf = readFileSync((await (await exportAs('PDF')).path())!);
    expect(pdf.toString('latin1').startsWith('%PDF-')).toBe(true);
    expect(pdf.length).toBeGreaterThan(1000);
  });
});
