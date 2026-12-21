import { expect, test } from '@playwright/test';
import { byType, center, createNote, mod, open } from './helpers';

// Zwei Tabs im selben Browser verbinden sich über BroadcastChannel – ganz ohne Server.
test.describe('Collab_When_two_people_open_the_same_board', () => {
  test('then_changes_and_presence_appear_on_the_other_side', async ({ context }) => {
    const hash = '#b=collabtest1&k=secretkey123';
    const a = await context.newPage();
    const b = await context.newPage();
    await open(a, { hash });
    await open(b, { hash });
    await createNote(a, 500, 400, 'Von A');
    await expect.poll(async () => (await byType(b, 'note')).map(n => n.text), { timeout: 10_000 }).toEqual(['Von A']);
    // B sieht A als Avatar (zusätzlich zum eigenen)
    await expect(b.locator('.topright .avatar:not(.me)')).toHaveCount(1, { timeout: 10_000 });
    // Zeiger von A erscheint bei B
    await a.mouse.move(700, 300);
    await a.mouse.move(720, 320);
    await expect(b.locator('.cursor')).toHaveCount(1, { timeout: 10_000 });
  });

  test('then_undo_only_reverts_own_changes', async ({ context }) => {
    const hash = '#b=collabtest2&k=secretkey456';
    const a = await context.newPage();
    const b = await context.newPage();
    await open(a, { hash });
    await open(b, { hash });
    await createNote(a, 400, 400, 'A');
    await expect.poll(async () => (await byType(b, 'note')).length, { timeout: 10_000 }).toBe(1);
    await createNote(b, 800, 400, 'B');
    await expect.poll(async () => (await byType(a, 'note')).length, { timeout: 10_000 }).toBe(2);
    await a.bringToFront();
    await a.mouse.click(640, 700);
    await a.keyboard.press(`${mod}+z`);
    await a.keyboard.press(`${mod}+z`);
    await expect.poll(async () => (await byType(b, 'note')).map(n => n.text), { timeout: 10_000 }).toEqual(['B']);
  });

  test('then_concurrent_text_edits_in_the_same_note_merge_and_keep_the_caret', async ({ context }) => {
    const hash = '#b=collabtest3&k=secretkey789';
    const a = await context.newPage();
    const b = await context.newPage();
    await open(a, { hash });
    await open(b, { hash });
    await createNote(a, 500, 400, 'Welt');
    await expect.poll(async () => (await byType(b, 'note')).map(n => n.text), { timeout: 10_000 }).toEqual(['Welt']);
    const c = await center(b, (await byType(b, 'note'))[0]);

    // A tippt am Ende weiter, ohne die Bearbeitung zu beenden.
    await a.mouse.dblclick(c.x, c.y);
    await expect.poll(() => a.locator('.text-editor').textContent()).toBe('Welt');
    await a.keyboard.type('!');

    // B ändert dieselbe Notiz am Anfang, während A noch editiert.
    await b.mouse.dblclick(c.x, c.y);
    await b.keyboard.press('Control+Home');
    await b.keyboard.type('Hallo ');

    // A übernimmt Bs Text live in sein Eingabefeld, die Cursorstelle bleibt hinter dem eigenen Zeichen.
    await expect.poll(() => a.locator('.text-editor').textContent(), { timeout: 10_000 }).toBe('Hallo Welt!');
    const caret = await a.evaluate(() => {
      const el = document.querySelector('.text-editor')!;
      const sel = getSelection()!;
      const range = document.createRange();
      range.selectNodeContents(el);
      range.setEnd(sel.anchorNode!, sel.anchorOffset);
      return range.toString().length;
    });
    expect(caret).toBe('Hallo Welt!'.length);

    await a.keyboard.type('?');
    await a.keyboard.press('Escape');
    await expect.poll(async () => (await byType(a, 'note')).map(n => n.text), { timeout: 10_000 }).toEqual(['Hallo Welt!?']);
    await expect.poll(async () => (await byType(b, 'note')).map(n => n.text), { timeout: 10_000 }).toEqual(['Hallo Welt!?']);
  });
});

