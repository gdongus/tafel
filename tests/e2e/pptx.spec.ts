import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { byType, open } from './helpers';

/** Reads a stored ZIP (the PPTX writer stores entries uncompressed). */
function unzip(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let off = 0;
  while (buf.readUInt32LE(off) === 0x04034b50) {
    const nameLen = buf.readUInt16LE(off + 26);
    const extraLen = buf.readUInt16LE(off + 28);
    const size = buf.readUInt32LE(off + 18);
    const name = buf.toString('utf8', off + 30, off + 30 + nameLen);
    out.set(name, buf.subarray(off + 30 + nameLen + extraLen, off + 30 + nameLen + extraLen + size));
    off += 30 + nameLen + extraLen + size;
  }
  return out;
}

async function exportPptx(page: import('@playwright/test').Page, opts: { scope?: string; ratio?: string; vector?: boolean; adapt?: boolean } = {}) {
  await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.export'));
  await page.locator('.dialog.export [data-format] button', { hasText: 'PPTX' }).click();
  if (opts.scope) await page.locator('.dialog.export [data-scope] button', { hasText: opts.scope }).click();
  if (opts.ratio) await page.locator('.dialog.export [data-ratio] button', { hasText: opts.ratio }).click();
  if (opts.vector) await page.locator('[data-mode] button', { hasText: 'Vektorgrafik' }).click();
  if (opts.adapt) await page.getByLabel('Layout an Folie anpassen').check({ timeout: 3000 });
  const dl = page.waitForEvent('download');
  await page.locator('.dialog.export [data-go]').click();
  const path = (await (await dl).path())!;
  const xml = [...unzip(readFileSync(path))].filter(([n]) => /\.(xml|rels|svg)$/.test(n)).map(([, b]) => b.toString());
  expect(await page.evaluate(parts => parts.every(part => {
    const doc = new DOMParser().parseFromString(part, 'application/xml');
    return !doc.querySelector('parsererror') && !doc.querySelector('cubicBezTo > pt > pt');
  }), xml)).toBe(true);
  return { entries: unzip(readFileSync(path)), suggested: (await dl).suggestedFilename() };
}

const slideNames = (entries: Map<string, Buffer>) => [...entries.keys()].filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort();
const slideText = (entries: Map<string, Buffer>, n: number) => entries.get(`ppt/slides/slide${n}.xml`)!.toString('utf8');
const pngSize = (bytes: Buffer) => ({ w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) });
const expectRelativeClose = (actual: number, expected: number, tolerance = 1e-6) => {
  expect(Math.abs(actual - expected) / Math.max(1, Math.abs(expected))).toBeLessThan(tolerance);
};

test.describe('Pptx_When_exporting_a_template', () => {
  test('then_each_frame_becomes_a_slide_with_svg_and_png_fallback', async ({ page }) => {
    await open(page);
    await page.locator('.empty-hint .templates button').first().click();
    const frames = (await byType(page, 'frame')).length;
    expect(frames).toBeGreaterThan(0);
    const { entries, suggested } = await exportPptx(page, { scope: 'Frames als Folien', vector: true });
    expect(suggested).toMatch(/\.pptx$/);
    expect(slideNames(entries)).toHaveLength(frames);
    const pres = entries.get('ppt/presentation.xml')!.toString('utf8');
    expect(pres).toContain('cx="12192000" cy="6858000"');
    const s1 = slideText(entries, 1);
    expect(s1).toContain('asvg:svgBlip');
    expect(s1).not.toContain('<a:t>');
    const png = entries.get('ppt/media/slide1.png')!;
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(entries.get('ppt/media/slide1.svg')!.toString('utf8')).toContain('<svg');
  });
});

