import { expect, test } from '@playwright/test';
import { open } from './helpers';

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
