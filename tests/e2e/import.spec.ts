import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import * as Y from 'yjs';
import { byType, createNote, open } from './helpers';

const EMBED_OPEN = '<script type="application/json" id="tafel-state">';

function embeddedOf(html: string): { v: number; name?: string; update: string; session?: { boardId: string; key?: string } } {
  const at = html.lastIndexOf(EMBED_OPEN);
  const start = at + EMBED_OPEN.length;
  const end = html.indexOf('</script>', start);
  return JSON.parse(html.slice(start, end));
}

function hashParts(page: Page): Promise<{ boardId: string; key: string }> {
  return page.evaluate(() => {
    const p = new URLSearchParams(location.hash.replace(/^#/, ''));
    return { boardId: p.get('b') ?? '', key: p.get('k') ?? '' };
  });
}

async function makeNote(page: Page, text: string): Promise<string> {
  return page.evaluate(t => {
    const w = window as unknown as { tafel: { board: { create(o: unknown): string } } };
    return w.tafel.board.create({ type: 'note', x: 10, y: 10, w: 200, h: 160, color: 'yellow', text: t, fontSize: 16, align: 'center' });
  }, text);
}

async function noteTexts(page: Page): Promise<string[]> {
  return (await byType(page, 'note')).map(n => String(n.text)).sort();
}

async function exportHtmlDialog(page: Page, opts: { live?: boolean } = {}): Promise<import('@playwright/test').Download> {
  await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.export'));
  await page.locator('.dialog.export [data-format] button', { hasText: 'HTML' }).click();
  if (opts.live) await page.locator('.dialog.export [data-live-row] input').check();
  const dl = page.waitForEvent('download');
  await page.locator('.dialog.export [data-go]').click();
  return dl;
}

async function saveDownload(page: Page, dl: import('@playwright/test').Download, name: string): Promise<string> {
  const path = test.info().outputPath(name);
  copyFileSync((await dl.path())!, path);
  return path;
}

async function importViaDialog(page: Page, path: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.open'));
  await (await chooser).setFiles(path);
}

async function gotoFile(page: Page, path: string): Promise<void> {
  await page.goto(`file://${path}?sig=`);
  await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
}

test.describe('HtmlExport_When_saving_without_live_access', () => {
  test('then_the_file_carries_no_key_unless_asked_and_file_save_never_carries_one', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Ohne Schlüssel');
    const before = await hashParts(page);
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.export'));
    // Die Checkbox ist bei PNG unsichtbar, bei HTML sichtbar und standardmäßig aus.
    await expect(page.locator('.dialog.export [data-live-row]')).toBeHidden();
    await page.locator('.dialog.export [data-format] button', { hasText: 'HTML' }).click();
    await expect(page.locator('.dialog.export [data-live-row]')).toBeVisible();
    await expect(page.locator('.dialog.export [data-live-row] input')).not.toBeChecked();
    const dl = page.waitForEvent('download');
    await page.locator('.dialog.export [data-go]').click();
    const path = await saveDownload(page, await dl, 'ohne.html');
    const html = readFileSync(path, 'utf8');
    const embedded = embeddedOf(html);
    expect(embedded.session?.boardId).toBe(before.boardId);
    expect(embedded.session).not.toHaveProperty('key');
    expect(html).not.toContain(before.key);
    // „Als Datei speichern“ bleibt immer ohne Schlüssel.
    const dl2 = page.waitForEvent('download');
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.save'));
    const path2 = await saveDownload(page, await dl2, 'save.html');
    const embedded2 = embeddedOf(readFileSync(path2, 'utf8'));
    expect(embedded2.session?.boardId).toBe(before.boardId);
    expect(embedded2.session).not.toHaveProperty('key');
  });

  test('then_the_file_carries_the_key_when_the_checkbox_is_checked', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Mit Schlüssel');
    const before = await hashParts(page);
    const path = await saveDownload(page, await exportHtmlDialog(page, { live: true }), 'mit.html');
    const embedded = embeddedOf(readFileSync(path, 'utf8'));
    expect(embedded.session?.boardId).toBe(before.boardId);
    expect(embedded.session?.key).toBe(before.key);
  });
});