test.describe('Pptx_When_exporting_frames', () => {
  test('then_slides_follow_reading_order_and_stay_isolated', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      const mk = (y: number, title: string, text: string) => {
        t.board.create({ type: 'frame', x: 0, y, w: 400, h: 300, title, fill: 'white' });
        t.board.create({ type: 'note', x: 50, y: y + 50, w: 200, h: 160, color: 'yellow', text, fontSize: 16, align: 'center' });
      };
      t.board.create({ type: 'note', x: 399, y: 80, w: 200, h: 160, color: 'pink', text: 'Outside', fontSize: 16, align: 'center' });
      mk(600, 'AlphaFrame', 'AlphaInhalt');
      mk(0, 'BetaFrame', 'BetaInhalt');
    });
    const { entries } = await exportPptx(page, { scope: 'Frames als Folien' });
    expect(slideNames(entries)).toHaveLength(2);
    expect(slideText(entries, 1)).not.toContain('Outside');
    expect(slideText(entries, 1)).toContain('BetaInhalt');
    expect(slideText(entries, 1)).toContain('BetaFrame');
    expect(slideText(entries, 1)).not.toContain('AlphaInhalt');
    expect(slideText(entries, 2)).toContain('AlphaInhalt');
    expect(slideText(entries, 2)).not.toContain('BetaInhalt');
  });

  test('then_overhanging_notes_and_their_connectors_are_on_the_slide', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      const note = (x: number, y: number, text: string) => t.board.create({ type: 'note', x, y, w: 120, h: 120, color: 'yellow', text, fontSize: 16, align: 'center' });
      t.board.create({ type: 'frame', x: 0, y: 0, w: 400, h: 300, title: 'Erster', fill: 'white' });
      t.board.create({ type: 'frame', x: 460, y: 0, w: 400, h: 300, title: 'Zweiter', fill: 'white' });
      const inside = note(40, 60, 'Innen'), over = note(330, 60, 'Ueberstehend');
      const other = note(600, 60, 'Nebenan');
      const line = (from: string, to: string, label: string) => t.board.create({ type: 'line', from: { id: from, x: 0, y: 0, ax: .5, ay: .5 }, to: { id: to, x: 0, y: 0, ax: .5, ay: .5 }, x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, label });
      line(inside, over, 'dabei');
      line(over, other, 'dazwischen');
    });
    const { entries } = await exportPptx(page, { scope: 'Frames als Folien' });
    for (const text of ['Innen', 'Ueberstehend', 'dabei']) expect(slideText(entries, 1)).toContain(text);
    for (const text of ['Nebenan', 'dazwischen']) expect(slideText(entries, 1)).not.toContain(text);
    expect(slideText(entries, 2)).toContain('Nebenan');
    expect(slideText(entries, 2)).not.toContain('Ueberstehend');
    // The picture export cuts them at the frame edge like the PDF does.
    const vector = await exportPptx(page, { scope: 'Frames als Folien', vector: true });
    const svg = vector.entries.get('ppt/media/slide1.svg')!.toString('utf8');
    expect(svg).toContain('Ueberstehend');
    expect(svg).toContain('clip');
  });

  test('then_editable_and_vector_exports_use_the_same_proportional_fit', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      t.board.create({ type: 'frame', x: 100, y: 200, w: 400, h: 300, title: 'RatioFrame', fill: 'white' });
      t.board.create({ type: 'note', x: 140, y: 250, w: 180, h: 130, color: 'yellow', text: 'ScaledNote', fontSize: 16, align: 'center' });
      t.board.create({ type: 'shape', kind: 'ellipse', x: 350, y: 260, w: 100, h: 80, fill: 'white', stroke: 'dark', strokeWidth: 2, text: 'Shape', fontSize: 16 });
      t.board.create({ type: 'line', from: { x: 130, y: 450 }, to: { x: 460, y: 450 }, x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2 });
      t.board.create({ type: 'pen', x: 140, y: 410, w: 100, h: 50, points: [0, 25, 50, 0, 100, 25], color: 'blue', width: 3, highlighter: false });
      t.board.create({ type: 'text', x: 350, y: 380, w: 120, h: 30, text: 'Text', fontSize: 18, bold: false, color: 'dark', align: 'left' });
      t.board.create({ type: 'stamp', x: 450, y: 400, w: 32, h: 32, emoji: 'A' });
    });
    const editable = await exportPptx(page, { scope: 'Frames als Folien' });
    const vector = await exportPptx(page, { scope: 'Frames als Folien', vector: true });
    const editableXml = slideText(editable.entries, 1);
    const vectorXml = slideText(vector.entries, 1);
    const frame = editableXml.match(/<a:xfrm><a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/><\/a:xfrm><a:prstGeom prst="roundRect"/)!;
    const pic = vectorXml.match(/<p:pic>[\s\S]*?<a:xfrm><a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/)!;
    const viewBox = vector.entries.get('ppt/media/slide1.svg')!.toString('utf8').match(/viewBox="([^"]+)"/)![1].split(' ').map(Number);
    const png = pngSize(vector.entries.get('ppt/media/slide1.png')!);
    const scaleX = Number(frame[3]) / 400;
    const scaleY = Number(frame[4]) / 300;
    expectRelativeClose(scaleX, scaleY);
    expectRelativeClose(Number(pic[1]), Number(frame[1]));
    expectRelativeClose(Number(pic[3]), Number(frame[3]));
    expectRelativeClose(Number(pic[3]) / viewBox[2], scaleY);
    expectRelativeClose(Number(pic[4]) / viewBox[3], scaleY);
    expectRelativeClose(viewBox[2] / viewBox[3], Number(pic[3]) / Number(pic[4]));
    expectRelativeClose(png.w / png.h, Number(pic[3]) / Number(pic[4]), 1e-3);
  });
});

