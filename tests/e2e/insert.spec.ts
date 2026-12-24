import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { byType, drag, objects, open } from './helpers';

type Page = import('@playwright/test').Page;

async function exportAs(page: Page, format: string, scope?: string, mode?: string) {
  await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.export'));
  await page.locator('.dialog.export [data-format] button', { hasText: format }).click();
  if (scope) await page.locator('.dialog.export [data-scope] button', { hasText: scope }).click();
  if (mode) await page.locator('.dialog.export [data-mode] button', { hasText: mode }).click();
  const dl = page.waitForEvent('download');
  await page.locator('.dialog.export [data-go]').click();
  return dl;
}

/** Decodiert die Tj-Strings einer tafel-PDF über ihre ToUnicode-CMaps (CID → Zeichen). */
function pdfText(pdf: string): string {
  const map = new Map<string, string>();
  for (const block of pdf.match(/beginbfchar[\s\S]*?endbfchar/g) ?? []) {
    for (const m of block.matchAll(/<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F]+)>/g)) {
      const codes = m[2].match(/.{4}/g) ?? [];
      map.set(m[1].toLowerCase(), String.fromCharCode(...codes.map(c => parseInt(c, 16))));
    }
  }
  let out = '';
  for (const m of pdf.matchAll(/<([0-9a-fA-F]+)>\s*Tj/g)) {
    for (let i = 0; i + 4 <= m[1].length; i += 4) out += map.get(m[1].slice(i, i + 4).toLowerCase()) ?? '';
    out += '\n';
  }
  return out;
}

async function samplePng(page: Page, bytes: Buffer, points: Array<[number, number]>): Promise<number[][]> {
  return page.evaluate(async ([b64, pts]) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + (b64 as string);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    return (pts as Array<[number, number]>).map(([fx, fy]) => {
      const d = g.getImageData(Math.min(img.width - 1, Math.floor(fx * img.width)), Math.min(img.height - 1, Math.floor(fy * img.height)), 1, 1).data;
      return [d[0], d[1], d[2]];
    });
  }, [bytes.toString('base64'), points] as unknown as [string, Array<[number, number]>]);
}

const isPink = (rgb: number[]) => rgb[1] < 220 && rgb[0] > rgb[1] + 20;

/** Fügt Bilder über das echte Paste-Ereignis ein (Größen in px, Farbe je Bild). */
async function pasteImages(page: Page, sizes: Array<[number, number, string]>, atScreen = { x: 640, y: 400 }): Promise<void> {
  await page.mouse.move(atScreen.x, atScreen.y);
  await page.evaluate(async (specs) => {
    const dt = new DataTransfer();
    for (const [w, h, color] of specs as Array<[number, number, string]>) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d')!.fillStyle = color;
      c.getContext('2d')!.fillRect(0, 0, w, h);
      const blob = await new Promise<Blob>(r => c.toBlob(b => r(b!), 'image/png'));
      dt.items.add(new File([blob], 'bild.png', { type: 'image/png' }));
    }
    const ev = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clipboardData', { value: dt });
    document.dispatchEvent(ev);
  }, sizes);
}

