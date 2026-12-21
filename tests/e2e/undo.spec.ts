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

test.describe('Undo_When_two_different_actions_follow_quickly', () => {
  const steps = (page: import('@playwright/test').Page) => page.evaluate(() => window.tafel.board.undo.undoStack.length);
  const addNote = (page: import('@playwright/test').Page) => page.evaluate(() => {
    const { board, app } = window.tafel;
    app.state.select([board.create({ type: 'note', x: 0, y: 0, w: 128, h: 128, color: 'yellow', text: 'A', fontSize: 0, align: 'center' })]);
    board.undo.clear();
  });

  test('then_moving_and_resizing_by_keyboard_are_two_steps', async ({ page }) => {
    await open(page);
    await addNote(page);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Alt+ArrowRight');
    await page.keyboard.press('Alt+ArrowRight');
    expect(await steps(page)).toBe(2);
    await page.keyboard.press('Control+z');
    expect((await byType(page, 'note')).map(n => [n.x, n.w])).toEqual([[2, 128]]);
  });

  test('then_moving_a_note_while_an_image_is_read_is_its_own_step', async ({ page }) => {
    await open(page);
    await addNote(page);
    await page.evaluate(async () => {
      const decode = HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode = async function () {
        await new Promise(r => setTimeout(r, 700));
        return decode.call(this);
      };
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 20;
      const blob = await new Promise<Blob>(r => canvas.toBlob(b => r(b!)));
      const data = new DataTransfer();
      data.items.add(new File([blob], 'a.png', { type: 'image/png' }));
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
    });
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await byType(page, 'image')).length).toBe(1);
    await page.keyboard.press('Control+z');
    expect((await byType(page, 'image')).length).toBe(0);
    expect((await byType(page, 'note'))[0].x).toBe(1);
  });

  test('then_pasting_from_the_palette_and_moving_are_two_steps', async ({ page }) => {
    await open(page);
    await addNote(page);
    await page.keyboard.press('Control+c');
    await page.evaluate(() => {
      window.tafel.ctx.run('edit.paste');
    });
    await expect.poll(async () => (await byType(page, 'note')).length).toBe(2);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Control+z');
    expect((await byType(page, 'note')).length).toBe(2);
  });
});
