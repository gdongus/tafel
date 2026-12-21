import { expect, test, type Page } from '@playwright/test';
import { byType, createNote, open } from './helpers';

async function openWithBrokenStorage(page: Page): Promise<void> {
  await page.addInitScript(() => {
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
  await page.goto('/?sig=#b=brokenstore1&k=secretkey999');
  await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
}

const ready = (page: Page) => page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);

test.describe('Storage_When_the_browser_storage_is_unavailable', () => {
  test('then_the_chip_shows_not_saved_and_the_toast_action_starts_a_download', async ({ page }) => {
    await openWithBrokenStorage(page);
    const chip = page.locator('[data-status]');
    await expect(chip.locator('.txt')).toHaveText('Nicht gespeichert');
    await expect(chip).toHaveAttribute(
      'data-tip',
      'Änderungen werden in diesem Browser nicht gespeichert. Als Datei speichern, um sie zu behalten.',
    );
    const toastEl = page.locator('.toast', { hasText: 'Speichern im Browser nicht möglich' });
    await expect(toastEl).toBeVisible();
    const download = page.waitForEvent('download');
    await toastEl.locator('button', { hasText: 'Als Datei speichern' }).click();
    await download;
  });

  test('then_clicking_the_chip_starts_a_download', async ({ page }) => {
    await openWithBrokenStorage(page);
    await expect(page.locator('[data-status] .txt')).toHaveText('Nicht gespeichert');
    const download = page.waitForEvent('download');
    await page.locator('[data-status]').click();
    await download;
  });
});

test.describe('Storage_When_deleting_this_board_from_the_device', () => {
  test('then_the_board_is_gone_and_other_boards_stay', async ({ page }) => {
    const otherHash = '#b=otherboard1&k=secretkey999';
    await open(page, { local: false, hash: otherHash });
    await createNote(page, 500, 400, 'Bleibt');
    await page.waitForTimeout(600);

    await open(page, { local: false, hash: '#b=deleteboard1&k=secretkey999' });
    const oldUrl = page.url();
    await createNote(page, 500, 400, 'Zu löschen');
    await page.waitForTimeout(800);

    await page.locator('.topleft [data-menu]').click();
    await page.getByRole('menuitem', { name: 'Von diesem Gerät löschen …', exact: true }).click();
    const dialog = page.locator('[aria-label="Board löschen"]');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Board von diesem Gerät löschen?');
    await expect(dialog).toContainText('Unbenanntes Board');
    await expect(dialog).toContainText('Exportierte Dateien und die Kopien anderer Personen bleiben erhalten.');
    await expect(dialog.getByRole('button', { name: 'Abbrechen' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Löschen' }).click();

    await page.waitForURL(url => !url.toString().includes('deleteboard1'));
    await ready(page);
    await expect(page.locator('.toast', { hasText: 'Board gelöscht' })).toBeVisible();
    await expect.poll(async () => (await byType(page, 'note')).length).toBe(0);
    const recentIds = await page.evaluate(() =>
      (JSON.parse(localStorage.getItem('tafel.recent') || '[]') as Array<{ boardId: string }>).map(r => r.boardId),
    );
    expect(recentIds).not.toContain('deleteboard1');

    await page.goto(oldUrl);
    await ready(page);
    await expect.poll(async () => (await byType(page, 'note')).length).toBe(0);

    await open(page, { local: false, hash: otherHash });
    await expect.poll(async () => (await byType(page, 'note')).map(n => n.text)).toEqual(['Bleibt']);
  });

  test('then_cancelling_keeps_the_board', async ({ page }) => {
    await open(page, { local: false, hash: '#b=canceldelete1&k=secretkey999' });
    await createNote(page, 500, 400, 'Bleibt hier');
    await page.locator('.topleft [data-menu]').click();
    await page.getByRole('menuitem', { name: 'Von diesem Gerät löschen …', exact: true }).click();
    const dialog = page.locator('[aria-label="Board löschen"]');
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(async () => (await byType(page, 'note')).map(n => n.text)).toEqual(['Bleibt hier']);
  });
});

test.describe('Storage_When_saving_stops_working_later', () => {
  test('then_a_full_storage_is_reported', async ({ page }) => {
    await open(page, { local: false, hash: '#b=fullstorage1&k=secretkey999' });
    await createNote(page, 500, 400, 'Gespeichert');
    await expect(page.locator('[data-status] .txt')).not.toHaveText('Nicht gespeichert');
    await page.evaluate(() => {
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (...args) {
        const request = add.apply(this, args);
        this.transaction.abort();
        return request;
      };
    });
    await createNote(page, 800, 400, 'Zu viel');
    await expect(page.locator('[data-status] .txt')).toHaveText('Nicht gespeichert');
    await expect(page.locator('.toast', { hasText: 'Speichern im Browser nicht möglich' })).toBeVisible();
  });

  test('then_a_second_tab_keeps_its_content_and_warns_when_the_board_is_deleted', async ({ context }) => {
    const hash = '#b=twotabdelete1&k=secretkey999';
    const a = await context.newPage(), b = await context.newPage();
    const errors: string[] = [];
    b.on('pageerror', e => errors.push(e.message));
    await open(a, { local: false, hash });
    await createNote(a, 500, 400, 'Vorher');
    await a.waitForTimeout(500);
    await open(b, { local: false, hash });
    await expect.poll(async () => (await byType(b, 'note')).length).toBe(1);

    await a.bringToFront();
    await a.locator('.topleft [data-menu]').click();
    await a.getByRole('menuitem', { name: 'Von diesem Gerät löschen …', exact: true }).click();
    await a.locator('[aria-label="Board löschen"]').getByRole('button', { name: 'Löschen' }).click();
    await a.waitForURL(url => !url.toString().includes('twotabdelete1'));

    await b.bringToFront();
    await expect(b.locator('[data-status] .txt')).toHaveText('Nicht gespeichert');
    await expect(b.locator('.toast', { hasText: 'Speichern im Browser nicht möglich' })).toBeVisible();
    await createNote(b, 900, 600, 'Nachher');
    expect((await byType(b, 'note')).map(n => n.text).sort()).toEqual(['Nachher', 'Vorher']);
    expect(errors).toEqual([]);
  });

  test('then_a_blocked_database_is_reported', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { value: { open: () => ({}), deleteDatabase: () => ({}) }, configurable: true });
    });
    await page.goto('/?sig=#b=blockedstore1&k=secretkey999');
    await ready(page);
    await expect(page.locator('[data-status] .txt')).toHaveText('Nicht gespeichert', { timeout: 13_000 });
  });

  test('then_a_slow_database_is_not_reported_as_missing_for_good', async ({ page }) => {
    await page.addInitScript(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (...args) {
        const request = open.apply(this, args);
        let handler: ((e: Event) => void) | null = null;
        Object.defineProperty(request, 'onsuccess', { set: h => { handler = h; }, get: () => handler });
        request.addEventListener('success', e => setTimeout(() => handler?.call(request, e), 11_000));
        return request;
      };
    });
    await page.goto('/?sig=#b=slowstore1&k=secretkey999');
    await ready(page);
    await expect(page.locator('[data-status] .txt')).toHaveText('Nicht gespeichert', { timeout: 13_000 });
    await expect(page.locator('[data-status] .txt')).not.toHaveText('Nicht gespeichert', { timeout: 6_000 });
  });
});