test.describe('Images_When_pasting_several', () => {
  test('then_they_form_a_centred_grid_in_one_undo_step_and_are_all_selected', async ({ page }) => {
    await open(page);
    const center = await page.evaluate(() => (window as unknown as { tafel: { app: { viewCenter(): { x: number; y: number } } } }).tafel.app.viewCenter());
    await pasteImages(page, [[200, 100, '#ff0000'], [100, 200, '#00ff00'], [200, 50, '#0000ff'], [50, 50, '#ffff00']]);
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(4);
    const imgs = (await byType(page, 'image')).sort((a, b) => a.z - b.z);
    // 2 Spalten (ceil(sqrt(4))), 24er-Abstand, Zeile so hoch wie ihr höchstes Bild, Reihenfolge wie übergeben.
    expect(imgs[1].x - imgs[0].x).toBe(224);
    expect(imgs[1].y).toBe(imgs[0].y);
    expect(imgs[2].x).toBe(imgs[0].x);
    expect(imgs[2].y - imgs[0].y).toBe(224);
    expect(imgs[3].x).toBe(imgs[1].x);
    expect(imgs[3].y).toBe(imgs[2].y);
    const left = imgs[0].x, top = imgs[0].y;
    const right = Math.max(...imgs.map(i => i.x + i.w)), bottom = Math.max(...imgs.map(i => i.y + i.h));
    expect((left + right) / 2).toBeCloseTo(center.x, 0);
    expect((top + bottom) / 2).toBeCloseTo(center.y, 0);
    const sel = await page.evaluate(() => [...(window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection]);
    expect(sel.sort()).toEqual(imgs.map(i => i.id).sort());
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(0);
  });

  test('then_a_single_image_stays_centred_as_before', async ({ page }) => {
    await open(page);
    const center = await page.evaluate(() => (window as unknown as { tafel: { app: { viewCenter(): { x: number; y: number } } } }).tafel.app.viewCenter());
    await pasteImages(page, [[200, 100, '#ff0000']]);
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(1);
    const [img] = await byType(page, 'image');
    expect(img.x + img.w / 2).toBeCloseTo(center.x, 0);
    expect(img.y + img.h / 2).toBeCloseTo(center.y, 0);
  });
});

test.describe('Locked_When_selected', () => {
  test('then_commands_are_disabled_and_the_context_bar_hides_editing_until_unlock', async ({ page }) => {
    await open(page);
    const id = await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string }; app: { state: { select(ids: string[]): void } } } }).tafel;
      const nid = t.board.create({ type: 'note', x: 0, y: 0, w: 200, h: 160, color: 'yellow', text: 'Fest', fontSize: 16, align: 'center', locked: true, group: 'gruppe-1' });
      t.app.state.select([nid]);
      return nid;
    });
    const enabled = await page.evaluate(() => {
      const ctx = (window as unknown as { tafel: { ctx: { actions: Map<string, { enabled?: () => boolean }> } } }).tafel.ctx;
      const out: Record<string, boolean> = {};
      for (const id of ['arrange.front', 'arrange.back', 'arrange.group', 'arrange.ungroup', 'collab.vote', 'edit.delete', 'edit.cut', 'arrange.lock']) {
        out[id] = ctx.actions.get(id)?.enabled?.() ?? true;
      }
      return out;
    });
    expect(enabled).toMatchObject({ 'arrange.front': false, 'arrange.back': false, 'arrange.group': false, 'arrange.ungroup': false, 'collab.vote': false, 'edit.delete': false, 'edit.cut': false, 'arrange.lock': true });
    const z = (await objects(page)).find(o => o.id === id)!.z;
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('arrange.front'));
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('collab.vote'));
    const after = (await objects(page)).find(o => o.id === id)!;
    expect(after.z).toBe(z);
    expect(after.votes).toBeUndefined();
    await expect(page.locator('.ctx [data-tip="Stimme zurücknehmen"], .ctx [data-tip="Abstimmen"]')).toHaveCount(0);
    await expect(page.locator('.ctx [data-tip="Löschen"]')).toHaveCount(0);
    await expect(page.locator('.ctx [data-tip="Entsperren"]')).toBeVisible();
  });

  test('then_in_a_mixed_selection_only_the_unlocked_objects_change', async ({ page }) => {
    await open(page);
    const ids = await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string }; app: { state: { select(ids: string[]): void } } } }).tafel;
      const mk = (x: number, locked = false) => t.board.create({ type: 'note', x, y: 0, w: 200, h: 160, color: 'yellow', text: 'N', fontSize: 16, align: 'center', ...(locked ? { locked: true } : {}) });
      const all = [mk(0, true), mk(300), mk(600)];
      t.app.state.select(all);
      return all;
    });
    const before = await objects(page);
    const lockedBefore = before.find(o => o.id === ids[0])!;
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('arrange.front'));
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('collab.vote'));
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('arrange.group'));
    const after = (await objects(page));
    const locked = after.find(o => o.id === ids[0])!;
    expect(locked.z).toBe(lockedBefore.z);
    expect(locked.votes).toBeUndefined();
    expect(locked.group).toBeUndefined();
    const free = after.filter(o => o.id !== ids[0]);
    expect(Math.max(...free.map(o => o.z))).toBeGreaterThan(lockedBefore.z + 2);
    for (const o of free) expect(o.votes).toEqual([expect.any(String)]);
    expect(free[0].group).toBeTruthy();
    expect(free[1].group).toBe(free[0].group);
  });

  test('then_resetRouting_and_the_eraser_leave_locked_objects_alone', async ({ page }) => {
    await open(page);
    const ids = await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string }; app: { state: { select(ids: string[]): void } } } }).tafel;
      const pen = t.board.create({ type: 'pen', x: 100, y: 100, w: 120, h: 40, points: [0, 20, 120, 20], color: 'blue', width: 5, highlighter: false, locked: true });
      const line = t.board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, from: { x: 100, y: 300 }, to: { x: 300, y: 300 }, waypoints: [150, 350, 250, 350], style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, locked: true });
      t.app.state.select([line]);
      return { pen, line };
    });
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('line.resetRoute'));
    expect((await objects(page)).find(o => o.id === ids.line)?.waypoints).toEqual([150, 350, 250, 350]);
    await page.keyboard.press('e');
    const [a, b] = await page.evaluate(() => {
      const cam = (window as unknown as { tafel: { app: { cam: { x: number; y: number; z: number } } } }).tafel.app.cam;
      return [{ x: 110 * cam.z + cam.x, y: 120 * cam.z + cam.y }, { x: 210 * cam.z + cam.x, y: 120 * cam.z + cam.y }];
    });
    await drag(page, a, b);
    await page.keyboard.press('Escape');
    expect((await byType(page, 'pen')).map(o => o.id)).toEqual([ids.pen]);
  });

  test('then_a_comment_locked_by_someone_else_cannot_be_sent_resolved_or_deleted', async ({ page }) => {
    await open(page);
    const id = await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string }; app: { openComment(id: string): void } } }).tafel;
      const cid = t.board.create({ type: 'comment', x: 200, y: 200, w: 0, h: 0, resolved: false, entries: [{ author: 'A', color: '#3b82f6', text: 'Hallo', time: 1 }] });
      t.app.openComment(cid);
      return cid;
    });
    await expect(page.locator('.comment-pop textarea')).toBeEnabled();
    await page.evaluate(cid => {
      (window as unknown as { tafel: { board: { update(id: string, p: unknown): void } } }).tafel.board.update(cid, { locked: true });
    }, id);
    await expect(page.locator('.comment-pop textarea')).toBeDisabled();
    await expect(page.locator('.comment-pop .compose button')).toBeDisabled();
    await expect(page.locator('.comment-pop [data-resolve]')).toBeDisabled();
    await expect(page.locator('.comment-pop [data-del]')).toBeDisabled();
    await page.evaluate(() => {
      const pop = document.querySelector('.comment-pop')!;
      pop.querySelector<HTMLTextAreaElement>('textarea')!.value = 'Neu';
      pop.querySelector<HTMLButtonElement>('.compose button')!.click();
      pop.querySelector<HTMLButtonElement>('[data-resolve]')!.click();
      pop.querySelector<HTMLButtonElement>('[data-del]')!.click();
    });
    const comments = await byType(page, 'comment');
    expect(comments).toHaveLength(1);
    expect(comments[0].entries).toHaveLength(1);
    expect(comments[0].resolved).toBe(false);
  });
});