test.describe('Pptx_When_exporting_a_selection', () => {
  test('then_only_selected_objects_and_their_media_are_embedded', async ({ page }) => {
    await open(page);
    const ids = await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      const note = t.board.create({ type: 'note', x: 0, y: 0, w: 200, h: 160, color: 'yellow', text: 'Links', fontSize: 16, align: 'center' });
      t.board.create({ type: 'note', x: 600, y: 0, w: 200, h: 160, color: 'pink', text: 'NichtDabeiSecret', fontSize: 16, align: 'center' });
      const c = document.createElement('canvas');
      c.width = 32;
      c.height = 16;
      const g = c.getContext('2d')!;
      g.fillStyle = '#ff0000';
      g.fillRect(0, 0, 32, 16);
      const img = t.board.create({ type: 'image', x: 250, y: 0, w: 200, h: 100, src: c.toDataURL() });
      return [note, img];
    });
    await page.evaluate(sel => (window as unknown as { tafel: { app: { state: { select(ids: string[]): void } } } }).tafel.app.state.select(sel), ids);
    const { entries } = await exportPptx(page, { scope: 'Auswahl' });
    expect(slideNames(entries)).toHaveLength(1);
    expect(slideText(entries, 1)).toContain('<p:grpSp>');
    expect(slideText(entries, 1)).toContain('<a:t>Links</a:t>');
    expect([...entries.keys()].some(n => /^ppt\/media\/image\d+\./.test(n))).toBe(true);
    expect(entries.get('ppt/slides/_rels/slide1.xml.rels')!.toString('utf8')).toContain('media/image1.');
    const all = [...entries.values()].map(b => b.toString('utf8')).join('\n');
    expect(all).not.toContain('NichtDabeiSecret');
  });
});

test.describe('Pptx_When_exporting_vectors', () => {
  test('then_curves_connectors_arrowheads_and_shape_text_are_native', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      t.board.create({ type: 'line', from: { x: 100, y: 120 }, to: { x: 350, y: 230 }, x: 0, y: 0, w: 0, h: 0, style: 'curve', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, label: 'PfeilGrüße' });
      t.board.create({ type: 'line', from: { x: 100, y: 400 }, to: { x: 300, y: 400 }, x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'none', color: 'dark', width: 2 });
      t.board.create({ type: 'shape', kind: 'rect', x: 100, y: 480, w: 240, h: 110, fill: 'white', stroke: 'dark', strokeWidth: 2, text: 'FormText', fontSize: 16 });
    });
    const { entries } = await exportPptx(page);
    const s1 = slideText(entries, 1);
    expect(s1).toContain('cubicBezTo');
    expect(s1).toContain('tailEnd');
    expect(s1).toContain('<p:cxnSp>');
    expect(s1).toContain('<a:t>PfeilGrüße</a:t>');
    expect(s1).toContain('<a:t>FormText</a:t>');
    expect(entries.has('ppt/media/slide1.svg')).toBe(false);
    const vector = await exportPptx(page, { vector: true });
    expect(vector.entries.get('ppt/media/slide1.svg')!.toString('utf8')).toContain('PfeilGrüße');
  });

  test('then_user_text_is_escaped', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      t.board.create({ type: 'note', x: 0, y: 0, w: 220, h: 160, color: 'yellow', text: '<b>&"x"', fontSize: 16, align: 'center' });
    });
    const { entries } = await exportPptx(page);
    const s1 = slideText(entries, 1);
    expect(s1).toContain('&lt;b&gt;&amp;');
    expect(s1).not.toContain('<a:t><b>');
  });

  test('then_the_43_ratio_changes_the_slide_size', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      t.board.create({ type: 'note', x: 0, y: 0, w: 200, h: 160, color: 'yellow', text: 'Format', fontSize: 16, align: 'center' });
    });
    const { entries } = await exportPptx(page, { ratio: '4:3' });
    expect(entries.get('ppt/presentation.xml')!.toString('utf8')).toContain('cx="9144000" cy="6858000"');
  });
});

