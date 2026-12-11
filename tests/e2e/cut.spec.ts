import { expect, test } from '@playwright/test';
import { objects, open } from './helpers';

test.describe('Cut_When_the_system_clipboard_is_delayed', () => {
  test('then_only_the_cut_object_disappears_the_new_selection_stays_and_undo_restores_it', async ({ page }) => {
    // System-Zwischenablage, die erst auf Freigabe antwortet (wie ein langsamer Browser).
    await page.addInitScript(() => {
      const w = window as unknown as { __clipStarted?: boolean; __clipRelease?: () => void };
      let release: (() => void) | null = null;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: () => {
            w.__clipStarted = true;
            return new Promise<void>(resolve => {
              release = resolve;
            });
          },
        },
      });
      w.__clipRelease = () => {
        release?.();
        release = null;
      };
    });
    await open(page);
    const ids = await page.evaluate(() => {
      type T = {
        board: { create(o: object): string; undo: { clear(): void } };
        app: { state: { select(ids: string[]): void } };
      };
      const t = (window as unknown as { tafel: T }).tafel;
      const note = (x: number, text: string, locked = false) => ({
        type: 'note', x, y: 200, w: 128, h: 128, color: 'yellow', text, fontSize: 16, align: 'left', ...(locked ? { locked: true } : {}),
      });
      const a = t.board.create(note(200, 'Ausschneiden-A'));
      const b = t.board.create(note(500, 'Bleiben-B'));
      const l = t.board.create(note(800, 'Gesperrt-L', true));
      t.board.undo.clear();
      t.app.state.select([a, l]);
      return { a, b, l };
    });
    const run = (id: string) =>
      page.evaluate(i => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run(i), id);
    const present = async () => (await objects(page)).map(o => o.id);
    const selection = () =>
      page.evaluate(() => [...(window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection]);

    // Echter Menübefehl über die Aktionsregistrierung (derselbe Weg wie Menü und Palette).
    await run('edit.cut');
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __clipStarted?: boolean }).__clipStarted === true))
      .toBe(true);
    // Die Zwischenablage hängt noch: A ist trotzdem schon weg, das gesperrte L bleibt.
    expect(await present()).not.toContain(ids.a);
    expect(await present()).toContain(ids.l);

    // Während die Freigabe wartet, markiert die Person B.
    await page.evaluate(bid => {
      const t = (window as unknown as { tafel: { app: { state: { select(ids: string[]): void } } } }).tafel;
      t.app.state.select([bid]);
    }, ids.b);
    await page.evaluate(() => (window as unknown as { __clipRelease?: () => void }).__clipRelease?.());

    // Nur A darf verschwinden; B bleibt und bleibt ausgewählt.
    expect(await present()).not.toContain(ids.a);
    expect(await present()).toContain(ids.b);
    expect(await present()).toContain(ids.l);
    expect(await selection()).toEqual([ids.b]);

    await run('edit.undo');
    await expect.poll(async () => (await present()).includes(ids.a)).toBe(true);
    expect(await present()).toContain(ids.b);
    expect(await present()).toContain(ids.l);
  });
});
