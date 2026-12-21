import { expect, test } from '@playwright/test';
import { byType, drag, lineEnds, open } from './helpers';

test.beforeEach(async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.tafel.app.setCam({ x: 0, y: 0, z: 1 }));
});

for (const type of ['note', 'shape'] as const) {
  test('Text_When_typing_fixed_size_on_' + type + '_then_all_lines_fit', async ({ page }) => {
    await page.evaluate(type => {
      const { board, app } = window.tafel;
      const id = board.create({ type, x: 340, y: 160, w: 128, h: 128, text: '', fontSize: 40,
        align: 'left', color: 'yellow', kind: 'ellipse', strokeWidth: 0, fill: 'pink', stroke: 'dark' });
      app.startEdit(id);
    }, type);
    await page.keyboard.insertText('A\nB\nC\nD\nE\nF\nG');
    const editor = page.locator('.text-editor');
    await expect.poll(() => editor.evaluate(e => e.clientHeight >= e.scrollHeight)).toBe(true);
    await page.keyboard.press('Escape');
    const [o] = await byType(page, type);
    expect(o.fontSize).toBe(40);
    expect(o.h).toBeGreaterThanOrEqual(7 * 52);
  });
}

test('Text_When_narrowing_then_the_bottom_anchor_tracks_the_last_line', async ({ page }) => {
  const id = await page.evaluate(() => {
    const { board, app } = window.tafel;
    const id = board.create({ type: 'text', x: 300, y: 250, w: 260, h: 87, fontSize: 22, bold: false, align: 'left', color: 'dark',
      text: 'Ein ganz normaler Satz mit mehreren Worten und mehreren Zeilen.' });
    const line = board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, from: { id, ax: .5, ay: 1, x: 430, y: 337 },
      to: { x: 430, y: 700 }, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2 });
    app.state.select([id]);
    return line;
  });
  await drag(page, { x: 560, y: 294 }, { x: 410, y: 294 });
  const [o] = await byType(page, 'text');
  expect(o.w).toBeCloseTo(110);
  expect(o.h).toBeGreaterThan(150);
  expect(o.fontSize).toBe(22);
  expect((await lineEnds(page, id)).a.y).toBeCloseTo(o.y + o.h + 6);
});

test('Label_When_wrapping_then_visible_edges_reopen_the_editor', async ({ page }) => {
  const label = 'A long connector label with several words and enough text for at least four lines of readable type';
  await page.evaluate(label => {
    const { board, app } = window.tafel;
    const id = board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, from: { x: 200, y: 500 }, to: { x: 700, y: 500 },
      style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, label, labelAt: [450, 350] });
    app.startEdit(id);
  }, label);
  const editor = page.locator('.text-editor');
  expect((await editor.boundingBox())!.height).toBeGreaterThanOrEqual(72);
  await page.keyboard.press('Escape');
  await page.mouse.dblclick(510, 325);
  await expect(page.locator('.text-editor[data-type="line"]')).toBeVisible();
  expect((await byType(page, 'line'))[0].labelAt).toEqual([450, 350]);
});

test('Text_When_a_long_token_wraps_then_auto_keeps_the_size_until_height_runs_out', async ({ page }) => {
  await page.mouse.dblclick(400, 300);
  const editor = page.locator('.text-editor');
  await page.keyboard.insertText('Hallo');
  const size = () => editor.evaluate(e => parseFloat(getComputedStyle(e).fontSize));
  const short = await size();
  await page.keyboard.insertText('abcdefgh');
  expect(await size()).toBe(short);
  await page.keyboard.insertText('abcdefgh'.repeat(8));
  expect(await size()).toBeLessThan(short);
});

test('Text_When_exporting_then_graphemes_survive_canvas_wrap_and_reopening', async ({ page, browser }) => {
  const text = '👨‍👩‍👧‍👦👩🏽‍💻🇩🇪🙂e\u0301字'.repeat(4);
  const id = await page.evaluate(text => window.tafel.board.create({ type: 'note', x: 400, y: 200, w: 120, h: 120,
    color: 'yellow', text, fontSize: 20, align: 'left' }), text);
  const check = async (p: typeof page) => {
    expect((await byType(p, 'note'))[0].text).toBe(text);
    const rendered = await p.evaluate(id => (window as any).tafel.renderer.nodes.get(id).text.text as string, id);
    const segments = (s: string) => Array.from(new Intl.Segmenter().segment(s), g => g.segment);
    expect(rendered.split('\n').flatMap(segments)).toEqual(segments(text));
    expect(rendered).toContain('\n');
  };
  await check(page);
  await page.evaluate(() => window.tafel.ctx.run('file.export'));
  await page.locator('.dialog.export [data-format] button', { hasText: 'HTML' }).click();
  const download = page.waitForEvent('download');
  await page.locator('.dialog.export [data-go]').click();
  const path = test.info().outputPath('emoji.html');
  await (await download).saveAs(path);
  const offline = await browser.newPage();
  await offline.goto('file://' + path + '?sig=');
  await offline.waitForFunction(() => window.tafel);
  await check(offline);
  await offline.close();
});

test('Retro_When_opening_then_the_question_mark_stays_with_its_word', async ({ page }) => {
  await page.locator('.empty-hint .templates button').first().click();
  const note = (await byType(page, 'note')).find(o => o.text === 'Was hat gebremst?')!;
  const rendered = await page.evaluate(id => (window as any).tafel.renderer.nodes.get(id).text.text, note.id);
  expect(rendered).toContain('gebremst?');
});