test.describe('Pptx_When_opening_the_export_dialog', () => {
  test('then_unavailable_scopes_are_absent_and_available_ones_enable', async ({ page }) => {
    await open(page);
    const noteId = await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      t.board.create({ type: 'frame', x: 0, y: 0, w: 400, h: 300, title: 'Rahmen', fill: 'white' });
      return t.board.create({ type: 'note', x: 50, y: 50, w: 200, h: 160, color: 'yellow', text: 'Drin', fontSize: 16, align: 'center' });
    });
    const openDialog = async () => {
      await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.export'));
      await page.locator('.dialog.export [data-format] button', { hasText: 'PPTX' }).click();
    };
    await openDialog();
    const scope = page.locator('.dialog.export [data-scope]');
    await expect(scope.locator('button', { hasText: 'Frames als Folien' })).toBeVisible();
    await expect(scope.locator('button', { hasText: 'Auswahl' })).toHaveCount(0);
    await expect(page.locator('.dialog.export [data-ratio] button', { hasText: '16:9' })).toBeVisible();
    await expect(page.locator('.dialog.export [data-ratio] button', { hasText: 'Original' })).toBeVisible();
    await page.locator('.dialog.export [data-cancel]').click();
    await page.evaluate(id => (window as unknown as { tafel: { app: { state: { select(ids: string[]): void } } } }).tafel.app.state.select([id]), noteId);
    await openDialog();
    await expect(page.locator('.dialog.export [data-scope] button', { hasText: 'Auswahl' })).toBeVisible();
  });

  test('then_all_pptx_controls_fit_a_narrow_viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      t.board.create({ type: 'frame', x: 0, y: 0, w: 400, h: 300, title: 'Rahmen', fill: 'white' });
      t.board.create({ type: 'note', x: 50, y: 50, w: 200, h: 160, color: 'yellow', text: 'Drin', fontSize: 16, align: 'center' });
    });
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.export'));
    await page.locator('.dialog.export [data-format] button', { hasText: 'PPTX' }).click();
    const dialog = page.locator('.dialog.export');
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(391);
    await expect(page.locator('.dialog.export [data-ratio] button', { hasText: '16:9' })).toBeVisible();
    await expect(page.locator('.dialog.export [data-ratio] button', { hasText: '4:3' })).toBeVisible();
    await expect(page.locator('.dialog.export [data-ratio] button', { hasText: 'Original' })).toBeVisible();
    await expect(page.locator('.dialog.export [data-scope] button', { hasText: 'Frames als Folien' })).toBeVisible();
    await expect(page.locator('.dialog.export [data-go]')).toBeVisible();
    const adapt = dialog.getByLabel('Layout an Folie anpassen');
    await expect(adapt).toBeVisible();
    await expect(adapt).not.toBeChecked();
    await dialog.getByRole('radio', { name: 'Original' }).click();
    await expect(adapt).toBeHidden();
    await dialog.getByRole('radio', { name: '4:3' }).click();
    await expect(adapt).toBeVisible();
    await dialog.getByRole('radio', { name: 'Vektorgrafik' }).click();
    await expect(adapt).toBeHidden();
  });
});

