import { expect, test } from '@playwright/test';
import { byType, open } from './helpers';

test.describe('Undo_When_a_command_waits_forever', () => {
  test('then_later_changes_still_become_separate_undo_steps', async ({ page }) => {
    await open(page);
    // Dateiauswahl öffnen und abbrechen: Der Befehl wartet dann auf eine Datei, die nie kommt.
    page.on('filechooser', () => {});
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.open'));
    const steps = await page.evaluate(async () => {
      type T = { board: { create(o: object): string; update(id: string, p: object): void; undo: { clear(): void; undoStack: unknown[] } } };
      const t = (window as unknown as { tafel: T }).tafel;
      const id = t.board.create({ type: 'text', x: 0, y: 0, w: 260, h: 30, text: '', fontSize: 22, bold: false, color: 'dark', align: 'left' });
      t.board.undo.clear();
      t.board.update(id, { x: 10 });
      await new Promise(r => setTimeout(r, 700));
      t.board.update(id, { x: 20 });
      return t.board.undo.undoStack.length;
    });
    expect(steps).toBe(2);
  });
});

test.describe('Comments_When_sending_two_entries_in_quick_succession', () => {
  test('then_each_send_is_a_separate_undo_step', async ({ page }) => {
    await open(page);
    await page.keyboard.press('c');
    await page.mouse.click(600, 400);
    await expect(page.locator('.comment-pop textarea')).toBeVisible();
    const texts = async () =>
      ((await byType(page, 'comment'))[0]?.entries as Array<{ text: string }> | undefined)?.map(e => e.text);
    const stackLen = () =>
      page.evaluate(() => (window as unknown as { tafel: { board: { undo: { undoStack: unknown[] } } } }).tafel.board.undo.undoStack.length);
    const before = await stackLen();
    // Zwei Einträge unmittelbar hintereinander (< 500 ms): ohne eigene Aktion je Senden
    // würde Yjs sie zu einem Undo-Schritt zusammenfassen.
    await page.locator('.comment-pop textarea').fill('Eins');
    await page.locator('.comment-pop textarea').press('Enter');
    await page.locator('.comment-pop textarea').fill('Zwei');
    await page.locator('.comment-pop textarea').press('Enter');
    await expect.poll(texts).toEqual(['Eins', 'Zwei']);
    expect(await stackLen()).toBe(before + 2);
    const undo = () =>
      page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('edit.undo'));
    await undo();
    await expect.poll(texts).toEqual(['Eins']);
    await undo();
    await expect.poll(texts).toEqual([]);
  });
});