test('Text_When_pressing_enter_then_existing_lines_stay_visible_without_scrolling', async ({ page }) => {
  await page.evaluate(() => {
    const { board, app } = window.tafel;
    const id = board.create({ type: 'text', x: 300, y: 250, w: 260, h: 29, fontSize: 22, bold: false,
      align: 'left', color: 'dark', text: 'Erste Zeile' });
    app.startEdit(id);
  });
  const editor = page.locator('.text-editor');
  await page.keyboard.press('Enter');
  const firstFrame = await editor.evaluate(async el => {
    await new Promise(requestAnimationFrame);
    return { scroll: el.scrollTop, overflow: el.scrollHeight - el.clientHeight };
  });
  expect(firstFrame).toEqual({ scroll: 0, overflow: 0 });
  await page.keyboard.insertText('Zweite Zeile');
  await page.keyboard.press('Escape');
  expect((await byType(page, 'text'))[0].text).toBe('Erste Zeile\nZweite Zeile');
});

test('Text_When_enter_reaches_the_viewport_edge_then_the_first_line_stays_anchored_to_the_board', async ({ page }) => {
  await page.keyboard.press('t');
  await page.mouse.click(400, 750);
  await page.keyboard.insertText('Erste Zeile');
  const editor = page.locator('.text-editor[data-type="text"]');
  const firstLine = () => editor.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getClientRects()[0].top - window.tafel.app.cam.y;
  });
  const top = await firstLine();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('Dritte Zeile');
  await expect.poll(async () => (await byType(page, 'text'))[0].text).toBe('Erste Zeile\n\nDritte Zeile');
  expect(await firstLine()).toBe(top);
  const caretBottom = await editor.evaluate(() => getSelection()!.getRangeAt(0).getBoundingClientRect().bottom);
  expect(caretBottom).toBeLessThanOrEqual(page.viewportSize()!.height);
});

for (const type of ['note', 'shape', 'text'] as const) {
  test(`Text_When_enlarging_the_font_on_${type}_then_overflow_is_hidden_without_losing_text`, async ({ page }) => {
    const text = 'AAA\nBBB\nCCC';
    const id = await page.evaluate(({ type, text }) => {
      const { board } = window.tafel;
      return board.create({ type, x: 340, y: 160, w: 160, h: 88, text, fontSize: 14,
        align: 'left', color: type === 'note' ? 'yellow' : 'dark', bold: false, kind: 'rect', strokeWidth: 0, fill: 'pink', stroke: 'dark' });
    }, { type, text });
    const below = () => page.screenshot({ clip: { x: 340, y: 260, width: 160, height: 70 } });
    const before = await below();
    const resize = (fontSize: number) => page.evaluate(({ id, fontSize }) => {
      window.tafel.board.update(id, { fontSize });
      (window.tafel as any).renderer.renderNow();
    }, { id, fontSize });
    await resize(40);
    expect((await byType(page, type))[0]).toMatchObject({ text, h: 88, fontSize: 40 });
    expect((await below()).equals(before)).toBe(true);
    await resize(14);
    expect(await page.evaluate(id => (window.tafel as any).renderer.nodes.get(id).text.text, id)).toBe(text);
  });
}

for (const type of ['note', 'shape'] as const) {
  test(`Text_When_rendering_Arabic_on_${type}_then_it_matches_zero_letter_spacing`, async ({ page }) => {
    const arabic = 'مرحبا بالعالم هذا اختبار عربي طويل';
    const id = await page.evaluate(({ type, arabic }) => {
      const { board } = window.tafel;
      return board.create(type === 'note'
        ? { type, x: 160, y: type === 'note' ? 140 : 340, w: 300, h: 150, color: 'yellow', text: arabic, fontSize: 20, align: 'center' }
        : { type, x: 160, y: 340, w: 300, h: 150, kind: 'rect', fill: 'pink', stroke: 'dark', strokeWidth: 1, text: arabic, fontSize: 20 });
    }, { type, arabic });
    await page.waitForTimeout(250);
    const clip = { x: 160, y: type === 'note' ? 140 : 340, width: 300, height: 150 };
    const spacing = await page.evaluate(nid => (window as any).tafel.renderer.nodes.get(nid).text.style.letterSpacing as number, id);
    await page.evaluate(() => (window as any).tafel.renderer.renderNow());
    const before = await page.screenshot({ clip });
    await page.evaluate(async nid => {
      const t = (window as any).tafel.renderer.nodes.get(nid).text;
      const s = t.style.clone();
      s.letterSpacing = 0;
      t.style = s;
      const r = (window as any).tafel.renderer;
      r.renderNow();
      await new Promise(f => requestAnimationFrame(f));
      r.renderNow();
    }, id);
    const after = await page.screenshot({ clip });
    expect(after.equals(before)).toBe(true);
    expect(spacing).toBe(0);
  });
}

test('Text_When_rendering_Latin_on_a_note_then_the_tight_spacing_stays', async ({ page }) => {
  const id = await page.evaluate(() => window.tafel.board.create({
    type: 'note', x: 560, y: 140, w: 220, h: 120, color: 'yellow', text: 'Ganz normaler Satz', fontSize: 20, align: 'center',
  }));
  await page.waitForTimeout(250);
  await expect.poll(() => page.evaluate(nid => (window as any).tafel.renderer.nodes.get(nid).text.style.letterSpacing as number, id)).toBeCloseTo(-0.4);
});