test('Pptx_When_adapting_frames_then_fill_slide_width_and_keep_square_notes_editable', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { board } = window.tafel;
    board.create({ type: 'frame', x: -200, y: 0, w: 400, h: 500, title: 'Plans', fill: 'white' });
    for (const x of [-180, 80]) board.create({
      type: 'note', x, y: 100, w: 100, h: 100, text: String(x), fontSize: 16, color: 'yellow', align: 'left',
    });
  });
  const before = await byType(page, 'note');
  for (const [ratio, width] of [['16:9', 12192000], ['4:3', 9144000]] as const) {
    const { entries } = await exportPptx(page, { scope: 'Frames als Folien', ratio, adapt: true });
    const xml = slideText(entries, 1);
    const frame = xml.match(/<a:xfrm><a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/><\/a:xfrm><a:prstGeom prst="roundRect"/)!;
    expect(Number(frame[1])).toBe(0);
    expect(Number(frame[3])).toBe(width);
    const notes = [...xml.slice(xml.indexOf('<p:grpSp>')).matchAll(/<a:chOff x="(\d+)" y="\d+"\/><a:chExt cx="(\d+)" cy="(\d+)"\/>/g)];
    expect(notes).toHaveLength(2);
    for (const [, x, w, h] of notes) {
      expect(w).toBe(h);
      expect(Number(x) + Number(w)).toBeLessThanOrEqual(width);
    }
    expect(Number(notes[1][1]) - Number(notes[0][1])).toBeGreaterThan(width * .6);
    expect(xml).toContain('<a:t>-180</a:t>');
  }
  expect(await byType(page, 'note')).toEqual(before);
});

test.describe('Pptx_When_fitting_sparse_boards', () => {
  test('then_a_single_note_stays_centered_at_presentation_size_only_when_adapted', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const { board } = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      board.create({ type: 'note', x: -850, y: 1200, w: 200, h: 160, color: 'yellow', text: 'Solo', fontSize: 16, align: 'center' });
    });
    for (const [ratio, width] of [['16:9', 960], ['4:3', 720]] as const) {
      const native = slideText((await exportPptx(page, { ratio, adapt: true })).entries, 1);
      const proportional = slideText((await exportPptx(page, { ratio })).entries, 1);
      const placement = (w: number, h: number) => `<a:off x="${(width - w) * 6350}" y="${(540 - h) * 6350}"/><a:ext cx="${w * 12700}" cy="${h * 12700}"/>`;
      expect(native).toContain('sz="2400"');
      expect(native).toContain(placement(300, 240));
      expect(proportional).toContain('sz="3857"');
    }
    const original = slideText((await exportPptx(page, { ratio: 'Original' })).entries, 1);
    expect(original).toContain('sz="5818"');
  });
});

test.describe('Pptx_When_fitting_oversized_cards', () => {
  test('then_a_large_card_with_small_copy_can_use_up_to_three_quarters_of_the_height', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const { board } = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      board.create({ type: 'note', x: 0, y: 0, w: 500, h: 400, color: 'yellow', text: 'Solo', fontSize: 16, align: 'center' });
    });
    const { entries } = await exportPptx(page, { adapt: true });
    expect(slideText(entries, 1)).toContain('sz="1620"');
  });

  test('then_a_tall_note_and_a_wide_unlabeled_shape_each_fit_sixty_percent_of_their_slide', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const { board } = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      for (const x of [0, 1000]) board.create({ type: 'frame', x, y: 0, w: 800, h: 500, title: 'Test', fill: 'white' });
      board.create({ type: 'note', x: 200, y: 50, w: 200, h: 400, color: 'yellow', text: '', fontSize: 0, align: 'center' });
      board.create({ type: 'shape', x: 1050, y: 200, w: 700, h: 100, kind: 'rect', fill: 'white', stroke: 'dark', strokeWidth: 2, text: '', fontSize: 16 });
    });
    const { entries } = await exportPptx(page, { scope: 'Frames als Folien', ratio: '4:3', adapt: true });
    expect(slideText(entries, 1)).toContain('<a:ext cx="2057400" cy="4114800"/>');
    expect(slideText(entries, 2)).toContain('<a:ext cx="5486400" cy="783771"/>');
  });
});