const luminance = (rgb: number[]) => rgb.map(v => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: number[], b: number[]) => {
  const [la, lb] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (la + 0.05) / (lb + 0.05);
};

test.describe('Locked_When_renaming_a_frame', () => {
  test('then_a_locked_frame_cannot_be_renamed', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string }; app: { state: { select(ids: string[]): void } } } }).tafel;
      const fid = t.board.create({ type: 'frame', x: 0, y: 0, w: 400, h: 300, title: 'Fest', fill: 'white', locked: true });
      t.app.state.select([fid]);
    });
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('edit.text'));
    expect(await page.evaluate(() => (window as unknown as { tafel: { app: { editingId?: string | null } } }).tafel.app.editingId ?? null)).toBeNull();
    await expect(page.locator('.ctx .frame-action')).toHaveCount(0);
    expect((await byType(page, 'frame'))[0].title).toBe('Fest');
  });
});

test.describe('Ink_When_switching_the_design', () => {
  test('then_white_ink_contrasts_with_the_dark_canvas_in_all_schemes_and_both_modes_are_read', async ({ page }) => {
    const schemes = ['Klassisch', 'Porzellan', 'Lagune', 'Aprikose', 'Dämmerung', 'Sonne', 'Plakat', 'Herbst', 'Sorbet'];
    await open(page);
    for (const scheme of schemes) {
      await page.evaluate(name => localStorage.setItem('tafel.scheme', name), scheme);
      await page.reload();
      await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
      for (const mode of ['light', 'dark'] as const) {
        await page.evaluate(m => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run(`view.theme.${m}`), mode);
        const colors = await page.evaluate(() => {
          const cs = getComputedStyle(document.documentElement);
          const parse = (name: string) => {
            const c = document.createElement('canvas');
            c.width = c.height = 1;
            const g = c.getContext('2d')!;
            g.fillStyle = cs.getPropertyValue(name).trim();
            g.fillRect(0, 0, 1, 1);
            return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
          };
          return { inkWhite: parse('--ink-white'), canvas: parse('--canvas'), shapeFill: parse('--shape-fill') };
        });
        if (mode === 'dark') {
          expect(contrast(colors.inkWhite, colors.canvas), `${scheme} dunkel ${JSON.stringify(colors)}`).toBeGreaterThanOrEqual(3);
          for (const v of colors.inkWhite) expect(v, `${scheme} Weißtinte`).toBeGreaterThanOrEqual(240);
          // Die Füllung „weiß“ bleibt die dunkle --shape-fill, nicht die Weißtinte.
          expect(Math.max(...colors.shapeFill), `${scheme} shape-fill`).toBeLessThan(120);
        } else {
          // Hellmodus unverändert: Weißtinte ist Weiß wie bisher.
          expect(colors.inkWhite, `${scheme} hell`).toEqual([255, 255, 255]);
        }
      }
    }
  });

  test('then_white_text_is_exported_white_to_pdf_in_dark_mode', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { ctx: { run(id: string): void }; board: { create(o: unknown): string } } }).tafel;
      t.ctx.run('view.theme.dark');
      t.board.create({ type: 'text', x: 100, y: 100, w: 300, h: 40, text: 'WeissText', fontSize: 28, bold: false, color: 'white', align: 'left' });
      t.board.create({ type: 'text', x: 100, y: 160, w: 300, h: 40, text: 'DunkelText', fontSize: 28, bold: false, color: 'dark', align: 'left' });
    });
    const dl = await exportAs(page, 'PDF');
    const pdf = readFileSync((await dl.path())!).toString('latin1');
    expect(pdf).toContain('1 1 1 rg');
    expect(pdfText(pdf)).toContain('WeissText');
  });
});

