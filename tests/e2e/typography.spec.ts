import { expect, test, type Page } from '@playwright/test';
import { center, open, type Obj } from './helpers';

// Variante G: Nur Notizen und Formen in "Tafel Roboto" 350 mit -0.4px Laufweite (Board-Einheiten).
const canvasStyle = (page: Page, id: string) => page.evaluate(objId => {
  const style = (window as any).tafel.renderer.nodes.get(objId)?.text?.style;
  return style ? { fontFamily: String(style.fontFamily), fontWeight: String(style.fontWeight), letterSpacing: style.letterSpacing as number } : null;
}, id);

const editorStyle = (page: Page) => page.evaluate(() => {
  const s = document.querySelector<HTMLElement>('.text-editor')!.style;
  return { fontFamily: s.fontFamily, fontWeight: s.fontWeight, letterSpacing: s.letterSpacing, transform: s.transform };
});

async function place(page: Page, o: Record<string, unknown>): Promise<Obj> {
  return page.evaluate(obj => {
    const t = (window as any).tafel;
    const id = t.board.create({ ...obj, x: 420 - t.app.cam.x, y: 280 - t.app.cam.y });
    t.renderer.renderNow();
    return t.board.get(id);
  }, o);
}

test.describe('TypographyG_When_editing_notes_and_shapes', () => {
  test('then_Tafel_Roboto_350_is_loaded_and_font_note_prefers_it', async ({ page }) => {
    await open(page);
    await expect.poll(() => page.evaluate(() => document.fonts.check('350 16px "Tafel Roboto"'))).toBe(true);
    const noteVar = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-note'));
    expect(noteVar).toContain('Tafel Roboto');
    expect(noteVar).toContain('sans-serif');
  });

  test('then_a_note_uses_350_and_minus_0_4_in_editor_canvas_layout_and_zoom', async ({ page }) => {
    await open(page);
    // Notizbreite so knapp, dass der Text nur mit Laufweite (n-1)·(-0.4) in eine Zeile passt.
    const note = await page.evaluate(() => {
      const t = (window as any).tafel;
      const text = 'Typografie Typografie Typografie';
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = `350 16px ${getComputedStyle(document.documentElement).getPropertyValue('--font-note').trim()}`;
      const fit = ctx.measureText(text).width - 0.4 * (text.length - 1);
      const id = t.board.create({ type: 'note', x: 420 - t.app.cam.x, y: 280 - t.app.cam.y, w: Math.ceil(fit) + 28, h: 80, color: 'yellow', text, fontSize: 16, align: 'left' });
      t.renderer.renderNow();
      return t.board.get(id);
    });
    await expect.poll(async () => page.evaluate(objId => (window as any).tafel.renderer.nodes.get(objId)?.text?.text, note.id)).toBe(note.text);
    await expect.poll(() => canvasStyle(page, note.id)).toMatchObject({ fontWeight: '350', letterSpacing: -0.4 });
    expect((await canvasStyle(page, note.id))?.fontFamily).toContain('Tafel Roboto');

    const c = await center(page, note);
    await page.mouse.dblclick(c.x, c.y);
    await expect.poll(() => page.locator('.text-editor').textContent()).toBe(note.text);
    await expect.poll(() => editorStyle(page)).toMatchObject({ fontWeight: '350', letterSpacing: '-0.4px' });
    expect((await editorStyle(page)).fontFamily).toContain('Tafel Roboto');

    // Zoom: Editor skaliert als Ganzes (Board-Einheiten bleiben -0.4px), Canvas-Stil unverändert.
    await page.evaluate(([wx, wy]) => {
      const t = (window as any).tafel;
      t.app.setCam({ x: 640 - 2 * wx, y: 400 - 2 * wy, z: 2 });
      t.renderer.renderNow();
    }, [note.x + note.w / 2, note.y + note.h / 2] as const);
    await expect.poll(() => editorStyle(page)).toMatchObject({ fontWeight: '350', letterSpacing: '-0.4px', transform: 'scale(2)' });
    await expect.poll(() => canvasStyle(page, note.id)).toMatchObject({ fontWeight: '350', letterSpacing: -0.4 });
    await page.keyboard.press('Escape');
  });

  test('then_a_shape_uses_350_and_minus_0_4_in_editor_and_canvas', async ({ page }) => {
    await open(page);
    const shape = await place(page, { type: 'shape', kind: 'rect', w: 220, h: 120, fill: 'white', stroke: 'dark', strokeWidth: 2, text: 'Form Typo', fontSize: 16 });
    await expect.poll(() => canvasStyle(page, shape.id)).toMatchObject({ fontWeight: '350', letterSpacing: -0.4 });
    expect((await canvasStyle(page, shape.id))?.fontFamily).toContain('Tafel Roboto');

    const c = await center(page, shape);
    await page.mouse.dblclick(c.x, c.y);
    await expect.poll(() => page.locator('.text-editor').textContent()).toBe('Form Typo');
    await expect.poll(() => editorStyle(page)).toMatchObject({ fontWeight: '350', letterSpacing: '-0.4px' });
    expect((await editorStyle(page)).fontFamily).toContain('Tafel Roboto');
    await page.keyboard.press('Escape');
  });

  test('then_plain_text_after_a_note_keeps_its_typography_without_leak', async ({ page }) => {
    await open(page);
    const note = await place(page, { type: 'note', w: 200, h: 120, color: 'yellow', text: 'Notiz', fontSize: 16, align: 'left' });
    const nc = await center(page, note);
    await page.mouse.dblclick(nc.x, nc.y);
    await expect.poll(() => editorStyle(page).then(s => s.letterSpacing)).toBe('-0.4px');
    await page.keyboard.press('Escape');

    const text = await place(page, { type: 'text', w: 240, h: 32, text: 'Normaler Text', fontSize: 16, bold: false, color: 'dark', align: 'left' });
    await expect.poll(() => canvasStyle(page, text.id)).toMatchObject({ fontWeight: '400', letterSpacing: 0 });
    expect((await canvasStyle(page, text.id))?.fontFamily).not.toContain('Tafel Roboto');

    const c = await center(page, text);
    await page.mouse.dblclick(c.x, c.y);
    await expect.poll(() => page.locator('.text-editor').textContent()).toBe('Normaler Text');
    await expect.poll(() => editorStyle(page)).toMatchObject({ fontWeight: '400', letterSpacing: 'normal' });
    expect((await editorStyle(page)).fontFamily).not.toContain('Tafel Roboto');
    await page.keyboard.press('Escape');
  });
});