test.describe('HtmlFile_When_opening_without_a_key', () => {
  test('then_a_fresh_context_gets_a_new_key_but_keeps_the_board_id', async ({ page, browser }) => {
    await open(page);
    await createNote(page, 500, 400, 'Frische Kopie');
    const before = await hashParts(page);
    const path = await saveDownload(page, await exportHtmlDialog(page), 'frisch.html');
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await gotoFile(p2, path);
    await expect.poll(() => noteTexts(p2)).toEqual(['Frische Kopie']);
    const after = await hashParts(p2);
    expect(after.boardId).toBe(before.boardId);
    expect(after.key.length).toBeGreaterThanOrEqual(8);
    expect(after.key).not.toBe(before.key);
    await ctx.close();
  });

  test('then_the_same_browser_reuses_its_known_key', async ({ page }) => {
    await open(page, { local: false });
    await createNote(page, 500, 400, 'Gleicher Browser');
    const before = await hashParts(page);
    const path = await saveDownload(page, await exportHtmlDialog(page), 'gleich.html');
    const html = readFileSync(path, 'utf8');
    await page.route('**/board.html*', route => void route.fulfill({ contentType: 'text/html', body: html }));
    await page.goto('/board.html?sig=');
    await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect.poll(() => noteTexts(page)).toEqual(['Gleicher Browser']);
    const after = await hashParts(page);
    expect(after.boardId).toBe(before.boardId);
    expect(after.key).toBe(before.key);
  });

  test('then_a_file_with_a_key_opens_with_that_key', async ({ page, browser }) => {
    await open(page);
    await createNote(page, 500, 400, 'Alter Stand');
    const before = await hashParts(page);
    const path = await saveDownload(page, await exportHtmlDialog(page, { live: true }), 'alt.html');
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await gotoFile(p2, path);
    await expect.poll(() => noteTexts(p2)).toEqual(['Alter Stand']);
    expect(await hashParts(p2)).toEqual(before);
    await ctx.close();
  });
});

test.describe('Import_When_opening_a_file_from_another_board', () => {
  test('then_opening_as_own_board_keeps_both_boards_apart', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const pa = await ctxA.newPage();
    await open(pa, { local: false });
    await makeNote(pa, 'Fremdes Board');
    const foreign = await hashParts(pa);
    const foreignPath = await saveDownload(pa, await exportHtmlDialog(pa), 'fremd.html');

    const ctxB = await browser.newContext();
    const pb = await ctxB.newPage();
    await open(pb, { local: false });
    await makeNote(pb, 'Eigenes Board');
    const own = await hashParts(pb);

    await importViaDialog(pb, foreignPath);
    const dialog = pb.locator('.dialog', { hasText: 'Datei öffnen' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Die Datei enthält ein anderes Board.');
    await expect(dialog.locator('button', { hasText: 'Als eigenes Board öffnen' })).toBeFocused();
    await dialog.locator('button', { hasText: 'Als eigenes Board öffnen' }).click();
    await pb.waitForFunction(id => (location.hash.includes(`b=${id}`)), foreign.boardId);
    await pb.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect.poll(() => noteTexts(pb)).toEqual(['Fremdes Board']);
    await expect(pb.locator('.toast', { hasText: 'Board aus der Datei geöffnet' })).toBeVisible();
    // Zurück zum vorherigen Board: unverändert.
    await pb.goto(`/?sig=#b=${own.boardId}&k=${own.key}`);
    await pb.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect.poll(() => noteTexts(pb)).toEqual(['Eigenes Board']);
    await ctxA.close();
    await ctxB.close();
  });

  test('then_inserting_it_merges_into_the_open_board', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const pa = await ctxA.newPage();
    await open(pa, { local: false });
    await makeNote(pa, 'Zum Einfügen');
    const foreignPath = await saveDownload(pa, await exportHtmlDialog(pa), 'einfuegen.html');

    const ctxB = await browser.newContext();
    const pb = await ctxB.newPage();
    await open(pb, { local: false });
    await makeNote(pb, 'Schon hier');
    const own = await hashParts(pb);

    await importViaDialog(pb, foreignPath);
    await pb.locator('.dialog', { hasText: 'Datei öffnen' }).locator('button', { hasText: 'In dieses Board einfügen' }).click();
    await expect.poll(() => noteTexts(pb)).toEqual(['Schon hier', 'Zum Einfügen']);
    expect((await hashParts(pb)).boardId).toBe(own.boardId);
    await expect(pb.locator('.toast', { hasText: '1 Objekte zusammengeführt' })).toBeVisible();
    await ctxA.close();
    await ctxB.close();
  });

  test('then_undo_takes_back_the_inserted_content_and_nothing_else', async ({ browser }) => {
    const ctxA = await browser.newContext(), ctxB = await browser.newContext();
    const pa = await ctxA.newPage(), pb = await ctxB.newPage();
    await open(pa, { local: false });
    await makeNote(pa, 'Zum Einfügen');
    const path = await saveDownload(pa, await exportHtmlDialog(pa), 'rueckgaengig.html');
    await open(pb, { local: false });
    await makeNote(pb, 'Schon hier');
    await importViaDialog(pb, path);
    await pb.locator('.dialog', { hasText: 'Datei öffnen' }).locator('button', { hasText: 'In dieses Board einfügen' }).click();
    await expect.poll(() => noteTexts(pb)).toEqual(['Schon hier', 'Zum Einfügen']);
    await pb.keyboard.press('Control+z');
    await expect.poll(() => noteTexts(pb)).toEqual(['Schon hier']);
    await pb.keyboard.press('Control+Shift+z');
    await expect.poll(() => noteTexts(pb)).toEqual(['Schon hier', 'Zum Einfügen']);
    await ctxA.close();
    await ctxB.close();
  });

  test('then_a_json_objects_file_opens_as_its_own_board', async ({ page }) => {
    await open(page, { local: false });
    await makeNote(page, 'Bestehend');
    const own = await hashParts(page);
    const path = test.info().outputPath('nur-objekte.json');
    writeFileSync(path, JSON.stringify({
      format: 'tafel', version: 1, name: 'Nur Objekte',
      objects: [{ type: 'note', x: 0, y: 0, w: 200, h: 160, color: 'pink', text: 'Aus der JSON-Datei', fontSize: 16, align: 'center' }],
    }));
    await importViaDialog(page, path);
    await page.locator('.dialog', { hasText: 'Datei öffnen' }).locator('button', { hasText: 'Als eigenes Board öffnen' }).click();
    await page.waitForFunction(id => !location.hash.includes(`b=${id}`), own.boardId);
    await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect.poll(() => noteTexts(page)).toEqual(['Aus der JSON-Datei']);
  });
});

