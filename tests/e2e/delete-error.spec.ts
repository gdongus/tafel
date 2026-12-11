import { expect, test, type Page } from '@playwright/test';
import { byType, createNote, open } from './helpers';

/**
 * Lässt `indexedDB.deleteDatabase` fehlschlagen, bis `__failDelete` ausgeschaltet wird.
 * Öffnen bleibt echt, damit das Board normal lädt und speichert.
 * Merkt sich das Board zusätzlich als live (`tafel.live.<id>`), damit prüfbar ist,
 * ob die Löschbestätigung diese Markierung vorzeitig löscht.
 */
async function failDatabaseDelete(page: Page, boardId: string): Promise<void> {
  await page.addInitScript(id => {
    const w = window as unknown as { __failDelete?: boolean };
    w.__failDelete = true;
    if (!sessionStorage.getItem('__tafelLiveSet')) {
      localStorage.setItem(`tafel.live.${id}`, '1');
      sessionStorage.setItem('__tafelLiveSet', '1');
    }
    const real = window.indexedDB;
    const fail = () => {
      const req: Record<string, unknown> = { result: undefined, error: null, onsuccess: null, onerror: null, onblocked: null };
      setTimeout(() => {
        req.error = new DOMException('storage unavailable', 'InvalidStateError');
        (req.onerror as ((e: unknown) => void) | null)?.({ target: req });
      }, 0);
      return req;
    };
    const fake = {
      open: real.open.bind(real),
      deleteDatabase: (name: string) => (w.__failDelete ? fail() : real.deleteDatabase(name)),
    };
    Object.defineProperty(window, 'indexedDB', { value: fake, configurable: true });
  }, boardId);
}

async function allowDatabaseDelete(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __failDelete?: boolean }).__failDelete = false;
  });
}

async function removeIndexedDB(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true });
  });
}

const persistState = (page: Page) =>
  page.evaluate(() => (window as unknown as { tafel: { ctx: { persistState(): string } } }).tafel.ctx.persistState());

const ready = (page: Page) => page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);

async function recentBoardIds(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    (JSON.parse(localStorage.getItem('tafel.recent') || '[]') as Array<{ boardId: string }>).map(r => r.boardId),
  );
}

async function openDeleteDialog(page: Page) {
  await page.locator('.topleft [data-menu]').click();
  await page.getByRole('menuitem', { name: 'Von diesem Gerät löschen …', exact: true }).click();
  const dialog = page.locator('[aria-label="Board löschen"]');
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('DeleteError_When_deleting_a_board_fails', () => {
  test('then_the_board_stays_open_and_the_dialog_allows_a_retry', async ({ page }) => {
    await failDatabaseDelete(page, 'deletefail1');
    await open(page, { local: false, hash: '#b=deletefail1&k=secretkey999' });
    await createNote(page, 500, 400, 'Bleibt offen');
    await page.waitForTimeout(800);
    const urlBefore = page.url();

    const dialog = await openDeleteDialog(page);
    await dialog.getByRole('button', { name: 'Löschen' }).click();

    await expect(page.locator('.toast', { hasText: 'Board konnte nicht gelöscht werden' })).toBeVisible();
    await expect(page.locator('.toast', { hasText: 'Board gelöscht' })).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Löschen' })).toBeEnabled();
    expect(page.url()).toBe(urlBefore);
    await expect.poll(async () => (await byType(page, 'note')).map(n => n.text)).toEqual(['Bleibt offen']);
    expect(await recentBoardIds(page)).toContain('deletefail1');
    expect(await page.evaluate(() => localStorage.getItem('tafel.live.deletefail1'))).toBe('1');

    await allowDatabaseDelete(page);
    await dialog.getByRole('button', { name: 'Löschen' }).click();
    await page.waitForURL(url => !url.toString().includes('deletefail1'));
    await ready(page);
    await expect(page.locator('.toast', { hasText: 'Board gelöscht' })).toBeVisible();
    await expect.poll(async () => (await byType(page, 'note')).length).toBe(0);
    expect(await recentBoardIds(page)).not.toContain('deletefail1');
    expect(await page.evaluate(() => localStorage.getItem('tafel.live.deletefail1'))).toBeNull();
  });

  test('then_edits_after_cancelling_stay_saved', async ({ page }) => {
    await failDatabaseDelete(page, 'deletefail2');
    await open(page, { local: false, hash: '#b=deletefail2&k=secretkey999' });
    await createNote(page, 500, 400, 'Vor Abbruch');
    await page.waitForTimeout(800);

    const dialog = await openDeleteDialog(page);
    await dialog.getByRole('button', { name: 'Löschen' }).click();
    await expect(page.locator('.toast', { hasText: 'Board konnte nicht gelöscht werden' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog).toBeHidden();

    await createNote(page, 700, 400, 'Nach Abbruch');
    await page.waitForTimeout(800);
    await page.reload();
    await ready(page);
    await expect.poll(async () => (await byType(page, 'note')).map(n => n.text).sort()).toEqual(['Nach Abbruch', 'Vor Abbruch']);
  });

  test('then_missing_indexeddb_after_opening_never_claims_deletion', async ({ page }) => {
    await open(page, { local: false, hash: '#b=deletefail3&k=secretkey999' });
    await createNote(page, 500, 400, 'Ohne Speicher');
    await expect.poll(() => persistState(page)).toBe('saved');
    const urlBefore = page.url();

    await removeIndexedDB(page);
    const dialog = await openDeleteDialog(page);
    await dialog.getByRole('button', { name: 'Löschen' }).click();

    await expect(page.locator('.toast', { hasText: 'Board konnte nicht gelöscht werden' })).toBeVisible();
    await expect(page.locator('.toast', { hasText: 'Board gelöscht' })).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Löschen' })).toBeEnabled();
    await expect(dialog.getByRole('button', { name: 'Abbrechen' })).toBeEnabled();
    expect(page.url()).toBe(urlBefore);
    await expect.poll(async () => (await byType(page, 'note')).map(n => n.text)).toEqual(['Ohne Speicher']);
    expect(await recentBoardIds(page)).toContain('deletefail3');
    await expect.poll(() => persistState(page)).toBe('session');
  });
});
