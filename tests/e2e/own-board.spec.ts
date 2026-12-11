import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { byType, open } from './helpers';

async function makeNote(page: Page, text: string): Promise<void> {
  await page.evaluate(t => {
    const w = window as unknown as { tafel: { board: { create(o: unknown): string } } };
    w.tafel.board.create({ type: 'note', x: 10, y: 10, w: 200, h: 160, color: 'yellow', text: t, fontSize: 16, align: 'center' });
  }, text);
}

async function noteTexts(page: Page): Promise<string[]> {
  return (await byType(page, 'note')).map(n => String(n.text)).sort();
}

async function importViaDialog(page: Page, path: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.open'));
  await (await chooser).setFiles(path);
}

/** indexedDB nach dem Laden unbrauchbar machen; der nächste open()-Versuch schlägt fehl. */
async function breakStorage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const fail = (req: Record<string, unknown>) => {
      setTimeout(() => {
        req.error = new DOMException('storage unavailable', 'InvalidStateError');
        (req.onerror as ((e: unknown) => void) | null)?.({ target: req });
      }, 0);
      return req;
    };
    const fake = {
      open: () => fail({ result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null }),
      deleteDatabase: () => fail({ result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null }),
    };
    Object.defineProperty(window, 'indexedDB', { value: fake, configurable: true });
  });
}

/**
 * Das nächste nichtleere `add` bricht seine Transaktion ab (der importierte Stand).
 * Der leere Anfangsstand des Zielboards (2 Byte) bleibt unberührt.
 */
async function abortNonemptyAdd(page: Page): Promise<void> {
  await page.evaluate(() => {
    const orig = IDBObjectStore.prototype.add;
    const w = window as unknown as { __addAborted?: boolean };
    IDBObjectStore.prototype.add = function (...args: Parameters<typeof orig>) {
      const req = orig.call(this, args[0], args[1]);
      const value = args[0] as { byteLength?: unknown } | null;
      if (!w.__addAborted && typeof value?.byteLength === 'number' && value.byteLength > 8) {
        w.__addAborted = true;
        this.transaction.abort();
      }
      return req;
    };
  });
}

async function addAborted(page: Page): Promise<boolean> {
  return page.evaluate(() => (window as unknown as { __addAborted?: boolean }).__addAborted ?? false);
}

test.describe('OwnBoard_When_browser_storage_is_unavailable', () => {
  test('then_the_open_board_stays_unchanged_in_both_tabs_and_an_error_is_shown', async ({ context }) => {
    const hash = '#b=ownboardfail1&k=secretkey999';
    const a = await context.newPage();
    const b = await context.newPage();
    await open(a, { hash });
    await open(b, { hash });
    await makeNote(a, 'Eigenes Board');
    // Beide Tabs sind verbunden und sehen denselben Stand.
    await expect.poll(() => noteTexts(b), { timeout: 10_000 }).toEqual(['Eigenes Board']);

    const path = test.info().outputPath('fremdes-board.json');
    writeFileSync(path, JSON.stringify({
      format: 'tafel', version: 1, name: 'Fremdes Board',
      objects: [{ type: 'note', x: 0, y: 0, w: 200, h: 160, color: 'pink', text: 'Fremdes Board', fontSize: 16, align: 'center' }],
    }));

    const beforeHash = await a.evaluate(() => location.hash);
    await breakStorage(a);
    await importViaDialog(a, path);
    await a.locator('.dialog', { hasText: 'Datei öffnen' }).locator('button', { hasText: 'Als eigenes Board öffnen' }).click();

    await expect(a.locator('.toast', { hasText: 'Eigenes Board konnte nicht geöffnet werden' })).toBeVisible();
    expect(await a.evaluate(() => location.hash)).toBe(beforeHash);
    expect(await noteTexts(a)).toEqual(['Eigenes Board']);
    // Kurz abwarten: Auch der verbundene Tab darf nichts erhalten haben.
    await a.waitForTimeout(400);
    expect(await noteTexts(b)).toEqual(['Eigenes Board']);

    // Erst die ausdrückliche Wahl darf die Daten in dieses Board übernehmen.
    await importViaDialog(a, path);
    await a.locator('.dialog', { hasText: 'Datei öffnen' }).locator('button', { hasText: 'In dieses Board einfügen' }).click();
    await expect.poll(() => noteTexts(a)).toEqual(['Eigenes Board', 'Fremdes Board']);
    await expect.poll(() => noteTexts(b), { timeout: 10_000 }).toEqual(['Eigenes Board', 'Fremdes Board']);
  });
});

test.describe('OwnBoard_When_the_import_transaction_aborts', () => {
  test('then_the_open_board_stays_unchanged_and_no_navigation_happens', async ({ context }) => {
    const hash = '#b=ownboardabort1&k=secretkey999';
    const a = await context.newPage();
    const b = await context.newPage();
    await open(a, { hash });
    await open(b, { hash });
    await makeNote(a, 'Eigenes Board');
    await expect.poll(() => noteTexts(b), { timeout: 10_000 }).toEqual(['Eigenes Board']);

    const path = test.info().outputPath('fremdes-board-abort.json');
    writeFileSync(path, JSON.stringify({
      format: 'tafel', version: 1, name: 'Fremdes Board',
      objects: [{ type: 'note', x: 0, y: 0, w: 200, h: 160, color: 'pink', text: 'Fremdes Board', fontSize: 16, align: 'center' }],
    }));

    const beforeHash = await a.evaluate(() => location.hash);
    await abortNonemptyAdd(a);
    await importViaDialog(a, path);
    await a.locator('.dialog', { hasText: 'Datei öffnen' }).locator('button', { hasText: 'Als eigenes Board öffnen' }).click();

    await expect(a.locator('.toast', { hasText: 'Eigenes Board konnte nicht geöffnet werden' })).toBeVisible();
    // Der Hook muss wirklich ausgelöst haben, sonst wäre der Test gegenstandslos.
    expect(await addAborted(a)).toBe(true);
    expect(await a.evaluate(() => location.hash)).toBe(beforeHash);
    expect(await noteTexts(a)).toEqual(['Eigenes Board']);
    await a.waitForTimeout(400);
    expect(await noteTexts(b)).toEqual(['Eigenes Board']);
  });
});
