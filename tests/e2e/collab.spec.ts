import { expect, test } from '@playwright/test';
import { byType, createNote, mod, open } from './helpers';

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
});