test.describe('Import_When_opening_a_file_from_the_same_board', () => {
  test('then_a_changed_note_merges_without_asking_and_is_counted', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const pa = await ctxA.newPage();
    await open(pa, { local: false });
    const noteId = await makeNote(pa, 'Eins');
    const v1Path = await saveDownload(pa, await exportHtmlDialog(pa), 'v1.html');

    const ctxB = await browser.newContext();
    const pb = await ctxB.newPage();
    await gotoFile(pb, v1Path);
    await expect.poll(() => noteTexts(pb)).toEqual(['Eins']);
    await pb.evaluate(id => {
      const w = window as unknown as { tafel: { board: { update(id: string, patch: unknown): void } } };
      w.tafel.board.update(id, { text: 'Zwei' });
    }, noteId);
    const v2Path = await saveDownload(pb, await exportHtmlDialog(pb), 'v2.html');

    expect(await noteTexts(pa)).toEqual(['Eins']);
    await importViaDialog(pa, v2Path);
    await expect(pa.locator('.dialog', { hasText: 'Datei öffnen' })).toBeHidden();
    await expect(pa.locator('.toast', { hasText: '1 Objekte zusammengeführt' })).toBeVisible();
    await expect.poll(() => noteTexts(pa)).toEqual(['Zwei']);
    // Derselbe Stand ein zweites Mal: keine Änderung mehr.
    await importViaDialog(pa, v2Path);
    await expect(pa.locator('.toast', { hasText: 'Board ist bereits auf diesem Stand' })).toBeVisible();
    await ctxA.close();
    await ctxB.close();
  });
});

test.describe('Import_When_the_file_contains_an_external_image', () => {
  test('then_the_import_is_rejected_and_the_board_stays_unchanged', async ({ page }) => {
    await open(page);
    await makeNote(page, 'Bleibt');
    const path = await saveDownload(page, await exportHtmlDialog(page), 'gut.html');
    const html = readFileSync(path, 'utf8');
    const doc = new Y.Doc();
    const m = new Y.Map<unknown>();
    m.set('type', 'image');
    m.set('x', 0); m.set('y', 0); m.set('w', 100); m.set('h', 80); m.set('z', 9);
    m.set('src', 'https://example.com/x.png');
    doc.getMap<Y.Map<unknown>>('objects').set('bad', m);
    const badUpdate = Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64');
    doc.destroy();
    const badPath = test.info().outputPath('boese.html');
    writeFileSync(badPath, html.split(embeddedOf(html).update).join(badUpdate));
    await importViaDialog(page, badPath);
    await expect(page.locator('.toast', { hasText: 'Datei konnte nicht gelesen werden' })).toBeVisible();
    await expect(page.locator('.toast')).toContainText(/Bildquelle/);
    expect(await noteTexts(page)).toEqual(['Bleibt']);
    expect(await byType(page, 'image')).toHaveLength(0);
  });
});

test.describe('JsonExport_When_saving', () => {
  test('then_the_file_carries_the_board_id', async ({ page }) => {
    await open(page);
    await makeNote(page, 'JSON-Stand');
    const before = await hashParts(page);
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.export'));
    await page.locator('.dialog.export [data-format] button', { hasText: 'JSON' }).click();
    const dl = page.waitForEvent('download');
    await page.locator('.dialog.export [data-go]').click();
    const data = JSON.parse(readFileSync((await (await dl).path())!, 'utf8')) as { boardId?: string };
    expect(data.boardId).toBe(before.boardId);
  });
});