async function frameWithOverhang(page: Page, selectNote = false): Promise<string[]> {
  return page.evaluate((selBoth) => {
    const t = (window as unknown as { tafel: { board: { create(o: unknown): string }; app: { state: { select(ids: string[]): void } } } }).tafel;
    const frame = t.board.create({ type: 'frame', x: 0, y: 0, w: 400, h: 300, title: 'Rahmen', fill: 'white' });
    const note = t.board.create({ type: 'note', x: 300, y: 100, w: 160, h: 160, color: 'pink', text: 'Überhang', fontSize: 16, align: 'center' });
    t.app.state.select(selBoth ? [frame, note] : [frame]);
    return [frame, note];
  }, selectNote);
}

test.describe('Export_When_a_selected_frame_has_overhanging_notes', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('tafel.scheme', 'Klassisch'));
  });

  // Frame 0..400 × 0..300, Notiz 300..460: Überhang rechts. Exportfläche mit 32 Rand:
  // x −32..432 (Breite 464), y durch Titel/Rand −61..332 ungefähr.
  test('then_png_clips_at_the_frame_edge_and_keeps_the_area', async ({ page }) => {
    await open(page);
    await frameWithOverhang(page);
    const dl = await exportAs(page, 'PNG', 'Auswahl');
    const bytes = readFileSync((await dl.path())!);
    const size = await page.evaluate(async b64 => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      return { w: img.width, h: img.height };
    }, bytes.toString('base64'));
    expect(size.w).toBe(464 * 2);
    const at = (wx: number, wy: number): [number, number] => [((wx + 32) / 464), ((wy + 61) / 393)];
    const inside = await samplePng(page, bytes, [at(390, 150), at(350, 120)]);
    for (const rgb of inside) expect(isPink(rgb), `innen=${JSON.stringify(inside)}`).toBe(true);
    const outside = await samplePng(page, bytes, [at(415, 150), at(420, 200)]);
    for (const rgb of outside) expect(isPink(rgb), `außen=${JSON.stringify(outside)}`).toBe(false);
  });

  for (const otherX of [200, 80]) test(`then_selected_frames_clip_to_their_union_at_${otherX}`, async ({ page }) => {
    await open(page);
    await page.evaluate(x => {
      const { board, app } = window.tafel;
      const a = board.create({ type: 'frame', x: 0, y: 0, w: 100, h: 100, title: 'A', fill: 'white' });
      const b = board.create({ type: 'frame', x, y: 0, w: 100, h: 100, title: 'B', fill: 'white' });
      board.create({ type: 'note', x: x === 200 ? 70 : 40, y: 20, w: x === 200 ? 160 : 100, h: 60, color: 'pink', text: '', fontSize: 12, align: 'center' });
      app.state.select([a, b]);
    }, otherX);
    const png = readFileSync((await (await exportAs(page, 'PNG', 'Auswahl')).path())!);
    const at = (x: number): [number, number] => [(x + 32) / (otherX + 100 + 64), 0.5];
    const rgb = await samplePng(page, png, otherX === 200 ? [at(80), at(150), at(220)] : [at(60), at(90), at(120)]);
    expect(rgb.map(isPink)).toEqual(otherX === 200 ? [true, false, true] : [true, true, true]);
    const pdf = readFileSync((await (await exportAs(page, 'PDF', 'Auswahl')).path())!).toString('latin1');
    expect(pdf).toContain(`0 0 100 100 re ${otherX} 0 100 100 re W n`);
    const vec = unzip(readFileSync((await (await exportAs(page, 'PPTX', 'Auswahl', 'Vektorgrafik')).path())!));
    const svg = vec.get('ppt/media/slide1.svg')!.toString('utf8');
    expect(svg).toMatch(new RegExp(`<clipPath[^>]*><rect x="0" y="0" width="100" height="100"/><rect x="${otherX}" y="0" width="100" height="100"/></clipPath>`));
  });

  test('then_an_explicitly_selected_overhanging_note_is_not_clipped', async ({ page }) => {
    await open(page);
    await frameWithOverhang(page, true);
    const dl = await exportAs(page, 'PNG', 'Auswahl');
    const bytes = readFileSync((await dl.path())!);
    const size = await page.evaluate(async b64 => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      return { w: img.width, h: img.height };
    }, bytes.toString('base64'));
    expect(size.w).toBe((460 + 64) * 2);
    const outside = await samplePng(page, bytes, [[440 / 524, 0.5]]);
    expect(isPink(outside[0]), `außen=${JSON.stringify(outside)}`).toBe(true);
  });

  test('then_pdf_clips_with_a_clip_path_and_keeps_the_text', async ({ page }) => {
    await open(page);
    await frameWithOverhang(page);
    const dl = await exportAs(page, 'PDF', 'Auswahl');
    const pdf = readFileSync((await dl.path())!).toString('latin1');
    expect(pdf).toContain(' re W n');
    expect(pdfText(pdf)).toContain('Überhang');
    expect(pdfText(pdf)).toContain('Rahmen');
  });

  test('then_pdf_clips_a_connector_to_a_clipped_note_at_the_frame_edge', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string }; app: { state: { select(ids: string[]): void } } } }).tafel;
      const frame = t.board.create({ type: 'frame', x: 0, y: 0, w: 400, h: 300, title: 'Rahmen', fill: 'white' });
      const sticking = t.board.create({ type: 'note', x: 300, y: 100, w: 160, h: 160, color: 'pink', text: 'Überhang', fontSize: 16, align: 'center' });
      const inside = t.board.create({ type: 'note', x: 40, y: 60, w: 160, h: 160, color: 'yellow', text: 'Drin', fontSize: 16, align: 'center' });
      t.board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, from: { id: sticking, x: 380, y: 180, ax: 0.5, ay: 0.5 }, to: { id: inside, x: 120, y: 140, ax: 0.5, ay: 0.5 }, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2 });
      t.app.state.select([frame]);
    });
    const dl = await exportAs(page, 'PDF', 'Auswahl');
    const pdf = readFileSync((await dl.path())!).toString('latin1');
    // Clip für die überhängende Notiz und für ihre Verbindungslinie.
    expect(pdf.match(/ re W n/g)?.length).toBeGreaterThanOrEqual(2);
    expect(pdfText(pdf)).toContain('Überhang');
    expect(pdfText(pdf)).toContain('Drin');
  });

  test('then_moving_the_frame_still_only_carries_fully_contained_notes', async ({ page }) => {
    await open(page);
    const [frame, note] = await frameWithOverhang(page);
    const center = await page.evaluate(cid => {
      const t = (window as unknown as { tafel: { board: { get(id: string): { x: number; y: number; w: number; h: number } }; app: { cam: { x: number; y: number; z: number } } } }).tafel;
      t.app.state.select([cid]);
      const o = t.board.get(cid);
      // Am linken Rand packen: die Frame-Mitte gehört der Auswahlfläche.
      return { x: (o.x + 2) * t.app.cam.z + t.app.cam.x, y: (o.y + o.h / 2) * t.app.cam.z + t.app.cam.y };
    }, frame);
    await drag(page, center, { x: center.x + 40, y: center.y + 30 });
    const objs = await objects(page);
    expect(objs.find(o => o.id === frame)!.x).toBeGreaterThan(30);
    expect(objs.find(o => o.id === note)!.x).toBe(300);
  });
});

