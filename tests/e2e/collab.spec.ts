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