test.describe('Collab_When_two_people_edit_the_same_text', () => {
  test('then_a_frame_title_keeps_both_contributions', async ({ context }) => {
    const hash = '#b=collabtitle1&k=secretkey123';
    const a = await context.newPage(), b = await context.newPage();
    await open(a, { hash });
    await open(b, { hash });
    const id = await a.evaluate(() => window.tafel.board.create({ type: 'frame', x: -200, y: -100, w: 500, h: 300, title: 'Start', fill: 'white' }));
    await expect.poll(async () => (await byType(b, 'frame')).length, { timeout: 10_000 }).toBe(1);
    for (const page of [a, b]) {
      await page.bringToFront();
      await page.evaluate(id => window.tafel.app.startEdit(id), id);
    }
    await a.bringToFront();
    await a.locator('.text-editor').press('End');
    await a.keyboard.type('-A');
    await expect.poll(() => b.locator('.text-editor').textContent(), { timeout: 10_000 }).toBe('Start-A');
    await b.bringToFront();
    await b.locator('.text-editor').press('Home');
    await b.keyboard.type('B-');
    await b.keyboard.press('Escape');
    for (const page of [a, b]) await expect.poll(async () => (await byType(page, 'frame'))[0].title, { timeout: 10_000 }).toBe('B-Start-A');
  });

  test('then_repeated_words_do_not_move_the_caret_to_the_start', async ({ context }) => {
    const hash = '#b=collabcaret1&k=secretkey123';
    const a = await context.newPage(), b = await context.newPage();
    await open(a, { hash });
    await open(b, { hash });
    await createNote(a, 500, 400, 'ab ab ab');
    await expect.poll(async () => (await byType(b, 'note'))[0]?.text, { timeout: 10_000 }).toBe('ab ab ab');
    const c = await center(b, (await byType(b, 'note'))[0]);
    await a.mouse.dblclick(c.x, c.y);
    await a.keyboard.press('Control+End');
    await a.keyboard.press('ArrowLeft');
    await a.keyboard.press('ArrowLeft');
    await a.keyboard.type('X');
    await expect.poll(async () => (await byType(b, 'note'))[0].text, { timeout: 10_000 }).toBe('ab ab Xab');
    await b.mouse.dblclick(c.x, c.y);
    await b.keyboard.press('Control+Home');
    await b.keyboard.type('ab');
    await expect.poll(() => a.locator('.text-editor').textContent(), { timeout: 10_000 }).toBe('abab ab Xab');
    await a.bringToFront();
    await a.keyboard.type('Y');
    await expect.poll(async () => (await byType(b, 'note'))[0].text, { timeout: 10_000 }).toBe('abab ab XYab');
  });

  test('then_locking_ends_the_editing_of_the_other_person', async ({ context }) => {
    const hash = '#b=collablock1&k=secretkey123';
    const a = await context.newPage(), b = await context.newPage();
    await open(a, { hash });
    await open(b, { hash });
    await createNote(a, 500, 400, 'Fest');
    await expect.poll(async () => (await byType(b, 'note'))[0]?.text, { timeout: 10_000 }).toBe('Fest');
    await a.evaluate(() => window.tafel.app.startEdit(window.tafel.board.all()[0].id));
    await b.evaluate(() => {
      const { board } = window.tafel;
      board.update(board.all()[0].id, { locked: true });
    });
    await expect(a.locator('.text-editor')).toBeHidden({ timeout: 10_000 });
    expect((await byType(a, 'note'))[0]).toMatchObject({ text: 'Fest', locked: true });
  });

  for (const [name, typed] of [['keeps_what_was_typed_until_then', 'Hallo'], ['keeps_an_empty_text', '']]) {
    test(`then_a_lock_${name}`, async ({ page }) => {
      await open(page);
      await page.evaluate(typed => {
        const { app, board } = window.tafel;
        const id = board.create({ type: 'text', x: 0, y: 0, w: 260, h: 30, text: '', fontSize: 20, bold: false, color: 'dark', align: 'left' });
        app.startEdit(id);
        if (typed) document.execCommand('insertText', false, typed);
        board.update(id, { locked: true });
      }, typed);
      await expect(page.locator('.text-editor')).toBeHidden();
      expect((await byType(page, 'text')).map(o => [o.text, o.locked])).toEqual([[typed, true]]);
    });
  }
});