/** Liest ein gespeichert geschriebenes ZIP (PPTX-Autor). */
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

test.describe('Pptx_When_a_selected_frame_has_overhanging_notes', () => {
  test('then_the_picture_clips_and_the_editable_export_keeps_the_object_whole', async ({ page }) => {
    await open(page);
    await frameWithOverhang(page);
    const vec = await exportAs(page, 'PPTX', 'Auswahl', 'Vektorgrafik');
    const vecEntries = unzip(readFileSync((await vec.path())!));
    const svg = vecEntries.get('ppt/media/slide1.svg')!.toString('utf8');
    expect(svg).toContain('<clipPath');
    expect(svg).toContain('clip-path');
    const edit = await exportAs(page, 'PPTX', 'Auswahl', 'Bearbeitbar');
    const editEntries = unzip(readFileSync((await edit.path())!));
    expect(editEntries.get('ppt/slides/slide1.xml')!.toString('utf8')).toContain('Überhang');
  });
});

test.describe('Pdf_When_exporting_frames_as_pages', () => {
  test('then_each_titled_frame_shows_its_title_and_no_neighbour_in_the_title_strip', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      t.board.create({ type: 'frame', x: 0, y: 0, w: 400, h: 300, title: 'MeinTitel', fill: 'white', marker: 'check' });
      t.board.create({ type: 'note', x: 50, y: 50, w: 200, h: 160, color: 'yellow', text: 'Drin', fontSize: 16, align: 'center' });
      // Nur im Titelstreifen über dem Frame, ohne ihn zu berühren.
      t.board.create({ type: 'text', x: 50, y: -30, w: 240, h: 24, text: 'NachbarOben', fontSize: 20, bold: false, color: 'dark', align: 'left' });
      t.board.create({ type: 'frame', x: 0, y: 600, w: 400, h: 300, title: '', fill: 'white' });
      t.board.create({ type: 'note', x: 50, y: 650, w: 200, h: 160, color: 'pink', text: 'OhneTitel', fontSize: 16, align: 'center' });
    });
    const dl = await exportAs(page, 'PDF', 'Frames');
    const pdf = readFileSync((await dl.path())!).toString('latin1');
    expect(pdf.match(/\/Type \/Page\b/g)?.length).toBe(2);
    const text = pdfText(pdf);
    expect(text).toContain('MeinTitel');
    expect(text).toContain('Drin');
    expect(text).toContain('OhneTitel');
    expect(text).not.toContain('NachbarOben');
    expect(text).not.toContain('Frame');
  });
});
